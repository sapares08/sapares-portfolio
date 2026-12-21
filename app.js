import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { initialContent } from './seed.js';
import { recoveryMailConfig, sendRecoveryEmail } from './recovery-mail.js';
import { openStore } from './storage.js';

const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const publicDir = path.join(root, 'public');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
if (process.env.VERCEL && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is required on Vercel.');
const store = await openStore({ dataDir, migrate: !process.env.VERCEL });
const { readJson, saveJson } = store;
async function readOr(name, fallback) {
  try { return await readJson(name); }
  catch (error) { if (error.code === 'ENOENT') return fallback(); throw error; }
}
let auth;
auth = await readOr('auth.json', () => undefined);
if (process.env.ADMIN_PASSWORD) {
  if (process.env.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD must have at least 12 characters.');
  const salt = createHash('sha256').update('portfolio-env-salt:' + process.env.ADMIN_PASSWORD).digest('hex').slice(0, 32);
  auth = { salt, hash: scryptSync(process.env.ADMIN_PASSWORD, salt, 64).toString('hex') };
}
const sessions = new Map();
const attempts = new Map();
const resetAttempts = new Map();
let resetBusy = false;
const mailRequests = new Map();
let mailWindow = { count: 0, until: 0 };
let mailBusy = false;
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newEmailCode() {
  return Array.from(randomBytes(16), byte => codeAlphabet[byte & 31]).join('');
}
async function refreshAuth() {
  if (process.env.ADMIN_PASSWORD) return;
  let next;
  try {
    const candidate = await readJson('auth.json');
    if (/^[a-f0-9]{32}$/.test(candidate.salt) && /^[a-f0-9]{128}$/.test(candidate.hash)) next = candidate;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (auth?.salt !== next?.salt || auth?.hash !== next?.hash) {
    sessions.clear();
    attempts.clear();
    auth = next;
  }
}
const lifetime = 8 * 60 * 60 * 1000;
const secure = !!process.env.VERCEL || (process.env.PUBLIC_ORIGIN || '').startsWith('https://');
const cookie = token => 'portfolio_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + (token ? lifetime / 1000 : 0) + (secure ? '; Secure' : '');
async function session(req) {
  const token = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('portfolio_session='))?.slice(18);
  if (!token || !/^[a-f0-9]{64}$/.test(token) || !auth) return null;
  if (store.mode === 'postgres') return await store.hasSession(token, auth.hash) ? token : null;
  if ((sessions.get(token) || 0) < Date.now()) { sessions.delete(token); return null; }
  return token;
}
async function limit(key, max, windowMs) {
  if (store.mode === 'postgres') return store.limit(key, max, windowMs);
  const now = Date.now();
  let item = attempts.get(key);
  if (!item || item.until <= now) item = { count: 0, until: now + windowMs };
  item.count++;
  attempts.set(key, item);
  return item.count <= max;
}
function clientIp(req) {
  return process.env.VERCEL
    ? String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim()
    : req.socket.remoteAddress || 'unknown';
}
function send(res, status, obj, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
}
async function body(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw new Error('Request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function validate(data) {
  const str = (v, max = 12000) => typeof v === 'string' && v.length <= max;
  const url = v => str(v, 2048) && (!v || /^https?:\/\//i.test(v));
  const image = v => str(v, 6_000_000) && (!v || /^\/assets\/[\w.-]+$/.test(v) || /^\/media\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(v) || /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v));
  if (!data || !data.profile || !data.about) return false;
  const p = data.profile;
  if (![p.name, p.role, p.tagline, p.email].every(v => str(v)) || !url(p.github) || !url(p.linkedin) || !image(p.photo) || typeof p.showPhoto !== 'boolean') return false;
  if (![data.about.headline, data.about.body].every(v => str(v))) return false;
  const list = (arr, check) => Array.isArray(arr) && arr.length <= 100 && arr.every(x => x && str(x.id, 100) && check(x));
  return list(data.skills, x => [x.name, x.category, x.level, x.detail].every(v => str(v))) &&
    list(data.projects, x => [x.name, x.description].every(v => str(v)) && typeof x.featured === 'boolean' && image(x.logo) && url(x.link) && url(x.demo) && Array.isArray(x.technologies) && x.technologies.every(t => str(t, 100))) &&
    list(data.experiments, x => [x.name, x.description, x.status].every(v => str(v)) && url(x.link)) &&
    list(data.journey, x => [x.title, x.date, x.description].every(v => str(v)));
}
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml' };
export async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/')) {
      await refreshAuth();
      if (req.method === 'POST' || req.method === 'PUT') {
        const origin = req.headers.origin;
        const expected = process.env.PUBLIC_ORIGIN || ((process.env.VERCEL ? 'https://' : 'http://') + req.headers.host);
        if (req.headers['x-portfolio-request'] !== '1' || (origin && origin !== expected)) return send(res, 403, { error: 'Request origin rejected.' });
      }
      if (pathname === '/api/content' && req.method === 'GET') {
        const content = await readOr('published.json', () => initialContent);
        return send(res, 200, content);
      }
      if (pathname === '/api/session' && req.method === 'GET') return send(res, 200, {
        authenticated: !!(await session(req)), configured: !!auth,
        resetAvailable: !process.env.ADMIN_PASSWORD && !!recoveryMailConfig()
      });
      if (pathname === '/api/request-reset' && req.method === 'POST') {
        if (process.env.ADMIN_PASSWORD || !recoveryMailConfig())
          return send(res, 503, { error: 'Email recovery has not been configured on the server.' });
        const ip = clientIp(req), now = Date.now();
        if (mailBusy || resetBusy || !(await limit('mail-ip:' + ip, 1, 60000)) ||
          !(await limit('mail-global', 1, 60000)) || !(await limit('mail-daily', 40, 86400000)))
          return send(res, 429, { error: 'Please wait before requesting another code.' });
        mailBusy = true;
        try {
          const code = newEmailCode();
          const hash = createHash('sha256').update(code).digest('hex');
          const expiresAt = now + 10 * 60 * 1000;
          await saveJson('reset-token.json', { hash, expiresAt, purpose: 'email' });
          try { await sendRecoveryEmail(code.match(/.{4}/g).join('-')); }
          catch {
            try { await store.deleteJson('reset-token.json'); } catch {}
            return send(res, 503, { error: 'The email could not be sent. Check the server email settings.' });
          }
          return send(res, 200, { ok: true });
        } finally { mailBusy = false; }
      }
      if (pathname === '/api/reset-password' && req.method === 'POST') {
        if (process.env.ADMIN_PASSWORD) return send(res, 403, { error: 'Reset this password in the host settings.' });
        const ip = clientIp(req);
        if (!(await limit('reset:' + ip, 10, 600000))) return send(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' });
        const { code, password, confirmation } = await body(req);
        if (typeof password !== 'string' || password.length < 12 || password.length > 1024 || password !== confirmation)
          return send(res, 400, { error: 'Use matching passwords of at least 12 characters.' });
        const normalizedCode = typeof code === 'string' ? code.toUpperCase().replace(/[-\s]/g, '') : '';
        if (!/^[A-HJ-NP-Z2-9]{16}$/.test(normalizedCode))
          return send(res, 400, { error: 'Invalid or expired reset code.' });
        if (resetBusy || mailBusy) return send(res, 409, { error: 'A reset is already in progress.' });
        resetBusy = true;
        try {
          let token;
          token = await readOr('reset-token.json', () => undefined);
          const digest = createHash('sha256').update(normalizedCode).digest();
          const stored = typeof token?.hash === 'string' && /^[a-f0-9]{64}$/.test(token.hash)
            ? Buffer.from(token.hash, 'hex') : null;
          if (!stored || token.purpose !== 'email' || !Number.isFinite(token.expiresAt) || token.expiresAt < Date.now() || !timingSafeEqual(digest, stored))
            return send(res, 400, { error: 'Invalid or expired reset code.' });
          const salt = randomBytes(16).toString('hex');
          const hash = scryptSync(password, salt, 64).toString('hex');
          // Consume the code before saving the new password so it cannot be reused.
          if (store.mode === 'postgres') {
            if (!(await store.consumeReset(token.hash, Date.now(), { salt, hash })))
              return send(res, 400, { error: 'Invalid or expired reset code.' });
          } else {
            await store.deleteJson('reset-token.json');
            await saveJson('auth.json', { salt, hash });
          }
          await refreshAuth();
          sessions.clear(); attempts.clear(); resetAttempts.delete(ip);
          return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('') });
        } finally { resetBusy = false; }
      }
      if (pathname === '/api/login' && req.method === 'POST') {
        if (!auth) return send(res, 503, { error: 'Dashboard password has not been set up.' });
        const ip = clientIp(req);
        if (!(await limit('login:' + ip, 10, 600000))) return send(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' });
        const { password } = await body(req);
        if (typeof password !== 'string' || password.length > 1024) return send(res, 401, { error: 'Invalid password.' });
        const actual = scryptSync(password, auth.salt, 64);
        const stored = Buffer.from(auth.hash, 'hex');
        if (stored.length !== actual.length || !timingSafeEqual(actual, stored)) return send(res, 401, { error: 'Invalid password.' });
        attempts.delete('login:' + ip);
        if (store.mode === 'postgres') await store.clearLimit('login:' + ip);
        const token = randomBytes(32).toString('hex');
        if (store.mode === 'postgres') await store.createSession(token, auth.hash, Date.now() + lifetime);
        else sessions.set(token, Date.now() + lifetime);
        return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(token) });
      }
      const currentSession = await session(req);
      if (!currentSession) return send(res, 401, { error: 'Please log in.' });
      if (pathname === '/api/logout' && req.method === 'POST') {
        if (store.mode === 'postgres') await store.removeSession(currentSession);
        else sessions.delete(currentSession);
        return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('') });
      }
      if (pathname === '/api/draft' && req.method === 'GET') {
        const content = await readOr('draft.json', () => readOr('published.json', () => initialContent));
        return send(res, 200, content);
      }
      if ((pathname === '/api/draft' || pathname === '/api/publish') && req.method === 'PUT') {
        let content = await body(req);
        if (!validate(content)) return send(res, 400, { error: 'Check the content, links and image sizes.' });
        content = await store.normalizeContent(content);
        await saveJson('draft.json', content);
        if (pathname === '/api/publish') await saveJson('published.json', content);
        return send(res, 200, { ok: true, content });
      }
      return send(res, 404, { error: 'Not found.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const media = /^\/media\/([a-f0-9]{64}\.(?:png|jpg|webp))$/.exec(pathname);
    if (media) {
      await refreshAuth();
      if (store.mode !== 'postgres' || (!(await session(req)) && !(await store.isPublishedMedia(pathname)))) {
        res.writeHead(404); return res.end('Not found');
      }
      const item = await store.getMedia(media[1]);
      if (!item) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': item.type, 'Cache-Control': 'private, no-store' });
      return res.end(req.method === 'HEAD' ? undefined : item.bytes);
    }
    const relative = pathname === '/' ? 'index.html' : pathname === '/admin' || pathname === '/admin/' ? 'admin.html' : decodeURIComponent(pathname.slice(1));
    const target = path.resolve(publicDir, relative);
    if (!target.startsWith(publicDir + path.sep)) { res.writeHead(403); return res.end(); }
    const content = await readFile(target);
    res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (res.headersSent) return res.end();
    if (error.code === 'ENOENT') { res.writeHead(404); return res.end('Not found'); }
    send(res, 400, { error: 'Unable to process request.' });
  }
}

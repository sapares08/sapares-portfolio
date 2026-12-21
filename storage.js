import { readFile, writeFile, mkdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

const recordNames = ['auth.json', 'draft.json', 'published.json', 'reset-token.json'];
const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export async function openStore({ dataDir, databaseUrl = process.env.DATABASE_URL, migrate = true, createPool = options => new pg.Pool(options) }) {
  if (!databaseUrl) {
    const file = name => {
      if (!recordNames.includes(name)) throw new Error('Unknown record');
      return path.join(dataDir, name);
    };
    return {
      mode: 'files',
      async readJson(name) { return JSON.parse(await readFile(file(name), 'utf8')); },
      async saveJson(name, value) {
        const target = file(name);
        await mkdir(dataDir, { recursive: true });
        const temp = target + '.' + randomBytes(8).toString('hex');
        await writeFile(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
        await rename(temp, target);
      },
      async deleteJson(name) { await unlink(file(name)); },
      async normalizeContent(value) { return value; },
      async close() {},
      async exportBackup() {
        const records = {};
        for (const name of recordNames.filter(n => n !== 'reset-token.json')) {
          try { records[name] = JSON.parse(await readFile(file(name), 'utf8')); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
        return { version: 1, records, media: [] };
      },
      async restoreBackup() { throw new Error('Restore requires DATABASE_URL.'); }
    };
  }

  const pool = createPool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  const bucket = process.env.S3_BUCKET;
  const s3 = bucket ? new S3Client({
    region: process.env.S3_REGION || 'us-east-1',
    ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true'
  }) : null;
  const allowed = name => { if (!recordNames.includes(name)) throw new Error('Unknown record'); };
  async function putMedia(bytes, type) {
    const ext = extensions[type];
    if (!ext || bytes.length > 4_500_000) throw new Error('Unsupported image');
    const id = digest(bytes) + '.' + ext;
    const exists = await pool.query('SELECT id FROM portfolio_media WHERE id = $1', [id]);
    if (exists.rowCount) return '/media/' + id;
    let key = null;
    if (s3) {
      key = 'portfolio/' + id;
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: type }));
    }
    await pool.query(
      'INSERT INTO portfolio_media (id, content_type, bytes, storage_key) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
      [id, type, key ? null : bytes, key]
    );
    return '/media/' + id;
  }
  async function getMedia(id) {
    const result = await pool.query('SELECT content_type, bytes, storage_key FROM portfolio_media WHERE id = $1', [id]);
    if (!result.rowCount) return null;
    const row = result.rows[0];
    if (!row.storage_key) return { type: row.content_type, bytes: Buffer.from(row.bytes) };
    if (!s3) throw new Error('Image storage is not configured.');
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: row.storage_key }));
    return { type: row.content_type, bytes: Buffer.from(await object.Body.transformToByteArray()) };
  }
  async function normalizeContent(value) {
    const copy = structuredClone(value);
    async function normalizeImage(image) {
      if (typeof image !== 'string') return image;
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image);
      if (!match) return image;
      return putMedia(Buffer.from(match[2], 'base64'), match[1]);
    }
    if (copy.profile) copy.profile.photo = await normalizeImage(copy.profile.photo);
    if (Array.isArray(copy.projects)) {
      for (const project of copy.projects) project.logo = await normalizeImage(project.logo);
    }
    return copy;
  }
  async function readJson(name) {
    allowed(name);
    const result = await pool.query('SELECT value FROM portfolio_records WHERE key = $1', [name]);
    if (!result.rowCount) throw Object.assign(new Error('Record not found'), { code: 'ENOENT' });
    return result.rows[0].value;
  }
  async function saveJson(name, value) {
    allowed(name);
    await pool.query('INSERT INTO portfolio_records (key,value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()', [name, JSON.stringify(value)]);
  }
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(742183901)');
      await client.query('CREATE TABLE IF NOT EXISTS portfolio_records (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
      await client.query('CREATE TABLE IF NOT EXISTS portfolio_media (id text PRIMARY KEY, content_type text NOT NULL, bytes bytea, storage_key text, created_at timestamptz NOT NULL DEFAULT now())');
      await client.query('CREATE TABLE IF NOT EXISTS portfolio_sessions (token text PRIMARY KEY, auth_hash text NOT NULL, expires_at bigint NOT NULL)');
      await client.query('CREATE TABLE IF NOT EXISTS portfolio_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at bigint NOT NULL)');
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
    // Import only missing records. Existing database content always wins.
    if (migrate) {
      for (const name of ['auth.json', 'draft.json', 'published.json']) {
        const existing = await pool.query('SELECT key FROM portfolio_records WHERE key=$1', [name]);
        if (existing.rowCount) continue;
        let value;
        try { value = JSON.parse(await readFile(path.join(dataDir, name), 'utf8')); }
        catch (error) { if (error.code === 'ENOENT') continue; throw error; }
        if (name !== 'auth.json') value = await normalizeContent(value);
        await pool.query('INSERT INTO portfolio_records (key,value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO NOTHING', [name, JSON.stringify(value)]);
      }
    }
  } catch (error) { await pool.end(); s3?.destroy(); throw error; }
  return {
    mode: 'postgres', readJson, saveJson, normalizeContent, getMedia,
    async createSession(token, authHash, expiresAt) {
      await pool.query('INSERT INTO portfolio_sessions (token,auth_hash,expires_at) VALUES ($1,$2,$3)', [digest(token), authHash, expiresAt]);
    },
    async hasSession(token, authHash) {
      const result = await pool.query('SELECT 1 FROM portfolio_sessions WHERE token=$1 AND auth_hash=$2 AND expires_at>$3', [digest(token), authHash || '', Date.now()]);
      return !!result.rowCount;
    },
    async removeSession(token) { await pool.query('DELETE FROM portfolio_sessions WHERE token=$1', [digest(token)]); },
    async limit(key, max, windowMs) {
      const now = Date.now();
      const result = await pool.query(`INSERT INTO portfolio_limits (key,count,expires_at) VALUES ($1,1,$2)
        ON CONFLICT (key) DO UPDATE SET
          count=CASE WHEN portfolio_limits.expires_at <= $3 THEN 1 ELSE portfolio_limits.count+1 END,
          expires_at=CASE WHEN portfolio_limits.expires_at <= $3 THEN $2 ELSE portfolio_limits.expires_at END
        RETURNING count`, [digest(key), now + windowMs, now]);
      return result.rows[0].count <= max;
    },
    async clearLimit(key) { await pool.query('DELETE FROM portfolio_limits WHERE key=$1', [digest(key)]); },
    async consumeReset(hash, now, auth) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(`DELETE FROM portfolio_records WHERE key='reset-token.json'
          AND value->>'hash'=$1 AND value->>'purpose'='email' AND (value->>'expiresAt')::bigint > $2 RETURNING key`, [hash, now]);
        if (!result.rowCount) { await client.query('ROLLBACK'); return false; }
        await client.query("INSERT INTO portfolio_records (key,value) VALUES ('auth.json',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()", [JSON.stringify(auth)]);
        await client.query('COMMIT');
        return true;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },
    async deleteJson(name) { allowed(name); await pool.query('DELETE FROM portfolio_records WHERE key=$1', [name]); },
    async isPublishedMedia(url) {
      const result = await pool.query(`SELECT 1 FROM portfolio_records
        WHERE key='published.json' AND (
          value->'profile'->>'photo' = $1 OR
          EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(value->'projects', '[]'::jsonb)) AS p
            WHERE p->>'logo' = $1)
        )`, [url]);
      return !!result.rowCount;
    },
    async exportBackup() {
      const rows = await pool.query("SELECT key,value FROM portfolio_records WHERE key <> 'reset-token.json'");
      const ids = await pool.query('SELECT id FROM portfolio_media');
      const media = [];
      for (const { id } of ids.rows) {
        const item = await getMedia(id);
        media.push({ id, type: item.type, data: item.bytes.toString('base64') });
      }
      return { version: 1, records: Object.fromEntries(rows.rows.map(r => [r.key, r.value])), media };
    },
    async restoreBackup(backup) {
      if (backup?.version !== 1 || !backup.records || !Array.isArray(backup.media)) throw new Error('Invalid backup.');
      const entries = Object.entries(backup.records);
      if (entries.some(([key]) => !['auth.json','draft.json','published.json'].includes(key))) throw new Error('Invalid record.');
      for (const item of backup.media) {
        const bytes = Buffer.from(item.data, 'base64');
        if (!extensions[item.type] || bytes.length > 4_500_000 || item.id !== digest(bytes) + '.' + extensions[item.type]) throw new Error('Invalid image.');
      }
      const count = await pool.query('SELECT (SELECT count(*) FROM portfolio_records) + (SELECT count(*) FROM portfolio_media) AS count');
      if (Number(count.rows[0].count)) throw new Error('Restore requires an empty database.');
      for (const item of backup.media) await putMedia(Buffer.from(item.data, 'base64'), item.type);
      for (const [key, value] of entries) await saveJson(key, value);
    },
    async close() { await pool.end(); s3?.destroy(); }
  };
}

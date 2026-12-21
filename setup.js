import { randomBytes, scryptSync } from 'node:crypto';
import { openStore } from './storage.js';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (process.env.ADMIN_PASSWORD) {
  console.error('This installation uses an environment password. Update it in the host settings.');
  process.exit(1);
}
// Read without echoing the password in an interactive terminal.
if (!process.stdin.isTTY) {
  console.error('Run setup in an interactive terminal.');
  process.exit(1);
}
process.stdout.write('Choose a dashboard password (12+ characters, hidden while typing): ');
const muted = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
const readline = createInterface({ input: process.stdin, output: muted, terminal: true });
const password = await readline.question('');
process.stdout.write('\nConfirm the password: ');
const confirmation = await readline.question('');
readline.close();
console.log();
if (password.length < 12) {
  console.error('Use at least 12 characters and run setup again.');
  process.exit(1);
}
if (password !== confirmation) {
  console.error('Passwords did not match. Nothing was changed. Run setup again.');
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(password, salt, 64).toString('hex');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const store = await openStore({ dataDir });
try { await store.saveJson('auth.json', { salt, hash }); }
finally { await store.close(); }
console.log('Dashboard password saved. Start the site with npm start.');

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './storage.js';

const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const store = await openStore({ dataDir });
try {
  const backup = await store.exportBackup();
  const directory = path.join(root, 'backups');
  await mkdir(directory, { recursive: true });
  const target = path.join(directory, 'portfolio-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
  await writeFile(target, JSON.stringify(backup), { mode: 0o600, flag: 'wx' });
  console.log('Private backup saved to ' + target);
  console.log('Keep an encrypted copy somewhere separate from your host.');
} finally { await store.close(); }

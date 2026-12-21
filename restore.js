import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './storage.js';

const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const [source, confirm] = process.argv.slice(2);
if (!source || confirm !== '--confirm' || !process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL for an empty database, then run npm run restore -- <backup-file> --confirm.');
  process.exit(1);
}
const backup = JSON.parse(await readFile(path.resolve(source), 'utf8'));
const store = await openStore({ dataDir: path.join(root, 'data'), migrate: false });
try {
  await store.restoreBackup(backup);
  console.log('Backup restored to the empty database.');
} finally { await store.close(); }

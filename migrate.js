import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './storage.js';

const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL privately before importing local data.');
  process.exit(1);
}
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const store = await openStore({ dataDir });
try { console.log('Local records imported where missing. Existing database records were preserved.'); }
finally { await store.close(); }

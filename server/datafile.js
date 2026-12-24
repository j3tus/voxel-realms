import fs from 'node:fs';

/** A saved JSON file, or null if it does not exist. A file that exists but cannot be read or parsed stops the server: carrying on with defaults would overwrite the only copy. */
export function readDataFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`Cannot read ${file} (${e.message}). Nothing was overwritten: fix or restore that file, or move it away to start it fresh.`, { cause: e }); }
}

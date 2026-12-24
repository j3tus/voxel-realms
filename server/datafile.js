import fs from 'node:fs';

/** A saved JSON file, or null if it does not exist. A file that exists but cannot be read or parsed stops the server: carrying on with defaults would overwrite the only copy. */
export function readDataFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`Cannot read ${file} (${e.message}). Nothing was overwritten: fix or restore that file, or move it away to start it fresh.`, { cause: e }); }
}

/** Write through a temporary file and flush it to disk before the rename, so a power cut leaves the old file or the new one, never half. */
export function atomicWrite(file, text, mode) {
  const tmp = file + '.' + process.pid + '.tmp', fd = fs.openSync(tmp, 'w', mode);
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

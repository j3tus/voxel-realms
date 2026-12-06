// Protects server data (worlds, config, accounts, backups) across versions, so trying a pre-release can never cost anyone their progress.
//
//   data-version.json   { format, version, channel, at } written next to the data on every start.
//   one shared data set Stable and pre-release builds read and write the SAME data, so progress follows the player between them. Content a build
//                       does not know (a pre-release's new blocks) is preserved untouched and shown as a placeholder, never dropped.
//   upgrade / change    when the RELEASE NUMBER differs from the one that last wrote the data (1.1.1 <-> 1.2.0, in either direction) or the data format
//                       changed, a full copy is made first (data/backups/version-change/<old>-to-<new>-<time>/, newest 5 kept). Moving between a
//                       pre-release and its release (1.2.0-beta.2 <-> 1.2.0) does not copy anything.
//   newer data          if the data was written with a NEWER data format than this build understands (e.g. you ran a pre-release, then
//                       started an older build) the server refuses to start rather than risk corrupting it. Set VR_ALLOW_DOWNGRADE=1
//                       to override, after restoring from the automatic backup if needed.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_FORMAT, channelOf, compareVersions, parseVersion } from '../shared/version.js';
const release = v => { const p = parseVersion(v); return p ? `${p.major}.${p.minor}.${p.patch}` : String(v); };

const KEEP = 5;
/** real data = a config file, or files inside the worlds / accounts (empty folders created at startup do not count) */
const existing = dir => { try { if (fs.existsSync(path.join(dir, 'config.json')) || fs.existsSync(path.join(dir, 'accounts.json'))) return true; const w = path.join(dir, 'worlds'); return fs.existsSync(w) && fs.readdirSync(w).length > 0; } catch { return false; } };

/** @returns {{ action: 'fresh'|'same'|'changed', from?: string, backup?: string }} (throws a clear Error when the data is newer than this build) */
export function guardData(dataDir, version, env = process.env, log = () => {}) {
  const file = path.join(dataDir, 'data-version.json'); let rec = null;
  try { rec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  const hasData = existing(dataDir);
  const write = () => { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ format: DATA_FORMAT, version, channel: channelOf(version), at: new Date().toISOString() }, null, 2)); fs.renameSync(tmp, file); };
  if (!rec) { if (!hasData) { fs.mkdirSync(dataDir, { recursive: true }); write(); return { action: 'fresh' }; } rec = { format: 1, version: 'unknown (before versioning)' }; } // data from a build that predates this file
  if (rec.format > DATA_FORMAT && env.VR_ALLOW_DOWNGRADE !== '1') {
    throw new Error(`The data in ${dataDir} was written by v${rec.version} using data format ${rec.format}, but this build (v${version}) only understands format ${DATA_FORMAT}. Starting would risk corrupting it. Run the newer version again, restore a backup from ${path.join(dataDir, 'backups')}, or set VR_ALLOW_DOWNGRADE=1 to start anyway.`);
  }
  if (rec.version === version && rec.format === DATA_FORMAT) { return { action: 'same' }; }
  // the version changed: snapshot everything first
  let backup;
  if (hasData && (rec.format !== DATA_FORMAT || release(rec.version) !== release(version))) {
    const root = path.join(dataDir, 'backups', 'version-change'); fs.mkdirSync(root, { recursive: true });
    backup = path.join(root, `${String(rec.version).replace(/[^\w.-]/g, '_')}-to-${version}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    fs.mkdirSync(backup, { recursive: true }); for (const n of fs.readdirSync(dataDir)) if (n !== 'backups') fs.cpSync(path.join(dataDir, n), path.join(backup, n), { recursive: true }); // entry by entry: a folder cannot be copied into its own subfolder
    const old = fs.readdirSync(root).map(n => [n, fs.statSync(path.join(root, n)).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(KEEP);
    for (const [n] of old) fs.rmSync(path.join(root, n), { recursive: true, force: true });
    log(`data was last written by v${rec.version}; this is v${version} (${compareVersions(version, String(rec.version)) < 0 ? 'downgrade' : 'upgrade'}). A full backup was saved to ${backup}`);
  }
  write(); return { action: 'changed', from: String(rec.version), backup };
}

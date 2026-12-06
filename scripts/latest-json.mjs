// Builds latest.json for the in-app updater from the .sig files downloaded next to this script's cwd.
import fs from 'node:fs';
const { GITHUB_REPOSITORY: repo, TAG: tag, NOTES: notes } = process.env;
const base = `https://github.com/${repo}/releases/download/${tag}/`;
const p = (sig, file) => ({ signature: fs.readFileSync(sig, 'utf8').trim(), url: base + file });
const mac = p('voxel-realms-macos.app.tar.gz.sig', 'voxel-realms-macos.app.tar.gz');
const m = { version: tag.replace(/^v/, ''), notes: notes || '', pub_date: new Date().toISOString(), platforms: {
  'windows-x86_64': p('voxel-realms-windows-x64-setup.exe.sig', 'voxel-realms-windows-x64-setup.exe'),
  'linux-x86_64': p('voxel-realms-linux-x64.AppImage.sig', 'voxel-realms-linux-x64.AppImage'),
  'darwin-x86_64': mac, 'darwin-aarch64': mac } };
fs.writeFileSync('latest.json', JSON.stringify(m, null, 2));

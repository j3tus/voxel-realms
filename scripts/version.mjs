// Single place to read, check or change the app version. Usage:
//   node scripts/version.mjs check            every file agrees with package.json (CI runs this)
//   node scripts/version.mjs set 1.2.0-beta.1 write the version everywhere
//   node scripts/version.mjs check v1.2.0     also verify a release tag matches
import fs from 'node:fs';
const RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;
const read = f => fs.readFileSync(f, 'utf8');
const json = (f, v) => { const o = JSON.parse(read(f)); if (v) { o.version = v; if (o.packages?.['']) o.packages[''].version = v; fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n'); } return o.version; };
const targets = [
  ['package.json', v => json('package.json', v)],
  ['apps/desktop/package.json', v => json('apps/desktop/package.json', v)],
  ['apps/mobile/package.json', v => json('apps/mobile/package.json', v)],
  ['apps/desktop/src-tauri/tauri.conf.json', v => json('apps/desktop/src-tauri/tauri.conf.json', v)],
  ['apps/desktop/src-tauri/Cargo.toml', v => { const f = 'apps/desktop/src-tauri/Cargo.toml', t = read(f), m = /^version = "([^"]+)"/m.exec(t); if (v) fs.writeFileSync(f, t.replace(/^version = "[^"]+"/m, `version = "${v}"`)); return m?.[1]; }],
];
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'set') {
  if (!RE.test(arg || '')) { console.error('usage: set <x.y.z[-pre.n]>'); process.exit(2); }
  for (const [f, fn] of targets) { fn(arg); console.log('set', f); }
  console.log('Note: run `npm install --package-lock-only` to refresh package-lock.json');
} else if (cmd === 'check') {
  const want = json('package.json'); let bad = 0;
  if (!RE.test(want)) { console.error('package.json version is not valid semver:', want); bad++; }
  for (const [f, fn] of targets) { const got = fn(); if (got !== want) { console.error(`${f}: ${got} (expected ${want})`); bad++; } }
  if (arg && arg.replace(/^v/, '') !== want) { console.error(`tag ${arg} does not match package.json ${want}`); bad++; }
  if (bad) process.exit(1); console.log('versions consistent:', want);
} else { console.error('usage: version.mjs check|set'); process.exit(2); }

// The version to release next: package.json if someone raised it above the newest stable tag, otherwise that tag plus one patch.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const parse = v => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const tags = execFileSync('git', ['tag', '-l', 'v*'], { encoding: 'utf8' }).split('\n').map(parse).filter(Boolean).sort(cmp);
const last = tags.at(-1) || [0, 0, 0];
const pkg = parse(JSON.parse(fs.readFileSync('package.json', 'utf8')).version) || [0, 0, 0];
console.log((cmp(pkg, last) > 0 ? pkg : [last[0], last[1], last[2] + 1]).join('.'));

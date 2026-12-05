// Creates a short-lived (13 day) ECDSA certificate for WebTransport on a LAN / dev server (needs the openssl command).
// Browsers accept it because the server advertises its hash (serverCertificateHashes); it must be renewed before it expires: run this again and restart.
// For a public server use a real certificate instead (Let's Encrypt) and set VR_WT_CERT / VR_WT_KEY.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
const dir = path.resolve(process.env.DATA_DIR || 'data'); fs.mkdirSync(dir, { recursive: true });
const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4').map(i => 'IP:' + i.address);
const san = ['DNS:localhost', 'IP:127.0.0.1', ...ips, ...(process.argv.slice(2).map(h => (/^[\\d.]+$/.test(h) ? 'IP:' : 'DNS:') + h))].join(',');
const cert = path.join(dir, 'wt-cert.pem'), key = path.join(dir, 'wt-key.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert, '-days', '13', '-subj', '/CN=voxel-realms', '-addext', 'subjectAltName=' + san], { stdio: 'inherit' });
console.log('wrote', cert, 'and', key, '\nnow start the server with VR_WT_PORT=4433 (and open udp/4433)');

// Version, compatibility and data-format rules, shared by the server, the client and the release scripts.
//
//   app version     semver from package.json (the single source of truth). "1.2.0" = stable, "1.2.0-beta.1" = pre-release.
//   PROTOCOL        wire protocol of the game socket (shared/binproto.js + the message set). Bumped ONLY for breaking wire changes, so a
//                   pre-release and the stable build interoperate for as long as they share it. A client and server with different
//                   protocols refuse each other with a clear message instead of misbehaving.
//   DATA_FORMAT     on-disk format of server data (worlds, config, accounts). Older servers refuse to open newer data (see server/dataguard.js).
//   SAVE_FORMAT     format of a singleplayer save in the browser. Older clients never overwrite a newer save.
export const PROTOCOL = 2; // the wire protocol shipped in 1.1.x (hello.v = 2); only bump it for a breaking wire change
export const DATA_FORMAT = 1;
export const SAVE_FORMAT = 1;

const RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
export function parseVersion(v) { const m = RE.exec(String(v || '').trim().replace(/^v/, '')); if (!m) return null; return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || '', text: m[0] }; }
export const isPrerelease = v => !!parseVersion(v)?.pre;
export const channelOf = v => (isPrerelease(v) ? 'beta' : 'stable');
/** -1 / 0 / 1 by semver precedence (a pre-release sorts before its release) */
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b); if (!x || !y) return 0;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (x.pre === y.pre) return 0; if (!x.pre) return 1; if (!y.pre) return -1;
  const p = x.pre.split('.'), q = y.pre.split('.');
  for (let i = 0; i < Math.max(p.length, q.length); i++) { if (p[i] === undefined) return -1; if (q[i] === undefined) return 1; const n = /^\d+$/.test(p[i]) && /^\d+$/.test(q[i]); const c = n ? Math.sign(+p[i] - +q[i]) : p[i] < q[i] ? -1 : p[i] > q[i] ? 1 : 0; if (c) return c; }
  return 0;
}
/** can a client speaking `clientProto` play on a server speaking `serverProto`? Returns { ok, reason } where reason says which side must update. */
export function checkProtocol(clientProto, serverProto, clientVer = '', serverVer = '') {
  if (!clientProto || clientProto === serverProto) return { ok: true };
  const clientOlder = clientProto < serverProto;
  return { ok: false, clientOlder, reason: clientOlder
    ? `This server (v${serverVer || '?'}) needs a newer game: your game${clientVer ? ' (v' + clientVer + ')' : ''} is too old for it. Update to the latest version to play here.`
    : `This server${serverVer ? ' (v' + serverVer + ')' : ''} is running an older version than your game${clientVer ? ' (v' + clientVer + ')' : ''}. Ask the server owner to update, or play on a server with a matching version.` };
}

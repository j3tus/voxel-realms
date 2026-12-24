# Voxel Realms

**A multiplayer voxel game for the browser, desktop and Android, with a self-hosted server you can run in one command.**

Build and survive in an infinite procedurally generated world, trade with villagers, or drop into fast, proper FPS matches on floating sky-island arenas: team deathmatch, capture the flag, search and destroy, battle royale, zombies and more, with bots to fill the lobby.

```
client  (Vite + three.js)              server (Fastify + ws)               shared/ (runs in both)
  src/main.js    game, UI, net           server/index.js  HTTP + WS + admin    blocks.js    block registry
  src/arena.js   FPS HUD, guns, FX       server/world.js  GameWorld            worldgen.js  deterministic terrain
  src/audio.js   procedural audio        server/modes*.js game modes           mesher.js    AO / skylight / block light
  src/chunkWorker.js  gen + mesh         server/bots.js   AI + pathfinding     weapons.js   guns, hit zones, damage
  admin-ui/      admin panel (Nuxt)      server/auth.js, botguard.js           mobs.js      NPC simulation
  apps/          desktop + Android       server/store.js  persistence          pow.js       proof-of-work handshake
```

> **Educational project.** A Minecraft-like block game built for learning. **Not affiliated with or endorsed by Mojang or Microsoft**, and it contains none of their code or assets. Free for non-commercial use. See [Disclaimer](DISCLAIMER.md).

**Get started:** [Download the app](https://github.com/j3tus/voxel-realms/releases/latest) · [Host your own server](docs/HOSTING.md) · [Get help](SUPPORT.md)

There is no official public server: play singleplayer in the apps, or host one for you and your friends.

- [Features](#features) · [Quick start](#quick-start) · [Playing](#playing) · [Hosting a server](#hosting-a-server) · [Security](#accounts-passwords-and-bot-protection)
- [Desktop and Android apps](#desktop-and-android-apps) · [Admin panel](#admin-panel) · [Development](#development) · [Testing and load testing](#testing-and-load-testing) · [Releasing](#releasing) · [Architecture](#architecture)

---

## Features

| | |
|---|---|
| **Sandbox** | Infinite terrain, caves, ores, oceans, weather and storms, day/night, glowstone lighting, creative and survival modes, crafting, flowing water with a **Water Pump** block that floods whole basins, a villager economy with live supply-and-demand prices and bounties. |
| **FPS arenas** | 13 game modes on **floating sky islands** (see [Game modes](#game-modes)). Authoritative server combat: 100 HP, head / chest / arm / leg hit zones, range falloff, recoil and spread, aim down sights, per-weapon models and sounds, blood, bullet impacts and holes, kill-cams and corpses. |
| **Bots** | Server-side AI players that fill empty games, plan routes around cover with A* pathfinding, hunt enemies, and play every objective mode. Three skill levels. |
| **Multiplayer** | Authoritative server (20 Hz tick, interest-managed binary state frames), up to **500 players per world** (configurable), friends parties, lobby portals, in-game chat and operator commands. |
| **Security** | Per-server player **accounts**, optional join password, **bot protection** (proof-of-work handshake + behaviour checks) with a private developer bypass, rate limits, strict CSP, validated protocol. |
| **Hosting** | Docker one-liner (`./vr setup`), or plain Node. Worlds autosave, back up automatically, and survive restarts. Admin panel with live charts, live map, moderation and economy tools. |
| **Everywhere** | Any modern browser, a native desktop app (Windows, macOS, Linux) that **auto-updates**, and an Android app. |
| **No assets** | All textures, music, ambience and sound effects are synthesised at runtime. |

## Quick start

### Play right now (no install)
Open a server's address in a browser. To try it locally, see below.

### Run a server with Docker (recommended)
```bash
git clone https://github.com/j3tus/voxel-realms.git && cd voxel-realms
./vr setup          # 7 short questions: port, data folder, admin password, admin access, public access, limits
```
`./vr setup` prints the play URL, the admin URL and a generated admin password (shown once; kept in `.env`, mode 600).
Unattended: `./vr setup --yes --game-port 8080 --data /srv/vr --password generate --admin local --public none`.

| Command | Does |
|---|---|
| `./vr status` | container health, version, worlds, players, capacity |
| `./vr up` / `down` / `restart` | start / stop / restart |
| `./vr logs [-f]` | server logs |
| `./vr update` | `git pull` (if a checkout), rebuild, restart |
| `./vr backup` | tarball of the data folder into `./backups/` |
| `./vr password [new]` | change (or generate) the admin password |
| `./vr admin` / `./vr url` | admin and play / public URLs |
| `./vr loadtest on\|off` | relax per-IP limits while load-testing |
| `./vr uninstall` | remove the container and image (data is kept) |

### Run without Docker (Node 20+)
```bash
npm install
npm run build && npm start          # built client + server on http://localhost:8080
npm run dev                          # client with hot reload on :5173 (proxies /api and /ws to :8080)
```
On first start the server prints a generated admin password once. Set your own with `ADMIN_PASSWORD=...`.

## Playing

### Controls (all rebindable in Settings, press `H` in game for the cheat-sheet)
| | |
|---|---|
| Move / jump / sprint | `W A S D` / `Space` / `Shift` |
| Look | mouse (pointer lock). In browsers that cannot lock the pointer, hold the cursor off-centre to turn |
| Break / place block | left / right click |
| **Shoot / aim down sights** | left click (hold for full-auto) / **hold right click** |
| Reload / weapons | `R` / `1`-`4` |
| Inventory (`E`) | hover a block and press `1`-`9` to assign it, Shift-click for the first free slot, right-click for the next slot, drag hotbar slots to swap, right-click a slot to clear it |
| Chat / map / help | `T` / `M` / `H` |
| Fullscreen / switch server (desktop app) | `F11` / `Ctrl+Shift+S` |

### Game modes
Games run as **rooms**: each is its own world, a floating island in an empty sky. Fall off and you are put straight back in the arena. Blocks cannot be broken unless the mode is about building.

| Mode | What it is |
|---|---|
| Gun Arena | free-for-all, first to 15 kills |
| Team Deathmatch | RED vs BLUE, first team to 30 |
| Gun Game | pistol, shotgun, rifle, sniper ladder; a sniper kill wins |
| Capture the Flag | steal the enemy flag, bring it home |
| Search & Destroy | attackers plant the bomb, defenders defuse it; no respawns in a round |
| Bed Wars | protect your bed, destroy theirs; building is allowed |
| Hide & Seek | the seeker is held back, hiders are unarmed, one tag eliminates |
| Zombies | co-op waves |
| Boss Raid | co-op boss fight with phases |
| Tower Defence | build turrets, protect the core; building is allowed |
| Battle Royale | shrinking zone on open terrain |
| Parkour, Spleef | movement and last-one-standing, no guns |

Open **Multiplayer**, join a server, and use the lobby portals, or type `/create tdm 6 normal` (mode, bots, skill) to make a private game.
Operators get `/time`, `/weather`, `/tp`, `/spawn`, `/heal` and more (`/help`).

### Water and the Water Pump
Water flows, fills and drains like the real thing, and the surface is one continuous sheet that slopes between flow levels. The **Water Pump** (Machines tab in creative; in survival craft it from 4 iron ore + 2 glass) fills a whole area for you: place it and every second or so it turns up to 48 reachable air cells into water sources, **lowest first**, so a basin fills from the bottom up. It only fills at or below its own height (within 16 blocks sideways and 14 down), only through connected air and water (walls and floors hold it in), and stops the moment you break it. Up to 8 pumps run per world, and it works in multiplayer and singleplayer, and keeps working after a save and reload.

### Combat
Health is **100**. Where you hit matters, and damage falls off with range.

| Weapon | Damage | Head | Rate | Mag | Reload | Notes |
|---|---|---|---|---|---|---|
| Pistol | 26 | x2.2 | semi, 0.2 s | 12 | 1.4 s | accurate, light recoil |
| Rifle | 19 | x2.3 | auto, ~10/s | 30 | 2.2 s | spread blooms while spraying; short bursts win |
| Shotgun | 13 x 8 pellets | x1.4 | pump, 0.9 s | 6 | 3.0 s | kills point-blank, useless past ~20 blocks |
| Sniper | 100 | x2.0 | bolt, 1.3 s | 5 | 3.2 s | one-shot to the body, near-perfect when scoped |

Arms hit for 85%, legs for 70%. Moving, sprinting or jumping widens your spread; aiming down sights tightens it a lot. Hit markers show damage numbers, a red arc shows where you were shot from, and when you die the kill-cam swings to your killer. Blood effects can be switched off in Settings.

## Hosting a server

### Configuration
Environment variables (a `.env` file works with Docker):

| Variable | Default | Meaning |
|---|---|---|
| `PORT`, `HOST` | `8080`, `0.0.0.0` | listen address |
| `DATA_DIR` | `./data` | worlds, config, accounts and backups live here (the only state) |
| `ADMIN_PASSWORD` | generated | admin sign-in; 12+ characters recommended (`VR_ENFORCE_STRONG_ADMIN=1` refuses weak ones) |
| `ADMIN_PORT`, `ADMIN_HOST` | off, `127.0.0.1` | serve the admin only on its own loopback port |
| `MAX_WORLD_PLAYERS` | `500` | players allowed in one world |
| `TRUST_PROXY` (`VR_TRUST_PROXY` in Docker's `.env`) | loopback only | comma-separated addresses/CIDRs of your reverse proxy or tunnel, so per-player IP limits and bans see the real address. `./vr setup` sets it for Funnel and Cloudflare |
| `MAX_PER_IP`, `WS_RATE` | `4`, `30`/min | connections per IP and websocket connects per minute |
| `AUTH_REGISTRATION` | on | set `0` to close sign-ups ([accounts](#accounts-passwords-and-bot-protection)) |
| `VR_BOT_PROTECTION`, `VR_BOT_BYPASS_SECRET` | `enforce`, random | [bot protection](#accounts-passwords-and-bot-protection) |
| `VR_CHUNK_WORKERS`, `VR_WASM` | `1`, on | terrain generation threads; `VR_WASM=0` forces the JS generator |
| `VR_WT_PORT`, `VR_WT_CERT`, `VR_WT_KEY`, `VR_WT_HOST` | off | optional [WebTransport](#webtransport-optional-http3) listener (UDP port, certificate and key files, bind address) |
| `LOG_LEVEL` | `info` | |

Data is saved every 30 s, backed up every 30 min (last 10 kept) and saved on shutdown. Many worlds run in one process; create, back up, restore and delete them live from the admin panel.

### Letting friends in
Tailscale Funnel, a Cloudflare quick tunnel (chosen in `./vr setup`), or forward the game port yourself. **Never expose the admin panel publicly**: it listens on its own loopback port (`127.0.0.1:8185` by default). Reach it privately with Tailscale or an SSH tunnel. Put the game behind TLS when exposing it (the tunnels do this).

## Accounts, passwords and bot protection

Every multiplayer player signs in with an account; there are no guests. A join password and bot protection are optional extra layers.

| Layer | Setting | What it does |
|---|---|---|
| **Join password** | `config.password` (admin panel) | One shared password to enter the server. |
| **Accounts** (always on) | `AUTH_REGISTRATION=0` closes sign-ups; or `PATCH /api/admin/auth {registration}` | Players register or log in on your server (or through your identity provider); wallet, ops and bans are bound to the account. Passwords are scrypt-hashed, sessions are random tokens stored only as hashes, logins are throttled. |
| **Bot protection** | `VR_BOT_PROTECTION=off\|log\|enforce`; or `PATCH /api/admin/botguard {mode, bits}` | Every connection gets a proof-of-work challenge (about 0.1 s in a browser; the game answers it automatically) and behaviour checks run after joining (chat spam, long movement without ever turning the camera, message floods). Scripted clients that skip the handshake are refused. `log` only records failures. |

**Writing your own bot or tool?** The game socket is binary-only; `test/wsbin.cjs` is a drop-in `WebSocket` that lets a script keep writing plain objects while sending real binary frames (see `test/live-bots.mjs`). **Developer bypass.** Your own bots and load-test tools can skip bot protection by proving they know the server's private bypass secret: send `hello.bypass = HMAC-SHA256(secret, "vr-bypass:" + challenge.nonce)` (hex), where `challenge` is the `{t:'challenge'}` message the server sends first. The secret is random per server, printed once on first start, stored in `data/config.json` (mode 600) or set with `VR_BOT_BYPASS_SECRET`, and readable by the admin at `GET /api/admin/botguard/secret`; rotate it with `POST /api/admin/botguard/rotate`. It is deliberately **not** in the source code (a backdoor in a public repository is public), and because it is an HMAC of the challenge nonce the secret never crosses the wire and a captured hello cannot be replayed.

Other protections: strict CSP and security headers, zod validation of every message, 64 KB frame cap, flood guard, per-IP connection cap, hello timeout, heartbeat, teleport guard, block-reach checks, edit-rate limit, name and chat sanitising, ban list (IP / name / device id), constant-time admin token compare with lockout, world ids whitelisted and file writes confined to `DATA_DIR`. Known limit: movement is sanity-checked, not simulated, server-side.

## WebTransport (optional, HTTP/3)

WebSocket (TCP) is the default and works everywhere. On a server you control directly (a VPS with a domain, or a LAN box) you can also enable **WebTransport**: the same binary protocol over QUIC, where the reliable messages ride one stream and the latency-sensitive traffic (your position updates upstream, entity-state frames downstream) goes as **datagrams**. A lost datagram is just replaced by the next one, so a lossy connection never stalls the game behind a retransmit (the head-of-line blocking TCP suffers). Browsers use it automatically when the server advertises it and fall back to WebSocket if it cannot connect.

```bash
npm install                      # the native server packages are optional dependencies
npm run wt:cert                  # LAN / dev: a 13-day ECDSA certificate in data/ (needs openssl); the browser pins its hash
VR_WT_PORT=4433 npm start        # and open udp/4433 in your firewall (Docker: add "4433:4433/udp" to the ports)
```
For a public server use a real certificate instead (e.g. Let's Encrypt): `VR_WT_CERT=/path/fullchain.pem VR_WT_KEY=/path/privkey.pem`. Requirements: UDP must reach the server (Cloudflare quick tunnels and Tailscale Funnel only carry TCP, so they stay on WebSocket), and the page must be served over HTTPS (or localhost). Check `/api/info`: it contains a `wt` entry when the listener is up, the admin Players list shows each player's transport, and the in-game debug overlay (`F3`) shows `WebTransport` or `WebSocket`.

**Docker:** the default Alpine image is WebSocket-only (the native QUIC library ships for glibc). For WebTransport use the Debian-based override: `node scripts/wt-cert.mjs <host>` then `docker compose -f docker-compose.yml -f docker-compose.wt.yml up -d --build`, and open `udp/4433`.

## Desktop and Android apps

`apps/desktop` (Tauri 2, about 5-10 MB) and `apps/mobile` (Capacitor, Android) are thin shells: they open a **server picker**, then load that server's own web client, so the game is always current without an app update.

- **Desktop**: no menu bar; `F11` fullscreen, `Ctrl+Shift+S` back to the server picker. The app checks for a new version on launch, asks once, then downloads, verifies the signature, installs and restarts. The picker also has **Check for updates** and **Version history** (release notes from GitHub).
- **Build**: `cd apps/desktop && npm install && npx tauri build` (Linux needs `libwebkit2gtk-4.1-dev libgtk-3-dev`). Android: `cd apps/mobile && npm i && npx cap sync android && cd android && ./gradlew assembleDebug`. CI builds everything: Actions, *apps*, Run workflow.
- **Default server**: edit `apps/launcher/config.json` to ship your own.
- More in [apps/README.md](apps/README.md).

## Admin panel

`/admin/` (a Nuxt app in `admin-ui/`, built into `server/admin-ui/`). Sign in with the admin password.

**Overview** (live games, TPS, tick, CPU, memory and network charts, capacity meter, save / backup / announce / maintenance), **Games** (every world and room, live state, new world / room, rename, backups, delete), **Players** (ping, session, coins, inventory; message, op, mute, teleport, coins, kick, ban), **Bots** (enable, skill, density, per-game targets, summon / remove), **Live map** (block-accurate terrain with players and creatures), **Economy**, **Console**, **Chat**, **Security** (maintenance, allowlist, bans, mutes, audit log), **Backups**, **Settings**.

Accounts and bot protection are managed through the admin REST API (`/api/admin/auth`, `/api/admin/accounts`, `/api/admin/botguard`). Rebuild the panel with `cd admin-ui && npm install && npm run build && npm run deploy`. Set `ADMIN_PORT=8185` to serve it only on loopback and reach it over a tailnet with `tailscale serve`.

## Development

```bash
npm install
npm run dev          # client with hot reload on :5173
npm start            # server on :8080 (serves dist/ if built)
npm test             # 170+ unit and end-to-end tests
npm run build        # production client into dist/
npm run build:wasm   # rebuild the Rust terrain generator (needs the wasm32 target)
```
Terrain generation exists twice: Rust/WebAssembly (about 6x faster) and a JavaScript reference. A test proves they are identical block for block, and the JS is the automatic fallback. Sky (void) worlds use the JS generator.

## Testing and load testing

```bash
npm test                                                   # vitest: shared code, protocol, combat, modes, bots, accounts, bot guard, real-server e2e
npm run build && test/e2e/run.sh                           # browser tests (slow without a GPU); name some to run just those, e.g. run.sh smoke
npm run bench                                              # micro-benchmarks: terrain gen, meshing, NPC tick
npm run stress -- --bots 160 --seconds 40                  # pass/fail: isolated server + bots (150k-edit world, journal replay, restart check)
npm run stress -- --url https://my.server --password <admin pw> --bots 40 --worlds 8 --maxp 64   # against a RUNNING server
node test/live-bots.mjs --url http://127.0.0.1:8080 --password <admin> --bypass <secret> --worlds 2 --maxp 400
```
`live-bots.mjs` keeps bots **connected** and ramps them up until Ctrl+C. Join the server in the game and pick a "Live bots" world to watch them walk, build and chat. Without `--bypass` they are refused by bot protection, which is a handy way to see it work.

Reference numbers (one desktop PC): 900 bots across 24 worlds joined with no drops at a 0.24 ms server tick; **400 players in a single world** used about 9 ms of the 50 ms tick budget. Playwright end-to-end suites live in `test/e2e` and `test/soak`.

## Versioning and releases

`package.json` is the single source of truth; `node scripts/version.mjs set X.Y.Z[-beta.N]` updates every file (desktop, mobile, Tauri, Cargo) and `node scripts/version.mjs check` (run by CI on every PR) fails if any disagree. The release workflow also refuses a tag that does not match `package.json`.

| Channel | Tag | Who gets it |
|---|---|---|
| Stable | `v1.2.0` | GitHub "latest", the in-app auto-updater, Docker `:latest` |
| Beta | `v1.3.0-beta.1` | Marked pre-release, never "latest", no auto-update; Docker `:beta`. Download it from the Releases page. |
| Edge | tip of `main` | Docker `:edge` |

**Same data on every channel.** Stable and beta read and write the same worlds and accounts, so nobody loses progress by trying a beta. When the release number changes (1.2.0 to 1.3.0, either direction) the server first copies all data to `backups/version-change/` (last 5 kept). If a beta moved the data format forward, an older server refuses to start rather than corrupt it (override: `VR_ALLOW_DOWNGRADE=1`). Blocks a build does not know are kept and shown as placeholders.

**Compatibility.** Client and server must speak the same protocol number. The launcher shows a Compatible / needs-updating badge per server and disables Play when they differ; a server also refuses a mismatched client with a message saying which side to update.

**Releases are automatic.** Every push to `main` that changes more than documentation is tested and published as the next patch version, and desktop apps offer it as an update. For a minor or major version, run `node scripts/version.mjs set 1.3.0` in your pull request. Add `[skip release]` to the commit message to publish nothing.

**Cutting a beta by hand**
1. One-time: add the repo secret `TAURI_SIGNING_PRIVATE_KEY` (`npx tauri signer generate`; public key in `tauri.conf.json`). Keep a backup: lose it and installed apps can never auto-update.
2. `node scripts/version.mjs set 1.3.0-beta.1`, commit, merge, then `git tag v1.3.0-beta.1 && git push --tags`.
3. CI builds Windows / macOS / Linux installers (Windows beta: NSIS only) and the APK, signs them, attaches them with stable names, builds and pushes multi-arch Docker images, and (stable only) publishes `latest.json` for the updater.

## Architecture

- **Server**: one process, many `GameWorld`s, each with its own seed, type (`normal`, `flat`, `mountains`, `islands`, or `sky` for arenas), mode, economy and NPCs. Fixed 20 Hz tick with drift compensation. A **binary-only** WebSocket protocol (`/ws/:world`, see `shared/binproto.js`): fixed-layout frames for the hot messages (a position update is 22 bytes, a block edit 12) and a compact MessagePack encoding for everything else, about 55-65% smaller than the JSON it replaced. Players and NPCs are streamed at 10 Hz as **interest-managed** frames (players within 192 blocks, NPCs within 112). HTTP APIs (admin, `/api/info`, accounts) stay JSON. Block edits are batched per tick, stored once per chunk and persisted in an append-only journal (compacted on backup and shutdown). Clients generate terrain from the seed; the server only sends edits.
- **Client**: terrain generation and meshing run in a web worker; the mesher bakes ambient occlusion, skylight and block light per vertex, applied to PBR materials with a throttled shadow map, bloom and ACES tone mapping. An adaptive governor lowers resolution and effects when the GPU is slow (it ignores throttled background frames and recognises 30 fps display caps). Saves use IndexedDB.
- **Audio**: fully procedural, with layered ambience (wind, rain, water, caves, birds, owls, frogs), generative music and per-material sound effects, mixed through buses with adaptive reverb.
- **Combat**: the client sends intent only; the server resolves ray casts against hit zones, applies spread, bloom, falloff and ammo, and sends back hit markers, blood positions and kill info. Bots use the same code path as players.

Roadmap and history: see the in-game **What's new** and the [GitHub releases](https://github.com/j3tus/voxel-realms/releases).

## Legal
[Licence](LICENSE) (PolyForm Noncommercial 1.0.0) · [Disclaimer](DISCLAIMER.md) · [Terms](TERMS.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Contributing](CONTRIBUTING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

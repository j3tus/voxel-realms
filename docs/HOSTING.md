# Hosting a server

Voxel Realms is yours to host. Nobody else runs a server for you.

**Just want to play alone?** Install a [desktop or Android app](https://github.com/j3tus/voxel-realms/releases/latest) and choose **Singleplayer**. No server or account is needed (Android: v1.2.1 or newer).

## Choose a way to run it

### Easiest: one file (any system with Docker)
Download [docker-compose.image.yml](https://raw.githubusercontent.com/j3tus/voxel-realms/main/docker-compose.image.yml), then in that folder:

```bash
docker compose -f docker-compose.image.yml up -d
docker compose -f docker-compose.image.yml logs
```
The logs show your admin password on first start. Play at `http://localhost:8080`, administer at `http://localhost:8185/admin/`. No git, no building, no settings.

### A. Ready-made image (Windows, macOS, Linux, Raspberry Pi)
Needs [Docker](https://docs.docker.com/get-docker/). One command, on one line:

```bash
docker run -d --name voxel-realms --restart unless-stopped -p 8080:8080 -p 127.0.0.1:8185:8185 -e ADMIN_PORT=8185 -e ADMIN_HOST=0.0.0.0 -e ADMIN_PASSWORD=choose-a-long-password -v voxel-realms-data:/data ghcr.io/j3tus/voxel-realms:latest
```

- Play: `http://localhost:8080`
- Admin panel: `http://localhost:8185/admin/` (reachable from that computer only)

Update (your worlds stay in the `voxel-realms-data` volume):
```bash
docker pull ghcr.io/j3tus/voxel-realms:latest && docker rm -f voxel-realms
# then run the same "docker run" command again
```

### B. Guided setup (Linux, macOS, Raspberry Pi)
```bash
git clone https://github.com/j3tus/voxel-realms.git && cd voxel-realms
./vr setup
```
It asks seven short questions, then builds and starts the game. Later: `./vr status`, `logs`, `update`, `backup`, `password`, `down`.

### C. Without Docker (Node 22)
```bash
git clone https://github.com/j3tus/voxel-realms.git && cd voxel-realms
npm ci && npm run build
ADMIN_PASSWORD=choose-a-long-password npm start
```
Here the admin panel is at `/admin/` on the game port. Set `ADMIN_PORT=8185` to keep it on this computer only, which you should before going public.

## Letting people join
- **Same network:** they open `http://<your computer's IP>:8080`.
- **Over the internet:** use HTTPS through a tunnel (Cloudflare or Tailscale Funnel, both offered by `./vr setup`) or your own reverse proxy that supports WebSockets. Forwarding a router port also works, but sends passwords unencrypted.
- **In the apps:** Servers, **Add server**, type the address.

Never expose the admin port (8185) to the internet.

## Accounts
Every multiplayer player needs an account **on your server**. They create it in the game the first time they join. Accounts from one server do not work on another, unless you connect an identity provider (see the [README](../README.md#accounts-passwords-and-bot-protection)).

- Close sign-ups: set `AUTH_REGISTRATION=0`.
- Restrict who joins: join password or allowlist in the admin panel.
- Forgotten password or account removal (admin API, replace `NAME`):

```bash
curl -X POST http://127.0.0.1:8185/api/admin/accounts/NAME/password -H "Authorization: Bearer YOUR_ADMIN_PASSWORD" -H "Content-Type: application/json" -d '{"password":"a-new-password"}'
curl -X DELETE http://127.0.0.1:8185/api/admin/accounts/NAME -H "Authorization: Bearer YOUR_ADMIN_PASSWORD"
```

Signing in through your own identity provider with `AUTH_JWKS_URL` also needs `AUTH_ISSUER` or `AUTH_AUDIENCE`, otherwise hosted sign-in stays off (a key set alone would accept tokens meant for other apps). Supabase sets both for you.

## Backups
The server backs up worlds every 30 minutes inside its data folder. Also keep a copy elsewhere:

- `./vr backup` (guided setup)
- Image: `docker run --rm -v voxel-realms-data:/data -v "$PWD":/out alpine tar czf /out/voxel-realms-backup.tgz -C /data .`

Backups contain password hashes and secrets. Keep them private.

## Troubleshooting

| Problem | What to try |
|---|---|
| Page does not load | `docker ps` shows whether it is running; `docker logs voxel-realms` (or `./vr logs`) shows why not |
| "port is already allocated" | Change the first number, for example `-p 8090:8080` |
| Others cannot connect | Check the IP address and your firewall; from outside your network you need a tunnel or port forwarding |
| Page loads but cannot join | A reverse proxy must pass WebSockets on `/ws/` |
| "Sign in to play" | Create an account on that server; if sign-ups are closed, ask the owner |
| "too many connections" | More than 4 players behind one address: raise `MAX_PER_IP` |
| App says the server or app needs updating | Update whichever is older |
| Lost the admin password | `./vr password`, or start the image again with a new `ADMIN_PASSWORD` |
| Slow or laggy | Give it more memory and CPU, reduce bots in the admin panel |

Still stuck? See [SUPPORT.md](../SUPPORT.md). Your responsibilities as an owner are in [TERMS.md](../TERMS.md) and [PRIVACY.md](../PRIVACY.md).

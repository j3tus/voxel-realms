# Security

## Reporting a problem
Please **do not open a public issue** for a security problem. Use **Security → Report a vulnerability** on this repository (GitHub private reporting). Include the version, how to reproduce it and what an attacker could do.

This is a volunteer project: reports are handled on a best-effort basis, with no guaranteed response time.

## Supported versions
Only the latest release gets fixes.

## Keeping your server safe
- Never expose the admin port to the internet. It listens on `127.0.0.1` by default; reach it over SSH or Tailscale.
- Use a long admin password, and HTTPS (a tunnel or reverse proxy) for anything public.
- Keep bot protection on, and update with `./vr update`.
- Back up your data folder. It contains password hashes and server secrets: treat backups as private.

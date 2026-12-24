# Privacy notice

This describes what the software itself does. The authors run no game server and receive no data from your play.

## If you host a server, you are responsible for its data
You decide who plays, so data protection law (for example the UK GDPR or EU GDPR) may make you the data controller. Tell your players what you collect and adapt this notice.

| Data | Why | Where and how long |
|---|---|---|
| Username, salted scrypt password hash, account created / last seen | Sign-in | `accounts.json` in your data folder, until the account is removed |
| Session tokens (stored only as SHA-256 hashes) | Staying signed in | `accounts.json`, expire after 30 days |
| Player IP address | Rate limits, abuse protection, bans, admin panel | In memory and in server logs; **banned** IPs are saved in `config.json` until unbanned |
| Chat messages | Showing chat, moderation | In memory, and may appear in server logs |
| Admin actions, with the admin's IP | Audit trail | In memory only |
| World edits, inventories, coins | The game | World files in your data folder and its backups |

Passwords are never stored in plain text. To handle a deletion request, remove the account through the admin API and delete old backups that contain it. Logs are kept according to your own Docker or system settings.

## In your browser or app
- Settings, keybinds, nickname, a random player id, sign-in tokens and saved server addresses are kept in **local storage**. Singleplayer worlds are kept in the browser's **IndexedDB**. No advertising or tracking cookies, and no analytics.
- Clearing site or app data deletes all of it.

## Third parties the game may contact
- **Google Fonts** (web pages load fonts from Google, which sees your IP address).
- **GitHub** (the apps fetch release notes and updates).
- **An identity provider**, only if a server owner configures one (for example Supabase or Auth0). Its own privacy policy applies.
- **A tunnel provider**, only if the owner uses one (Cloudflare or Tailscale). Traffic passes through it.

## Children
The game has multiplayer chat. If children play, a parent, carer or teacher should run or approve the server, use the allowlist and a join password, and consider closing registration once everyone has an account.

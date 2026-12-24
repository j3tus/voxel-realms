# Voxel Realms apps

No server is preset: use **Singleplayer**, or **Add server** with the address of one you or a friend host.

Native shells around the game. Each app opens the bundled **server picker** (`launcher/`), then navigates its window to the chosen server, so the
game itself is always that server's own current web client (no app update needed when the game changes). Servers are remembered; the first run is
seeded from `launcher/config.json` (edit it to ship your own default server).

| App | Stack | Targets | Build |
|---|---|---|---|
| `desktop/` | Tauri 2 (Rust + the OS webview, ~5-10 MB) | Windows, macOS, Linux | `cd apps/desktop && npm i && npx tauri build` (Linux needs `libwebkit2gtk-4.1-dev libgtk-3-dev`) |
| `mobile/` | Capacitor 7 (Android project is committed) | Android, iOS | Android: `cd apps/mobile && npm i && npx cap sync android && cd android && ./gradlew assembleDebug` (needs JDK 21 + Android SDK). iOS: on a Mac, `npm run ios:add` then `npx cap open ios` |

Everything builds in CI: Actions -> *apps* -> Run workflow (installers for the three desktop systems + an Android APK as artifacts).
Desktop: no menu bar (macOS keeps the standard app menu); shortcuts Ctrl/Cmd+Shift+S = switch server, Ctrl/Cmd+R = reload, F11 = fullscreen. The app auto-updates (see "Auto-update" below). The mobile app is locked to landscape and the game's touch controls take over; the page gets `?app=1` so it can tell it is running inside an app.

Status: built by CI for every release. Not tested on every platform, and the desktop installers are not code signed, so systems may warn before the first run.

Android: release APKs are signed with the key in the `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` repository secrets, so a new version installs over the old one. Keep a copy of that key: without it, everyone has to uninstall before updating. Forks without the secrets get a debug-signed APK. Anyone with an APK from v1.2.3 or earlier (debug-signed) has to uninstall it once.
Not done yet: code signing / notarisation, store listings, app icons for Android/iOS (default Capacitor art; `desktop/icon.png` is the source icon).

## Releasing (GitHub)
1. Create the GitHub repo and push this project (`git init`, add the remote, push; the repo root is this folder).
2. Put the repo in `site/download.html`: `<meta name="vr-repo" content="YOUR_USER/YOUR_REPO">`, then redeploy the site (`./vr update`).
3. Publish: `git tag v1.0.0 && git push --tags`. The *apps* workflow builds everything and attaches fixed-name files to the release
   (`voxel-realms-windows-x64-setup.exe`, `-windows-x64.msi`, `-macos.dmg`, `-linux-x64.AppImage`, `-linux-x64.deb`, `-android.apk`),
   which is what `/site/download.html` links to via `releases/latest/download/`. Until the repo is set the page shows "not published yet".

## Auto-update and version history (desktop)
The desktop app checks GitHub Releases (`latest.json`) on every launch, asks once, then downloads, verifies the signature, installs and restarts. The server picker also has **Check for updates** and **Version history** (release notes from GitHub). The game itself never needs an app update; it is always the server's own web client.
One-time setup: the updater public key is in `tauri.conf.json`; the matching private key (generated with `npx tauri signer generate`) must be added to the repo as the secret `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, empty if none). Keep a backup: lose it and installed apps can never update again. Release with `git tag v1.0.1 && git push --tags`; CI stamps the tag version into the app, signs the installers and attaches `latest.json`.

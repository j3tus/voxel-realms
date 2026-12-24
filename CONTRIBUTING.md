# Contributing

Bug reports, fixes and ideas are welcome.

```bash
npm install
npm run dev     # client on :5173
npm start       # server on :8080
npm test        # must pass before a pull request
```

- Keep `shared/` free of browser and Node-only APIs.
- New client to server messages must be added to `server/protocol.js`.
- Only contribute work you wrote yourself or have the right to share. **Do not add assets from Minecraft or any other game.**
- By contributing you agree your contribution is provided under the project [licence](LICENSE).

## How changes get in

| Branch | What it is | Who can push |
|---|---|---|
| `main` | Released code. Every merge publishes a new release | Nobody directly: pull request, passing checks and maintainer review |
| `staging` | Where work is gathered before a release | The maintainer. Everyone else by pull request |

1. Open an issue first for anything large.
2. Fork (or branch, if you are a collaborator) from `staging` and open a pull request **into `staging`**.
3. Checks must pass and the maintainer reviews it.
4. The maintainer releases by opening a pull request from `staging` into `main`.

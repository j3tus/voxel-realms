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
1. Open an issue or discussion first for anything large.
2. Fork (or branch, if you are a collaborator) and open a pull request against `main`.
3. The tests must pass and the maintainer reviews it.
4. Merging publishes a new release automatically.

# Q-Less

[Play the hosted game](https://qless.j3d1.chatgpt.site/)

Roll 12 letter dice and arrange them into connected words of at least three letters. Play Solo, or choose Together to share your current board in an invite-only room. Switching to Solo keeps a local copy of the settled room board and leaves others’ game untouched. Opening someone else’s invite uses their board. The book button checks words on demand, even after a win. Each new valid layout celebrates once per roll.

## Run locally

Requires Node.js 24 or newer. No service credentials or external dependencies are needed for local play.

```sh
npm test
npm run dev
```

Open http://localhost:4173. The preview server saves games and rooms to `qless.local.sqlite` in the repo root. Set `QLESS_DB` to another filename or `:memory:` for a disposable database. Tests use isolated databases.

The example dictionary is intentionally tiny and is only for local development. To use a full dictionary, provide a licensed word list you are permitted to use, with one word per line:

```sh
QLESS_WORDLIST=/path/to/wordlist.txt npm run dev
```

The live site's bundled dictionary and deployment credentials/configuration are not included here. The public repository is a source snapshot, not the live deployment pipeline.

## Checking words

- Word Check flags every two-letter sequence with its direction, even when both letters belong to longer words on the other axis.

## Layout

- `dist/index.html`: responsive board, word-check UI, and multiplayer client.
- `dist/rules.mjs`: shared crossword validation.
- `dist/word-worker.mjs`: browser dictionary checks off the UI thread.
- `worker/api.mjs`: room state, player presence, versioned tile moves and the history API.
- `drizzle/`: migrations for rooms and saved solutions. Apply `0003_game_history.sql` before serving the updated Worker against an existing database.

`npm run build` bundles a Worker module at `dist/server/index.js`. A standalone hosted deployment needs the `DB` D1 binding and the provided migrations. A static file host alone cannot run shared rooms.

This is an independent browser implementation, not an official game site.

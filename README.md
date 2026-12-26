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

## Checking, saving and sharing

- Word Check flags every two-letter sequence with its direction, even when both letters belong to longer words on the other axis.
- After the dice settle, the browser preloads Wiktionary definitions for distinct accepted words from [Free Dictionary API](https://dictionaryapi.dev/), even before you open Word Check. Requests omit credentials and referrers and contain only the word. No key is required. Word Check and results share an in-memory cache. Offline, failed, or missing entries leave the local verdict unchanged. Definitions may be shortened, link to their sources and are licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Each new solution in Solo or Together opens a summary unless you are already playing again or using a dialog. The finish time is recorded immediately. After a short pause the board dims. The panel, timer color and Share button animate together, then confetti plays over the miniature board. Reduced motion skips both animations. **Keep Playing** returns to the board. **Share Image** previews that exact solution, even if another player has since moved a die.
- **Challenge** on a result or saved game lets you copy or share a private link with an opaque code. Anyone with the link can play the same roll on a separate board. The server stores the creator’s solution, display name and time if shown. Opening the link reveals only the host’s name and optional time. Starting reveals the letters and starts a server timer. The first accepted solve unlocks comparisons of names, boards, words and times. Further solves leave that first board in place. On a later layout, **Compare** labels it **Your Submitted Board**. For friendly play, the browser saves the winning move’s time with its board so retrying a submission does not add time. The server bounds that timestamp to the attempt window. Reopen the link in the same browser to compare again. **Exit Challenge** restores Solo.
- **Game History → Challenges** keeps invitations created or opened in this browser separate from personal games. Unsolved rows never include words, tiles or thumbnails. A dot on Challenges signals unread boards, including those on older pages. The new board count only clears for individual boards you open or pause on. Scrolling past a board leaves it marked new. Choose **Compare** for a scrollable view of everyone’s solutions, with your own first. Your reading position is saved per challenge. Use the new board count to jump to unseen results. Tap any board to inspect its words, then a word or its definition to highlight the letters. Only players who finish and the creator can see the boards. Sharing a solve time is optional. This browser remembers your challenge name and time sharing choice separately from Together and the game clock. Changing either option creates a separate invitation when you share again.
- Open **Game History** from the toolbar to browse solved games and step through distinct solutions without changing your board. The timer stops on the first solution. Later layouts have their own completion dates and no separate time.
- Each browser uses a random key stored in local storage to access its history on this server. Clearing site data or changing origins loses access. A display name cannot recover history. Together saves a copy for each connected participant at the time of the solve, including their display names. Leaving or expiring a room does not remove saved games.
- Failed Solo saves queue locally and retry on reconnect, reload or opening history. Older current boards still load, but there is no backfill of previous games.
- Use **Share Image** on a solved board or in history to preview a PNG. Include time follows the timer preference by default and can be changed per image. Use the system share sheet where supported or save the PNG. Images are rendered locally and omit room links and player names. Set `QLESS_HOME` to the public HTTPS origin at build time to change the printed URL. The default is the hosted game linked above.

## Records and physical boards

**Game History → Records** counts each roll once and each distinct layout once per roll. Longest word and fewest words include untimed physical games. Two-word games count once per roll, even with several qualifying layouts. Both directions count at crossings, including repeated words. Only the first timed Solo solve on a roll can set a speed record. Hiding the timer also hides speed records. Together totals appear separately and challenge times stay in Challenges.

Tap a record to see the board and share its image or issue a challenge. Ties open in chronological order. The first Solo game sets a baseline. The solved panel shows one highlight, prioritizing a two-word solve, then longest word, fewest words and fastest solve. All qualifying records count.

**Game History → camera** opens Add Board. Photograph a single complete layout from above, choose an image, or enter the letters manually. Fill the frame with all 12 dice, in even light, with letters facing the same way. The reader works best on a plain background. It corrects for rotation and mild perspective. Glare, strong shadows, unfamiliar typefaces, widely spaced dice and steep angles can cause mistakes.

- The reader estimates row and column spacing separately and checks the face color around each letter to filter out shadows and side markings. When a letter is ambiguous, it checks close visual matches against the word list, crossings and the faces of all 12 dice.
- Use the photo button to compare the detected layout with the original. Amber highlights mark weak or disputed readings. Check those dice and replace any question marks. Rotate the grid or drag a die to move it. Dropping onto another die swaps them.
- Tap a cell and type to add or replace a letter. The arrow key on the onscreen keyboard switches between across and down. Delete removes a die. A hardware keyboard also supports arrow navigation and Shift + Arrow to move a die.
- **Save Board** requires 12 separate cells, a possible roll, connected words of three or more letters, and a dictionary match for every word. The server checks again. Closing before saving leaves the current game alone.
- The browser reads the photo locally in a worker. There is no external recognition API or fee. Only the confirmed layout and game data are sent to the history service. The photo and its metadata are never uploaded or saved by the game. Creating a challenge is a separate action.

## Layout

- `dist/index.html`: responsive board, word-check UI, and multiplayer client.
- `dist/rules.mjs`: shared crossword validation.
- `dist/panel.mjs`: shared dialog resizing with reduced-motion support.
- `dist/history.mjs`, `dist/history.css` and `dist/records.mjs`: private history, pending saves, personal records and saved games.
- `dist/dice.mjs` and `dist/editor.mjs`: die matching and grid corrections.
- `dist/import.mjs`, `dist/photo-worker.mjs`, `dist/photo-reader.mjs` and `dist/photo-resolver.mjs` handle photo selection, local recognition, ambiguity checks and manual entry.
- `dist/share.mjs`: board drawing, PNG export and file sharing.
- `dist/challenge.mjs`: invitations, recent challenges, independent rolls and submissions.
- `dist/comparison.mjs`: read-only challenge boards and word inspection.
- `dist/word-worker.mjs`: browser dictionary checks off the UI thread.
- `dist/definitions.mjs`: optional definition lookup and in-memory cache.
- `worker/api.mjs`: room state, player presence, versioned tile moves, game history and challenge APIs.
- `drizzle/`: migrations for rooms and saved solutions. Apply pending migrations in order through `0007_physical_games.sql` before serving the updated Worker against an existing database.

`npm run build` bundles a Worker module at `dist/server/index.js`. A standalone hosted deployment needs the `DB` D1 binding and the provided migrations. A static file host alone cannot run shared rooms.

This is an independent browser implementation, not an official game site.

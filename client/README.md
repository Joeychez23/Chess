# Client

<div align="center">

[Home](../README.md) · **Client** · [Server](../server/README.md) · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

---

## Setup

`client/.env`:

| Variable | Purpose |
| --- | --- |
| `CHESS_ASSETS_URL` | Where the images and audio load from, with `https://` and no trailing slash: `https://assets.chess.aws-prac-route53.com` (CloudFront), or `http://localhost:3001` to use local copies (see below). It's built into the bundle, so rebuild after changing it. |

**Images and audio aren't in the repo** (`client/src/images` and `client/src/audio`
are git-ignored). They're in the `aws-prac-chess-s3` bucket and CloudFront serves
them; every asset url starts with `CHESS_ASSETS_URL`. That includes the 3D board's
textures, `pieces.glb` and the library room (`library*.glb`, `library-*.webp`), under `images/3d/`. Those need CloudFront's CORS headers
(`terraform/modules/cloudfront`). The `.blend` sources in `images/3d/blend/` stay local.

To use local copies instead of CloudFront, put them in `client/dist`, which the
server already serves (and builds leave in place). From the repo root:

```bash
aws s3 sync s3://aws-prac-chess-s3/images client/src/images   # skip if client/src already has them
aws s3 sync s3://aws-prac-chess-s3/audio client/src/audio
mkdir -p client/dist && cp -R client/src/images client/src/audio client/dist/
```

Then set `CHESS_ASSETS_URL=http://localhost:3001` in both `client/.env` and
`server/.env` (the server's CSP has to allow it under `npm run dev`) and rebuild
with `npm start` or `npm run dev`. Don't use `.`: on `/play/:gameId` it asks for
`/play/images/...`, which isn't an asset. Copy again after an image or sound changes.

The assets sit at the bucket's root (`s3://aws-prac-chess-s3/images/...`,
`.../audio/...`) with `Cache-Control: public, max-age=86400`, so browsers keep
the sprites and the move sound for a day. After an image or sound changes,
upload again. The script syncs both folders, deletes nothing, and clears
CloudFront's copies:

```bash
deploy/upload-assets.sh   # syncs client/src/images & client/src/audio to s3://aws-prac-chess-s3/
```

A changed file keeps its url, so a browser that already has it shows the old one
for up to a day. `CHESS_ASSETS_URL` doesn't change and the client needs no rebuild.
When new code needs a changed file (a rebaked `library.glb`, say), upload first,
then deploy.

## Run

```bash
npm start       # builds client/dist and serves it + the auth routes on http://localhost:3001
npm run dev     # webpack-dev-server on http://localhost:3002, /api, /socket.io and the pages (/, /play) are proxied to :3001 (run the server too)
npm run build   # bundles into client/dist
cd data-service && npm run dev   # the data service on http://127.0.0.1:8090, the server calls it for every game and player
```

Run the data service too, or every page that needs a game or a player answers
503 "Try again in a moment".

With `npm run dev`, set `CLIENT_URL=http://localhost:3002/` so login returns
to the dev server. The dev server writes the `.html` pages to `client/dist`
so the server can pick between them, and keeps the bundles in memory.

## Pages

The server sends the page (`server/routes/pageRoutes.js`). It checks the same
access-token cookie as the API, so the client never works out which page it
should be on. Each page is its own `.html` and bundle (`client/src/js/pages/`).

| Url | Page |
| --- | --- |
| `/` | Signed in: `home.html` in two columns (`css/homeLayout.css`). The main column holds Play the AI, Play online, Play a friend (its rarer settings under More settings) and Recent games (5 shown, All recent games shows the rest); the side column holds Open games, Invites, Friends (one line each with Challenge) and Puzzles (a theme and Start). Below 1100px it is one column in that page order. Play the AI and Play a friend show their open game's board (`pages/utils/boardPicture.js`) and Continue current game, and Invites lists the invites. Signed out: `guest.html`, the homepage with Sign in and Play the AI (level, color, Play AI / New game), and the guest's game board while it's open. The access cookie lives as long as the token (15 minutes), so the guest page re-ups the session first and goes Home if it can |
| `/play/:gameId` | A signed-in player's game. Signed out, it goes through `/api/auth/resume` and comes back. A `PENDING` invite goes to `/` (it's answered on Home). A challenge link opened by anyone not in its game shows `join.html`, which joins it or says it's taken; its creator goes to `/`. Restart and Rematch swap the url to the new game's id |
| `/replay/:gameId` | A signed-in player's finished game, step by step on a read-only board (play.html with `READ_ONLY`): the bar under the board (first, back, forward, last), Left / Right / Home / End, the move list's current move & click to jump. Signed out, it goes through `/api/auth/resume` and comes back. A game that's still going opens `/play/:gameId`, an invite goes to `/`. Home's Recent games and the game-over menu's Replay link here |
| `/replay/:gameId?review=1` | The replay with the game review started at once. Review is also on Home's finished games and in the game-over menu |
| `/analysis` | Anyone, guests too: `analysis.html`, a free board (play.html's board) where both sides move, the stepper steps the line, a form loads a FEN or PGN, and Stockfish runs in the browser (nothing is sent or saved). 2D only for now |
| `/analysis/:gameId` | A signed-in player's finished game on the analysis board, from Replay's Analyze link, at the move Replay was on. A game that's still going opens `/play/:gameId`, an invite goes to `/`, signed out goes through `/api/auth/resume` and comes back |
| Opening explorer | `/analysis` and `/replay/:gameId` have an Opening explorer box (a `details`) in the move list panel: the moves played from the position shown, Lichess or Masters. On the analysis board a clicked move is played; on a replay only the game's own next move is a button |
| `/puzzles` | Anyone, guests too: `puzzles.html`, the 2D board (`gameplay/puzzle/`) with a puzzle panel in the move list: what to do now, the puzzle rating (a guest's solved and failed counts instead), See the move, Next puzzle and a theme list of 12 (`?theme=` in the address). The opponent's first move slides in, then each move is sent to the chess server, which checks it and answers with the reply, so the browser never holds the solution. A guest's counts and their last 200 puzzle ids are in `localStorage` (`PUZZLE_PROGRESS`). Home and the profile show the player's puzzle rating ("Puzzle rating // 1480?", with a ? while it is provisional) |
| `/watch/:gameId` | Signed in: a friend game someone else is playing, on the read-only board from white's side (play.html with `READ_ONLY` and `WATCH`, `gameplay/watch/`). It follows the game over the socket (`watchGame()`): one new move slides in, anything else is set at once, the result shows when it ends and a rematch moves the page to the new game. A player of the game is sent to `/play/:gameId`. A game that can't be watched (an AI or Chess Cards game, an invite, spectators turned off, or a game that ended more than 10 minutes ago) says so. The game menu's Copy Watch Link, the friends list's and a profile's Watch, and `/live` link here |
| `/live` | Signed in: `live.html`, up to 50 friend games being played that can be watched, newest move first, each a link to `/watch/:gameId`. Signed out: sign in first, then back here |
| `/reports` | An admin (a player id in the server's `ADMIN_PLAYER_IDS`): `reports.html`, the newest 100 reported messages and players with the messages around each. Anyone else is sent Home. No menu links to it. |
| `/play` | The guest's game. Signed-in players are sent Home |
| `/settings` | Signed in: `settings.html`, the Username, Account, Default start settings, Friends, Closed games and Delete my account boxes. A player without a username lands here from `/` and goes back Home once it's saved. Signed out, it goes through `/api/auth/resume` and comes back |
| `/u/:username` | Signed in: `profile.html`, a player's rating, record (friend and AI games), rating history chart and last 20 finished games, with Challenge and Add friend on someone else's profile. Signed out: sign in first, then back here |
| `/leaderboard` | Signed in: `leaderboard.html`, the 50 highest rated players with 10 or more rated games, each a link to their profile. Signed out: sign in first, then back here |
| `/experimental` | Signed in: `experimental.html`, modes still being built. Today one box, Chess Cards (vs Card Guy, 3D only), with its open game. A card game is the one open AI game, so Home's Play the AI warns before it forfeits it. The sidebar of every signed in page links here (More). Signed out: sign in first, then back here |
| `/login` | Signed out: `login.html`, email and password through `POST /api/auth/login`, with a Forgot password? form through `POST /api/auth/forgot` and a link to `/signup`. Signed in, it goes to `?returnTo=` or `/` |
| `/licenses` | Anyone: `licenses.html` (signed in: `licenses-signed-in.html`, the same page with the signed-in site bar and Sign out), Stockfish's GPL v3, the engine files the analysis page serves, links to their sources and the libraries' licenses |
| `/privacy`, `/terms` | Anyone: `privacy.html` and `terms.html` (signed in: the `-signed-in.html` builds with the full site bar), linked from every page's sidebar, the game menu and the login and signup pages |
| `/signup` | Signed out: `signup.html`, Create account through `POST /api/auth/signup`, with a link to `/login`. Signed in, it goes to `?returnTo=` or `/` |

Anything else goes to `/`, and an unknown `/api` route gets a JSON `404`.
The `.html` files are only sent through these routes, never as static files.
Home and the guest page call `preloadImages()` (`client/src/js/gameplay/images/index.js`)
as soon as they open, so the game's sprites are already in the browser cache
when a game opens, and each one is logged to the console. With the uploaded
`Cache-Control` header (above) they stay cached on later visits too.

Each page's first step is `startErrorReports()` (`pages/utils/reportErrors.js`). It sends uncaught
errors, rejected promises, 5xx answers and failed requests to `POST /api/client-errors`, at most 10
different ones per page load. 4xx answers are left out because they're normal, and so are game ids and queries.

## Socket.IO

The client side is `client/src/js/socket/index.js`. `renderCanvas()` calls
`joinGame()` for friend games (also when a rematch loads), and the Home and Settings links call `leaveGame()`. Home opens its own socket
with `watchGames()`. A spectator's board (`/watch/:gameId`) calls `watchGame()`, the same socket code sending `watch-game`: it only listens. Both get `watchers` (how many players are watching). If
the server turns the socket away because the access token expired, the client
re-ups the session once and reconnects. While a friend game's socket is down, the play page's message area says so
(`handlers.connectionLost`, `reconnected`, `connectionFailed`).

A friend game's board listens like this. The handshake uses the session
cookie, so the page must be on the server's origin and signed in:

```javascript
import { joinGame, leaveGame } from "./socket/index.js";

joinGame(gameId, playerId, {
	move: () => refreshData(),                       // the friend moved: fetch the game, animate prev_move
	gameOver: ({ winner, reason }) => showMenu(winner, reason), // the friend forfeited
	drawOffer: ({ state, mine }) => showDraw(state, mine), // a draw was offered or declined
	rematch: (newGameId) => loadGame(newGameId),     // both pressed Rematch
	opponentLeft: () => showOpponentLeft(),          // opponent left the game page, the rematch request says so
	opponentBack: () => clearStatus("rematch"),      // they came back
});

// Going Home or opening another game
leaveGame();
```

## The 3D room's monitor

With 3D on, a CRT monitor across the board shows the opponent (`three/monitor/screen.js`, fed by `screen3D()` in `gameplay/renderer`). It is also the game's menu in 3D (channels, zoom, keys, what it hides, its `MONITOR` localStorage setting). On the desk it shows:

- **Before a game has loaded:** colour bars.
- **Friend games:** the opponent's username and `your move` / `their move`, or the result. Players have no pictures.
- **AI games:** the colour bars, then a pixel face for the rest of the game, with the name and status on a strip along the bottom.

The face is data in `three/monitor/faces.js`. `faceFor()` and `endFaceFor()` in `gameplay/bots/index.js` pick it, and the game calls `setFace()` (`gameplay/renderer`) where the bot speaks:

| Event | Face |
| --- | --- |
| The bot captures or gives check | `happy` |
| The player captures a pawn, knight or bishop | `sad` |
| The player captures a rook or queen, or gives check | `angry` |
| A quiet move | no change |
| The bot wins | `won`: happy, held until the next game |
| The bot loses | `lost`: angry for 1.5 seconds, then sad, held |
| A draw, or a new game | `neutral` |

Mate beats check, and check beats a capture. While it is the bot's turn the idle face is `thinking` (the eyes look left and right). A reaction lasts 2.5 seconds and a newer one replaces it at once. The idle face blinks every 3 to 7 seconds. With reduced motion on, each face shows its main frame and holds still.

To add an expression: add its parts to `PARTS` if it needs new ones, add an entry to `FACES` (`colour`, `frames`, and `loop` or `then`), and return its name from `faceFor()` for the event it reacts to. The drawing code doesn't change. `client/test/monitor/faces.test.js` checks the table.

## Themes

A player picks a theme on the settings page (Theme box). It sets the pieces, the board, the table, the highlights, the 3D board and the site's colours together. The choice is kept in the browser (`chess_theme`) and on the account (`settings.theme`, `PUT /api/user/settings/theme`); Home and Settings line the two up the way the language does. The picker is on the signed-in settings page; a browser that never picked one shows Classic, and a stored choice stays after signing out. `client/src/js/gameplay/themes/index.js` holds the list (`THEMES`) and every rule below. Four themes are listed: Classic, Olympus (marble and patinated bronze, cloth knights, verde antico board, travertine table), Armory (steel and blackened iron, silver trim, limestone and slate board, flagstone table) and Club (all maple against all oxblood, bare horse knights, maple and rosewood board, oxblood leather table).

- **Files.** Classic is today's `images/...`. A theme's file is the same path under `images/themes/<id>/`: `white-pieces/`, `black-pieces/`, `board/`, `chess-ui/`, and `3d/` (`blend/pieces.glb`, the six `pieces-*.webp`, `board.jpg`). Image numbers 0–51 and 58–87 follow the theme; the props (52–57) are always Classic's.
- **Fallbacks.** A 2D file a theme lacks loads from Classic, one file at a time (the table behind the board is drawn as the theme's over Classic's). The 3D model and its six textures come from one theme or all from Classic, never mixed; `board.jpg` falls back on its own.
- **Sizes.** Pieces 512×512 with the base centre at (256, 263) and 214 px per square; `chess-board.png` 2293×1938 and `raw-board.png` 1888×1588 (the squares are found from the difference); highlights 246×210; `pieces-w/b.webp` 2048²; the other textures and `board.jpg` 1024².
- **Site colours.** `client/src/css/themes.css` sets the 11 colour variables of `nav.css` per theme on `html[data-theme="<id>"]`; every page calls `applySiteTheme()` right after `startErrorReports()`, which also sets the browser bar colour.
- **Add a theme.** Upload its folder to S3 under `images/themes/<id>/`, add its palette block to `themes.css`, then add `{ id, label, frame3d }` to `THEMES` (and its label to `client/src/js/i18n/es/pages.json`).

## Layout

```text
client/
  src/js/pages/home/home.html  Home markup: Play the AI (level), Play a friend (username or challenge link), Play online (five clocks, search timer, Cancel), Invites, Open games, Recent games, Friends, site bar (Puzzles, Analysis, Watch, Leaderboard, Profile), sidebar (Invites, Open games, Recent games, Friends / Settings / Language, Logout / Legal)
  src/js/pages/settings/settings.html  Settings markup: Username, Account, Default start settings, Friends, Closed games, Delete my account, site bar (Puzzles, Analysis, Watch, Leaderboard, Profile), sidebar (Language / Logout / Legal)
  src/js/pages/profile/                Profile page (/u/:username): index.js, profile.html, chart.js (the rating line's points and label), text.js (record and result words)
  src/js/pages/leaderboard/            Leaderboard page (/leaderboard): index.js, leaderboard.html
  src/js/pages/experimental/           Experimental page (/experimental, Chess Cards): index.js, experimental.html
  src/js/pages/live/                   Live Games page (/live): index.js, live.html
  src/js/pages/login/login.html  Login markup: sign in, Forgot password?, link to signup, site bar (Puzzles, Analysis), sidebar (Language / Legal)
  src/js/pages/login/signup.html  Signup markup: Create account, link to login, site bar (Puzzles, Analysis), sidebar (Language / Legal), shares the login bundle
  src/js/pages/guest/guest.html  Guest homepage markup: board picture, Sign in, Play the AI (level, color), site bar (Puzzles, Analysis, Log in), sidebar (Play the AI, Language / Legal)
  src/js/pages/play/play.html  Game menu markup, in groups (Resume / Hint, Takeback, Offer Draw, Type a Move, Monitor (3D, while the room's monitor is up) / Sound, Flip Board, Eval Bar, Download PGN / Forfeit or Restart or Rematch, Cancel / Home, Settings / Exit). At game over the Restart group moves under the result
  webpack.config.js          One entry + HTML page each (home, guest, play, analysis, settings, login and the rest; signup shares login's entry, analysis.html is built from play.html's template, licenses.html uses the legal entry), PWA manifest, dotenv, dev proxy (/api, /socket.io, pages). The Stockfish files from the `stockfish` package (`stockfish-19(-single).js` / `.wasm`, `Copying.txt`) are emitted unchanged to `dist/engine/`, never minified (about 99 MB per `.wasm`)
  src/css/nav.css            The site bar on every regular page (printed from pages/utils/siteBar.js through webpack's templateParameters; fixed at the top: skip link, menu button, Chess wordmark, Puzzles, Analysis, Live & Leaderboard, Profile & Settings or Sign in; below 800px wide the links become a tab bar at the bottom with Home and Ranks), the sidebar the bar's menu button opens from the left (each page's #menuContainer), the board pages' menu (3 line button, top left where Home's is, opening a full-screen see-through overlay; when fewer than 260px are free beside the board, on a phone or a desktop, the overlay's first tab is the side panel: Moves, Analysis or Puzzle, in two columns from 700px wide), plus the colors and fonts
  src/css/home.css           Home + guest homepage styles
  src/css/style.css          Play page layout (canvas), imported by pages/play
  src/css/panel.css          The side panel's look (#moveList: Moves, Analysis, Puzzle): its head, sections, engine lines, folds, the whole panel scrolling when its content is taller than its room (beside the board and in the menu) and the two columns inside the menu from 700px (a wrapped column flex box, so each column stacks on its own); imported after style.css by pages/play, analysis and puzzles
  src/css/board3D.css        The 3D board, its controls hint & ?perf=1 readout, imported by gameplay/three (lazy "three" chunk)
  src/js/pages/
    home/index.js            Open games (opponent, level, color), new solo games, invites (send, accept, decline, cancel), friends (requests, Challenge fills the invite, Remove), color dropdowns, the open AI & friend games (Continue / forfeit)
    home/online.js           Play online (#86): the five clock buttons, the search timer & Cancel, goes to /play/:gameId on matched, a message for busy / replaced / error, seeks again when the socket reconnects. With a friend game open the first press warns and the second forfeits it and searches
    guest/index.js           Guest homepage menu, re-ups an expired session, the guest's game board, Play AI / New game
    settings/index.js        Username (first pick goes Home), account info, saves the Default start settings, Delete my account (two presses, then logout)
    play/index.js            Finds the player + game (url or guest localStorage, a missing guest game is made as Random), starts renderCanvas()
    utils/boxNav.js          startBoxNav() (Guest, Home, Leaderboard, Live, Login, Profile, Reports, Signup & Settings: arrows between the boxes, Enter goes in, Escape comes out, fields move then use, the arrow keys still leave a text box in use, the site bar is the row above the boxes: Up from the top boxes goes to its nearest item, Left & Right move along it, Down goes back), boxKeys() (the hook it passes to createNav), watchMoving() (a click, losing focus & other ways of typing into a moving field), rowsOf(), rowStep(), sideStep(), menuRow()
    utils/dropdown.js        startDropdowns() (Home, Settings & Guest: each <select> drawn as a button & list that Enter, Space or a click opens; Up, Down, W & S move & loop, Enter picks, Escape, Backspace or Delete closes; the hidden <select> keeps the value), stepOption(), listAction()
    utils/nav.js             createNav() (opens & closes every page's menu, its keyboard focus, arrow keys, Tab around the page & Left and Right between the page's elements, the game passes hooks), arrowKey() (W, A, S & D are the arrows except where a letter is typed), isMoving() & typedIn() (a field the keys move past, not type in), scrollsPage() (the keys the browser scrolls with, stopped on pages that pass createNav a boxKeys hook: Guest, Home, Leaderboard, Live, Login, Profile, Reports, Signup & Settings), placeBefore() (the 3D monitor's stop, the leftmost), menuItems() (the visible items, remote-only mode uses them too), startNav() (pages without the game or boxes)
    utils/index.js           table background, showCurrentGame() / hideCurrentGame(), loadLevels(), colorText()
    utils/boardPicture.js    drawBoardPicture(): a still of a game's board, drawn like the play page
  src/js/auth/index.js       login() / logout() / getUser() / refresh() → server auth routes
  src/js/socket/index.js     joinGame() / leaveGame(): friend game socket, watchGames(): Home's socket, startSeek() / cancelSeek(): Play online's search (seek, cancel-seek, matched, seek-ended)
  src/js/gameplay/
    clock/                   Timed games' clocks (#85): rules.js (the text & countdown rules), index.js (two HTML elements over the board, yours at the bottom, tenths & a colour under 10 seconds, one low time beep)
    index.js                 renderCanvas() (sets up the canvas, starts once the sprites are in), startGame() (loads the game, joins a friend game, listeners), renderLoop() (runs on requestAnimationFrame, only while something changes)
    state/index.js           game: the state every gameplay file shares, plus the canvas, ctx & the chess.js boards
    images/index.js          preloadImages() / imageProgress(): loads the sprites into images[] (home, guest + play call it)
    sprites/index.js         Every sprite url in image number order + the image numbers (wFrontKingImg = 5, ...)
    layout/index.js          renderBoard(): sizes the canvas & board to the window, draws the table, board & coordinates; resize
    draw/index.js            drawScreen (handleInitialData): pieces, highlights, slides, taken piece trays & material count, right-click marks & arrows, which way pieces face
    animate/index.js         stepSlide(): where a sliding piece is from the time, knight hop height, the pieces sliding home after Restart & Rematch
    input/index.js           Mouse, touch & remote-only mode handlers. On the opponent's turn a drop queues a premove instead of sending a move, or clicking one of your own attacked pieces the held piece reaches (a recapture)
    input/modes.js           listenersFor(): which listeners go on for the mouse, remote-only mode & the read-only board (no page state, the server tests run it)
    premove/                 Premoves (#82): rules.js (when one can be queued, where a piece can be premoved, whether it plays), queue.js (the one queued move: queue, clear, fire), clicks.js (what a click does while one can be queued), marks.js (the 3D board's squares), index.js (queue.js on the page's state). No page state in the first four, the client tests run them
    moves/index.js           Loads the game, sends the player's moves, finishes the AI's & a friend's (socket move event), refreshData()
    menu/index.js            Menu buttons, draw offers, Forfeit / Restart / Rematch (loads the new board in place), game over, socketHandlers
    menu/tabs.js             The overlay's tabs when the side panel has no room beside the board: the side panel (#moveList.inMenu) or the menu, opened on the tab used last
    menu/toggleLabel.js      A two-state or choice item's name with its current state on the right (Sound On, View 2D)
    status/index.js          The play page's message area (#gameStatus): refused moves, lost connection, server or AI not answering
    movelist/folds.js        rememberOpen(): the panel's folds (Opening explorer, Load FEN or PGN) open or closed as the player left them (localStorage FOLD_EXPLORER, FOLD_LOAD)
    movelist/index.js        The side panel (#moveList): its head (setPanelTitle, the opening), numbered moves, where it fits next to the board (340px wide, into the menu under 260px wide or 140px tall; from 1000px wide boardBeside moves the board right, shrinking it if needed, so the panel keeps 260px), collapsing it, its keyboard focus & arrow keys. The opening's name (#openingDisplay). In a replay: the current move's highlight (setCurrentPly) & a click jumps there (onMoveSelect)
    movelist/rows.js         moveRows(): the numbered rows & each move's ply (no page state, the server tests run it)
    movebox/index.js         The typed move box (#moveBox): the / key & the menu open it, the menu also closes it, chess.js reads the move, it slides like a clicked move, it lists the legal moves as the player types, it opens at the top right each time, a mouse or finger can drag it while it's open, closing gives focus back & Left or Right leave it with the cursor at that end
    movebox/suggestions.js   What the list shows & when the player can move (no page state, the server tests run it)
    validate/index.js        Backend calls: get game, move, reset, new AI game (newAiGame), AI move, levels, user games, invite, player search, friends, accept, decline, save settings, save username, delete my data
    ai/index.js              playAi(): asks the server for the AI's move (the server picks and saves it)
    bots/index.js            The AI's bot: botFor(), when it speaks (momentFor, endMomentFor, pickLine) & the face the 3D room's monitor makes (faceFor, endFaceFor). No DOM, tested in client/test
    bots/say.js              Shows the bot beside the board (#botDisplay) & its lines
    renderer/index.js        Picks the 2D canvas or the 3D board (not on a phone, tablet or in remote-only mode yet: can3D(), the menu's View button says "3D touch in progress..." or "3D remote in progress..."). On 3D it keeps the pieces, camera side, highlights & the room's monitor (screen3D, setFace, syncMonitor3D) in step with the game
    monitor/index.js         The game's side of the 3D room's monitor: its data, its actions (they press the menu's buttons), what it hides from the page (data-on-monitor) & the menu's Monitor item
    freeboard/line.js        The analysis board's line: every position from a start, the one shown, and what a played move, a FEN or a PGN does to it (no page state, never changed in place)
    freeboard/board.js       The analysis board's moves: either side moves with chess.js on the line, the Analyze link's path (analysisLink), loading pasted text (no page state, the tests run it on stubs)
    freeboard/index.js       Runs board.js on the page's modules: the stepper, the Load FEN or PGN fold (remembered open, folds.js) and its message, the move sound
    freeboard/enginePanel.js The engine's panel: score (or a sentence in its place while there's none, the .message state), depth, the Max depth slider (10 to 30 in steps of 1, saved) with the meter in its rail (depth / Max depth), eval bar, the best-move arrow and the top 3 lines in SAN (a click plays one's first move), Stop / Go, stops on a hidden tab (panelView & lineStep decide, createEnginePanel puts it on the page)
    engine/uci.js            The UCI text sent to Stockfish and the info / bestmove lines read back, scores from White's side, a line's moves in SAN (no DOM, no worker)
    engine/index.js          createEngine(): owns the Stockfish Web Worker, one search at a time, the threaded build when the page is cross-origin isolated (falls back to the single-threaded one once), each search to the max depth picked on the panel (20 by default) or until stopped
    pages/analysis/index.js  The analysis page's entry: requires the engine files so webpack emits them, starts freeboard
    pages/analysis/index.js
    pages/legal/licenses.html  The /licenses page (English and Spanish)
    replay/index.js          The replay viewer (/replay/:gameId, #78): the bar, its keys, slides forward & back, jumps
    review/index.js          The game review (/replay/:gameId, Review): asks the chess server every 2 seconds until the review is made, shows the progress, then labels the move list, fills the eval bar, draws the engine's best move and the accuracy
    review/view.js           The review's evaluation graph (click to jump to a move) and each side's accuracy with its inaccuracies, mistakes and blunders
    explorer/view.js         The opening explorer's pure functions: the move rows, the white / draw / black bar, the credit line "Opening data from Lichess"
    explorer/index.js        The Opening explorer panel: asks the chess server only while open, 300 ms after the board stops on a position; a clicked move is played (analysis) or steps forward (replay)
    explorer/page.js         Puts the panel on the analysis and replay pages
    puzzle/index.js          The puzzle panel (#puzzlePanel): status, the puzzle rating or a guest's counts, See the move, Next puzzle, the theme list; asks the chess server for the next puzzle and each move
    puzzle/board.js          The puzzle board's moves: the first move slides in, each move is played on the line and sent, the answer slides the reply, solves, fails or puts the move back (no page state, the tests run it on stubs)
    puzzle/rules.js          Puzzle rules with no DOM: UCI to a move, the player's side, a guest's progress in localStorage
    pages/puzzles/index.js   The puzzles page's entry (/puzzles): asks for the first puzzle, then starts the board and the panel
    replay/positions.js      Every position of a game with its facing (the server's faceMove), move labels, facePair, stepPlan (no page state, the server tests run it)
    replay/keys.js           replayKeyAction(): what a key does in the replay (no page state, the server tests run it)
    monitor/data.js          Its pure part: actionsFrom(), resultText(), trimScores(), plyOf(), startPlyFor(). No DOM, tested in client/test
    three/load.js            load3D(): downloads the lazy "three" chunk the first time 3D is turned on
    three/index.js           The 3D board: mount / unmount, camera, picking, piece slides, highlights. Loads the library room & lights its fire after the board is up (addRoom)
    three/board/board.js     The board's frame, gold inlay & labels, and the baize table (the fallback when the room doesn't load)
    three/board/pieces.js    Piece meshes from pieces.glb, blob shadows
    three/materials.js       Piece & board materials
    three/room/room.js       The library room & CRT monitor from library.glb & library-room.glb: detail texture x baked light map, unlit
    three/room/fire.js       The library's fire: swaying flames, embers & the flicker of its light on the room, 30 frames a second
    three/room/clock.js      The library's longcase clock: its hands show the local time, stepping each second, & its pendulum swings
    three/monitor/screen.js  What the monitor shows, on a canvas used as its glass's texture: test card, name & status, the face
    three/monitor/faces.js   The monitor's pixel faces as data: PARTS (pixel grids) & FACES (frames, timings). No DOM, tested in client/test
    three/pixelFont.js       The monitor's 5 x 7 font. No DOM, tested in client/test
    three/hint.js            The controls hint, the first time 3D opens
    three/perf.js            The ?perf=1 readout
    user/index.js            Converts a dropped tile into a { from, to, promotion } move
    utils/index.js           Per-square tile state
```

---

<div align="center">

[Home](../README.md) · **Client** · [Server](../server/README.md) · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

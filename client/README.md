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
npm run lint    # Oxlint over the whole repo
npm run test:client   # the client's tests (node --test "client/test/**/*.test.js")
cd data-service && npm run dev   # the data service on http://127.0.0.1:8090, the server calls it for every game and player
```

All of these run from the repo root. Run the data service too, or every page that needs a game or a player answers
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
| `/` | Signed in: `home.html` in two columns (`css/homeLayout.css`). The main column holds Play the AI, Play online and Recent games (5 shown, All recent games shows the rest); the side column holds Open games, a "N waiting on you" line linking to `/friends` while an invite or friend request waits, and Puzzles (a theme and Start). Below 1100px it is one column in that page order. Play the AI shows its open game's board (`pages/utils/boardPicture.js`) and Continue current game. An old `/?challenge=<name>` link goes to `/friends?challenge=<name>`. Signed out: `guest.html`, the homepage with the boxes Play the AI (level, color, Play AI / New game), Play a friend, Keep your games and Puzzles, and the guest's game board while it's open. The access cookie lives as long as the token (15 minutes), so the guest page re-ups the session first and goes Home if it can |
| `/play/:gameId` | A signed-in player's game. Signed out, it goes through `/api/auth/resume` and comes back. A `PENDING` invite goes to `/friends` (it's answered there). A challenge link opened by anyone not in its game shows `join.html`, which joins it or says it's taken; its creator goes to `/friends`. Restart and Rematch swap the url to the new game's id |
| `/replay/:gameId` | A signed-in player's finished game, step by step on a read-only board (play.html with `READ_ONLY`): the step bar (first, back, forward, last), docked beside the board under the moves when the board is on the left and under the board otherwise, Left / Right / Home / End, the move list's current move & click to jump. Signed out, it goes through `/api/auth/resume` and comes back. A game that's still going opens `/play/:gameId`, an invite goes to `/friends`. The game review and a "Try other moves from here" link to the analysis board sit in the side panel; on a phone the panel is the peek sheet, whose closed line shows the result and the move, with Review, then the review's line. Home's Recent games and the game-over menu's Replay link here |
| `/replay/:gameId?review=1` | The replay with the game review started at once. Review is also on Home's finished games and in the game-over menu |
| `/analysis` | Anyone, guests too: `analysis.html`, a free board (play.html's board) where both sides move, the stepper steps the line, a form loads a FEN or PGN, and Stockfish runs in the browser (nothing is sent or saved). The engine panel has a Max depth slider (10 to 30, 20 by default, kept in the browser). 2D only for now |
| `/analysis/:gameId` | A signed-in player's finished game on the analysis board, from Replay's Analyze link, at the move Replay was on. A game that's still going opens `/play/:gameId`, an invite goes to `/friends`, signed out goes through `/api/auth/resume` and comes back |
| Opening explorer | `/analysis` and `/replay/:gameId` have an Opening explorer box (a `details`) in the move list panel: the moves played from the position shown, Lichess or Masters. On the analysis board a clicked move is played; on a replay only the game's own next move is a button. In the 3D room the monitor's Explorer window shows it: from Analysis on `/analysis`, footer tab 5 on a replay, or `explorer` typed in the console |
| `/puzzles` | Anyone, guests too: `puzzles.html`, the 2D board (`gameplay/puzzle/`) with a puzzle panel in the move list, in two modes: unlimited (anyone, nothing recorded: what to do now, See the move, Next puzzle and a theme list of 12, `?theme=` and `?range=` in the address) and a gauntlet (signed in: its boxes, Retry, See the move, Next, Forfeit, then the result card). The opponent's first move slides in, then each move is sent to the chess server, which checks it and answers with the reply, so the browser never holds the solution. There is no puzzle rating |
| `/watch/:gameId` | Signed in: a friend game someone else is playing, on the read-only board from white's side (play.html with `READ_ONLY` and `WATCH`, `gameplay/watch/`). It follows the game over the socket (`watchGame()`): one new move slides in, anything else is set at once, the result shows when it ends and a rematch moves the page to the new game. A player of the game is sent to `/play/:gameId`. A game that can't be watched (an AI or Chess Cards game, an invite, spectators turned off, or a game that ended more than 10 minutes ago) says so. The game menu's Copy Watch Link, the friends list's and a profile's Watch, and `/live` link here |
| `/friends` | Signed in: `friends.html`, Waiting on you (game invites and friend requests to Accept or Decline, hidden when nothing waits), Your friends (online, then offline, each with Challenge and Watch while they play; the requests you sent and Add friend below) and Challenge (Play a friend's form: invite by username or create a challenge link, with the friend game's board and Continue current game while one is open). `?challenge=<name>` fills in the username (a profile's Challenge links here). Invite pushes and emails open this page. Signed out: sign in first, then back here |
| `/live` | Signed in: `live.html`, up to 50 friend games being played that can be watched, newest move first, each a link to `/watch/:gameId`. Signed out: sign in first, then back here |
| `/reports` | An admin (a player id in the server's `ADMIN_PLAYER_IDS`): `reports.html`, the newest 100 reported messages and players with the messages around each. Anyone else is sent Home. No menu links to it. |
| `/play` | The guest's game. Signed-in players are sent Home |
| `/settings` | Signed in: `settings.html`, the Username, Account, Default start settings, User Experience, Theme, Notifications, Friends, Blocked players, Closed games and Delete my account boxes. A player without a username lands here from `/` and goes back Home once it's saved. Signed out, it goes through `/api/auth/resume` and comes back |
| `/u/:username` | Signed in: `profile.html`, a player's rating beside their name (with its recent change), record bars and a score for friend and bot games, a rating chart with its scale and a hover tip, the last 20 finished games behind a W / L / D strip (eight until Show all) and their featured gauntlet (your own cards too, on your profile), with Challenge and Add friend on someone else's profile. Signed out: sign in first, then back here |
| `/leaderboard` | Signed in: `leaderboard.html`, the 50 highest rated players with 10 or more rated games, each a link to their profile. Signed out: sign in first, then back here |
| `/experimental` | Signed in: `experimental.html`, modes still being built. Today one box, Chess Cards (vs Card Guy, 3D only), with its open game. A card game is the one open AI game, so Home's Play the AI warns before it forfeits it. The sidebar of every signed in page links here (More). Signed out: sign in first, then back here |
| `/login` | Signed out: `login.html`, email and password through `POST /api/auth/login`, with Create account and a Forgot password? form (`POST /api/auth/forgot`) on the same page, a switch flipping Sign in and Create account in place. Signed in, it goes to `?returnTo=` or `/` |
| `/licenses` | Anyone: `licenses.html` (signed in: `licenses-signed-in.html`, the same page with the signed-in site bar and Sign out), Stockfish's GPL v3, the engine files the analysis page serves, links to their sources and the libraries' licenses |
| `/privacy`, `/terms` | Anyone: `privacy.html` and `terms.html` (signed in: the `-signed-in.html` builds with the full site bar), linked from every page's sidebar, the game menu and the login page |
| `/unsubscribe` | Anyone: `unsubscribe.html`, the page an email's unsubscribe link opens, with one button that posts the choice. It makes no signed-in calls |
| `/signup` | Signed out: the same `login.html`, opened on Create account (`POST /api/auth/signup`). Signed in, it goes to `?returnTo=` or `/` |

Every page except the board pages (play, replay, watch, analysis and puzzles, which are built from `play.html`) has the site bar, printed from `pages/utils/siteBar.js` through the webpack `sitePage()` helper. Signed in it holds Home, Puzzles, Analysis, Friends, Leaderboard and Watch, with Profile and Settings on the right; signed out, Puzzles and Analysis with Sign in. The current page gets `aria-current`, and G then a letter jumps to a page (`pages/utils/siteKeys.js`: H, P, A, W, R, S). Below 800px wide the links become a tab bar at the bottom, and Analysis and Leaderboard move into the sidebar's More group, which also links Experimental.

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

The client side is `client/src/js/socket/index.js`. `startGame()` calls
`joinGame()` for friend games (also when a rematch loads), and leaving the page (Home, Settings and the other links, Exit) calls `leaveGame()`. The socket is only open while a friend game is on screen; guests and AI games never open one. A spectator's board (`/watch/:gameId`) calls `watchGame()`, the same socket code sending `watch-game`: it hears the same events and sends none. Both get `watchers` (how many players are watching). The chat tab sends a message with `sendChat()`, which waits 10 seconds for the server's answer and comes back to both players as a `chat` event. If
the server turns the socket away because the access token expired, the client
re-ups the session once and reconnects. While a friend game's socket is down, the play page's message area says so
(`handlers.connectionLost`, `reconnected`, `connectionFailed`).

Home and the Friends page each open their own socket with `watchGames()`. The server sends it `games` when an invite or a friend game changes and `friends` when a friend request or a friend does; the page redraws once for a burst of them, and again after a reconnect. Play online sends `seek` on that socket (`startSeek()`, `cancelSeek()` sends `cancel-seek`) and hears `matched` when an opponent is found or `seek-ended` (busy, replaced, error). A search is sent again after a reconnect, since the server drops it with the socket. Home's socket re-ups an expired token the same way.

A friend game's board listens like this. The handshake uses the session
cookie, so the page must be on the server's origin and signed in:

```javascript
import { joinGame, leaveGame } from "./socket/index.js";

joinGame(gameId, playerId, {
	move: () => refreshData(),                       // the friend moved: fetch the game, animate prev_move
	gameOver: ({ winner, reason }) => showMenu(winner, reason), // the friend forfeited
	drawOffer: ({ state, mine }) => showDraw(state, mine), // a draw was offered or declined
	takeback: ({ state, mine, board }) => showTakeback(state, mine, board), // a takeback was asked for, declined or accepted
	rematch: (newGameId) => loadGame(newGameId),     // both pressed Rematch
	opponentLeft: () => showOpponentLeft(),          // opponent left the game page, the rematch request says so
	opponentBack: () => clearStatus("rematch"),      // they came back
	watchers: (count) => showWatchers(count),        // optional: how many are watching
	chat: (message, gameId) => addMessage(message),  // optional: a chat message, the sender's own too
	connectionLost: () => {}, reconnected: () => {}, connectionFailed: () => {}, // the socket dropped, came back, or won't without a reload
});

// Going Home or opening another game
leaveGame();
```

## The 3D room's monitor

With 3D on, a CRT monitor on the desk shows the game as a terminal called Meridian (`three/monitor/`). It is also the game's menu in 3D: the menu's Monitor item zooms in to it, and while the room is up (and reduced motion is off) the move list, the opening, the opponent's name, Hint, Takeback, Offer Draw and the eval bar leave the page and live on the monitor (`data-on-monitor`, set by `gameplay/monitor/index.js`; the menu's own hidden rules still decide what shows).

The terminal draws on one 426 × 240 pixel grid, used as the glass's texture (`screen.js`). It has seven windows (`windows.js`, contents in `screens/`): Session (the console), Log (every event of the game, numbered), Mail (the game's events come in as mail, and requests go out), Systems (readings, the evaluation graph, Sound and Theme buttons), Diagnostics, Theme and Admin Control (a takeback request, and a resignation on its second press). Session, Log, Mail and Systems have footer tabs, keys 1 to 4 once zoomed. Windows can be moved, resized and minimized.

The console takes `board`, `move` (by squares or by name), `moves`, `status`, `hint`, `takeback`, `draw`, `resign` (asks twice), `init`, `flip`, `clock`, `whoami`, `clear`, `log`, `mail`, `systems`, `exit` and `help`. `hint`, `takeback` and `draw` only list while the menu shows that action. A command calls the menu's own buttons and functions, so the menu's rules run (`gameplay/monitor/index.js`). `three/monitor/commands.js` turns a typed line into the lines it prints.

Two things are kept in localStorage: `MONITOR` (the colour theme, one of five: Slate / Amber, Base, Black on white, Contrast yellow, Contrast green; `three/monitor/themes.js`) and `MERIDIAN` (the printed lines, the log and mail, and where each window sits; `store.js`). The monitor's rack also has lamps for power, the server's drives and the game's move, check and draw state, and a keyboard tray that slides out while the camera is at the monitor (`body.js`).

The drawing, layout, command and state code takes the game data as plain objects and loads in Node; the tests are in `client/test/monitor/`. `gameplay/monitor/data.js` holds the pure part on the game's side.

## Themes

A player picks a theme on the settings page (Theme box). It sets the pieces, the board, the table, the highlights, the 3D board and the site's colours together. The choice is kept in the browser (`chess_theme`) and on the account (`settings.theme`, `PUT /api/user/settings/theme`); Home and Settings line the two up the way the language does. The picker is on the signed-in settings page; a browser that never picked one shows Classic, and a stored choice stays after signing out. `client/src/js/gameplay/themes/index.js` holds the list (`THEMES`) and every rule below. Four themes are listed: Classic, Olympus (marble and patinated bronze, cloth knights, verde antico board, travertine table), Armory (steel and blackened iron, silver trim, limestone and slate board, flagstone table) and Club (all maple against all oxblood, bare horse knights, maple and rosewood board, oxblood leather table).

- **Files.** Classic is today's `images/...`. A theme's file is the same path under `images/themes/<id>/`: `white-pieces/`, `black-pieces/`, `board/`, `chess-ui/`, and `3d/` (`blend/pieces.glb`, the six `pieces-*.webp`, `board.jpg`). Image numbers 0–51 and 58–87 follow the theme; the old props (52–57, deprecated, not shown) are always Classic's. The ultrawide table's props are `board/props/` in each theme's folder, with `flame.webp` and `steam.webp` in Classic's only.
- **Fallbacks.** A 2D file a theme lacks loads from Classic, one file at a time (the table behind the board is drawn as the theme's over Classic's). The 3D model and its six textures come from one theme or all from Classic, never mixed; `board.jpg` falls back on its own.
- **Sizes.** Pieces 512×512 with the base centre at (256, 263) and 214 px per square; `chess-board.png` 2293×1938 and `raw-board.png` 1888×1588 (the squares are found from the difference), with the frame plain from 20 to 117 px out from the squares, where the game draws a–h and 1–8; highlights 246×210; `pieces-w/b.webp` 2048²; the other textures and `board.jpg` 1024².
- **Site colours.** `client/src/css/themes.css` sets the 11 colour variables of `tokens.css`'s `:root` per theme on `html[data-theme="<id>"]`; every page calls `applySiteTheme()` right after `startErrorReports()`, which also sets the browser bar colour.
- **Add a theme.** Upload its folder to S3 under `images/themes/<id>/`, add its palette block to `themes.css`, then add `{ id, label, frame3d }` to `THEMES` (and its label to `client/src/js/i18n/es/pages.json`).

## Language

English only for now. Spanish is off until it is finished: `SPANISH_ENABLED` in `client/src/js/i18n/index.js` is true only when `globalThis.CHESS_SPANISH === true`, which the tests set. While it is off the language item is hidden from every menu, and a Spanish choice saved in the browser or on the account goes back to English. The Spanish text stays in `client/src/js/i18n/es/*.json`, and `client/test/i18n/` keeps it working.

## Layout

```text
client/
  src/js/pages/home/home.html  Home markup: Play the AI (level), Play online (five clocks, search timer, Cancel), Open games, the waiting line ("N waiting on you", a link to /friends while invites or friend requests wait), Recent games, Puzzles, site bar, sidebar (On this page: Open games, Recent games / Account: Language, Sign out / Legal)
  src/js/pages/friends/friends.html  Friends markup (/friends): Waiting on you (game invites, friend requests), Your friends (online, offline, requests you sent, Add friend), Challenge (the friend game's board, username or challenge link, More settings, the sent invite), site bar, sidebar (On this page: Waiting on you, Your friends, Challenge / Account: Language, Sign out / Legal)
  src/js/pages/settings/settings.html  Settings markup: Username, Account, Default start settings, User Experience, Theme, Notifications, Friends, Blocked players, Closed games, Delete my account, site bar, sidebar (Language / Sign out / Legal)
  src/js/pages/profile/                Profile page (/u/:username): index.js, profile.html, chart.js (the rating line, its scale, dot, hover tip and label), text.js (record, score, rating caption, trend and result words)
  src/js/pages/leaderboard/            Leaderboard page (/leaderboard): index.js, leaderboard.html
  src/js/pages/experimental/           Experimental page (/experimental, Chess Cards): index.js, experimental.html
  src/js/pages/live/                   Live Games page (/live): index.js, live.html
  src/js/pages/friends/                Friends page (/friends): index.js, friends.html, page.js (the elements and state the other three share), friends.js, invites.js, search.js
  src/js/pages/login/login.html  Login & signup markup: Sign in / Create account switch, the three forms (sign in, Forgot password?, create account), site bar (Puzzles, Analysis, Sign in), sidebar (Language / Legal)
  src/js/pages/login/mode.js  Which form shows (from the path), the page title & the URL when the switch flips
  src/js/pages/guest/guest.html  Guest homepage markup: Play the AI (level, color), Play a friend, Keep your games, Puzzles, board picture, site bar (Puzzles, Analysis, Sign in), sidebar (Language / Legal)
  src/js/pages/play/play.html  Game menu markup, in groups (Current game: Resume / Game actions: Hint, Takeback, Offer Draw, Type a Move, Chat, Monitor / View: Sound, Flip Board, View 2D or 3D, Reset View, Auto Lean, Eval Bar, Download PGN, Copy Watch Link / End the game: Forfeit or Restart or Rematch, Cancel, Review, Replay / Navigation: Home, Analysis, Settings, Language / Account: Exit / Legal). The side panel (#moveList) and the replay bar are in the same file. At game over the Restart group moves under the result
  webpack.config.js          One entry + HTML page each (home, guest, play, analysis, settings, login and the rest; analysis.html is built from play.html's template, licenses.html uses the legal entry), PWA manifest, dotenv, dev proxy (/api, /socket.io, pages). The Stockfish files from the `stockfish` package (`stockfish-19(-single).js` / `.wasm`, `Copying.txt`) are emitted unchanged to `dist/engine/`, never minified (about 99 MB per `.wasm`)
  src/css/nav.css            The menu on every page, as @imports in this order: tokens.css, menu.css, boardMenu.css, siteBar.css
  src/css/tokens.css         The themes (themes.css), the typeface (Ortica Linear, one face in one weight, for everything), the one corner (--r), the colours & the scrollbar
  src/css/menu.css           The menu button and the sidebar it opens from the left (each page's #menuContainer)
  src/css/boardMenu.css      The board pages' menu (3 line button, top left where Home's is, opening a full-screen see-through overlay; when fewer than 260px are free beside the board, on a phone or a desktop, the overlay's first tab is the side panel: Moves, Analysis or Puzzle, in two columns from 700px wide)
  src/css/siteBar.css        The site bar on every regular page (printed from pages/utils/siteBar.js through webpack's templateParameters; fixed at the top: skip link, menu button, Chess wordmark, the page links, Profile & Settings or Sign in; below 800px wide the links become a tab bar at the bottom), the board bar in 2D and loading
  src/css/home.css           Home + guest homepage styles, and the base every regular page shares (the "Wood" look): the slab (a box with a line inlaid 7px in & a key at each corner), keys (buttons with an edge that go down when pressed), wells (fields), the diamond marker
  src/fonts/ortica/          Ortica Linear Regular (Collletttivo, SIL Open Font License 1.1) & its licence text: the site's one typeface, declared in tokens.css & served by the site itself
  src/css/homeLayout.css     Home's two columns (the second column sits beside the first from 1100px) and its head
  src/css/friends.css        The Friends page: Waiting on you and Challenge beside the roster from 1100px, the roster in two columns from 680px of box
  src/css/themes.css         The site colours of each theme
  src/css/style.css          The board pages' layout, imported by pages/play, analysis and puzzles, as @imports in this order: boardFrame.css, chat.css, boardTools.css
  src/css/boardFrame.css     The page, the canvas, the message area, the clocks, the eval bar & the move list's place
  src/css/chat.css           The chat, the side panel's second tab
  src/css/boardTools.css     The move box, the replay bar, the game review & the analysis board
  src/css/panel.css          The side panel's look (#moveList: Moves, Analysis, Puzzle), imported after style.css by pages/play, analysis and puzzles, as @imports in this order: panelBase.css, panelPuzzle.css, panelMenu.css
  src/css/panelBase.css      Its head, sections, the moves, Play against, engine lines, folds and the whole panel scrolling when its content is taller than its room (beside the board and in the menu)
  src/css/panelPuzzle.css    The puzzle: a gauntlet, its card, or unlimited and its form
  src/css/panelMenu.css      The two columns inside the menu from 700px (a wrapped column flex box, so each column stacks on its own)
  src/css/peekSheet.css      The side panel as a peek sheet on phones (a game, /puzzles, /analysis & /replay), loaded after style.css & panel.css
  src/css/gauntlet.css       Puzzle Gauntlets: the box row, the result card & Recent gauntlets' rows (/puzzles, the profile)
  src/css/openGames.css      Home's Open games box and the waiting line
  src/css/login.css          Sign in, Create account & Reset password (/login, /signup), loaded after home.css
  src/css/settings.css       The settings page: folding groups beside "Your table", the sticky preview, loaded after home.css
  src/css/profile.css        The profile & leaderboard pages (/u/:username, /leaderboard): what home.css can't do
  src/css/boardLeft.css      Board on the left (2D, body.boardLeft): the side panel's player rows (name, taken pieces, clock), docked prompts & status lines, Hint & Takeback, two columns (moves beside the chat or the bot's bio), and the sheet layout's clocks in the peek (body.boardSheet)
  src/css/tableProps.css     The candle, deck & coffee on an ultrawide's spare table: sizes in board squares, the flame & steam loops, still under reduced motion
  src/css/board3D.css        The 3D board, its controls hint & ?perf=1 readout, imported by gameplay/three (lazy "three" chunk)
  src/js/pages/
    home/index.js            Open games (opponent, level, color), new solo games, the waiting line to /friends, color dropdowns, the open AI game (Continue / forfeit)
    friends/index.js         The Friends page: invites (accept with the forfeit prompt), the player search, the friend game's board, the socket redraw
    friends/friends.js       The friends list: requests, online and offline rows and their actions, add and challenge a friend
    friends/invites.js       The invite form and challenge link, the invites list, decline and cancel
    friends/page.js          What the Friends page's four scripts share: its elements, its state & one redraw at a time (it imports none of them)
    friends/search.js        The Challenge form's player search: usernames starting with what's typed, pressing one fills the field
    home/notifyPrompt.js     The "Notify me when it's my turn" prompt
    home/waiting.js          The waiting line: counts the game invites and friend requests, hidden while nothing waits
    home/openGames.js        Home's open games rows: board picture, opponent, whose move, settings, time left; your-move games first
    utils/timeSelect.js      A clock select's "180+2" as { initial, increment } (Play online and the invite form)
    home/online.js           Play online (#86): the five clock buttons, the search timer & Cancel, goes to /play/:gameId on matched, a message for busy / replaced / error, seeks again when the socket reconnects. With a friend game open the first press warns and the second forfeits it and searches
    guest/index.js           Guest homepage menu, re-ups an expired session, the guest's game board, Play AI / New game
    settings/index.js        Username (first pick goes Home), account info, saves the Default start settings, Delete my account (two presses, then logout)
    settings/autosave.js     A setting saves as it changes: waits out quick changes, one request at a time, then "Saved" or the reason
    settings/preview.js      "Your table": what the settings do, beside the groups (1024px & up) or as a small board beside the title
    login/index.js           Login & signup (/login, /signup): sign in, create account, Forgot password?, then on to the returnTo
    join/index.js            The join page (/play/:gameId from a challenge link, signed in): who made the link, the seat's colour, Join game; join.html
    analysis/index.js        The analysis page's entry: requires the engine files so webpack emits them, starts freeboard
    puzzles/index.js         The puzzles page's entry (/puzzles): asks for the first puzzle, then starts the board and the panel
    reports/index.js         The reports page (/reports, admins only): the newest 100 chat reports; reports.html
    legal/index.js           The privacy, terms & licenses pages (/privacy, /terms, /licenses): privacy.html, terms.html, licenses.html (its text has a Spanish copy, shown only once Spanish is switched on)
    unsubscribe/index.js     The unsubscribe page (/unsubscribe?t=<token>, a notification email's link): one button turns the email switches off; unsubscribe.html
    play/index.js            Finds the player + game (url or guest localStorage, a missing guest game is made as Random), starts renderCanvas()
    utils/boxNav.js          startBoxNav() (Guest, Home, Leaderboard, Live, Login, Profile, Reports, Signup & Settings: arrows between the boxes, Enter goes in, Escape comes out, fields move then use, the arrow keys still leave a text box in use, the site bar is the row above the boxes: Up from the top boxes goes to its nearest item, Left & Right move along it, Down goes back), boxKeys() (the hook it passes to createNav), watchMoving() (a click, losing focus & other ways of typing into a moving field), rowsOf(), rowStep(), sideStep(), menuRow()
    utils/dropdown.js        startDropdowns() (Home, Settings & Guest: each <select> drawn as a button & list that Enter, Space or a click opens; Up, Down, W & S move & loop, Enter picks, Escape, Backspace or Delete closes; the hidden <select> keeps the value), stepOption(), listAction()
    utils/nav.js             createNav() (opens & closes every page's menu, its keyboard focus, arrow keys, Tab around the page & Left and Right between the page's elements, the game passes hooks), arrowKey() (W, A, S & D are the arrows except where a letter is typed), isMoving() & typedIn() (a field the keys move past, not type in), scrollsPage() (the keys the browser scrolls with, stopped on pages that pass createNav a boxKeys hook: Guest, Home, Leaderboard, Live, Login, Profile, Reports, Signup & Settings), placeBefore() (the 3D monitor's stop, the leftmost), menuItems() (the visible items, remote-only mode uses them too), startNav() (pages without the game or boxes)
    utils/siteBar.js         siteBar() and siteMenuFoot(): the site bar's and the sidebar's foot markup, run by webpack.config.js (Node), plus SITE_BAR_STRINGS for the Spanish tests
    utils/siteBarSession.js  fillSiteBar(): points the bar's Profile link at /u/:username once the player is known
    utils/siteKeys.js        G then a letter goes to a page of the site bar
    utils/menuItem.js        The menu items' states: unavailable, busy (a fill) and hidden
    utils/confirm.js         The two-press confirm for Forfeit and Sign out
    utils/resultReasons.js   How a game ended, as the line under its result
    utils/timeLeft.js        How long a player has for their move in a timed game
    utils/index.js           table background, showCurrentGame() / hideCurrentGame(), fetchOpenGame() / markOpenGame(), loadLevels(), colorText(), loading, holdPageHeight(), showPageWhenDrawn()
    utils/boardPicture.js    drawBoardPicture(): a still of a game's board, drawn like the play page
    utils/sitePage.js        The session part of every signed-in page's start: who is signed in, then sign in again if the session ended, or fill the bar's Profile link
    utils/username.js        The username rule on the client: Create account's check, said as it is typed, & the Friends page's yes or no
    utils/guestGame.js       A guest's one AI game, its id saved in localStorage: the guest page's Play AI & the play page read & save it
    utils/gameText.js        How Home's Recent games & the profile word a finished game: its result & the reason after it
    utils/ratingText.js      ratingText(): a rating's number, with a ? while it's provisional (Home, the profile, the game menu, the names by the clocks)
    utils/boardRefusal.js    A board page whose board never starts (Game not found, analysis & puzzles refusing): the menu open with the reason
    utils/backButton.js      #siteBack in the top bar, the installed app's back button
    utils/reportErrors.js    startErrorReports(): uncaught errors, rejected promises & failed requests to POST /api/client-errors (#194)
  src/js/auth/index.js       login() / logout() / getUser() / refresh() → server auth routes
  src/js/socket/index.js     joinGame() / leaveGame(): friend game socket, watchGames(): Home's socket, startSeek() / cancelSeek(): Play online's search (seek, cancel-seek, matched, seek-ended)
  src/js/i18n/               Translations: index.js (t(), the English text is the key, es/*.json the Spanish), cards.js (card names and rules text), bots.js (the bots' bios & lines)
  src/js/notify/push.js      Push notifications on this device: turnOnPush (permission, /sw.js, the subscription saved on the server) & off
  src/sw.js                  The service worker at /sw.js, registered only when push is turned on: push handlers only, no fetch listener & no cache
  src/js/gameplay/
    clock/                   Timed games' clocks (#85): rules.js (the text & countdown rules), index.js (two HTML elements over the board, yours at the bottom, tenths & a colour under 10 seconds, one low time beep)
    index.js                 renderCanvas() (sets up the canvas, starts once the sprites are in), startGame() (loads the game, joins a friend game, listeners), renderLoop() (runs on requestAnimationFrame, only while something changes)
    state/index.js           game: the state every gameplay file shares, plus the canvas, ctx & the chess.js boards
    images/index.js          preloadImages() / imageProgress(): loads the sprites into images[] (home, guest + play call it)
    sprites/index.js         Every sprite url in image number order + the image numbers (wFrontKingImg = 5, ...)
    layout/index.js          renderBoard(): sizes the canvas & board to the window, draws the table, board & coordinates; resize
    layout/boardLeft.js      The 2D layouts' sizes, no DOM: boardMode picks classic, left (board on the left, side panel 260px to 720px) or sheet (board centred over the bottom peek sheet); the biggest board wins. Past the panel's 720px the spare width is split on both sides
    layout/tableProps.js     The candle, deck and coffee on an ultrawide's spare table (2D), HTML over the canvas (css/tableProps.css); their images load only when they show
    layout/dock.js           Moves the clocks, prompts, status lines & the bot's tag into the panel's slots (or the clocks into the sheet's peek) & back; titles the two columns
    layout/bars.js           How much of the screen the board pages' top bar & the phone's tab bar take
    draw/index.js            drawScreen (handleInitialData): pieces, highlights, slides, taken piece trays & material count, right-click marks & arrows, which way pieces face
    draw/draw.tile.js        One square's moves and piece
    draw/draw.slide.js       A sliding or hopping piece
    draw/draw.layers.js      A piece's sprite layers by its colour & type
    draw/trays.js            How far a taken-piece tray row is drawn below its row (trayNudge)
    draw/facing.js           Facing rules shared by 2D, the slide home and the board picture
    draw/pieceSprites.js     Which sprite each piece type is drawn with
    draw/taken.js            The taken-piece trays
    draw/overlay.js          What the 2D canvas draws over the 3D board (the promotion picker)
    animate/index.js         stepSlide(): where a sliding piece is from the time, knight hop height, the pieces sliding home after Restart & Rematch
    animate/timing.js        The slide speed, hop arc and restart slide timing, shared by the 2D and 3D boards
    input/index.js           Mouse, touch & remote-only mode handlers. On the opponent's turn a drop queues a premove instead of sending a move, or clicking one of your own attacked pieces the held piece reaches (a recapture)
    input/keys.js            Keyboard: remote-only mode's select box, the game's keys, promotion, the 3D card keys
    input/modes.js           listenersFor(): which listeners go on for the mouse, remote-only mode & the read-only board (no page state, the client tests run it)
    input/pickerHit.js       Where the 2D promotion picker's pieces are and which one a click is on
    premove/                 Premoves (#82): rules.js (when one can be queued, where a piece can be premoved, whether it plays), queue.js (the one queued move: queue, clear, fire), clicks.js (what a click does while one can be queued), marks.js (the 3D board's squares), index.js (queue.js on the page's state). No page state in the first four, the client tests run them
    moves/index.js           Loads the game, sends the player's moves, finishes the AI's & a friend's (socket move event), refreshData()
    moves/board.js           What every board's moves share: starting a slide, the move sound, resetting the board to a game from the server
    moves/facing.js          Keeps a game's knight & piece facing lists in step with a move played on the local board
    moves/opponent.js        The opponent's move: fetching it, retrying, and landing its slide
    menu/index.js            Menu buttons, draw offers, Forfeit / Restart / Rematch (loads the new board in place), game over, socketHandlers
    menu/endGame.js          Restart, Forfeit, Rematch, the result title, leaving and Exit
    menu/offers.js           Takeback and draw offers and their prompts, showGameOver
    menu/createOffer.js      createOffer(): one ask, a draw offer or a takeback request: its state, menu item, Accept / Decline prompt & Decline
    menu/shared.js           The elements menu/index.js, offers.js & endGame.js all use (it loads nothing)
    menu/boardBar.js         The board pages' bar in 2D & the menu (in 3D there is no bar)
    menu/tabs.js             The overlay's tabs when the side panel has no room beside the board: the side panel (#moveList.inMenu) or the menu, opened on the tab used last
    menu/toggleLabel.js      A two-state or choice item's name with its current state on the right (Sound On, View 2D)
    menu/connection.js       connectionHandlers(): a friend game's socket dropped or came back, for a player's board & a spectator's: the message & the game read every 5 s while it's down
    status/index.js          The play page's message area (#gameStatus): refused moves, lost connection, server or AI not answering
    status/answer.js         Whether a request to the chess server got a usable answer (no page state)
    captures/index.js        The pieces taken to reach the shown position, from the move history (the 3D room piles them on the desk)
    chat/                    Friend games' chat: a tab in the side panel, or a sheet from the menu's Chat item; rules.js has muting, the unread count and the message list (no page state)
    cards/                   Chess Cards on the client: api.js and store.js (the card routes, the game as last told), flow.js (starts a card game, sends actions), select.js, cards.fog.js and cards.labels.js (what the table lets the player pick, the fog's plays, prompt buttons), cards.drag.js (drags and drops), cards.prompts.js (the prompt box), cards.network.js and cards.state.js, boardShow.js and duelShow.js (what an answer plays on the board and in the duel), statusPref.js (effects or badges setting)
    themes/index.js          THEMES and the theme's file, fallback and site colour rules
    watch/                   The spectator board (/watch/:gameId): index.js follows the game, rules.js decides what a new fetch does
    movelist/folds.js        rememberOpen(): the panel's folds (Opening explorer, FEN and PGN) open or closed as the player left them (localStorage FOLD_EXPLORER, FOLD_LOAD)
    movelist/index.js        The side panel (#moveList): its head (setPanelTitle, the opening), numbered moves, where it fits next to the board (340px wide, into the menu under 260px wide or 140px tall; from 1000px wide boardBeside moves the board right, shrinking it if needed, so the panel keeps 260px), collapsing it (localStorage MOVE_LIST; on /analysis and /puzzles it starts closed and keeps FOLD_MOVES), its keyboard focus & arrow keys. The opening's name (#openingDisplay). In a replay: the current move's highlight (setCurrentPly) & a click jumps there (onMoveSelect)
    movelist/players.js      Board on the left: the panel's top & bottom player rows, their names (a rated game's "Bob 1480?"), taken pieces & the +N lead
    movelist/peekSheet.js    The side panel as a peek sheet on phones: closed it peeks one line, a tap opens it over the board
    movelist/rows.js         moveRows(): the numbered rows & each move's ply (no page state, the client tests run it)
    movebox/index.js         The typed move box (#moveBox): the / key & the menu open it, the menu also closes it, chess.js reads the move, it slides like a clicked move, it lists the legal moves as the player types, it opens at the top right each time, a mouse or finger can drag it while it's open, closing gives focus back & Left or Right leave it with the cursor at that end
    movebox/suggestions.js   What the list shows & when the player can move (no page state, the client tests run it)
    validate/index.js        Backend calls: get game, move, reset, new AI game (newAiGame), AI move, levels, user games, invite, player search, friends, accept, decline, save settings, save username, delete my data
    analysis/index.js        The menu's Hint & the evaluation bar beside the board, from the engine through the server
    ai/index.js              playAi(): asks the server for the AI's move (the server picks and saves it)
    ai/turn.js               The one place that gives the AI its turn (game.aiTurn, read by renderLoop)
    bots/index.js            The AI's bot: botFor(), when it speaks (momentFor, endMomentFor, pickLine). No DOM, tested in client/test
    bots/say.js              Shows the bot beside the board (#botDisplay) & its lines
    renderer/index.js        Picks the 2D canvas or the 3D board (2D is the default; not on a touch-first screen or in remote-only mode yet: can3D(), the menu's View button says "3D touch in progress..." or "3D remote in progress..."). On 3D it keeps the pieces, camera side, highlights & the room's monitor in step with the game
    renderer/renderer.draw.js       drawBoard() and the syncs that set the 3D board to the 2D one (position, highlights, monitor, taken pieces, facings)
    renderer/renderer.lifecycle.js  setView() puts the 3D board up and takes it down, can3D(), a screen turning touch-first, a lost WebGL context
    renderer/renderer.table.js      A Chess Cards game's table on the 3D board (hand, held piece, duel, piles, plaques) and the promotion card pick
    renderer/renderer.state.js      What the renderer's files share
    monitor/index.js         The game's side of the 3D room's monitor: its data, its actions (they press the menu's buttons), what it hides from the page (data-on-monitor) & the menu's Monitor item
    freeboard/line.js        The analysis board's line: every position from a start, the one shown, and what a played move, a FEN or a PGN does to it, and the main line as a PGN (no page state, never changed in place)
    freeboard/tree.js        The side lines (#574): the tree a line runs through, a new move added to it, stepping out of a side line back to the main one (no page state)
    freeboard/sideLines.js   A pasted PGN's side lines read into that tree, chess.js keeps only the main moves (no page state)
    freeboard/treeRows.js    The tree as the move list's rows: the main line in pairs, each side line indented under the pair it leaves (no page state)
    freeboard/board.js       The analysis board's moves: either side moves with chess.js on the line, the Analyze link's path (analysisLink), loading pasted text (no page state, the tests run it on stubs)
    freeboard/index.js       Runs board.js on the page's modules: the stepper, the FEN and PGN fold (remembered open, folds.js) and its message, Copy FEN, Copy PGN and Download PGN, the move sound
    freeboard/enginePanel.js The engine's panel: score (or a sentence in its place while there's none, the .message state), depth, the Max depth slider (10 to 30 in steps of 1, saved) with the meter in its rail (depth / Max depth), eval bar, the best-move arrow and the top 3 lines in SAN (a click plays one's first move, pointing at one or focusing it with the keyboard moves the arrow to it), Stop / Go, stops on a hidden tab (panelView & lineStep decide, createEnginePanel puts it on the page)
    engine/uci.js            The UCI text sent to Stockfish and the info / bestmove lines read back, scores from White's side, a line's moves in SAN (no DOM, no worker)
    engine/index.js          createEngine(): owns the Stockfish Web Worker, one search at a time, the threaded build when the page is cross-origin isolated (falls back to the single-threaded one once), each search to the max depth picked on the panel (20 by default) or until stopped
    replay/index.js          The replay viewer (/replay/:gameId, #78): the bar, its keys, slides forward & back, jumps
    replay/peek.js           A replay's peek sheet line: what a step, the review's line or a stop sets and what the closed sheet says (peekEvent), the idle title (idleResult); no DOM, the tests run it as is
    review/index.js          The game review (/replay/:gameId, Review): asks the chess server every 2 seconds until the review is made (the 10th missed answer in a row ends it), shows the progress, then labels the move list, fills the eval bar, draws the engine's best move and the accuracy
    review/view.js           The review's evaluation graph (click to jump to a move) and each side's accuracy with its inaccuracies, mistakes and blunders
    explorer/view.js         The opening explorer's pure functions: the move rows, the white / draw / black bar, the credit line "Opening data from Lichess"
    explorer/index.js        The Opening explorer panel: asks the chess server only while open, 300 ms after the board stops on a position; a clicked move is played (analysis) or steps forward (replay)
    explorer/page.js         Puts the panel on the analysis and replay pages
    puzzle/index.js          The puzzle panel (#puzzlePanel): status, the unlimited and gauntlet modes, See the move, Next puzzle, the theme list; asks the chess server for the next puzzle and each move
    puzzle/board.js          The puzzle board's moves: the first move slides in, each move is played on the line and sent, the answer slides the reply, solves, fails or puts the move back (no page state, the tests run it on stubs)
    puzzle/themes.js         Lichess's puzzle theme names and labels, shared by /puzzles and Home's Puzzles box
    puzzle/rules.js          Puzzle rules with no DOM: UCI to a move, the player's side
    puzzle/panel.js          The puzzle panel's model: what it says & shows for a state, its peek sheet line, what a gauntlet answer means. No DOM
    puzzle/gauntlet.js       Gauntlet rules /puzzles, Home & the profile share, no DOM: rating ranges & lengths, a card's line, a box's word
    puzzle/card.js           Draws a gauntlet's boxes, a finished gauntlet's card & the range & length lists
    replay/positions.js      Every position of a game with its facing (the server's faceMove), move labels, facePair, stepPlan (no page state, the server tests run it)
    replay/keys.js           replayKeyAction(): what a key does in the replay (no page state, the server tests run it)
    monitor/data.js          Its pure part: actionsFrom(), resultText(), materialText(), plyOf(), startPlyFor(), trimScores(), whoFrom(), offerFrom(). No DOM, tested in client/test
    three/load.js            load3D(): downloads the lazy "three" chunk the first time 3D is turned on
    three/index.js           The 3D board's entry: re-exports mount / unmount and the facing and card table calls, camera, picking and piece slides sit in the files below. Names no chess rules
    three/three.mount.js     mount() / unmount(), the room, the frame loop and the card table it brings up
    three/three.facing.js    Which way a 3D piece faces (as in 2D)
    three/three.table.js     The Chess Cards side of the 3D board: the room's promotion cards and a card game's table, replayed once the room loads
    three/three.idle.js      monitorIdle(): the monitor is on the desk (or there is none)
    three/squares.js         The board's squares: their letters, sizes and world positions (no imports)
    three/board/board.js     The board's frame, gold inlay & labels, and the baize table (the fallback when the room doesn't load)
    three/board/pieces.js    Piece meshes from pieces.glb, blob shadows
    three/board/motion.js    Lifting, dragging, hopping and sliding pieces, putting one on the board and taking it off
    three/board/placement.js A piece mesh made for the scene and stood on its square
    three/board/piles.js     The taken pieces' piles on the desk without the room, their flights, and moving them when the room comes in
    three/board/themeAssets.js  The urls the 3D view tries for the player's theme (the model and textures as one set, board.jpg on its own)
    three/materials.js       Piece & board materials
    three/constants.js       Sizes, timings and the bloom layer shared by the 3D files
    three/animations.js      The ease-in-out curve
    three/bloom.js           Selective bloom: only the status effects glow
    three/camera/            The camera: index.js (zoom, side, glides, the monitor and card views), openingCamera.js (the opening pose), autoLean.js (Auto Lean), camera.lean.js, camera.glide.js, wheelZoom.js
    three/pointer/           Picking: index.js (the pointer on the board), tileHover.js and hoverRules.js (fading pieces that cover it), pointer.monitor.js (the monitor's hits), pointer.cards.js (the cards')
    three/cardTable/         Chess Cards' table: index.js, cardFaces.js, promotionCards.js, tableLayout.js, takenPiles.js and cardTable.hand / duel / piles / buttons
    three/cardLayout.js      Card sizes and spots on the table, and a card face's drawing
    three/statusFx/          Card status effects on the pieces (warded, frozen, shaken, marked, hexed, trapdoor, sigils) or as badges: index.js, one file or folder each, statusFx.lists.js (hover text)
    three/room/room.js       The library room & CRT monitor from library.glb & library-room.glb: detail texture x baked light map, unlit
    three/room/fire.js       The library's fire: swaying flames, embers & the flicker of its light on the room, 30 frames a second
    three/room/clock.js      The library's longcase clock: its hands show the local time, stepping each second, & its pendulum swings
    three/monitor/             The Meridian terminal (see The 3D room's monitor): screen.js (draws it on a canvas for the glass), monitor.js (its state machine), kit.js, windows.js, controls.js, commands.js, events.js, boot.js, store.js, prefs.js, themes.js, body.js (lamps and keyboard tray), screens/ (each window's contents)
    three/pixelFont.js       The monitor's 5 x 7 font. No DOM, tested in client/test
    three/hint.js            The controls hint, the first time 3D opens
    three/perf.js            The ?perf=1 readout
    user/index.js            Converts a dropped tile into a { from, to, promotion } move
    utils/index.js           Per-square tile state
    utils/squares.js         A board square <-> its screen column & row, for either side at the bottom (re-exported by utils/index.js)
```

---

<div align="center">

[Home](../README.md) · **Client** · [Server](../server/README.md) · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

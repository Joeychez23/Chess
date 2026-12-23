<div align="center">

# ♞ Chess

**Canvas chess against Stockfish or a friend, running on AWS.**

[![Play live](https://img.shields.io/badge/play-live-2ea44f?style=for-the-badge)](https://chess.aws-prac-route53.com/)

<a href="https://chess.aws-prac-route53.com/"><img src="board.webp" alt="The chess board on a wooden table" width="560"></a>

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Canvas](https://img.shields.io/badge/HTML5_Canvas-E34F26?logo=html5&logoColor=white)
![Webpack](https://img.shields.io/badge/Webpack_5-8DD6F9?logo=webpack&logoColor=black)
![Express](https://img.shields.io/badge/Express_5-000000?logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB-4053D6?logo=amazondynamodb&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-7B42BC?logo=terraform&logoColor=white)
![Node](https://img.shields.io/badge/Node-24+-5FA04E?logo=nodedotjs&logoColor=white)

**Home** · [Client](client/README.md) · [Server](server/README.md) · [Data service](data-service/README.md) · [Deploy](deploy/README.md) · [Terraform](terraform/README.md) · [Setup & fixes](SETUP.md)

</div>

---

A chess game drawn on an HTML5 canvas (or in 3D, in a library room with a CRT monitor): sprite pieces with shadows and
reflections on a wooden table, sliding moves and move sounds. Play Stockfish at
27 levels, 100 Elo apart, or a friend by username or challenge link.

Every move is checked three times: by chess.js in the browser, by the Express
server, and by the private **data service**, the only code that can touch
DynamoDB, which plays the move on the stored board itself.

**Built with:** vanilla JavaScript, HTML5 Canvas, Webpack 5, Express 5,
Socket.IO, [chess.js](https://github.com/jhlywa/chess.js), and
[Stockfish](https://stockfishchess.org/) through
[chess-engine-api](../chess-engine-api) (with
[js-chess-engine](https://github.com/josefjadrny/js-chess-engine) as backup).
AWS: two EC2 instances, DynamoDB, S3 + CloudFront, most of it in Terraform
([Deploy](deploy/README.md)). Deploy commands and fixes: [SETUP.md](SETUP.md).

## Features

| | |
| --- | --- |
| **Site bar** | Every regular page opens with a bar fixed at the top: the menu button, the Chess wordmark, Puzzles, Analysis, Friends, Leaderboard and Watch (Puzzles and Analysis only when signed out), and Profile and Settings or Sign in on the right. Below 800px wide the links become a tab bar at the bottom. |
| **Themes** | The settings page has four themes, Classic, Olympus, Armory and Club. A theme changes the 2D pieces, board and table, the 3D pieces and board, and the site colours together, and is saved in the browser and on your account. |
| **Canvas** | Board, table and pieces are layered sprites (reflection, shadow, piece). Pieces face the way they last moved, and knights hop. |
| **Moving** | Drag and drop or click to move, with legal moves and check highlighted, or press `/` and type a move like `e4`, choosing from the legal moves it lists. Promote by clicking one of your captured pieces. Touch and a remote-only mode (`REMOTE_ONLY` in `client/src/js/pages/play/index.js`) work too. |
| **Play the AI** | 27 levels, 100 Elo apart from about 600 to full strength ([AI levels](server/README.md#ai-levels)) and a color (Alternate, the default: random at first, then switching each game; Random, White, Black). The server picks and saves the AI's moves. Forfeit ends an unfinished game after a second press, then Restart starts a new game with the same level and color. One open AI game per player. |
| **Chess Cards** | A card game against Card Guy, in 3D only, on the signed-in `/experimental` page. See [Chess Cards](#chess-cards). |
| **Play a friend** | Invite by username with your color. They Accept or Decline on the Friends page (`/friends`), and moves arrive live over Socket.IO. One sent invite and one open friend game at a time; starting another forfeits after a second press. Forfeit asks first. Pick a **Clock** (1+0, 3+2, 5+0, 10+0 or 15+10: minutes plus seconds added per move) for a timed game, #85. It starts after the first move, turns takebacks off, can't be combined with the daily time per move limit, and a rematch keeps it. AI and Chess Cards games have no clock. The clocks sit over the board (yours at the bottom, spectators see both) and show tenths under 10 seconds, with one beep when yours goes under 10 (not when sound is off). The final times stay after the game ends, and Home and Friends show the time control (for example 3+2) in their rows and invites. A move after the flag, any read of the game, or a timer on the server ends it as `timeout`; the server gives back each move's measured lag, at most 500 ms. |
| **Play online** | The **Play online** box on Home has the five clocks (1+0, 3+2, 5+0, 10+0, 15+10). Press one to search for an opponent (a timer and Cancel), and both players go to the game when it's found. Only the same clock is paired, by rating: 100 points apart at first, 50 wider for every 5 seconds waited. The same two players aren't paired twice in a row until both have waited 20 seconds, and blocked players are never paired. A matched game is a friend game with a clock, so it takes your one open friend game slot (Play online never forfeits a game) and has ratings, chat, spectators and rematch as usual. Each side's first move has 30 seconds, otherwise the game is aborted: a draw with no record and no rating change. |
| **Set positions** | An optional FEN in **Start position**. The server refuses broken or finished positions with the reason, and Restart and Rematch keep it. |
| **Captured pieces** | Each side's captured pieces sit beside the board, and a promotion is chosen from yours. |
| **Replay and analysis** | `/replay/:gameId` steps through a finished game on a read-only board (bar, arrow keys, move list). Finished games can show the eval bar. Download PGN is in the game menu. |
| **Game review** | **Review** on Home's finished games, in the game-over menu and on the replay page (`/replay/:gameId?review=1` starts it) has Stockfish check every move of a finished game. It shows its progress, then each move's label in the move list (best, good, inaccuracy, mistake or blunder), the eval bar, the engine's best move as an arrow, an evaluation graph (click it to jump to a move) and each side's accuracy with its inaccuracies, mistakes and blunders. The review is made once, saved on the game, and is not for games against Card Guy or games of more than 400 moves. |
| **Analysis board** | `/analysis` is a free board: move both sides, step back and forward, keep side lines next to the main line, and load, copy or download a FEN or PGN. Replay's Analyze link opens one of your finished games at any move (`/analysis/:gameId`). Stockfish's evaluation, top 3 lines and best-move arrow are computed in your own browser, so nothing is sent to the server. A Max depth slider (10 to 30, 20 at first) sets how deep each position is searched, and the last pick is remembered. Open to guests, in 2D or in the 3D room, where the monitor holds the engine's panel. See [Stockfish license](#stockfish-license) for the engine files. |
| **Opening explorer** | An Opening explorer box in the move list on `/analysis` and on the replay lists the moves played from the position shown in Lichess's opening explorer: games, a white / draw / black bar per move, the opening's name, and two databases (Lichess, Masters). It asks only while open. On the analysis board a clicked move is played; on a replay only the game's own next move is a button. In the 3D room it is the monitor's Explorer window. Open to guests. Opening data from Lichess. |
| **Puzzles** | `/puzzles` has tactics puzzles from the Lichess puzzle database (CC0), open to guests, in two modes. **Unlimited** serves random puzzles of a rating range (12 ranges, Under 800 up to 2800+) and a theme filter of 12 themes (mate in 1, 2 and 3, fork, pin, skewer, discovered attack, sacrifice, hanging piece, opening, middlegame, endgame); nothing is saved. A signed in player can also run a **gauntlet**: 5, 10, 25 or 50 puzzles of one range and theme, one box each, solved or missed. The puzzles are reserved when it starts and are new to that player, and a wrong move ends its box and shows the answer. A finished gauntlet is a result card (boxes, range, theme, accuracy, date) kept 21 days unless the player saves it, and one card can be featured on their public profile. Their own profile lists their recent and saved cards. The server checks every move and the browser gets only the opponent's first move, then one reply per right move; any checkmate counts as right. There is no puzzle rating; game ratings stay Elo. Delete my account removes a player's gauntlets and puzzle history. 2D only. |
| **Spectating** | Watch a friend game from `/watch/:gameId` (Copy Watch Link in the game menu), or pick one from `/live`, which lists up to 50 games being played. Spectators only listen, and the chat is hidden from them. |
| **Game over** | Checkmate, stalemate, insufficient material, the fifty-move rule, threefold repetition, a forfeit, a draw by agreement or running out of time (`timeout`) on the clock or the daily limit. Both boards show the result. |
| **Hints** | In AI games, Hint in the game menu highlights a good move from the engine, and Turn Eval Bar shows who's winning in a bar beside the board. Finished games can show the bar too. Friend games that are still going show neither. |
| **Takebacks** | Takeback in the game menu. AI games, guests too: your last move and the AI's reply go back, with no limit per game. Friend games: your opponent can accept or decline, once per move, and the next move cancels it. Accepted, your last move goes back, and their reply if they made one, up to 3 per game. The invite can turn them off. |
| **Premoves** | While it's your opponent's turn (a friend or the AI), drag one of your pieces, or click it and then a square, to queue your next move. Its two squares turn blue and the piece stays put. It plays by itself the moment their move lands, or disappears without a word if it's no longer legal. One at a time: queueing another replaces it. A pawn reaching the last rank asks for its piece when you queue it. Cancel with a right click on the board or a click on a square that holds none of your pieces (in remote-only mode, Escape). To premove a recapture onto a square your own piece stands on, drag (a click on your own piece picks that piece up instead). Not in Chess Cards games. |
| **Chat** | In a friend game the move list panel has a Chat tab (in a window with no room for the panel, Chat is in the game menu). Type a message or press a quick one ("Good luck", "Good game", "Nice move", "Thanks"); the tab counts unread messages. Listed words are starred out and links are shown as `[link]`. From the panel you can mute your opponent for the game, report a message or the player, and block them. A blocked player can't chat with you, send you a friend request or invite, open your challenge links or ask for a rematch; unblock on the settings page, where Chat can also be set to quick messages only or off. Spectators never see the chat. Not in AI or Chess Cards games. |
| **Notifications** | Email and browser push for three things: a friend invited you, it's your move in a friend game, and a move's deadline is close (4, 12 or 24 hours ahead for 1, 3 and 7 day games). The settings page's Notifications box has a switch per event and per channel. Email is off until you turn it on, only goes to a verified address, waits 15 minutes after a move and is at most one per game and player every 6 hours; every email has an unsubscribe link that works signed out. Push is turned on per device from the settings page or Home ("Notify me when it's my turn"); the browser only asks after that press. On an iPhone, add the site to the Home Screen first (iOS 16.4 on). |
| **Languages** | English only for now: Spanish is switched off until it is finished (`SPANISH_ENABLED` in `client/src/js/i18n/index.js`), the language item is hidden from the menu, and a saved choice of Spanish goes back to English. The Spanish text is written for pages, the game screen, the 3D monitor, card names and rules, bot lines, server messages and the Privacy and Terms pages, and the tests keep it working. Chess notation, usernames and typed chat stay as they are. |
| **Draw offers** | Offer Draw in the game menu, once per player per move. Your opponent can accept or decline, and the offer ends with the next move. The AI always accepts until both sides have made their first move, then only when it isn't ahead. |
| **Rematch** | Both players press within 5 minutes and a new game loads on both boards. The first sees "Waiting for <name>" with Cancel, and hears if the other player leaves. "Can't rematch" when either is in another friend game, or that rematch expired. |
| **Ratings** | Elo from 1500. Only finished friend games (both sides moved, not from a set position) count. Shown on Home and in a friend game's menu. |
| **Usernames** | 3 to 20 letters, numbers, `_` or `-`, unique in any capitals, some reserved. Picked on Settings after the first sign-in. |
| **Profiles and leaderboard** | `/u/:username` shows a player's rating, record, rating history and last 20 finished games; `/leaderboard` lists the 50 highest rated players with 10 or more rated games. Both need a sign-in. |
| **Friends** | The signed-in `/friends` page: Waiting on you (game invites and friend requests to answer), Your friends (online first, then offline, with the requests you sent and Add friend) and Challenge (invite by username or make a challenge link). Each friend has Challenge (fills in the invite) and Watch while they play. Home shows one line, "N waiting on you", linking to `/friends` while something waits. Remove a friend from their profile. |
| **Settings** | `/settings`: username, account, default start settings, and Delete my account (deletes your Auth0 login, forfeits your games, deletes your row, frees your username and anonymizes your finished friend games). `/privacy` and `/terms` hold the policies. |
| **Guests** | Play the AI without an account: one game, kept to the browser that made it. |
| **Mobile** | Portrait and landscape layouts, and iOS audio unlocks on the first tap. |

## 3D board

The board is 2D by default, on every device. To turn on 3D, open the game menu and press **View: 3D**; **View: 2D** switches back. Your choice is saved in your browser, and 2D players never download the 3D code.

**Controls**
- Mouse: left-drag moves a piece, or pans when it starts off a piece. Right-drag rotates and the wheel zooms, eased over a few frames; the camera glides to a stop.
- Touch (a touch screen on a desktop-class browser): drag moves a piece, two fingers rotate and pinch zooms.
- Keyboard: press `/` and type a move, as on 2D.
- **Reset View** in the game menu puts the camera back, and **Flip Board** turns it to the other side.

**The room:** with 3D on, the board sits in a library with a fire and a longcase clock, and a CRT monitor across the board shows the opponent's face and doubles as the game's menu ([client README](client/README.md#the-3d-rooms-monitor)).

**Supported browsers:** any desktop browser with WebGL 2, which includes current Chrome, Edge, Firefox and Safari 15 or later. 3D is not offered yet on phones, tablets or in remote-only mode.

**Fallback:** if WebGL isn't available or the 3D code can't download, you stay on 2D and a message says why. If the browser loses the 3D board's WebGL context, the board comes back on its own; after 3 losses within 2 minutes it switches to 2D. See [ACCESSIBILITY.md](ACCESSIBILITY.md) for screen readers and reduced motion.

## Chess Cards

A card game against Card Guy, the card-playing bot. It needs an account and WebGL, and it is always shown in 3D. It is off on touch-first devices (phones and tablets), which have no 3D view yet. Pick Card Guy's level (the same 27 levels as Play the AI, shown by Elo) and your color on the `/experimental` page, linked from the menu of every signed-in page under More. A card game and an AI game share the one open AI game per player: starting one forfeits the other after a second press.

- **Your hand:** a King card (kept unless a curse takes it), 5 move cards, 1 active card, and sometimes 1 passive card. A move card lets you move one piece of its type. The Knight / Bishop card moves a knight or a bishop. You take one action a turn: play a move, play your active card, or place your passive card. Before it you may also drop your own placed cards for free. Your hand refills at the end of the turn.
- **Free discard:** before your action and not while in check. Discard one move card; the next move card you discard, this turn or a later one, draws 1 move card at random. At most 2 move cards a turn. Or discard your active card, or reroll your passive. One kind a turn.
- **King skulls:** you start with 3. A king move that only its own Frozen, Shaken or Hexed status would block costs one, and the game asks first. A lost turn while you are in check costs one, and so does a check from the first move of the other side's two-move turn. With none left, that second move may take your king, and so may the move after a turn you lose in check. The Hunger curse is the exception: it takes no turn while you are in check with no skull left.
- **Ability cards:** active cards (played in place of a move), passive cards (placed face up in Board Effects, at most 3 waiting and a 4th replaces the oldest, they fire once when their condition is met), curses (put in your hand by the other side's cards) and enchantments (rings and effects that stay on the board until they end). Pieces can be Warded, Frozen, Shaken, Marked or Hexed.
- **No skipping:** there is no skip action, so no skip forfeit.
- **Controls:** drag a piece to a square, or click the piece then the square. With the mouse, drag a card to your active spot, passive pile or discard pile to play or discard it; a tap or the keys use the prompt's buttons instead. Keys: arrows step through the hand, pieces and piles, Enter lifts or plays, Escape cancels. There is no typed `/` move. On a touch screen, tap only: a finger drag does not move pieces.

## How it works

1. **Page.** The server picks the page from the session cookie ([Pages](client/README.md#pages)).
   A guest's game id lives in localStorage (`GUEST_GAME_ID`) and is also their
   player id; a signed `guest_game` cookie keeps it to that browser.
2. **Load.** `renderCanvas()` loads every sprite, then `GET /api/chess/game/:gameId`
   (board, your color, the opponent). A guest without a game gets one first.
3. **Render loop.** About 33 fps, drawing only when something changed.
4. **Your move.** chess.js checks it, then `PUT /api/chess/game/:gameId`
   `{ move: [from, to], promotion }`. A refusal puts the board back. A move that
   ends the game returns `state: "CLOSED"`, `winner` and `reason`.
5. **AI move.** `POST /api/chess/game/:gameId/ai-move`: the server asks Stockfish
   at the saved level, checks and saves the move, and returns it. Asking again
   returns the same move.
6. **Friend's move.** The server emits `move` to the game's Socket.IO room, and
   the other client fetches the game and animates `prev_move`. After a
   reconnect it fetches once in case it missed something.

## Quick start

Requires Node 24+ (the server).

Install, then fill in the `.env` files ([client](client/README.md#setup), [server](server/README.md#setup), [data service](data-service/README.md)).
The copy below skips a `.env` that already exists, so it won't wipe your secrets.

```bash
npm ci                                                         # client (Webpack)
(cd server && npm ci && { [ -f .env ] || cp .env.example .env; }) # chess server
(cd data-service && npm ci && { [ -f .env ] || cp .env.example .env; })
```

Before starting, in the `.env` files:

- Set `CLIENT_URL=http://localhost:3002/` in `server/.env`, or login and logout
  are refused as coming from another site.
- Set the same `DATA_SERVICE_SECRET` in `server/.env` and `data-service/.env`
  (the command to make one is in `data-service/.env.example`).
- Make the session key pair: `SESSION_PRIVATE_KEY` in `data-service/.env`,
  `SESSION_PUBLIC_KEY` in `server/.env`
  ([Making the session keys](data-service/README.md#making-the-session-keys)).
  With the placeholders, both processes exit on start.

Then run the three processes in separate terminals and open http://localhost:3002.

```bash
cd data-service && npm run dev   # terminal 1: data service on http://127.0.0.1:8090
cd server && npm start           # terminal 2: chess server on http://localhost:3001
npm run dev                      # terminal 3: client on http://localhost:3002
```

`npm ci` installs the versions in the committed `package-lock.json`; add a
package with `npm install` in its folder and commit the lock file with it.

## Docs

| README | What's in it |
| --- | --- |
| [client/](client/README.md) | `client/.env`, the images and audio on S3, the run commands, every page, the Socket.IO client |
| [server/](server/README.md) | `server/.env`, the server tests, auth, the chess API, Socket.IO events, the AI levels |
| [data-service/](data-service/README.md) | Request signing, every data service route, the session keys, stored data, the data service tests |
| [deploy/](deploy/README.md) | The AWS deploy, step by step, and updating it |
| [terraform/](terraform/README.md) | The AWS resources, restoring a table, the data service instance and its upkeep windows |
| [SETUP.md](SETUP.md) | Deploy commands and a fix for each error |
| [GitHub wiki](https://github.com/Joeychez23/Chess/wiki) | Longer guides: architecture, gameplay, 3D board, Chess Cards, social features, deployment |
| [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [ACCESSIBILITY.md](ACCESSIBILITY.md) | Contributing, reporting security problems and the session key rules, accessibility |

## Project layout

```text
client/          The browser game: pages, canvas gameplay, Socket.IO client (client/README.md)
server/          Express + Socket.IO: pages, auth, the chess API, the AI (server/README.md)
cards-engine/    The Chess Cards rules engine (cards, hands, statuses), shared by the server and the browser
data-service/    The only code that reads and writes DynamoDB, on a private instance (data-service/README.md)
deploy/          The deploy script, systemd units and the nginx site (deploy/README.md)
terraform/       The AWS resources (terraform/README.md)
.github/
  workflows/ci.yml           GitHub Actions: server tests (with the data service), data service tests, the client tests, the client build, Oxlint and npm audit on every pull request
  workflows/codeql.yml       CodeQL scan of the JavaScript on every pull request and weekly
  dependabot.yml             Weekly update PRs for the npm packages and the pinned GitHub Actions
.oxlintrc.json    Oxlint config for the whole repo (npm run lint); five rules warn, the rest are errors and fail CI
```

## License

Proprietary, all rights reserved: see [LICENSE](LICENSE). To contribute, see
[CONTRIBUTING.md](CONTRIBUTING.md), and report security problems as described in
[SECURITY.md](SECURITY.md). Third-party packages keep their own licenses, and
Stockfish's code isn't in this repo (see below).

## Stockfish license

The AI plays with [Stockfish](https://stockfishchess.org/), free software by
the Stockfish developers, distributed under the
[GNU General Public License version 3](https://github.com/official-stockfish/Stockfish/blob/sf_19/Copying.txt)
(GPL v3). Whenever Stockfish is distributed, the license and the full source
code (or a link to it) for that exact binary have to go with it, and any
changes to its source have to be released under GPL v3 too.

- **This repo contains no Stockfish code, but the build adds the engine for
  the analysis page.** It takes unmodified files from the npm package
  [`stockfish`](https://github.com/nmrugg/stockfish.js/tree/v19.0.1) 19.0.1
  (stockfish.js by Nathan Rugg, a WebAssembly build of Stockfish 19, GPL v3)
  and serves them from `/engine/` on `/analysis`: `stockfish-19-single.js` and
  `.wasm` (single-threaded), `stockfish-19.js` and `.wasm` (multi-threaded,
  used only when the page is cross-origin isolated, see
  [`ANALYSIS_ISOLATED`](server/README.md#setup)), `stockfish-19-lite-single.js`
  and `.wasm` (about 2 MB and weaker, offered when a full build takes too long
  to load), with `Copying.txt` beside
  them. They run in a Web Worker, and the site's code only exchanges UCI text
  with them. `/licenses` says so on the site and links the sources:
  [stockfish.js 19.0.1](https://github.com/nmrugg/stockfish.js/tree/v19.0.1) and
  [`sf_19`](https://github.com/official-stockfish/Stockfish/tree/sf_19). Each
  full engine `.wasm` is about 99 MB; a visitor downloads one only on `/analysis`,
  and `npm install` adds about 200 MB for the package.
- **The AI opponent** still uses the server's engine: the chess server asks the
  [chess-engine-api](../chess-engine-api) service for moves. That service runs
  Stockfish built, unmodified, from the official
  [`sf_19` source](https://github.com/official-stockfish/Stockfish/tree/sf_19)
  (see the Stockfish license section in its README).
- **The EC2 instance's AMI has a Stockfish binary in it.** Keep it private.
  Sharing it, or making it public, distributes Stockfish, and then
  `Copying.txt` and a link to the `sf_19` source have to go with it.
- **The local `stockfish/` folder** (the unmodified Stockfish 17.1 source and
  a build of it; the [AI levels](server/README.md#ai-levels) are measured on a local build of 19 now) is in `.gitignore`,
  so it's never committed. If you share it, or a binary built from it, keep
  its `Copying.txt` and source with it.

---

<div align="center">

**Home** · [Client](client/README.md) · [Server](server/README.md) · [Data service](data-service/README.md) · [Deploy](deploy/README.md) · [Terraform](terraform/README.md) · [Setup & fixes](SETUP.md)

</div>

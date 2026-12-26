# Server

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · **Server** · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

---

## Setup

`server/.env` (see `server/.env.example`):

| Variable | Purpose |
| --- | --- |
| `API_PORT` | Server port: `3001` on your Mac (`npm run dev` proxies to it), `8080` on the EC2 instance |
| `AUTH0_ISSUER_BASE_URL_ORIGIN` | Auth0 tenant domain |
| `AUTH0_CONNECTION` | Database connection players log in with (`auth0-default-connection`) |
| `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` | Auth0 app used for login and the Management API (`read:users`, `delete:users`) |
| `SESSION_PUBLIC_KEY` | The public half of the data service's session key, multi-line in double quotes ([Session keys](../data-service/README.md#session-keys-252)). The server checks session and guest tokens with it but can't make one |
| `SESSION_PUBLIC_KEY_NEXT` | Optional. Only while the key is being changed: tokens signed with the new key are accepted too |
| `CLIENT_URL` | Optional. Where the game is served, the only origin API writes and sockets accept. Defaults to `http://localhost:API_PORT/` |
| `CHESS_ASSETS_URL` | Optional. Where the client loads its sprites, sounds and favicons from (the same value as in `client/.env`), allowed by the content security policy. Defaults to `https://assets.chess.aws-prac-route53.com` |
| `ENGINE_URL` | Optional. The Stockfish engine API the AI asks for its moves. Defaults to `https://engine.aws-prac-route53.com/v1` (what your Mac uses). On the EC2 instance it's `http://127.0.0.1:3001/v1` |
| `ANALYSIS_ISOLATED` | Optional, off unless `true`. Sends `Cross-Origin-Embedder-Policy: require-corp` on `/analysis`, `/analysis/:gameId` and the `/engine/` files only (`Cross-Origin-Opener-Policy: same-origin` is already on every response), so the analysis page is cross-origin isolated and runs the multi-threaded engine, which needs `SharedArrayBuffer`. Without it, or in a browser that isn't isolated, the single-threaded engine runs. Turn it on in this order: (1) `terraform apply` in `terraform/aws-enviroment`, which adds `Cross-Origin-Resource-Policy: cross-origin` to the assets CloudFront response headers policy; (2) check an asset: `curl -sI https://assets.chess.aws-prac-route53.com/images/board/table.webp \| grep -i cross-origin-resource-policy` should show `cross-origin`; (3) wait a day: browsers cache the assets for one day, and a copy cached before step 1 has no `Cross-Origin-Resource-Policy`, so for those visitors the analysis page would not draw; then set the flag and restart the server; (4) on `/analysis`, `crossOriginIsolated` is `true` in the console and the images, sounds and table load. With the flag on before step 1, everything the analysis page loads from CloudFront is blocked (the pieces, the board and table, the sounds), so the board does not draw at all. It works on a production build only (`npm run build`), not under `npm run dev`. The search uses one thread less than the device has cores, 8 at most, and runs until Stop is pressed |
| `LICHESS_TOKEN` | Optional. A Lichess personal access token with no scopes (made at lichess.org/account/oauth/token). Lichess's opening explorer answers 401 without one, so without it `GET /api/chess/explorer` answers `503` and never calls Lichess. The server sends its public URL (`CLIENT_URL`) as the User-Agent, as Lichess asks |
| `CHAT_ENABLED` | Optional. `true` turns in-game chat on; anything else (or leaving it out) is off: no Chat tab, and the chat event and route answer 403 |
| `ADMIN_PLAYER_IDS` | Optional. Comma-separated player ids (the Auth0 id without `auth0|`) who can open `/reports`. The data service needs the same list in its own `.env` |
| `EMAIL_FROM` | Optional. The notification emails' sender, e.g. `Chess <notify@chess.example.com>`, on the domain SES verified. Email is on only with this and `NOTIFY_SECRET` |
| `SES_REGION` | Optional. The region of the SES identity (defaults to `us-east-1`) |
| `NOTIFY_SECRET` | Optional, at least 32 characters. Signs the emails' unsubscribe links; changing it breaks the links already sent |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Browser push is on only with all three. Make the pair once with `npx web-push generate-vapid-keys`; the subject is `mailto:<an address>` or the site's URL |
| `DATA_SERVICE_URL` | Optional. Where the data service answers. Defaults to `http://127.0.0.1:8090` (`npm run dev` in `data-service`). On AWS it's the data service's private IP |
| `DATA_SERVICE_SECRET` | Signs every call to the data service. The same value as `DATA_SERVICE_SECRET` in `data-service/.env`, at least 32 characters (the command is in `.env.example`) |
| `CARDS_TEST_SEED` | Optional, never in production. A whole number (0 to 4294967295): every new Chess Cards game is dealt from it, so a dev server deals one known game. Ignored when `NODE_ENV` is `production` |

The server doesn't touch DynamoDB. Every read and write of the games and players
goes through the data service ([Data service](../data-service/README.md)), which uses the AWS
credentials on its machine: `~/.aws` locally (`aws configure`), or its instance's
IAM role on AWS, with read/write access to `chess_db`, `user_db`, `report_db` and `puzzle_db` in us-west-2
(`DYNAMODB_REGION` in `data-service/.env`).

## Tests

```bash
npm ci                         # the root install: the tests load client modules and the card engine, which resolve chess.js from here
(cd data-service && npm ci)    # the server tests start the real data service
(cd server && npm ci && npm test)          # every server/test/**/*.test.js, Node's built-in test runner
(cd data-service && npm test)              # every data-service/test/**/*.test.js
```

The tests need no AWS account, Auth0 tenant or engine, and no `.env`:
`test/helpers/env.js` sets test values (with new session keys and a stand-in
Auth0 key each run, `data-service/test/helpers/keys.js`), and `test/helpers/server.js` starts the
real `/api` and page routes on a random port with the real data service next to
it, on its in-memory tables (`data-service/test/helpers/fakeDynamo.js`). So every
test goes server → data service → tables, like the live site. Auth0 and the
engine are answered from test data.

| File | What it covers |
| --- | --- |
| `engine/validate.test.js` | Move rules, piece facing (knights, castling, captures, promotions) and the end-of-game checks, threefold repetition too. The client and the server pin the same `chess.js` version |
| `engine/ai.test.js` | The 27 AI levels and their settings, the 8 old levels mapping to them, the low levels overlooking moves (only seen moves are searched, always a legal move), the engine call, mixed depths and the js-chess-engine fallback |
| `engine/analysis.test.js` | The analysis route: the engine's move and evaluation, AI and finished games only, the cache by FEN, one request at a time per game, finished boards without the engine, the engine failing, and the limit |
| `game/drawOffers.test.js` | Draw offers: a friend accepting or declining, one per player per move, a move ending the offer, the socket's events, and the AI answering from either side, with the engine down too |
| `engine/openings.test.js` | Opening names (`utils/openings.js`, the data in `data/openings/`): the lookup, other move orders, the name getting more specific and staying once the game leaves the book, player and AI moves, a move that ends the game, a failed save, a new game, and Home's rows |
| `game/takeback.test.js` | The takeback route: two moves or one, guests, set positions, the opening going back, and each refusal changing nothing. Friend games: request, accept and decline, once per move, a move cancelling, the limit and the invite's setting |
| `game/undo.test.js` | Taking back moves: captures, promotions, castling, en passant, knight and sideways moves, several moves, set positions, a random game, and the undos that are refused |
| `service/dataClient.test.js` | The data service down, too slow (3 seconds for a read, 10 for a write) or refusing the signature: 503 "Try again in a moment". A move, forfeit, accept or rematch that saved but answered too late is read back: the player gets what was saved and the other player is told. Accepting an invite from an inviter who's in another game drops it without forfeiting the player's own game |
| `security/auth.test.js` | Signing in through the data service: `GET /api/auth/login` going to the login page, the login's cookies, a forged `id_token` getting no session, refresh and resume, logout signing out every device, Delete my account ending the session. Only tokens the data service signed: another key's, HS256, `none`, expired or changed ones are refused, the next key during a change is read, and a guest cookie from before #252 gets a new game |
| `game/games.test.js` | The `/api/chess` routes: guest and signed-in AI games, friend invites through rematch, an email invite answering the same with or without an account, and the sign-in checks |
| `security/rateLimit.test.js` | Guest games only answer the browser with their `guest_game` cookie, a guest whose game id is `CHESS_AI` or a player's id can't touch that player's AI game, and the new game limits (per session, IP and site) |
| `game/rating.test.js` | The Elo math, which games are rated, and the ratings Home and the game menu get (`rateGame` itself is in the data service's tests) |
| `game/startPosition.test.js` | Set positions: the FEN checks, the facing lists from a position, AI and friend games from one, and Restart and Rematch keeping it |
| `pages/settings.test.js` | The settings page's Default start settings and Delete my account |
| `service/monitoring.test.js` | `GET /api/health` (a slow engine counts as down in time, the answer is kept, it never says why), the log lines the alarms match, and browser error reports from `reportErrors.js` to the log line: limited, cut short, and unable to set off an alarm |
| `service/shutdown.test.js` | `SIGTERM` on the real `index.js`: a running request finishes before the exit, a new one is refused, and an open socket reconnects to the next start |
| `game/friends.test.js` | Friends: requests saved on both rows and pushed to both players, every refusal, full lists, the rate limit, names only with who's online, a rename, and Delete my account leaving nothing on a friend's row |
| `security/username.test.js` | Usernames: claiming one, taken in any capitals, two claims at once, renaming and changing capitals, the rules and reserved names, Delete my account freeing it, Home sending a player without one to `/settings`, and the names on invites and rematches |
| `game/clock.test.js`, `clockLag.test.js`, `clockTimers.test.js` | Timed games: the clocks on every game response, the time control on invites and challenge links, a move after the flag answering "Game is over", the `rtt` lag measure, and the server timer that closes a game nobody is moving in |
| `game/deadline.test.js`, `deadlineWarnings.test.js` | Days per move: the deadline closing a game as a timeout on the next read, and the warnings sent to the side to move |
| `game/matchmaking.test.js`, `seeks.test.js`, `seekSocket.test.js`, `abortStrikes.test.js` | Play online: the queue (clock, rating window, closest rating, repeat opponents, blocked pairs), the wait after letting a game abort, the seek handlers and the pairing tick, and two players matched over real sockets |
| `game/watch.test.js`, `watchSocket.test.js` | Spectating: the read from white's side, the games that can't be watched, the live list, a read that closes a game on time telling both players (a refused spectator's too), and the watch room |
| `engine/explorer.test.js`, `game/explorerRoute.test.js` | The opening explorer: the cache, the one-at-a-time Lichess calls and the waits after a refusal, and the route's answers and limits |
| `engine/puzzle.test.js`, `game/puzzleRoute.test.js` | Puzzles: what the browser is sent, checking a move, and the two unlimited routes (no rating, nothing saved) |
| `engine/review.test.js`, `reviewQueue.test.js`, `game/reviewRoute.test.js` | Game review: move labels and accuracy, the queue, and the route's 200, 202 and refusals |
| `engine/pgn.test.js` | The PGN download, read back with `chess.js` |
| `game/chat.test.js`, `chatFilter.test.js`, `chatLimits.test.js`, `chatSocket.test.js`, `reports.test.js` | In-game chat, its word filter and flood limits, the settings, reports and blocks, and the admin reports list |
| `game/notify.test.js`, `notifyHooks.test.js`, `emailText.test.js`, `service/notifyRoutes.test.js`, `push.test.js`, `email.test.js`, `security/unsubToken.test.js` | Email and push notifications: who gets what and when, the routes, the unsubscribe link, and the sending code with fakes |
| `game/profile.test.js`, `challenge.test.js`, `alternateColor.test.js` | Profiles and the leaderboard, challenge links, and the Alternate start color |
| `security/csrf.test.js`, `securityHeaders.test.js`, `service/auth0.test.js`, `socket.test.js` | The origin check on writes, the response headers, the Auth0 calls, and socket sessions |
| `cards/`, `cardGuy/` | Chess Cards: the rules engine in `cards-engine/` (cards, curses, passives, duels, fog, a fuzz run) and Card Guy's choices, plus the `/api/chess/cards` routes |
| `pages/` | The page routes (sign in, analysis, replay, friends, `/experimental` and the legal pages), each page's site bar values in the webpack config, and the replay viewer's positions. The client modules' own tests (the site bar, the board menu and navigation, Home) are in `client/test/` |

GitHub Actions (`.github/workflows/ci.yml`) runs the server tests, the data
service tests, the client tests, the client build, Oxlint and `npm audit` on every
pull request and every push to `main`.

## Auth

Auth0 only runs on the server. The browser never sees an Auth0 token or the
client secret. Players sign in on our `/login` page with Auth0's password grant,
which doesn't start an Auth0 session, so there's no Auth0 login page or logout.

| Route | What it does |
| --- | --- |
| `GET /api/auth/login` | Redirects to `/login` for old links and the game menu's Exit, keeping `?returnTo=/play/:gameId` (only paths on this site) |
| `POST /api/auth/login` | JSON `{ email, password, returnTo? }` password login: looks the player up through the Management API (`getAuth0User`, which replaced the `user` lambda), then the data service checks Auth0's `id_token` and signs the session (`POST /session/login`). Returns `200`, `400`, `401`, `403`, `429` or `503`; limited to 20 per IP per 30 seconds and 10 per email per minute. Requires the client `Origin` and `application/json` |
| `POST /api/auth/signup` | JSON `{ email, password, screenname, first_name, last_name, returnTo? }` from the signup page. Makes the Auth0 account (Auth0 sends the verification email), signs in like a password login and claims `screenname` as the username; a username someone has is left for the settings page. Returns `200`, `202` (account made, sign in to play), `400`, `403`, `429` or `503`; limited to 5 per IP (then 1 every 5 minutes) and 5 per email per minute. Same `Origin` and `application/json` checks as login |
| `POST /api/auth/forgot` | JSON `{ email }` from the login page. Asks Auth0's `/dbconnections/change_password` to email a reset link, which opens Auth0's reset page. Answers `200` "If there's an account for that email, we've sent a reset link" with or without an account, or `400`, `403`, `429`, `500` or `503`; limited to 5 at once per IP and 3 at once per email, then 1 every 5 minutes for each. Requires the client `Origin` and `application/json`. In Auth0, style the reset page under Branding and set the Change Password email template's Redirect To to `/login` |
| `POST /api/auth/refresh` | Re-ups the session: the data service checks the refresh token and signs a new access + refresh token |
| `GET /api/auth/resume` | Where `/play/:gameId` sends a signed-out player (the page can't see the refresh token). A valid refresh token re-ups the session and goes back to `?returnTo=`, otherwise it goes to `/login?returnTo=` |
| `POST /api/auth/logout` | Ends the session on every device (the data service clears the session id on the player's row), clears the cookies and answers `200`, and the page goes Home. Only from our own page (`Origin` / `Sec-Fetch-Site`, #297); a `GET` is `404` |
| `GET /api/user` | The signed-in user, and `username` from their `user_db` row (`null` until they pick one), or `401` |
| `PUT /api/user/settings` | `{ ai_level, ai_color, friend_color }`, the settings page's Default start settings. A level that isn't one of the [AI levels](#ai-levels) gets the default (1-8, the levels from before, become the closest of today's) and a color that isn't `w`, `b`, `random` or `alternate` is `alternate`. Returns `{ settings }` as saved. `GET /api/chess/user/:userId` returns them as `settings` |
| `PUT /api/user/username` | `{ username }`, the settings page's Username: 3 to 20 letters, numbers, `_` or `-` (spaces around it are dropped), not reserved, and nobody else's in any capitals. Returns `{ username }` as saved, `400` with the reason when it can't be used, or `409` "That username is taken" |
| `PUT /api/user/settings/status-display` | `{ status_display }`, `"effects"` or `"badges"`: how a card game draws statuses. `400` "Invalid status display" |
| `PUT /api/user/settings/language` | `{ language }`, `"en"` or `"es"`: what the account's emails and push are written in. `400` "Invalid language" |
| `PUT /api/user/settings/theme` | `{ theme }`: the account's board and piece theme, which a new device starts on. An id of lowercase letters, digits and dashes, 1 to 24 long (the client knows Classic, Olympus, Armory and Club). `400` "Invalid theme" |
| `GET /api/user/search?q=` | The Friends page's player search: up to 10 usernames starting with `q` (2 or more characters), in any capitals, as `{ usernames }`. Never an email or Auth0 id. `429` with `Retry-After` when a limit is hit (`SEARCH_LIMITS` in `middleware/rateLimit.js`) |
| `GET /api/user/friends` | The Friends page (and Home's waiting line): `{ friends: [{ username, online, watch_game_id }], sent: [{ username }], received: [{ username }], blocked: [{ username }] }`, sorted by name. A blocked player with no username is `{ username: null, ref }`, last. Names only, never an email or Auth0 id. `online` means a socket is open now (on Home, Friends or in a friend game), read when this is asked. `watch_game_id` is their friend game anyone can watch (Watch, "In a game" on the roster), or `null` |
| `POST /api/user/friends/request`, `/accept`, `/decline`, `/cancel`, `/remove` | `{ username }`, in any capitals. Saved on both players' `user_db` rows in one transaction, and both get the socket's `friends`. `400` for your own name, `404` for a name nobody holds or a request that's gone, `409` with the reason (already friends, already asked, a full list: 50 friends, 25 requests each way), `429` with `Retry-After` when a limit is hit (`FRIEND_LIMITS` in `middleware/rateLimit.js`) |
| `DELETE /api/user` | Delete my account: deletes your Auth0 login, forfeits your open friend game (your friend wins and their board shows it) and your open AI game, cancels your sent invite, declines the invites you got, takes you off everyone's friend lists and requests, then deletes your `user_db` row and frees your username. Your friend games stay in `chess_db` with your name replaced by `Deleted player`, and your finished AI games are deleted 25 days later. Auth0 goes first: if it refuses, nothing changes, and a failure later on can be retried. `429` with `Retry-After` when a limit is hit (`ACCOUNT_DELETE_LIMITS` in `middleware/rateLimit.js`) |

The session is two JWTs in httpOnly cookies: an access token (15 minutes)
checked on every request, and a refresh token (7 days) that's only sent to
`/api/auth`. When `/api/user` returns `401`, the client calls
`/api/auth/refresh` once and uses the user it returns. Checking a session is a
signature check on the server, so startup doesn't wait on Auth0.

Only the data service signs session and guest tokens (ES256, #252). The server
has the public key, so it checks them without a call but can't make one: someone
who took over the public instance couldn't sign in as a player who isn't using
the site. Both tokens carry the session id on the player's `user_db` row, and a
refresh fails once it's gone, so logout and Delete my account sign them out on every
device within 15 minutes.

## Chess API

Routes are under `/api/chess`, called from `client/src/js/gameplay/validate/index.js`.
Responses keep the old chess lambda's `{ status, ..., message }` body, and the
HTTP status is the real one: 400 bad input, 403 not allowed, 404 not found, 409
conflict, not your turn or game over, 422 illegal move. The body's `status` is the
same as the HTTP status. A real 5xx is the server breaking.

- **Who's playing** comes from the session cookie, never from player ids the
  client sends. Nobody can move for the AI except `/ai-move`.
- **Guests** only play their own AI game (game id = player id), from the browser
  whose `guest_game` cookie the data service signed for that game. Any other id,
  including `CHESS_AI`, gets a new game. Guests have no `user_db` row.
- **Not your game:** `401` signed out (the client refreshes once and retries),
  `403` signed in.
- **New game limits** (`server/middleware/rateLimit.js`): `/game`, `/restart` and
  `/invite` answer `429` with `Retry-After` past 10 at once per session (an invite counts before its username is looked up) (then 1 a
  minute), 30 per IP or IPv6 /64 (then 1 every 20 s), or 60 site-wide (then 1 a
  second). Checked before anything is saved. Moves aren't limited. The counts are
  in memory and reset on restart.
- **AI move limits:** `/ai-move` answers `429` with `Retry-After` past 20 at once
  per session (then 1 a second) or 60 per IP or IPv6 /64 (then 4 a second), with
  its own counts. Requests for one game while its AI move is being picked wait for
  that move instead of asking the engine again.
- **Analysis limits:** `POST /api/chess/game/:gameId/analysis` (the hint and evaluation bar, not the `/analysis` page) answers `429` with `Retry-After` past 20 at once
  per session (then 1 a second) or 60 per IP or IPv6 /64 (then 4 a second), with
  its own counts, so hints can't stop the AI moving.
- **Card action limits:** a card game's `/action` takes from the AI move counts
  themselves, so a card game's actions and Card Guy's turns share one count.

| Route | Body / query | What it does |
| --- | --- | --- |
| `GET /api/chess/game/:gameId` | | The board, the player's color, whether the opponent is the AI, the AI's level (`ai_level`), the start settings (`start_params`), the friend's name (`opponent_name`), the opening (`opening`: `{ eco, name }`, `null` until a named position), the result (`state`, `winner`, `reason`), and `mode` (`"chess"`, or `"cards"` for a Chess Cards game). A card game's move, ai-move, takeback, draw, analysis, restart, rematch and pgn routes answer `400` "Use the Chess Cards routes"; forfeit works on both |
| `GET /api/chess/game/:gameId/pgn` | | A player in the game (guests: their own game). The game as a PGN file: `{ status, pgn, filename }`, `filename` is `<white>-vs-<black>.pgn`. Replays `moves` from the set position if there is one. Headers: `Event`, `Site` (`CLIENT_URL`), `Date` (`created_at`, `????.??.??` for older games), `White`, `Black` (friend games: the saved names, AI games: `Stockfish level N` & your screenname, or `Guest`), `Result` and `Termination` (`reason`, `unterminated` while it's going; an aborted game is `*` and `abandoned`) |
| `POST /api/chess/game` | `{ game_id, start_color, ai_level, start_fen, replace_current }` or `{ game_id, player_id_1, player_id_2, ai_level }` | New game vs. the AI at `ai_level` (600-3200 in steps of 100, see [AI levels](#ai-levels); anything else gets the default). `start_color` is your color, `alternate` (random at first, then the opposite of your last AI game), `random` (the API's default, anything else counts as it), `w` or `b`, and the server picks the sides (Home, the guest page, and the play page with `random` when a guest has no game yet). Without it, one side must be `CHESS_AI`, the other side is always you and `player_id_1` plays white (gameplay's fallback if that request failed, saved as Random). `game_id` is only for guests (their saved id): the data service makes every new id (random, not guessable) and the response has it. A guest's existing `game_id` is overwritten with a new board (their New game, the level is kept unless `ai_level` is sent). Signed-in players can't name or overwrite a game here, they restart with `/restart`. Signed-in players have one AI game open at a time: while one is open this returns `{ status: 409, game_id }` (the open game), unless `replace_current: true` forfeits it first. `start_fen` (optional) starts from a set position, saved in `start_params.fen`; one that can't be played returns `{ status: 400, message }` (HTTP 400) before anything is saved or forfeited |
| `PUT /api/chess/game/:gameId` | `{ move: [from, to], promotion }` | Your move. Validates it against the stored board and saves it. Closes the game on checkmate or a draw. Refused while the game is `PENDING` or once it's closed, and refused if the board changed first (two moves at once). A position in the opening data set saves `opening` |
| `POST /api/chess/game/:gameId/ai-move` | | AI games, on the AI's turn. The server picks the AI's move at the game's level, saves it, and returns the game with `ai_move: { from, to, promotion }`. After the AI moved, it returns that saved move instead of a new one. Saves `opening` like a player's move |
| `POST /api/chess/game/:gameId/analysis` | | AI games and finished games, guests too. The engine's best move and evaluation of the saved board, for the Hint button and the evaluation bar: `{ status, game_board, from, to, eval, mate, winChance }`, `eval`, `mate` and `winChance` from White's side. Searches at depth 12 for at most 800 ms, cached by FEN (the last 5000 positions). `from` and `to` are `null` on a checkmate or stalemate, which don't ask the engine. `{ status: 403 }` in a friend game that's going or pending, `{ status: 409 }` while another board of this game is being analyzed (the same board shares the answer), `{ status: 503 }` when the engine doesn't answer, `429` past the analysis limits. Saves nothing |
| `POST /api/chess/game/:gameId/review` | | A signed-in player's finished game, not a Chess Cards game, with 1 to 400 moves (game review, #149). Answers `200 { review }` when a review is saved, otherwise the game is queued and the answer is `202 { done, total, waiting }` (positions done, positions in all, games ahead; `0`, all and `1` while the player's other review is still being followed, the game is queued once that one ends or is left); the page asks again every 2 seconds. The positions come from the game's saved moves, never the request. `401` signed out, `403` not in the game, `409` still going, `400` can't be reviewed (no moves, too many, or a card game), `429` past the analysis limits ("Too many review requests"), `503` reviews are busy (20 games waiting) or the review failed (it can be asked again after 10 seconds), both with `ended: true`: the page stops asking. Uses the analysis limits |
| `GET /api/chess/explorer?fen=&db=` | | The opening explorer (#156, #157, #93), signed-out visitors too. `db` is `lichess` or `masters` (default `lichess`). Answers `200 { status, db, white, draws, black, moves: [{ san, white, draws, black }], opening: { eco, name } \| null }` (the opening name is the server's own, `utils/openings.js`). Impossible castling rights and en passant squares are dropped first (`legalStartFen`), and pieces no game can have (9 pawns, a second queen with all 8 pawns) answer no games without asking Lichess. `400` "Invalid position" (also the side not to move in check, or a pawn on the first or last rank), `503` "The opening explorer is busy. Try again in a moment." (`Retry-After: 5`) or "The opening explorer isn't available." (no `LICHESS_TOKEN`, or Lichess refused it), `429` past `limitExplorer`: per session 20 then 1 per 2 s, per IP 40 then 1 per s, site-wide 120 then 2 per s |
| `GET /api/chess/puzzle/next?theme=&range=` | | An unlimited puzzle, signed-out visitors too (puzzles, #135 to #137). `theme` is one of the 12 themes (`mateIn1`, `mateIn2`, `mateIn3`, `fork`, `pin`, `skewer`, `discoveredAttack`, `sacrifice`, `hangingPiece`, `opening`, `middlegame`, `endgame`), any when left out; `range` is `1400-1600` (a 200 point range from 600 to 2800), any when left out. Answers `200 { puzzle: { id, fen, first, rating, themes, url, moves } }`: `first` is the opponent's first move and `moves` is how many moves the player must find; the solution is never sent. No rating, and nothing is saved. `400` "Invalid theme" or "Invalid range", `404` "No puzzles found", `429` past `limitPuzzles` |
| `POST /api/chess/puzzle/:puzzleId/move` | `{ ply, from, to, promotion }` | Checks one move of an unlimited puzzle, signed-out visitors too. `ply` is the odd index in the puzzle's moves that the move answers. The move is checked here with chess.js against the stored one (`utils/puzzle.js`): the listed move or any other checkmate is right. Answers `200 { correct: true, reply, done }` (`reply` is the opponent's next move, `null` at the end) or `200 { correct: false }`: a wrong move never tells the answer. Nothing is saved. `409` "This puzzle is in your gauntlet" for the signed-in player's own open gauntlet puzzle. `400` "Invalid puzzle" or "Invalid move", `404` "Puzzle not found", `429` past `limitPuzzles`: per session 30 then 1 per 2 s, per IP 60 then 1 per s, site-wide 200 then 4 per s |
| `POST /api/chess/gauntlet` | `{ min, max, theme?, length }` | Signed in. Starts a gauntlet: `length` is 5, 10, 25 or 50, `min`/`max` a 200 point range. Answers `200 { gauntlet, puzzle }` (`gauntlet`: `{ id, min, max, theme, length, index, boxes, decided, startedAt }`, never the puzzle ids). `409` "A gauntlet is already open", `404` "Not enough new puzzles for this range and theme. Try another.", `400` "Invalid range", `429` past `limitPuzzles` |
| `GET /api/chess/gauntlet` | | Signed in. The open gauntlet and its current puzzle: `200 { gauntlet, puzzle, solution? }`. `solution` (the puzzle's full `moves`) is sent only for a decided box, and always with `url`. `404` "No open gauntlet" |
| `POST /api/chess/gauntlet/move` | `{ ply, from, to, promotion? }` | Signed in. Checks a move of the open gauntlet's current puzzle; the data service decides the box. Answers `200 { correct, reply?, done?, box?, solution?, url?, gauntlet? }`; a wrong move decides the box as missed and sends `solution` and `url`. `409` "Box decided", `404` "No open gauntlet" |
| `POST /api/chess/gauntlet/next` | | Signed in. After a decided box: `200 { gauntlet, puzzle }` for the next puzzle, or `{ card }` after the last box. `409` "Box not decided", `404` "No open gauntlet" |
| `POST /api/chess/gauntlet/show` | | Signed in. Gives up the current box (missed) and answers `200 { solution, url, box, gauntlet }` |
| `POST /api/chess/gauntlet/forfeit` | | Signed in. Ends the open gauntlet, the unplayed boxes forfeited: `200 { card }` |
| `GET /api/chess/gauntlets` | | Signed in. Your cards from the last 21 days and your saved ones, newest first: `200 { cards, featured }` (`card`: `{ id, min, max, theme, length, boxes, accuracy, completedAt, saved }`, `featured` a card id or `null`) |
| `POST /api/chess/gauntlets/:id/save`, `/unsave`, `/feature` | | Signed in. Saves a card (kept past 21 days), unsaves it, or features it on your public profile (which saves it too): `200 { card, featured }`. `404` "Gauntlet not found", `400` "Invalid gauntlet" |
| `POST /api/chess/gauntlets/unfeature` | | Signed in. Removes the featured card: `200 { featured: null }` |
| `POST /api/chess/game/:gameId/takeback` | | AI games, guests too. Takes back your last move and the AI's reply, or only your move if the AI hasn't replied. No request step and no limit per game (AI games aren't rated). Returns the whole game like `GET /game/:gameId`, with the board, moves, piece facing and `opening` as they were. `{ status: 409 }` while the AI's move is being picked, or with no move of yours to take back. Friend games, signed in: the first press saves the request and emits `takeback` (`{ requested, opponent_name }`), once per move (`409` after that) and the next move ends it. The opponent's press accepts: one move goes back if the player who asked just moved, two if the opponent already replied, up to 3 per game (`409` when off or used up, set by the invite's `takebacks`). Returns the whole game and emits `takeback` |
| `POST /api/chess/game/:gameId/takeback/decline` | | Signed in, friend games. Turns down the opponent's request (`{ declined: true }`) and emits `takeback`. `409` when it already ended |
| `POST /api/chess/game/:gameId/restart` | | AI games. Forfeits the game if it's still going, then starts a new game with a new id and the same start settings: the level, your color (Random draws again, Alternate switches) and the set position, if any. Guests' one game is overwritten instead |
| `GET /api/chess/levels` | | The AI levels for Home's dropdown, each one a bot (`utils/bots.js`, #76): `{ levels: [{ level, elo, name, bio, avatar, lines: { start, capture, check, win, lose } }], default_level, old_levels }`. `avatar` is a path under `CHESS_ASSETS_URL` (`images/bots/<level>.webp`), `old_levels` maps the 8 old levels to today's |
| `POST /api/chess/game/:gameId/forfeit` | | A player in an open game (guests too, in their AI game). Closes the game, and the other side wins. Emits `game-over` |
| `POST /api/chess/game/:gameId/draw` | | A player in an open game (guests too). The first press saves the offer and emits `draw-offer` (`{ offered, opponent_name }`), one per player per move (`409` after that); the next move ends it. The opponent's press accepts: `state: "CLOSED"`, `winner: "draw"`, `reason: "agreement"`, and emits `game-over`. In a timed game an accept after the side to move's flag fell (no lag allowance) gets `409` "Game is over" instead, and `game-over` with `reason: "timeout"`. AI games answer right away: always accepted until both sides have made their first move (fewer than two moves played, the engine isn't asked). After that the engine answers at full strength: accepted when the AI's win chance is 50% or less, otherwise (or with the engine down) `{ declined: true }`. `429` past the AI move limits. Game responses include `draw_offer`, the color with a standing offer or `null` |
| `POST /api/chess/game/:gameId/draw/decline` | | Signed in, friend games. Turns down the opponent's offer (`{ declined: true }`) and emits `draw-offer`. `409` when it already ended |
| `POST /api/chess/game/:gameId/rematch` | | Signed in, finished friend games. The first press waits 5 minutes (`{ waiting, expires_in, opponent_name, opponent_here }`, `opponent_here`: they have the game page open). If the other player presses in time, a new game starts with the same start settings (`{ new_game_id }`, the inviter keeps their color pick, Random draws again, Alternate switches), both players' sent invites are cancelled, and `rematch` is emitted. `{ status: 409 }` if either player is in another friend game, or the rematch game expired |
| `POST /api/chess/game/:gameId/rematch/cancel` | | Signed in. Takes back the player's rematch request (`{ cancelled: true }`). `{ cancelled: false }` when the other player's press already started it, `rematch` is on its way |
| `POST /api/chess/invite` | `{ opponent_username, start_color, start_fen, takebacks, days_per_move, time_control, spectators, replace_current }` | Signed in only. Invites a friend: finds them by username (data service, any capitals) and creates a `PENDING` game with both names (`white_name`, `black_name`: each player's username, or the inviter's Auth0 screenname until they pick one). Email addresses aren't accepted, so inviting can't reveal which ones have accounts, `inviter_id` and `start_params`. `start_color` is your color (`alternate`: random at first, then the opposite of your last friend game; `random`, `w` or `b`), and the sides are drawn now so the invite shows them. `start_fen` (optional) starts the game and its rematches from a set position, with the same `400` as `/game` when it can't be played. `days_per_move` (optional: 1, 3 or 7, saved in `start_params` so rematches keep it) gives each move a deadline; `spectators` (optional, `0`: nobody can watch, left out: anyone signed in); `time_control` (optional `{ initial, increment }` in seconds, one of the five `TIME_CONTROLS` in `utils/games.js`: 1+0, 3+2, 5+0, 10+0, 15+10, saved in `start_params.time_control`, kept by rematches) makes a timed game: `400` "Invalid time control", or "Pick one time limit" together with `days_per_move`; it turns takebacks off and the game has no `move_deadline`. Every game response has `clock`: `null` untimed, otherwise `{ white_ms, black_ms, running: "w" | "b" | null }` with the running side counted down to the response. After the flag (and past the move's measured lag, at most 500 ms), a move gets `409` "Game is over" and both players get `game-over` with `reason: "timeout"`; `move_deadline` (epoch seconds) is on every game response and Home's game rows while the game is open, and the first read after it passes closes the game as `timeout`. Your last sent invite is deleted. The data service makes the game id. Refused for your own username, and for a friend who already invited you. While you have a friend game open this returns `{ status: 409, game_id }`, unless `replace_current: true` forfeits it first |
| `POST /api/chess/challenge` | `{ start_color, start_fen, takebacks, days_per_move, time_control, spectators, replace_current }` | Signed in only. A challenge link (`days_per_move`, `time_control` and `spectators` as on an invite): a `PENDING` game with the other seat empty (`OPEN_SEAT`), only on your `requested_games`. It's your one sent invite (`sent_invite.open_seat`), and has the same `409` / `replace_current` rule as an invite. The link is `/play/:gameId` |
| `GET /api/chess/game/:gameId/challenge` | | Signed in only. What the join screen shows: `{ open, name, player_color, start_params }`, `open: false` once the seat is taken. `404` when it isn't a challenge link (cancelled or expired too) |
| `POST /api/chess/game/:gameId/join` | `{ replace_current }` | Signed in, not the link's creator (`403`). A conditional write takes the seat, so only one player wins it (`409` "Game is taken"): `PENDING` → `OPEN`, the game moves to both players' `open_games`, and your own sent invite is cancelled. Same `409` / `replace_current` rule. Emits `games` to both Homes |
| `POST /api/chess/game/:gameId/accept` | `{ replace_current }` | Signed in, the invited player. `PENDING` → `OPEN`, the game moves from both players' `requested_games` to `open_games`, and your own sent invite is cancelled. Same `409` / `replace_current` rule as `/invite`. Refused if the inviter is in another friend game by then (the invite is deleted) |
| `POST /api/chess/game/:gameId/decline` | | Signed in, either player of a `PENDING` game. The invited player declines or the inviter cancels: the game is deleted and dropped from both players' `requested_games` |
| `POST /api/chess/cards` | `{ start_color, ai_level, replace_current }` | New Chess Cards game vs. Card Guy (`CHESS_AI`), signed in or a guest (who gets a `guest_game` cookie for it). `start_color` and `ai_level` as `/game`. The server makes the engine state (`cards-engine/`, seeded with 32 random bytes) and the data service stores it (`cards_state`, never sent to a client). A guest's earlier game (the one their cookie names, card or normal) is forfeited. Shares the one open AI game with `/game`: `{ status: 409, game_id }` unless `replace_current: true` forfeits it. Every card route answers `{ status, game_id, mode: "cards", ai_level, you, view, legal, legal_hidden, events, card_guy_due, result }`: `view` and `events` are what you may see (`playerView`, `playerEvents`), `legal` your legal actions (`[]` once it's over), `legal_hidden` `true` while Card Guy's Fog of War is up: the view then holds none of Card Guy's pieces on its half (`view.board.hidden` says how many) and `legal` leaves out every move, so the client sends the move the player tries and a move that isn't legal is refused, `card_guy_due` whether Card Guy owes an action, `result` `{ winner, reason }` or `null` (`winner` is `"w"`, `"b"`, or `null` for a draw; the game record stores a draw as `"draw"`) |
| `GET /api/chess/cards/:gameId` | | A player in the card game. The game as above, `events: []`. A reload mid-duel or mid-choice gets it as it was. `400` "Not a card game", `409` `{ status, game_id, message }` for a state from an older engine version (the page can offer to forfeit it) |
| `POST /api/chess/cards/:gameId/action` | `{ action }` | One of your `legal` actions, saved only on the version it was read at. `400` when `action` isn't an object (or over 2000 characters as JSON). `409` with the fresh game: "Game is already over", "That action isn't available", or `stale: true` when another save landed first. `game_board` follows the board, except while Card Guy's Fog of War is up, when it keeps its last value until the fog ends or the game does (a finished game hides nothing). `429` past the AI move limits |
| `POST /api/chess/cards/:gameId/card-guy` | | Card Guy plays one action it owes (a turn action, a choice, a card duel pick) and it is saved; the body is the card game with the action's `events`. Call again while `card_guy_due` is true. When nothing is owed (your turn, the game is over, another save landed first) it answers `200` with the game as it is and no events. Parallel calls play the action once and get the same answer |
| `GET /api/chess/cards/card-guy` | | `{ name: "Card Guy" }`: the bot is only a name, with no avatar, bio or lines |
| `GET /api/chess/user/:userId` | | Signed in only, your own id. Your game lists for Home, plus `ai_game_id` and `friend_game_id` (your open AI and friend games, or `null`), `open_game_list` (`[{ game_id, ai, ai_level, opponent_name, player_color, start_params, opening, move_deadline, game_board, w_knight, b_knight, w_piece, b_piece }]`, newest last, for Open games, which draws each board), `closed_game_list` (the same summary without the board fields, plus `winner`, `reason` and `move_count` (Home shows Review only for 1 to 400), your last 20 finished games, newest first, for Finished games), `sent_invite` (`{ game_id, name, player_color, start_params }` or `null`) and `received_invites` (`[{ game_id, name, player_color, start_params }]`, `player_color` is yours), `settings` (`{ ai_level, ai_color, friend_color }`, the defaults until you save some) and `games_finished`. Ids of games and invites TTL already deleted are pruned first, and `rating` (`{ rating, provisional, rated_games }`, the starting 1500 before your first game) |
| `GET /api/chess/game/:gameId/ratings` | | Signed in, a player in the game. Both players' ratings for the game menu: `{ rated, player_rating, opponent_rating, opponent_name, rating_change }`, the ratings are `{ rating, provisional, rated_games }` (`null` in AI games, which aren't rated) and `rating_change` is your `{ before, after }` once a rated game is over. `GET /game/:gameId` doesn't send ratings: it runs after every move, and this reads both user rows |
| `GET /api/chess/game/:gameId/watch` | | Signed in (spectating; a player of the game gets it too, `/watch/:gameId` sends them to `/play/:gameId`). A friend chess game that was accepted, with spectators left on, while it's going and for 10 minutes after it ends, from white's side: the fields `GET /api/chess/game/:gameId` sends plus `white_name`, `black_name`, `white_rating`, `black_rating` (`{ rating, provisional, rated_games }`, shown by the clocks) and `watching: true`, with no player id. A standing `draw_offer` and `takeback_request` come as the color that made it, `takebacks_left` is `null`. Anything else is `403` "This game can't be watched", a missing game `404`. A read that closes the game on time tells both players, even when it is refused (the `game-over` goes out and the closed game never reaches the spectator's browser) |
| `GET /api/chess/game/:gameId/chat` | | Signed in, a player of the game: `{ status, messages, mine, theirs }`. 403 `Chat is off` when `CHAT_ENABLED` isn't `true`. |
| `POST /api/chess/game/:gameId/report` | `{ at?, reason, note?, block? }` | Reports the opponent or one of their messages. 5 per 10 minutes per player. With `block`, both players get `friends` so their Homes redraw. |
| `POST /api/chess/game/:gameId/block` | | Blocks the opponent. `POST /api/user/friends/block` and `/unblock` take `{ username }`; `/unblock` also takes `{ ref }` from the `blocked` list, for a player with no username. |
| `PUT /api/user/settings/chat` | `{ chat }` | `"on"`, `"quick"` or `"off"`. |
| `GET /api/admin/reports` | | A player id in `ADMIN_PLAYER_IDS`: the newest 100 reports. 403 for anyone else. |
| `GET /api/notify/key` | | Signed in. `{ key }`: the VAPID public key a browser subscribes with, `null` when push is off. |
| `POST /api/notify/push` | `{ endpoint, keys: { p256dh, auth } }` | Signed in. Saves this device's push subscription (5 per player). 400 `Unknown push service` unless the endpoint is on Google's, Mozilla's, Microsoft's or Apple's push service. `POST /api/notify/push/remove` takes `{ endpoint }`. 5 at once, then 1 every 2 minutes per player. `POST /api/notify/push/check` takes `{ endpoint }` and answers `{ status: 200, saved }`, whether this device's subscription is on the player's row (30 at once, then 1 every 10 seconds). |
| `POST /api/notify/unsubscribe` | `{ t }` or `?t=` | Anyone, no origin check: the token from an email's link turns that player's three email switches off. 400 `That link isn't valid`. `/unsubscribe` is its page, and `POST /unsubscribe` takes the same token (a mail provider's one-click unsubscribe posts to the email's link). 60 at once, then 1 a second per address. |
| `PUT /api/user/settings/notify` | any of `email_turn`, `email_invite`, `email_deadline`, `push_turn`, `push_invite`, `push_deadline` | Booleans. Email defaults off, push on. |
| `GET /api/chess/live` | | Signed in. Up to 50 friend games being played that can be watched, newest move first: `{ games: [{ game_id, white_name, black_name }] }`. A game that already ran out of time (its move deadline, its clock or its abort time) is left out, even before a read has closed it |
| `GET /api/user/profile/:username` | | Signed in. A player's profile for `/u/:username`, found by username in any capitals: `{ username, is_me, rating: { rating, provisional, rated_games }, gauntlet (their featured gauntlet card, or null), record: { friend: { wins, losses, draws }, ai: { wins, losses, draws } }, recent_games: [{ game_id, mode, ai, ai_level, opponent_name, player_color, winner, reason, can_replay }], rating_history: [{ at, rating }] }`. The last 20 finished games, told from the profile owner's side; `can_replay` only for games the requester played in. Never an email or an Auth0 id. `404` "No player has that username", `429` when a limit is hit |
| `GET /api/user/leaderboard` | | Signed in. The 50 highest rated players with 10 or more rated games: `{ players: [{ rank, username, rating, rated_games }] }`. `429` when a limit is hit |

### Example: a guest game against the AI

With the server and data service running locally, this plays one move each
way, signed out. The cookie jar keeps the `guest_game` cookie, which is the
only thing that lets these requests touch the game:

```bash
API=http://localhost:3001/api/chess

# New game as white at level 1300. The server generates the id and sets the cookie
GAME=$(curl -s -c jar -b jar -X POST $API/game -H "Content-Type: application/json" \
  -d '{"start_color":"w","ai_level":1300}' | node -pe 'JSON.parse(fs.readFileSync(0)).game_id')

# Your move: e2 to e4 (add "promotion":"q" when a pawn reaches the last rank)
curl -s -c jar -b jar -X PUT $API/game/$GAME -H "Content-Type: application/json" \
  -d '{"move":["e2","e4"]}'

# The AI's reply: returns the game with ai_move { from, to, promotion }
curl -s -c jar -b jar -X POST $API/game/$GAME/ai-move

# The board and result (state, winner, reason)
curl -s -c jar -b jar $API/game/$GAME
```

A refused move answers a 4xx (`422` illegal, `409` not your turn or game over),
with `status` and `message` in the body.

## CSRF

`middleware/csrf.js` refuses every `POST`, `PUT`, `PATCH` and `DELETE` under `/api`
(`403`) unless its `Origin` is `CLIENT_URL`'s and its `Sec-Fetch-Site`, when sent, is
`same-origin`. `SameSite=Lax` cookies alone would still let a same-site subdomain through.

## Socket.IO

`server/socket.js` runs Socket.IO on the same port as Express. Only signed-in
players can connect (the handshake reads the same access-token cookie), and only
from the game's own page: a handshake whose `Origin` isn't `CLIENT_URL`'s, or whose
`Sec-Fetch-Site` isn't `same-origin`, is refused.

The token is only read in the handshake, so the server closes a socket when its
access token runs out, and closes every socket a player has open when they log out
or use Delete my account. The client re-ups the session with `/api/auth/refresh` and
connects again; after a logout the re-up fails and the socket stays closed.
`join-game` and `watch-game` share a limit of 5 at once, then 1 every 2 seconds per socket (`429`).

Spectators sit in their own room, `watch:<gameId>`. They get the game room's `move`, `game-over`, `takeback`, `draw-offer` and `rematch` events with `player_id` removed, never `player-left` or `player-back`, and they can't cause either.

| Event | Direction | Meaning |
| --- | --- | --- |
| `join-game` | client → server | `gameId`, answered with `{ status, message, state, winner, reason }`. Joins the game's room if you're a player in it. One game per socket. `401` when the socket's access token ran out, `429` when it joins too often |
| `watch-game` | client → server | `gameId`, answered with `{ status, message, state, winner, reason, watchers }`. Joins the game's watch room if the game can be watched and you aren't a player in it (`409`). It only listens: moves go over HTTP as the session's player. `403` when the game can't be watched, `404` when it isn't there |
| `chat` | client → server | `gameId, text`, answered with `{ status, message }`. The socket must be in the game's room. The text is cleaned (`utils/chatFilter.js`: listed words starred, links to `[link]`, 200 characters), flood limits apply (`utils/chatLimits.js`: 1 a second, 8 in 20 seconds, no repeat within 30 seconds), then it's saved and sent to the game's room only, never the watch room. |
| `chat` | server → client | `{ game_id, color, at, text }` to both players' tabs. |
| `watchers` | server → client | `{ game_id, count }`. How many players are watching, sent to the players and the spectators when one joins or leaves. `join-game`'s answer carries `watchers` too |
| `move` | server → client | `{ game_id, player_id }`. Sent to the room after a move is saved. The client skips its own moves |
| `game-over` | server → client | `{ game_id, player_id, winner, reason }`. Sent when a player forfeits or accepts a draw, and (without `player_id`) when a game ends on time: the clock, the abort time or the daily limit ran out. Any read that closes a game on time sends it to both players, a spectator's refused read, `join-game` and a page load of `/play`, `/replay` or `/watch` included. The boards open the menu with Rematch |
| `rtt` | server → client | A ping every 10 seconds to each player's socket in a timed game; the client answers at once. The round trip goes to the data service as `lag_ms` with that player's move (capped there at 500 ms and at that player's lag budget, which starts at 1000 ms and refills 100 ms a move). |
| `seek` | client → server | `timeControl` (`{ initial, increment }` of one of the five clocks) and optional `{ replace }`, answered with `{ status }`: `200` queued, `400` unknown clock, `401` the session expired, `409 { game_id, open: true }` a friend game is open (unless `replace: true`, which forfeits it first: the friend wins and their board shows it), `429` too many (the join limit), `429 { wait_ms }` the player let a matched game abort and has to wait (below), `503` the player's row couldn't be read or the friend game couldn't be forfeited. Play online, #86: one seek per player, a new one replaces the old (that tab gets `seek-ended` `replaced`), and a seek dies with its socket |
| `cancel-seek` | client → server | Answered with `{ status: 200 }`. Takes this tab's seek out of the queue (never another tab's) |
| `matched` | server → client | `{ game_id }`. To every tab of both players when the pairing made their game. Home goes to `/play/:gameId` |
| `seek-ended` | server → client | `{ reason }` to the seeking tab: `busy` (they turned out to be in a friend game when paired), `replaced` (another tab sought) or `error` |
| `takeback` | server → client | `{ game_id, player_id, state, game_board }`. `state: "requested"` when a player asks (the opponent sees Accept / Decline), `"declined"` when it's turned down, `"accepted"` with the earlier `game_board`: both boards load it |
| `draw-offer` | server → client | `{ game_id, player_id, state }`. `state: "offered"` when a player offers a draw (the opponent sees Accept / Decline), `"declined"` when one is turned down |
| `rematch` | server → client | `{ game_id, new_game_id }`. Both players asked for a rematch. Both boards load the new game |
| `player-left` | server → client | `{ game_id, player_id }`. A player's last tab left the game page. A player waiting on a rematch is told |
| `player-back` | server → client | `{ game_id, player_id }`. A player came back to the game page |
| `games` | server → client | `{ game_id }`. Sent to every tab of both players (each socket is also in a `player:<id>` room) when an invite is sent, accepted, declined or cancelled, and when a friend game moves, ends or rematches. Home redraws Open games and the waiting line; Friends redraws Waiting on you, the Challenge box and the roster |
| `friends` | server → client | `{}`. Sent to every tab of both players when a friend request is sent or answered or a friend is removed, and to a leaving player's friends on Delete my account. Home redraws |

**Play online** (#86): the queue lives in this one process, so a restart empties it and Home seeks again when its socket reconnects. Pairing is by clock only. The rating window starts at 100 and grows 50 for every 5 seconds waited, the wider of the two seekers' windows decides and there is no upper limit. The same two players aren't paired twice in a row until both have waited 20 seconds, and blocked players are never paired. A player who lets a matched game abort as the side to move waits before their next seek (#578, `utils/abortStrikes.js`): 30 seconds, doubled by each abort after, 15 minutes at most; the seek answers `429 { wait_ms }`. Getting a matched game past both first moves clears the count, an hour without an abort drops it, and it is in memory, so a restart clears it too. Each pair's game is made by the data service's `POST /games/match`; a `409` ends the seek with `busy` for the busy player and queues the other again. Game responses carry `abort_ms` (ms the side to move has left for its first move, `null` otherwise), and `utils/clockTimers.js` is armed for the abort as well as the flag.

## Result fields

Every game response has the result fields:

| Field | Values |
| --- | --- |
| `state` | `PENDING` (a friend invite nobody has answered yet), `OPEN` or `CLOSED` |
| `winner` | `w`, `b`, `draw`, or `null` while open |
| `reason` | `checkmate`, `stalemate`, `insufficient material`, `fifty-move rule`, `threefold repetition`, `forfeit`, `agreement`, `timeout` (the player to move ran out of time, `winner` is `draw` when the other side can't checkmate), or `null` |

The client, server, data service and engine all pin `chess.js` `1.4.0`, so they
agree on what's legal; a test fails if they differ.

## AI levels

There are 27 levels, one every 100 Elo from 600 to 3200. A level *is* its Elo:
`ai_level: 1300`. They live in `server/utils/ai.js`. A new AI game saves its
level as `ai_level` on its `chess_db` item, and it can't change until you start
a new game from Home or the guest page (Restart keeps it). Left out, the level
is 1300.

| Levels | Shown | How they play |
| --- | --- | --- |
| 600 to 1200 | ≈600 … ≈1200 | **Overlooking moves.** Each legal move is seen with the level's `notice` chance (0.112 at 600 up to 0.263 at 1200; captures, checks and promotions are 3 times as likely to be seen), and Stockfish plays the best of the moves that were seen, at depth 1. One move seen is played without asking the engine. |
| 1300 to 3100 | ≈1300 … ≈3100 | **Stockfish's `UCI_Elo`**, the one that measured at the level (`ENGINE_ELO`), searched to about its skill level + 0.5 plies. 1 second, 2 seconds from level 2400 up. |
| 3200 | 3200+ | Full strength, depth 20, 2 seconds. |

**Measured on Stockfish 19** (`scripts/measureLevels.js`, below), with level 1300
fixed at 1320, Stockfish's lowest `UCI_Elo`:

| Level | 600 | 700 | 800 | 900 | 1000 | 1100 | 1200 | 1300 | 1400 | 1500 | 1600 | 1700 | 1800 | 1900 | 2000 | 2100 | 2200 | 2300 | 2400 | 2500 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Measured | 570 | 673 | 741 | 891 | 1011 | 1073 | 1209 | 1320 | 1398 | 1506 | 1602 | 1744 | 1838 | 1962 | 2032 | 2115 | 2200 | 2372 | 2489 | 2588 |

- **How far to trust them.** Each level played the one above it (200 games)
  and the one two above (100 games), 20 openings with both colors, and all the
  results were rated together. One run moves a level by about ±40, more the
  further it is from 1300, so the steps come out between 60 and 190 with 100
  as the average. 600 to 1200 and 1200 to 2500 were two runs; the second had 90
  engine timeouts among the 2200 to 2500 games, so those four are the least sure.
  2600 to 3100 weren't played: they follow the measured line (next point), and
  the top levels take too long to play hundreds of games.
- **Why the upper levels don't use their own `UCI_Elo`.** Stockfish's ratings
  are anchored to the CCRL engine list, and at these search depths they aren't
  100 apart in games. Measured on 19: `UCI_Elo` 1400 plays like 1320, 100
  points of `UCI_Elo` are worth about 65 from 1600 to 2600, and about 130 past
  it. So each level takes the `UCI_Elo` on that measured line (`ENGINE_ELO`:
  level 2000 asks for 2115, level 3100 for 3190, Stockfish's highest).
- **Depth.** Stockfish picks a `UCI_Elo` move at depth `1 + skill level`, a
  whole number, so settings 100 apart often share a depth and then jump one.
  The server asks for skill level + 0.5 with the fraction kept: 2.4 is depth 3
  for 40% of the moves and depth 2 for the rest (a search stopped before
  Stockfish's own depth picks there). That evens the steps, and the search
  stops there instead of using the whole time limit.
- **Why the low levels overlook moves.** Stockfish can't go under 1320. The
  old levels 1 and 2 got there with a random legal move 40% or 15% of the
  time, which hangs a queen for no reason. Now a weak level misses moves the
  way a learner does (the capture it didn't look at, the retreat it didn't
  see) and plays sensibly among what it saw (#243).
- **The 8 levels from before** are still read: a game or saved setting with
  1 to 8 plays as 800, 1100, 1300, 1600, 1900, 2200, 2600 or 3200, the closest
  of today's. The data service still takes them, so either side can deploy first.
- **Measuring again** (after a new Stockfish release, or a change to the
  settings). Run `chess-engine-api` locally on that Stockfish build, then:

  ```bash
  cd server
  ENGINE_URL=http://127.0.0.1:3999/v1 node scripts/measureLevels.js verify 600 2200   # the levels as they are
  ENGINE_URL=http://127.0.0.1:3999/v1 node scripts/measureLevels.js calibrate         # notice chances for 600 to 1200
  ENGINE_URL=http://127.0.0.1:3999/v1 node scripts/measureLevels.js engine 2000,2150,2300,2450,2600   # how far apart UCI_Elo settings play
  ```

  `GAMES` (200) and `AT_ONCE` (8, the engine API's `ENGINES`) can be set. Games
  past 300 plies are judged by the engine. A run that prints moves from
  js-chess-engine had engine timeouts: lower `AT_ONCE`.
- **Limits on EC2:** the instance runs 2 engines. A 2 second level (2400 and
  up) takes about 2.3 seconds a move, and with more than 2 of them at once the
  extras wait their turn. The levels under 2400 answer in well under a second.
  The engine runs on the same instance as this server, at a lower CPU priority
  (`Nice=10`), and the server calls it on `127.0.0.1`, so the engine's nginx
  rate limit doesn't apply to games.
- **If the engine is down**, js-chess-engine (level 1) plays the move on the
  server instead.

## Resetting a game for testing

Send a `POST` to `http://localhost:3001/api/chess/game` from Postman,
Insomnia, or curl. Signed out, this only works for a guest game, so
`game_id` and the player's id must match, and only for a new `game_id` or one whose `guest_game` cookie you have
(keep cookies between requests, `curl -c jar -b jar`). `player_id_1` plays white:

```json
{
	"game_id": "6518e28528f7c82a29ba7bbTest1",
	"player_id_1": "6518e28528f7c82a29ba7bbTest1",
	"player_id_2": "CHESS_AI"
}
```

With an existing `game_id`, that game is overwritten with a new board. If you
leave out `game_id`, the backend creates a new game and generates its id.

## Monitoring

Neither route needs a session. [SETUP.md → Alerts](../SETUP.md#alerts) says what to do about each alert.

- **`GET /api/health`** answers `200` when both work, otherwise `503`, with
  `{ status, checks: { dynamodb, engine } }`, each `"ok"` or `"down"`. The reason only goes in the log
  (`HEALTH engine down: ...`). DynamoDB is checked through the data service's `GET /health/tables`.
  The engine has to finish a real search, so a running API with a broken Stockfish
  fails. Each check gets 1.5 seconds, because Route 53 only waits 2. The answer is kept for 15 seconds.
- **`POST /api/client-errors`** takes `{ kind: "error" | "rejection" | "request", message, page, source, line, column, status }`
  from `client/src/js/pages/utils/reportErrors.js` and logs one `CLIENT ERROR {...}` line. Answers `204`, `400`
  for a bad report, `429` past 10 at once per IP then 1 every 30 seconds (60 at once then 1 every 2 seconds for the whole site).
- **Log lines the alarms match:** `STOCKFISH FAILED...` (`utils/ai.js`) and `HTTP 5xx METHOD /path`
  (`middleware/logServerErrors.js`, every 5xx except `/api/health`'s). The alarms only match the start of a line, so
  changing how these lines start breaks them. `monitoring.test.js` pins both.

## Layout

```text
server/
  index.js                   Starts the Express app (app.js) & Socket.IO on one port
  app.js                     createApp(): the Express app (headers, cookies, JSON bodies, the client/dist bundles, the page and /api routes, the last error handler), used by index.js and the test server
  errors.js                  The two errors a request can end on that aren't the player's fault: a service that didn't answer (503) & an access token that ran out mid-request (401)
  utils/clockTimers.js       armClock(): one in-memory timer per timed game that calls the data service's flag route when the flag is due (set again on the next read after a restart)
  utils/matchmaking.js       createQueue(): the in-memory Play online queue, one entry per player, pairs() by clock and a rating window (no sockets, no timers)
  utils/abortStrikes.js      The wait before a seek for a player who let matched games abort (#578)
  utils/seeks.js             Play online's socket handlers (seek, cancel-seek) and tick(), which pairs the queue every second and asks the data service for each game
  utils/review.js            Game review: the game's positions from its moves, each move's label (Lichess's win chance lost by the mover: 5 inaccuracy, 10 mistake, 15 blunder; best when it is the engine's move) and each side's accuracy (Lichess's per-move formula, averaged). No brilliant moves
  utils/reviewQueue.js       The in-memory review queue: one engine call at a time for all reviews together, so AI games keep an engine; 20 games waiting, one per player; each position uses the analysis (depth 12), a failed one, or a failed save, is tried again after 1, 4 and 10 seconds, then the review fails and can be asked again after 10 seconds. A player's game nobody has asked about for 10 seconds gives way to another game of theirs. A game nobody has asked about for 150 seconds (the page left) is dropped, a running one before its next position or at the end of its wait, and so is the game of a player who deletes their account; asked again, it queues again. A restart loses the queue, and the next ask queues the game again
  utils/explorer.js          The opening explorer's lookup: a memory cache of 5,000 positions, then the data service, then Lichess (https://explorer.lichess.org, with `LICHESS_TOKEN`), one request at a time for the whole server, each starting at least 3 s after the one before (`MIN_GAP_MS`, 20 a minute: Lichess publishes no limit, 20 a minute is the last one reported before it was raised), and at most 10 positions waiting; the top 12 moves are kept. After a 429 Lichess is not asked for 60 s, or for its `Retry-After` when that is longer (up to 10 minutes), after a 401 for 10 minutes, after a timeout (5 s) or a 5xx for 10 s
  utils/puzzle.js            Puzzles: publicPuzzle() (the opponent's first move and the number of moves to find, never the solution) and checkMove() (the listed move or any checkmate is right)
  socket.js                  Socket.IO: session check, game & player rooms, emitToGame() / emitToPlayer()
  config.js                  Reads server/.env
  dataClient.js              Every read and write through the data service: signed calls for the request's player, 503 when it's down (a write that timed out is read back first), and the one place that tells both players when an answer says a game was closed on time. Spreads its parts: dataClient.call.js (the call itself), dataClient.games.js, dataClient.users.js (health, sessions, the requester's row), dataClient.puzzles.js (the explorer cache, puzzles, gauntlets), dataClient.notify.js
  routes/pageRoutes.js       /, /play, /play/:gameId, /replay/:gameId, /analysis, /puzzles (anyone), /analysis/:gameId (signed in, finished games only; a game still going redirects to /play/:gameId), /watch/:gameId, /friends, /live, /experimental, /settings, /u/:username, /leaderboard, /reports, /login, /signup, /privacy, /terms, /licenses, /unsubscribe
  routes/index.js            /api/* to the api routes, everything else to the page routes; an unknown api route is a 404, an unknown page goes Home
  routes/api/                /api/auth/*, /api/user/*, /api/chess/* (cards under /api/chess/cards), /api/admin/*, /api/notify/*, /api/health, /api/client-errors
  controllers/
    pageController.js        Picks the page (home, guest, play, analysis, settings and the rest) from the session cookie; analysis.html is always sent `Cache-Control: no-store`, so switching `ANALYSIS_ISOLATED` reaches returning visitors, PENDING invites go to /friends, no username yet goes to settings
    authController.js        login, signup, forgot, logout, refresh, resume
    userController.js        getUser (with the username), the settings routes, saveUsername, search, friends, deleteUserData (Delete my account)
    cardsController.js       The Chess Cards routes: runs cards-engine/ and Card Guy (utils/card-guy/)
    notifyController.js      Push subscriptions and the email unsubscribe
    profileController.js     Profiles and the leaderboard
    adminController.js       The chat reports list
    chess/                   One file per area (was the chess lambda): chess.games.js (get game, new game, restart, user games, ratings, levels), chess.play.js (move, AI move, analysis, forfeit), chess.offers.js (draw, takeback, rematch), chess.invites.js (invite, challenge, join, accept, decline), chess.watch.js (spectating, live games), chess.chat.js, chess.review.js, chess.explorer.js, chess.puzzle.js, chess.guards.js, chess.shapers.js
    monitorController.js     The health route & browser error reports
    socketController.js      What a player's socket can ask for over the hub in socket.js (join-game, watch-game and the rest)
    answers.js               Who the signed in requester is (userPlayerId) & answering with the real HTTP status (reply, httpStatus, relay, refusal), for every controller
  scripts/                   measureLevels.js (the AI levels, above) and cardsBalance.js (a Chess Cards balance report: Card Guy plays both sides, no engine or network)
  middleware/auth.js         Session cookies (checked with the public key), requireAuth, optionalAuth, the guest_game cookie
  middleware/rateLimit.js    The limits per session, IP and site (429)
  middleware/csrf.js         The origin check on writes
  middleware/securityHeaders.js  CSP, no framing, nosniff, Referrer-Policy, HSTS in production, COEP when ANALYSIS_ISOLATED is on
  middleware/logServerErrors.js  A log line for each 5xx answer, an alarm counts them
  middleware/serverError.js  The last error handler: a bad body or a refusal answers its 4xx, anything else is logged & answers 500
  utils/auth0.js             Auth0 requests: passwordLogin, signup, requestPasswordReset, and the Management API's getAuth0User, deleteAuth0User, getAuth0Email
  utils/health.js            Checks DynamoDB & the engine for GET /api/health, keeps the answer for 15 seconds
  utils/bots.js              The AI levels as bots: name, bio, avatar and lines
  utils/openings.js          Opening names from data/openings/
  utils/pgn.js               The PGN download
  utils/chatFilter.js        The chat's word filter
  utils/chatLimits.js        The chat's flood limits, per player & in memory (the client's chat holds a send by the same numbers)
  utils/chatWords.js         The words chat masks
  utils/notify/              Email (SES) and push notifications: index.js, email.js, emailText.js, push.js, deadlines.js, delays.js (when a turn email goes), unsubToken.js (the unsubscribe token)
  utils/card-guy/            Card Guy, the Chess Cards bot (the rules engine is cards-engine/ at the repo root)
  utils/ai.js                AI levels, the AI's move from the Stockfish engine API (js-chess-engine if it's down), hints & evaluations
  utils/validate.js          Move rules (was the lambda's validate/validate.js)
  utils/rating.js            Elo ratings: the math & which games are rated
  utils/plainItems.js        The checks the server runs on the data service's plain items, given in the DynamoDB shape the shared games.js & rating.js read
  utils/games.js             Game checks: game state, who's in a game & start settings (the same file as data-service/utils/games.js)
  utils/username.js          Username rules (3 - 20 letters, numbers, _ or -, reserved names) & the username# key
  utils/signature.js         Signs each call to the data service (the same file as data-service/utils/signature.js)
  utils/sessionKeys.js       Reads the session keys & checks a token's ES256 signature (the same file as data-service/utils/sessionKeys.js)
  test/                      Server tests (npm test), by folder: cards, cardGuy, engine, game, pages, security, service, plus helpers/ (test settings, the test server with the data service next to it)
```

---

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · **Server** · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

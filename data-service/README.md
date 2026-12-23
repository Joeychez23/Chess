# Data service

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · **Data service** · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

---

`data-service/` is the only code that reads and writes DynamoDB (#245). The
chess server calls it for every read and write of the games and players
(`server/dataClient.js`). On AWS it runs on a private instance that only the
chess server can reach ([Data service instance](../terraform/README.md#data-service-instance),
[10. The data service](../deploy/README.md#10-the-data-service)). Each route is one named action, checked
against the stored data before anything is saved.

```bash
cd data-service
cp .env.example .env   # DATA_SERVICE_SECRET: a new one (the command is in .env.example). SESSION_PRIVATE_KEY & auth0-jwks.json: Session keys below
npm run dev            # http://127.0.0.1:8090, uses the DynamoDB tables in DYNAMODB_REGION
```

Settings come from `data-service/.env` (`.env.example` lists them). `DATA_SERVICE_SECRET`, `SESSION_PRIVATE_KEY`, `AUTH0_ISSUER_BASE_URL_ORIGIN` and `AUTH0_CLIENT_ID` are required, and the service exits with a message without them. Optional: `DATA_SERVICE_HOST` (127.0.0.1) and `DATA_SERVICE_PORT` (8090), `DYNAMODB_REGION` (us-west-2), `DATA_SERVICE_SECRET_OLD`, `SESSION_PUBLIC_KEY_OLD`, `JWT_EXPIRES_IN` (15m), `JWT_REFRESH_EXPIRES_IN` (7d), `AUTH0_JWKS_FILE`, `ADMIN_PLAYER_IDS` (player ids without `auth0|`, comma separated) and `REPORT_TABLE` (`report_db`). The other tables are `chess_db`, `user_db` and `puzzle_db`.

The chess server says who it's acting for with the player it already checked:
`X-Player-Token` (the signed-in player's access token) or `X-Guest-Game` (a
guest's `guest_game` token). The data service signed both, and checks them again
with its own key, and a player id in a body is never used. A player's access
token also has to carry the session id still on their row (one consistent read
per signed-in request), so after logout or Delete my account it's refused at once
with 401 `Session ended`, which the chess server answers as `SESSION EXPIRED`. A guest's player id is
their game's id, so a guest is only ever in that one game.

Only the chess server can call it. Every request except `/health` is signed
with `DATA_SERVICE_SECRET`, which only the two `.env` files have
(`utils/signature.js`). The signature is HMAC-SHA256 over the method, the path
with its query, `X-Data-Timestamp`, `X-Data-Request-Id` and the body exactly as
sent, and it goes in `X-Data-Signature`. `middleware/signature.js` refuses a
request with a 401 before the player is read or any route runs (only the JSON checks, 415, 400 and 413, come first) when:

- it isn't signed, or is signed with another secret;
- its method, path, query or body changed after it was signed;
- its timestamp is more than 30 seconds from now, either way;
- its request id was already used in the last 30 seconds (a replay).

To change the secret without refusing any requests:

1. In the data service's `.env`, set the new one as `DATA_SERVICE_SECRET` and
   the current one as `DATA_SERVICE_SECRET_OLD`, then restart it. It accepts both.
2. Put the new one in `server/.env` and restart the chess server.
3. Remove `DATA_SERVICE_SECRET_OLD` and restart the data service.

The signature only proves a request came from the chess server. Who the
request is for comes from a token only the data service can sign
([Session keys](#session-keys-252)).

| Route | What it checks before saving |
| --- | --- |
| `GET /health` | Nothing: answers without a player or the tables |
| `GET /health/tables` | Signed, no player: reads a key that's never saved from each table, `503` with the error's name when DynamoDB can't answer. The chess server's `GET /api/health` calls it |
| `GET /games/:gameId` | The requester is in the game (`?consistent=true` for a strongly consistent read) |
| `POST /games/:gameId/move` `{ from, to, promotion, lag_ms }` | In the game, open, their turn, a legal move on the stored board. Checkmate or a draw closes the game and rates a friend game |
| `POST /games/:gameId/ai-move` `{ from, to, promotion }` | AI games: the requester is in it, it's the AI's turn, and the move is legal |
| `POST /games/:gameId/takeback` | AI games: the requester is in it and it's open. Undoes two moves on their turn, one on the AI's (`409` with no move of theirs to take back). Saved only if the board hasn't changed. Removes the saved opening, the chess server saves the right one after. Friend games: saves who asked and the move (`takeback_player_id`, `takeback_move`), `409` at the same move again or when takebacks are off or used up. The opponent's press undoes one move if the player who asked just moved, two if they've been replied to, and counts it (`takeback_count`). Any move ends a request |
| `POST /games/:gameId/takeback/decline` | Friend games, the asked player. Ends the request; nobody can ask again until the next move |
| `POST /games/:gameId/opening` `{ board, eco, name }` | In the game, and `board` is still the stored board (`409` if not), a closed game too. The chess server has the data set, so the name is only checked for its shape |
| `POST /games/:gameId/forfeit` | In the game and it's open. The other side wins |
| `POST /games/:gameId/draw` | In the game and it's open. The opponent's standing offer is accepted and the game closes as a draw (`agreement`); in a timed game whose side to move has already flagged it closes as `timeout` instead and answers `timed_out: true`. Otherwise saves the requester's offer, one per player per move (`409` after that). Repeating a standing offer changes nothing |
| `POST /games/:gameId/draw/decline` | Friend games, the offered player. Ends the offer; the player who offered can't offer again until the next move |
| `POST /games/:gameId/draw/ai-answer` `{ accept }` | AI games, the requester's offer is standing. Draws the game or ends the offer. The chess server decides the answer: always yes until both sides have made their first move, then from the engine |
| `GET /games/:gameId/watch` | A signed-in player who needn't be in the game (spectating). The game, with `ratings` (both players', as `GET /games/:gameId/ratings` sends them), when it can be watched: a friend chess game that was accepted with spectators left on, while it's going and for 10 minutes after it ends. Anything else is `403` "This game can't be watched" |
| `GET /games/live` | A signed-in player. Up to 50 games from the `live-games` index, newest move first, leaving out a game that already ran out of time (its move deadline, clock or abort time), so fewer than 50 can come back: `{ status: 200, games: [{ game_id, white_name, black_name }] }` |
| `GET /games/:gameId/chat` | A player of the game. `{ status: 200, messages: [{ color, at, text }], mine, theirs }` (`"on"`, `"quick"` or `"off"`; a block either way reads as `"off"`). Friend chess games that were accepted, open or finished (`chatAllowed`); anything else is 403. |
| `POST /games/:gameId/chat` | `{ text }` (already cleaned by the chess server, at most 200 characters). Saved on the game item's `chat` attribute, newest 200 kept. 403 when either side's chat setting or a block refuses it. |
| `POST /games/:gameId/report` | `{ at?, reason, note?, block? }`. Saves a report to `report_db` with both names and the 10 messages around it (90-day TTL); a repeat is 409. With `block: true` the answer carries `player_id` once the block saves (a repeat too), so the chess server can redraw both Homes. |
| `POST /games/:gameId/block` | Blocks the opponent (the friend lists' `blocked`, at most 50), ending the friendship and any request. Also `POST /users/me/friends/block` and `/unblock` with `{ username }`; `/unblock` also takes `{ ref }` from the `blocked` list for a player with no username. |
| `GET /reports` | A player id in `ADMIN_PLAYER_IDS`: the newest 100 reports, names only. 403 for anyone else. |
| `GET /users/:playerId/notify?from=&game=` | The chess server only (403 with a player token). `{ notify: { settings (the six switches), push_subs, blocked, turn } }` for one notification: whether either player blocked the other, and whether it's still that player's move. |
| `POST /users/me/push` | `{ endpoint, keys }`. The signed-in player's device, 5 kept, the oldest dropped. `POST /users/me/push/remove` `{ endpoint }`; `POST /users/me/push/check` `{ endpoint }` answers `{ saved }`, whether that device is on the row; `POST /users/:playerId/push/remove` `{ endpoints }` is the server's cleanup of gone ones. |
| `POST /users/:playerId/notify/unsubscribe` | The chess server only. Turns the three email switches off. |
| `POST /games/due/claim` | `{ now }`. The chess server only. Takes up to 25 timed friend games whose deadline warning is due off the `due-games` index, each handed out once: `{ games: [{ game_id, player_id, opponent_id, opponent_name, move_deadline }] }`. |
| `GET /games/:gameId/ratings` | In the game. Both players' ratings |
| `POST /games/:gameId/flag` | The chess server only, no player. Closes a timed game as `timeout` when its flag has passed (plus the 500 ms lag allowance), the same check a read makes |
| `POST /games/ai` `{ color, level, start_fen }` | A signed-in player vs `CHESS_AI`, at a level from 600 to 3200 in steps of 100 (1300 if left out; 1 to 8, the levels from before, are still taken), from a playable position. The data service makes every new game id (16 random bytes, base64url, `newGameId` in `utils/games.js`) and answers with it in `game_data.game_id`; a body can't name one. The game is still saved only if the id is free (`attribute_not_exists`). Invites and rematches too |
| `POST /games/guest` `{ game_id, color, side, level, start_fen }` | Needs no player. `side` fixes this game's side while `color` is what Restart uses (the play page's first guest game). The guest's own game (their cookie) is reset and keeps its level, only while the stored game is still theirs; any other id (another browser's game, a player's game, `CHESS_AI`) gets a new game and that game isn't touched. Answers with `guest_token`, the guest's cookie for the game it saved |
| `POST /games/cards` `{ color, level, state, fen }` | A Chess Cards game vs `CHESS_AI`, for a signed-in player (as `/games/ai`) or a guest (as `/games/guest` with no `game_id`). `state` is the chess server's engine state, a JSON string of at most 300 000 bytes, stored as sent and never run here; `fen` is its board. The game gets `mode: "cards"` and `cards_version` 1 |
| `PUT /games/:gameId/cards` `{ version, state, fen, winner, reason }` | In the game, a card game, open. Saved only on the `cards_version` it names (`409` "Board changed before the move saved" if another save landed first), which then goes up by 1. `winner` (`w`, `b`, `draw`) with a fitting `reason` (`checkmate`, `king`, `skips`; or `stalemate`, `repetition`, `fifty`, `material` for a draw) closes the game in the same write |
| `POST /games/invite` `{ opponent_id, opponent_screenname, color, start_fen, takebacks, days_per_move, time_control, spectators }` | A signed-in inviter, not to themselves or the AI. A `PENDING` game; the names are each player's username, or their screenname (the inviter's comes from their token) |
| `POST /games/challenge` `{ color, start_fen, takebacks, days_per_move, time_control, spectators }` | A signed-in creator. A `PENDING` game with `challenge: true` and the other seat `OPEN_SEAT`, only on the creator's `requested_games` |
| `POST /games/match` `{ players: [idA, idB], time_control }` | The chess server only (signed, no player), #86: `400` invalid players or time control, `404 { missing: [ids] }` when a player's row is gone (only they stop seeking, the other is queued again), `403 { blocked: true }`, `409 { busy: [ids] }` when either has an open friend game, otherwise `200` with a new `OPEN` online timed friend game, no invite step. Each player gets the opposite of their last friend game colour when that works for both, otherwise random |
| `POST /games/:gameId/review` `{ review }` | The chess server only (signed, no player), game review: saves a finished game's review once, in its own `review#<gameId>` item, and sets `reviewed` on the game. `404` no game, `409` the game isn't over (also answered when the game's expiry changed since the read, or the save met another write twice in a row), `400` a card game or an invalid review (`version` 1, a position per board, a label per move), otherwise `200 { review }`. A second save answers the first one's review. The body can be up to 128 kb |
| `GET /games/:gameId/review` | The chess server only (signed, no player): a reviewed game's saved review, `200 { review }` or `404`. A review still on the game item (saved before its own item) is moved there first |
| `GET /explorer/:key`, `PUT /explorer/:key` `{ data }` | The chess server only (signed, no player; `403` for a player): the opening explorer's saved answers (db/db.explorer.js, controllers/explorerController.js, routes/explorerRoutes.js). `key` is `explorer-` + 64 hex (sha256 of the database and the first four FEN fields). `GET` answers `{ status: 200, data }` or `404`, `PUT` answers `200` |
| `POST /puzzles/next` `{ theme, min, max }` | A signed-in player, a guest or no player. `theme` is optional, one of the 12 `THEMES` in `utils/puzzleData.js` (`400` "Invalid theme"). `min` and `max` are optional, a 200 point range from `RANGE_MINS` (`400` "Invalid range"). Answers a random puzzle from the 50 point bands of the range (near 1500 when left out), or `404` "No puzzles found". Nothing is saved, and the player's gauntlet attempts don't matter here. Answers `200 { puzzle }` (the puzzle holds its moves) |
| `GET /puzzles/:puzzleId` | The chess server only (signed, no player; `403` for a player, since it holds the solution): `400` "Invalid puzzle", `404` "Puzzle not found", otherwise `200 { puzzle }` |
| `POST /gauntlets/open` `{ min, max, theme?, length }` | A signed-in player. Starts a gauntlet (`length` 5, 10, 25 or 50) and reserves all its puzzle ids at once (`gauntlet_open` on the user row) and saves an `a#` attempt for each in the same transaction, from puzzles without one. `200 { gauntlet, puzzle }`; `409` "A gauntlet is already open", `404` "Not enough new puzzles for this range and theme. Try another.", `400` "Invalid range" |
| `GET /gauntlets/open` | A signed-in player. `200 { gauntlet, puzzle }` for the current box, `404` "No open gauntlet" |
| `POST /gauntlets/open/box` `{ index, result }` | A signed-in player. Records the current box (`solved` or `missed`) once (a compare-and-swap on `gauntlet_open`): `200 { gauntlet }`; `409` "Box decided" |
| `POST /gauntlets/open/next` | A signed-in player. `200 { gauntlet, puzzle }` for the next box, or `{ card }` after the last (the card is saved with `expires_at`); `409` "Box not decided" |
| `POST /gauntlets/open/forfeit` | A signed-in player. Ends the gauntlet with the unplayed boxes `forfeited` and answers `200 { card }` |
| `GET /gauntlets` | A signed-in player. `200 { cards, featured }`: their cards newest first (the last 21 days and saved ones) and the featured card's id or `null` |
| `POST /gauntlets/:id/save`, `/unsave`, `/feature`, `POST /gauntlets/unfeature` | A signed-in player. Saving removes `expires_at`, unsaving sets it again, featuring saves the card and writes `gauntlet_featured`. `200 { card, featured }`; `404` "Gauntlet not found", `400` "Invalid gauntlet" |
| `GET /games/:gameId/challenge` | A signed-in player with the link: `{ open, name, player_color, start_params }`. Any other game answers "Game data not found" |
| `POST /games/:gameId/join` `{ replace_current }` | A challenge link, not its creator. Same order as accept: their open friend game answers `{ status: 409, game_id }` unless `replace_current`; the creator in another friend game is refused; then a conditional write takes the seat (`409` "Game is taken"); only then the open game is forfeited and their sent invite cancelled |
| `POST /games/:gameId/accept` `{ replace_current }` | Pending, only the invited player. In this order: their own open friend game answers `{ status: 409, game_id }` unless `replace_current`; the inviter in another friend game is refused; then the invite is accepted (a conditional write: one declined or cancelled since is refused and nothing changes), and only then their friend game is forfeited (`forfeited`) and their sent invite cancelled (`dropped_invites`) |
| `POST /games/:gameId/decline` | Pending, either player. The answer includes the invite, so the chess server can tell both Homes |
| `POST /games/:gameId/rematch/cancel` | The player who pressed Rematch takes it back, safe to repeat. `{ cancelled: false }` once the other press has claimed the rematch |
| `POST /games/:gameId/rematch` | A friend game that's over and the requester is in it. Neither player can be in another friend game. The first press waits 5 minutes; the second makes the game with the inviter's pick and cancels both players' sent invites (`dropped_invites`). Pressing again while that game is open finishes whatever a failed save left: it makes the game under the saved id if it's missing, then repeats the list adds and the cancels. A missing game is only made again up to an hour after `rematch_expires`; after that TTL deleted it, so the press answers 409 "Rematch ended" and makes nothing |
| `GET /users/me` | A signed-in player's own row as stored (`?consistent=true`). `?games=true` also prunes expired games and invites and adds the open AI and friend game, the open games, the sent invite and the received invites. Guests have no row (403) |
| `POST /users/me/settings` `{ ai_level, ai_color, friend_color, status_display, chat, email_turn, email_invite, email_deadline, push_turn, push_invite, push_deadline, language, theme }` | Any of these fields, at least one, merged into the saved settings. `ai_level` is 600 to 3200 in steps of 100 (or 1 to 8 from before), `ai_color` and `friend_color` are `w`, `b`, `random` or `alternate`, `status_display` is `effects` or `badges`, `chat` is `on`, `quick` or `off`, the six notification switches are true or false, `language` is `en` or `es`, and `theme` is any name of 1 to 24 lowercase letters, digits or dashes (the client keeps the real list). A field that fails its check, or `null`, refuses the whole save with 400 |
| `POST /users/me/username` `{ username }` | The username rules again (`utils/username.js`), then `claimUsername`: someone else's name, in any capitals, answers `{ status: 409 }` |
| `GET /users/named/:username` | A signed-in player. Who holds a username, in any capitals: `{ status: 200, player_id, username }` or `{ status: 404 }`. The chess server's invite by username |
| `GET /users/search?prefix=` | A signed-in player. Up to 10 usernames starting with `prefix` (2 or more characters), in any capitals, sorted, from the `username-search` index: `{ status: 200, usernames }`. Names only, the index doesn't hold who owns them |
| `GET /users/profile/:username` | A signed-in player. Another player's profile by username, in any capitals: `{ status: 200, player_id, username, rating: { rating, rated_games }, record: { friend, ai }, games, rating_history }` (their newest 20 finished games, and the rating after each rated game among their newest 100) or `{ status: 404 }`. The chess server keeps `player_id` to itself |
| `GET /users/leaderboard` | A signed-in player. Up to 50 players from the `rating-board` index, highest rating first: `{ status: 200, players: [{ username, rating, rated_games }] }` |
| `GET /users/me/friends` | A signed-in player's friends and requests with each one's current username: `{ status: 200, friends, sent, received, blocked }`, each `[{ player_id, username }]`, sorted by name. `blocked` has no ids: `[{ username }]`, then `{ username: null, ref }` for a player with no username. A blocked id whose row is gone is dropped from the row as it's read |
| `POST /users/me/friends/request`, `/accept`, `/decline`, `/cancel`, `/remove` `{ username }` | A signed-in player, on the player holding that name (`utils/friends.js` has the rules and limits). `changeFriends` saves both rows in one transaction, and answers `{ status, player_id, message }` |
| `POST /users/me/delete` | Refused (409) while the player has an open game or an invite: the chess server forfeits, cancels and declines them first. Then they're taken off everyone's friend lists (`friend_ids` says who), `erasePlayer` (`db/db.erase.js`) takes them off other players' blocked lists, erases them from their games and deletes the reports they sent or are named in, and the row and the username claim are deleted. A step that fails answers 500 with the row still there, so the delete can run again |
| `POST /session/login` `{ id_token, user }` | Needs no player. Auth0's `id_token` checked against Auth0's saved keys (RS256, our tenant and client, not expired, at most 5 minutes old, used once), and `user` (the chess server's `getAuth0User`, which only looks on `AUTH0_CONNECTION`) must be the one it names, with an `auth0|` id. Then the access and refresh tokens, with the session id on the player's row (made at their first login) |
| `POST /session/refresh` `{ refresh_token }` | A refresh token it signed, whose session id is still the one on the row. A new pair |
| `POST /session/logout` `{ refresh_token }` | A refresh token it signed. Clears the session id, so no device can refresh and every access token already out is refused. A token from a session that already ended changes nothing |

The rules about a player's other games ("one AI game and one friend game at a
time", `replace_current`, one sent invite) stay on the chess server: it makes
the forfeits and cancels first, and each of those is an action the player can
take here too.

Each route lists the body fields it takes, and anything else is refused with
a 400. Bodies must be JSON and 16kb at most (640kb on the two card game routes). A request the data service
handles answers 200 with `db/`'s `{ status, game_data, message }`. A
refused one answers with its own status (400, 401, 403, 404, 409, 413 or 415)
and logs one line, `REFUSED <method> <path> <status> <why>`, without the body
or the token.

`server/dataClient.js` sends each call signed, with the player of the request it's
answering (an `AsyncLocalStorage` context, so the controllers don't pass it
around): their access token when it's still good, otherwise a guest's
`guest_game` cookie when it's still good. A call that gets no answer in 3 seconds, a 5xx, or a
signature refusal (a wrong `DATA_SERVICE_SECRET`) answers the player 503 "Try
again in a moment". Each action is one call, so nothing is half saved. The rules
about a player's other games still run on the chess server first, and accepting
an invite with `replace_current` is one call, so the inviter is checked before
the player's own game is forfeited.

`utils/validate.js`, `rating.js`, `username.js`, `signature.js`, `sessionKeys.js` and `games.js` are copies of
the server's, and `test/service/shared.test.js` fails if they differ, so change both.

## Session keys (#252)

The data service signs every access, refresh and guest token with its private
key (`SESSION_PRIVATE_KEY`, ES256). The chess server only has the public key
(`SESSION_PUBLIC_KEY`). Each token names its key in its header (`kid`, made from
the key itself), and only ES256 tokens signed with a key they have are
accepted: an HS256 token, a `none` token or another key's is refused by both.

### Making the session keys

On AWS, run this on the data service, so the private key never leaves it. Use a
different key on your Mac than on the live site, so a session made locally
can't be used there.

```bash
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out session-key.pem   # SESSION_PRIVATE_KEY
openssl pkey -in session-key.pem -pubout                                                              # SESSION_PUBLIC_KEY
```

Each goes in its `.env` as a multi-line value in double quotes, the private key
in `data-service/.env` and the public key in `server/.env`:

```ini
SESSION_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----
...
-----END PRIVATE KEY-----"
```

Then delete `session-key.pem`. Both services check the key when they start and
exit if it isn't a P-256 key (the chess server also refuses a private key).

### Saving Auth0's keys

A login's `id_token` is checked against Auth0's public keys. The data service
has no internet, so they're saved next to it as `auth0-jwks.json`
(`AUTH0_JWKS_FILE`, not committed). The data service won't start without it.

```bash
# on your Mac, in this folder (the domain is AUTH0_ISSUER_BASE_URL_ORIGIN)
curl -s https://<tenant domain>/.well-known/jwks.json -o data-service/auth0-jwks.json

# on AWS, then on the data service
scp -J ubuntu@<chess-ip> data-service/auth0-jwks.json ubuntu@<data-service-ip>:/tmp/
sudo install -o dataservice -g dataservice -m 644 /tmp/auth0-jwks.json /opt/data-service/auth0-jwks.json && sudo systemctl restart data-service
```

Auth0 rarely changes its signing key. When it does, logins fail and the data
service logs `REFUSED POST /session/login 401 Bad id token: unknown key`: save
the keys again.

### Changing the session key

To change it without signing anyone out:

1. Make a new pair. Put the new public key in `server/.env` as
   `SESSION_PUBLIC_KEY_NEXT` and restart the chess server. It accepts both.
2. In the data service's `.env`, set the new private key as
   `SESSION_PRIVATE_KEY` and the old public key as `SESSION_PUBLIC_KEY_OLD`,
   then restart it. New tokens use the new key, and old ones still refresh.
3. After 25 days (refresh tokens last 7 days, guest games 25 days after their
   last move), set `SESSION_PUBLIC_KEY` in `server/.env` to the new key, remove
   `SESSION_PUBLIC_KEY_NEXT` and `SESSION_PUBLIC_KEY_OLD`, and restart both.

In the wrong order (step 2 before step 1), the chess server can't read the new
tokens: it answers 503 and logs `its tokens are signed with key <kid>, which
SESSION_PUBLIC_KEY / SESSION_PUBLIC_KEY_NEXT isn't`. Do step 1.

If the private key leaks, change both at once without the overlap. Everyone is
signed out, and guests start a new game.

## Stored data

**Stored data** (details in `data-service/db/`):

- **`opening`** (JSON `{ eco, name }`) is the latest named position the game reached. Games that haven't reached one don't have it.
- **`move_deadline`** (epoch seconds) is when the next move is due in a friend game with `days_per_move`, saved with every move and when the game starts. Any read of the game or its player's open games after it passes closes the game as `timeout` (`retrieveGame`, `pruneOpenGames`), with no timer, so a game nobody opens stays open until its TTL.
- **`white_ms`, `black_ms`** (numbers, milliseconds left) and **`turn_started_at`** (epoch ms) are a timed friend game's clock, #85: `time_control` on an invite or challenge (one of the five `TIME_CONTROLS` in `utils/games.js`; `400` "Invalid time control", or "Pick one time limit" with `days_per_move`). They're written in the same conditional `updateItem` as the move (`updateGame`). The clock starts after the first move, so `turn_started_at` is absent until then and after the game ends; a game that ends without a move (forfeit, agreed draw) charges the side to move for its turn in the same write, and a timeout sets it to 0. A timed game has no `move_deadline`. A move's `lag_ms` is given back on the clock, capped at 500 ms (`LAG_CAP_MS`) and at what is left of the mover's lag budget (**`white_lag_ms`**, **`black_lag_ms`**, #566: 1000 ms to start and at most, `LAG_BUDGET_MS`, less the lag given, plus 100 ms a move, `LAG_REFILL_MS`; absent until that side's first clocked move, which counts as a full budget), so answering pings late on purpose stops paying after a few moves, and reads, the flag route and the chess server's timer wait that 500 ms past the flag. Each timed move logs a `Clock:` line (time taken, lag, time left). Responses for a timed game also carry `clock_now` (this service's time, never stored).
- **`online`** (`true`) marks a game made by `POST /games/match` (#86), or a rematch of one (issue 581: a player who walks away before the first move doesn't hold the other's friend game slot). It is a friend game that takes the friend game slot and is rated, with chat, spectators and rematch as usual. **`abort_at`** (epoch ms) is when its side to move must have moved first: `ABORT_MS` (30 seconds) from the start, again from white's first move, removed by the second move or the end. Past it the game closes with winner `draw`, reason `abort`, no record and no rating change. `closeOverdueGame` closes it on a read or when the player's game list loads, and the chess server's timer asks for it too.
- **`reviewed`** (`true`, set once by `POST /games/:gameId/review`) says a finished game has a review. The review itself, `{ version, positions: [{ eval, mate, winChance, best }], labels, white, black }` as a JSON string, is the `review` attribute of its own chess_db item, `review#<gameId>` (game ids never hold a `#`), so the game's other reads don't pay for its ~30 KB. That item copies the game's `expireAt`, so TTL takes both together, and gets the same `expireAt` when a dropped AI game is set to expire; deleting the game (an erased player's AI game) deletes it first. A game that says `reviewed` but whose review item is gone can be reviewed again. Games reviewed before this kept `review` on the game item: a game read only says `reviewed`, and `GET /games/:gameId/review` moves it to its own item.
- **Live games index:** `live-games` on `chess_db` (key `live`, always `"friend"`, sorted by `live_at`) holds a watchable friend game while it is going. `updateGame` puts a game on it and every ending takes it off. It projects `white_name`, `black_name`, `game_board`, `move_deadline`, `turn_started_at`, `white_ms`, `black_ms` and `abort_at` (`LIVE_FIELDS` in `db/db.watch.js`), which the list needs to leave out a game that already ran out of time. Since v1.41.0 that list must match `non_key_attributes` in `terraform/modules/dynamodb`: apply Terraform and wait for the index to be ACTIVE before deploying the data service, and the live list is unavailable while the index rebuilds. The Watch buttons on the friends list and profiles skip an overdue game the same way.
- **Other indexes:** `due-games` on `chess_db` (keys only, the deadline warnings), and on `user_db` `username-search` (the names, for `/users/search`) and `rating-board` (the leaderboard).
- **Explorer items** (`{ game_id: key, explorer, expireAt }`, saved by `PUT /explorer/:key`) are in the `chess_db` table beside the games: `game_id` is `explorer-` + 64 hex, `explorer` is the answer as a JSON string, and `expireAt` is 30 days on. An item with no `moves` is not a game, so reading a game by such an id answers `404`.
- **`puzzle_db`** is its own table (made by Terraform, TTL on `expires_at`) with a `pk` / `sk` key. It holds the puzzles, imported once by hand from Lichess's puzzle database (CC0) with `scripts/importPuzzles.js`: a puzzle item (`p#<id>` / `p`: `fen`, `moves` as UCI text, `rating`, `rd`, `themes`, `url`), and pick items (`b#<band>` and `b#<band>#<theme>` / 8 hex characters from the id's sha256, `#` and the id, holding `id`) so a random key picks a puzzle. The import keeps the 2,500 most popular puzzles of each 50 point band (600 to 2800). A puzzle a player has met in a gauntlet is an attempt item `u#<user_id>` / `a#<puzzle id>` (`at`), and a gauntlet reserves only puzzles without one. A finished gauntlet is a card `u#<user_id>` / `g#<ms>#<8 hex>` (`min`, `max`, `theme`, `length`, `boxes`, `accuracy`, `completedAt`, `saved`) with `expires_at` 21 days after it ended, removed when the player saves it. Delete my account removes both kinds (`deletePuzzleItems`, before the row).
- **`open_friend_game`** on the `user_db` row is the id of the last friend game that started for that player (a match, an accept, a join or a rematch). The start saves the game and both players' rows in one transaction, each row only while it still holds the value the busy check read (`friendGameCheck`, `startWithClaims`), so two starts at once can't both save. It is never cleared: a game it names that has ended doesn't count.
- **Gauntlet state** is on the `user_db` row: `gauntlet_open` (the open gauntlet as JSON: settings, its reserved puzzle ids, the boxes so far) and `gauntlet_featured` (the featured card's sk). There is no puzzle rating.
- **`start_params`** (JSON `{ color, fen, takebacks, days_per_move, time_control, spectators }`, `takebacks: 0` turns friend game takebacks off, `spectators: 0` turns watching off) is what Restart and Rematch reuse. `moves`
  only has the moves played, so anything that replays them (threefold
  repetition, PGN, takebacks) starts from `start_params.fen` when it's there.
- **Facing lists** (`w_knight`, `b_knight`, `w_piece`, `b_piece`) start from the
  position (`startPieces`) and hold where each piece faces now. `undoMoves`
  replays the remaining moves through `faceMove` and saves with `updateGame`, so
  an undo and a move on the same board can't both land.
- **Friend games** save `inviter_id`. An invite is a `PENDING` game in both
  players' `requested_games`; accepting makes it `OPEN` and moves it to
  `open_games`; declining deletes it; closing moves it to `closed_games`. List
  saves retry when the row changed, so two changes at once both stay.
- **`created_at`** is when the game was made (ISO, UTC), the PGN's `Date`. Games
  from before it don't have one, and a guest's reset sets it again.
- **Expiry:** signed-in players' finished games lose `expireAt` and are kept.
  Guests' games and open games are deleted 25 days after the last move, and
  Delete my account deletes the player's games nobody else sees (AI games, and
  games against a deleted player or an empty seat), and puts "Deleted player" in
  their place in the games another player still sees (`db/db.erase.js`
  `eraseGamesOf`).
- **`user_db` rows** are made at first login (`startSession`) and hold the game
  lists, `settings`, `rating`, `rated_games`, `username`, `sid` and `friend_lists`,
  the record (`friend_wins`, `friend_losses`, `friend_draws`, `ai_wins`, `ai_losses`,
  `ai_draws`: a finished game both sides moved in adds 1, Chess Cards games don't count)
  and `board` (`"rating"` from the 10th rated game on, which puts the row in the
  `rating-board` index the leaderboard reads).
- **Friends:** `friend_lists` is a JSON string, `{ friends, sent, received }` of
  player ids. Names are looked up when the list is read, so a rename shows
  straight away. `changeFriends` saves both players' rows in one transaction,
  and reads again when either row changed.
- **Usernames:** the row's `username`, plus a `username#<lowercase>` item that
  holds the name. `claimUsername` saves all three changes in one transaction, and
  `deleteUser` removes the row and the item together.
- **Ratings** (`utils/rating.js`): Elo from 1500, `K × (score − expected)`, K = 40
  for the first 10 rated games (shown with `?`), then 20, never below 100. Only
  friend games from the standard position where both sides moved are rated.
  Both ratings and the game's `ratings` save in one transaction: conditional on
  `rated_games`, so two games ending at once both count, and on the game having no
  `ratings`, so it is never rated twice. A rating that still fails doesn't stop the
  game closing, and logs a line starting `RATING FAILED`.
  Each rated game keeps `ratings` (`{ w, b: { before, after }, at }`), the rating
  history for a future profile chart (#81).
- **Threefold repetition:** the server replays the saved moves, but only once 8
  half moves have passed without a capture or pawn move.

## Tests

The data service has its own tests, the same way as the [server's](../server/README.md#tests) (`data-service/test/`). Run them with `npm test` in `data-service/` (`node --test "test/**/*.test.js"`, Node 24 or later). The table lists the main files; each route and `db/` module also has its own file under `game/`, `account/` and `db/`.


| File | What it covers |
| --- | --- |
| `account/signature.test.js` | Signed requests: unsigned, another secret, a changed body, path, query or method, a timestamp over 30 seconds either way, a replayed request, and the old secret during a change. Behind a good signature, another player's token still gets nothing, and a `user_id` in a body is refused |
| `account/session.test.js` | Logins: only Auth0's `id_token` (not forged, our client and tenant, not expired, at most 5 minutes old, used once) for the user it names. Refresh while the session id is unchanged, and not after logout (on any device) or Delete my account. An access token already out is refused after either, and can't make the deleted row again. The old key during a change. Guest tokens only for the game just made, with the same guest session from game to game |
| `account/users.test.js` | A player's own row: reading it with their games (expired ones pruned), settings, usernames (taken in any capitals, the rules), and Delete my account only once every game and invite is answered. Guests have no row |
| `game/lifecycle/` | New AI games, guest games (only a guest's own game is reset), invites, accepts and declines, and rematches. Each refusal makes or changes nothing. `lifecycle-oneFriendGame.test.js`: a friend game that starts between the busy check and the save makes the later match, accept, join or rematch fail |
| `game/cardsGame.test.js` | Chess Cards games: a new one starts at version 1 with the state as sent, a save lands only on the version it names (409 and nothing changes otherwise), a save with a winner closes the game, and bad fields, versions, states, boards and results are refused. The two card routes' larger body limit, and every other route keeping 16kb |
| `game/games.test.js` | The game routes: only the player in the request, only in their own game (a guest only in their one game), only the body fields the route names. Illegal moves, moves out of turn, moves in someone else's game, a board sent in place of a move, a refresh or changed token, another key's, an HS256 or a `none` token: each refused with the stored game unchanged, and logged without the body or token |
| `db/db-conditionalWrites.test.js` | The conditional writes: two moves at once, an undo and a move at once, one close per game, a closing move saving its result in one write, a move refused on a game closed since its read, draw offers (one per player per move, ended by a move, an accept losing to a move), invite answers, rematch presses, game list changes at once. Saves that don't depend on reading back what they wrote |
| `db/rating.test.js`, `ratingRules.test.js` | The Elo math, which games are rated, two of a player's games ending at once, a failed write changing neither rating, and a game rated only once |
| `game/liveGames.test.js` | The live list: newest first, at most 50, overdue games left out (by deadline, clock or abort time), and the index's projected fields matching exactly what the list reads |
| `service/shutdown.test.js` | `SIGTERM` on the real `index.js`: a running request finishes before the exit, a new one is refused, and the next start answers `/health` |
| `service/shared.test.js` | `utils/validate.js`, `rating.js`, `username.js`, `signature.js`, `sessionKeys.js` and `games.js` are the same files as the server's, and both pin the same `chess.js` |

## Layout

```text
data-service/                The only code that reads and writes DynamoDB (#245), the chess server calls it; on a private instance on AWS
  index.js                   Express: /health, JSON bodies (16kb, 640kb for the card game routes), the signature, /health/tables, the player, the routes. Listens on DATA_SERVICE_HOST
  config.js                  Reads data-service/.env
  db/                        chess_db, user_db, report_db and puzzle_db reads and writes, one db.<topic>.js file each (index.js exports them)
  routes/gameRoutes.js       /games/ai, guest, cards, invite, challenge, match, live & /games/:gameId and its actions (move, draw, chat, watch, review, rematch and the rest), each with the body fields it takes
  routes/userRoutes.js       /users/me, settings, username, friends, delete: only the signed-in requester's own row; plus named, search, profile and leaderboard
  routes/notifyRoutes.js     /users/me/push, /users/:playerId/notify, /games/due/claim: notifications, mounted before the other routes
  routes/reportRoutes.js     /reports: the chat reports, admins only
  routes/sessionRoutes.js    /session/login, refresh, logout: the only place session tokens are made
  routes/explorerRoutes.js   /explorer/:key (GET, PUT): the chess server only, the opening explorer's saved answers (db/db.explorer.js, controllers/explorerController.js)
  routes/puzzleRoutes.js     /puzzles/next, /:puzzleId: a random puzzle of a range and a puzzle by id (the chess server only) (db/db.puzzles.js, controllers/puzzleController.js)
  routes/gauntletRoutes.js   /gauntlets/*: the open gauntlet and the result cards (db/db.gauntlets.js, controllers/gauntletController.js)
  controllers/game/          Each game action, checked against the stored game before it saves
  controllers/gauntletController.js  Start, box result, next, forfeit, and save, unsave and feature a card (db/db.gauntlets.js)
  controllers/userController.js  getMe (with games), saveSettings, saveUsername, deleteMe (only once every game is left)
  controllers/sessionController.js  login (checks Auth0's id_token), refresh & logout (the session id on the player's row)
  controllers/explorerController.js The opening explorer's cache of Lichess answers (the chess server only)
  controllers/puzzleController.js A random puzzle of a range for anyone, and a puzzle by id for the chess server
  controllers/notifyController.js Notifications (#84): the chess server's reads & writes about a player who isn't the requester
  controllers/reportController.js The newest chat reports, admins only (ADMIN_PLAYER_IDS)
  middleware/signature.js    checkSignature(): only signed requests, sent within 30 seconds, once; keepRawBody()
  middleware/player.js       req.player from X-Player-Token or X-Guest-Game, checked with its own key; requirePlayer, requireSignedIn
  middleware/fields.js       onlyFields(): refuses a body field the route doesn't name
  utils/games.js             playerInGame (a guest only in their own game), game state, start settings & pickSides, level & id checks (the same file as server/utils/games.js)
  utils/puzzleData.js        The 12 themes, the 50 point bands, a puzzle's pick key, and a Lichess CSV row to a puzzle and its puzzle_db items (used by the import)
  utils/refuse.js            refuse(): the 4xx answer and its REFUSED log line
  utils/signature.js         sign(), signedHeaders(), signatureMatches(): the HMAC the chess server signs with
  utils/tokens.js            Signs the access, refresh & guest tokens with SESSION_PRIVATE_KEY (ES256)
  utils/dynamo.js            The DynamoDB read loops db/ and the backfill script share
  utils/plainBody.js         A response leaves DynamoDB's shapes ({ S: "..." }) plain
  utils/seenOnce.js          A key used once while fresh: replayed request ids & used id_tokens
  utils/chat.js              The chat setting's values (#108)
  utils/friends.js           Friend requests (#40): what each action does to the two players' friend lists
  utils/record.js            Win / loss / draw records (#112) on each signed-in player's row
  utils/gauntlets.js         Puzzle gauntlet rules: the gauntlet the browser sees and a result card's puzzle_db item
  utils/validate.js, rating.js, username.js, sessionKeys.js  The same files as server/utils/ (test/service/shared.test.js)
  scripts/backfillUsernameSearch.js  A one-time fix for rows from before username search, run by hand with an admin's AWS credentials
  scripts/importPuzzles.js   Fills puzzle_db once, by hand, after the Terraform apply that makes it: `node scripts/importPuzzles.js <lichess_db_puzzle.csv> [--dry-run] [--rate 500]` (unpack the .csv.zst from database.lichess.org first; run with an admin's AWS credentials; safe to run again)
  auth0-jwks.json            Auth0's public keys, saved here (not committed, README.md -> Saving Auth0's keys)
  test/                      Data service tests (npm test): game, account, db and service tests, plus helpers/ (keys.js: the test run's keys)
```

---

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · **Data service** · [Deploy](../deploy/README.md) · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

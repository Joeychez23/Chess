/*
*	/watch/ with no game id (issue 519): signed out goes to login, signed in is told the game can't be watched.
*	pages/play/index.js only loads in the browser, so the checks read the source
*/
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const page = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/index.js"), "utf8");

test("a signed-out visitor on any /watch/ url goes to login, never to a guest game", () => {
	assert.match(page, /if \(\(gameId \|\| replay \|\| watching\) && !sessionUser\) \{ return auth\.login\(/);
});

test("a signed-in player on a bare /watch/ stays on the page instead of going Home", () => {
	assert.match(page, /if \(!gameId && sessionUser && !watching\) \{ return window\.location\.replace\("\/"\); \}/);
});

test("a bare /watch/ asks the server nothing and shows This game can't be watched", () => {
	assert.match(page, /const response = !gameId \? null [^\n]*\n\s*: watching \? await getWatchGame\(CHESS_URL, gameId\)/);
	assert.match(page, /if \(response\?\.status != 200\) \{ return gameNotFound\(sessionUser, watching \? t\("This game can't be watched"\)/);
});

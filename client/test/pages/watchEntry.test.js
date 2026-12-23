/*
*	/watch/ with no game id (issue 519): signed out goes to login, signed in is told the game can't be watched. A signed-out review link
*	keeps its ?review=1 through login (issue 589).
*	pages/play/index.js only loads in the browser, so the checks read the source; where login brings the visitor back is pages/play/loginReturn.js
*/
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { loginReturnPath } = require("../../src/js/pages/play/loginReturn.js");

const page = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/index.js"), "utf8");

test("a signed-out visitor on any /watch/ url goes to login, never to a guest game", () => {
	assert.match(page, /if \(\(gameId \|\| replay \|\| watching\) && !sessionUser\) \{[^}]*return auth\.login\(loginReturnPath\(window\.location\)\);/);
});

test("signing in from a /replay/:gameId?review=1 link comes back with ?review=1, any other query is dropped (issue 589)", () => {
	assert.equal(loginReturnPath({ pathname: "/replay/g1", search: "?review=1" }), "/replay/g1?review=1");
	assert.equal(loginReturnPath({ pathname: "/replay/g1", search: "?review=1&x=2" }), "/replay/g1");
	assert.equal(loginReturnPath({ pathname: "/replay/g1", search: "?x=1" }), "/replay/g1");
	assert.equal(loginReturnPath({ pathname: "/play/g1", search: "" }), "/play/g1");
	assert.equal(loginReturnPath({ pathname: "/replay/g1", search: "?review=" }), "/replay/g1?review=", "an empty review value still counts as only ?review");
});

test("a signed-in player on a bare /watch/ stays on the page instead of going Home", () => {
	assert.match(page, /if \(!gameId && sessionUser && !watching\) \{ return window\.location\.replace\("\/"\); \}/);
});

test("a bare /watch/ asks the server nothing and shows This game can't be watched", () => {
	assert.match(page, /const response = !gameId \? null [^\n]*\n\s*: watching \? await getWatchGame\(CHESS_URL, gameId\)/);
	assert.match(page, /if \(response\?\.status != 200\) \{ return gameNotFound\(sessionUser, watching \? t\("This game can't be watched"\)/);
});

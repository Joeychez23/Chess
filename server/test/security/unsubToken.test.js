/*
 *  unsubToken.test.js  --  chess server tests
 *	Unsubscribe Tokens (utils/notify/unsubToken.js)
 *  base64url(playerId) "." base64url(HMAC-SHA256(NOTIFY_SECRET, playerId)): only the server's secret makes one that reads back
 *
 */

require("../helpers/env.js");
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const config = require("../../config");
const { makeUnsubToken, readUnsubToken } = require("../../utils/notify/unsubToken.js");

const SECRET = "test-notify-secret-0123456789abcdef0123456789";
let saved;
beforeEach(() => { saved = config.notifySecret; config.notifySecret = SECRET; });
afterEach(() => { config.notifySecret = saved; });

const flip = (char) => (char === "A" ? "B" : "A");

test("a token reads back to its player", () => {
	for (const playerId of ["64f1c2a9b8e7d6c5b4a39281", "abc|def", "ü"]) {
		const token = makeUnsubToken(playerId);
		assert.equal(typeof token, "string");
		assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
		assert.equal(readUnsubToken(token), playerId);
	}
});

test("a token changed by one character, cut short, empty, not a string or signed with another secret reads as null", () => {
	const token = makeUnsubToken("player-1");
	for (let i = 0; i < token.length; i++) {
		if (token[i] === ".") { continue; }
		const changed = token.slice(0, i) + flip(token[i]) + token.slice(i + 1);
		assert.equal(readUnsubToken(changed), null, `changed at ${i}`);
	}
	for (const bad of [token.slice(0, -1), token.slice(0, token.indexOf(".")), token.slice(0, token.indexOf(".") + 1), `${token}.x`, `${token}=`, "", ".", null, undefined, 42, {}, [token]]) {
		assert.equal(readUnsubToken(bad), null, JSON.stringify(bad));
	}
	config.notifySecret = "another-secret-0123456789abcdef0123456789abc";
	const other = makeUnsubToken("player-1");
	config.notifySecret = SECRET;
	assert.equal(readUnsubToken(other), null);
});

test("one player's signature under another player's id reads as null", () => {
	const alice = makeUnsubToken("alice-id");
	const bob = makeUnsubToken("bob-id");
	const swapped = `${bob.split(".")[0]}.${alice.split(".")[1]}`;
	assert.equal(readUnsubToken(swapped), null);
});

test("with no secret set no token is made and none reads back", () => {
	const token = makeUnsubToken("player-1");
	config.notifySecret = "";
	assert.equal(makeUnsubToken("player-1"), null);
	assert.equal(readUnsubToken(token), null);
});

test("an empty or non-string player id makes no token", () => {
	for (const bad of ["", null, undefined, 7, {}]) { assert.equal(makeUnsubToken(bad), null); }
});

test("another spelling of the same id reads as null", () => {
	const [id, signature] = makeUnsubToken("ab").split(".");
	assert.equal(id, "YWI");
	assert.equal(Buffer.from("YWJ", "base64url").toString(), "ab"); // LOOSE BASE64: THE SPARE BITS ARE IGNORED
	assert.equal(readUnsubToken(`YWJ.${signature}`), null);
});

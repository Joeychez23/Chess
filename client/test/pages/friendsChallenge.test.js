// A PROFILE'S CHALLENGE BUTTON OPENS /friends?challenge=<username>: THE FRIENDS PAGE READS THE NAME FROM THE URL & FILLS ITS INVITE FORM WITH IT.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO THE FUNCTION'S SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody, functionSource, runFunctions, strictFunction } = require("../helpers/source.js");

const source = readSrc("js/pages/friends/index.js");
const body = (name) => functionBody(source, name);
const { isUsername } = require("../../src/js/pages/utils/username.js"); // THE FRIENDS PAGE'S USERNAME CHECK, SHARED WITH CREATE ACCOUNT
const challengeName = (search) => strictFunction("search", "isUsername", body("challengeName"))(search, isUsername);

test("the name comes from ?challenge=, decoded", () => {
	assert.equal(challengeName("?challenge=Bob"), "Bob");
	assert.equal(challengeName("?x=1&challenge=Bob_2"), "Bob_2");
});

test("no name, or one no username could be, challenges nobody", () => {
	assert.equal(challengeName(""), null);
	assert.equal(challengeName("?challenge="), null);
	assert.equal(challengeName("?challenge=a%20b"), null);
	assert.equal(challengeName("?challenge=%3Cscript%3E"), null);
});

/** startFriends & challengeName run on stubs: the first draw waits on a promise the test resolves, challengeFriend records each name it gets */
async function startFriends(search, { signedIn = true } = {}) {
	let drawn;
	const firstDraw = new Promise((resolve) => { drawn = resolve; });
	const challenged = [];
	const page = runFunctions(source, ["startFriends", "challengeName"], {
		isUsername, sessionCheck: Promise.resolve({ username: "Alice" }), auth: {}, state: {}, window: { location: { search } },
		signedIn: () => signedIn, playerIdOf: () => "alice", refreshFriends: () => firstDraw, watchGames() {}, showPageWhenDrawn() {},
		challengeFriend: (username) => challenged.push(username),
	});
	await page.startFriends();
	return { challenged, draw: async () => { drawn(); await firstDraw; await null; } };
}

test("the Friends page fills the invite form only after its first draw", async () => {
	const page = await startFriends("?challenge=Bob");
	assert.deepEqual(page.challenged, []); // A DRAW STILL TO COME WOULD CLEAR THE FIELD
	await page.draw();
	assert.deepEqual(page.challenged, ["Bob"]);
});

test("no name, a name no username could be, or a signed-out player fills nothing", async () => {
	for (const [search, options] of [["", {}], ["?challenge=a%20b", {}], ["?challenge=Bob", { signedIn: false }]]) {
		const page = await startFriends(search, options);
		await page.draw();
		assert.deepEqual(page.challenged, [], search);
	}
});

test("Home sends a profile's old challenge link on to the Friends page, keeping the name", () => {
	const redirect = readSrc("js/pages/home/index.js").match(/^if \(new URLSearchParams\(location\.search\)\.has\("challenge"\)\) \{[^\n]*\}/m)[0];
	const go = (search) => { const to = []; strictFunction("location", redirect)({ search, replace: (url) => to.push(url) }); return to; };
	assert.deepEqual(go("?challenge=Bob"), ["/friends?challenge=Bob"]);
	assert.deepEqual(go("?online=180%2B2"), []);
});

const inviteSource = readSrc("js/pages/friends/invites.js");
const spectatorsSetting = (select) => strictFunction("select", functionBody(inviteSource, "spectatorsSetting"))(select);

test("the invite form's spectators setting is sent only when off", () => {
	assert.equal(spectatorsSetting({ value: "0" }), 0);
	assert.equal(spectatorsSetting({ value: "1" }), undefined);
	assert.equal((inviteSource.match(/spectatorsSetting\(friendSpectatorsSelect\), limits\.timeControl\);/g) || []).length, 2); // BOTH THE INVITE & THE CHALLENGE LINK SEND IT
});

test("a forfeit warning goes when its invite is cancelled", () => {
	const draw = functionSource(source, "drawFriends");
	assert.match(draw, /if \(state\.confirmAccept && gameData\?\.status == 200 && !\(gameData\.received_invites \|\| \[\]\)\.some\(\(invite\) => invite\.game_id == state\.confirmAccept\)\) \{\s*state\.confirmAccept = null;[^\n]*\n\s*inviteNote\.innerText = "";/);
	assert.ok(draw.indexOf("confirmAccept = null") < draw.indexOf("loadInvites(gameData)"), "before the invites are drawn");
});

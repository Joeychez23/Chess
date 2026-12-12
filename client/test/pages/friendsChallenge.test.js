// A PROFILE'S CHALLENGE BUTTON OPENS /friends?challenge=<username>: THE FRIENDS PAGE READS THE NAME FROM THE URL & FILLS ITS INVITE FORM WITH IT.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO THE FUNCTION'S SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody, functionSource } = require("../helpers/source.js");

const source = readSrc("js/pages/friends/index.js");
const body = (name) => functionBody(source, name);
const { isUsername } = require("../../src/js/pages/utils/username.js"); // THE FRIENDS PAGE'S USERNAME CHECK, SHARED WITH CREATE ACCOUNT
const challengeName = (search) => new Function("search", "isUsername", body("challengeName"))(search, isUsername);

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

test("the Friends page fills the invite form with it once it's drawn", () => {
	assert.match(source, /friendsDrawn\.then\(\(\) => challengeFriend\(challenged\)\)/);
});

const inviteSource = readSrc("js/pages/friends/invites.js");
const spectatorsSetting = (select) => new Function("select", functionBody(inviteSource, "spectatorsSetting"))(select);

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

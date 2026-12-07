// A PROFILE'S CHALLENGE BUTTON OPENS /friends?challenge=<username>: THE FRIENDS PAGE READS THE NAME FROM THE URL & FILLS ITS INVITE FORM WITH IT.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO THE FUNCTION'S SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/friends/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const validateUsername = (username) => new Function("username", body("validateUsername"))(username);
const challengeName = (search) => new Function("search", "validateUsername", body("challengeName"))(search, validateUsername);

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

const inviteSource = fs.readFileSync(path.join(__dirname, "../../src/js/pages/friends/invites.js"), "utf8");
const spectatorsSetting = (select) => new Function("select", new RegExp(`function spectatorsSetting\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(inviteSource)[1])(select);

test("the invite form's spectators setting is sent only when off", () => {
	assert.equal(spectatorsSetting({ value: "0" }), 0);
	assert.equal(spectatorsSetting({ value: "1" }), undefined);
	assert.equal((inviteSource.match(/spectatorsSetting\(friendSpectatorsSelect\), limits\.timeControl\);/g) || []).length, 2); // BOTH THE INVITE & THE CHALLENGE LINK SEND IT
});

test("a forfeit warning goes when its invite is cancelled", () => {
	const draw = source.slice(source.indexOf("async function drawFriends"), source.indexOf("\n}\n", source.indexOf("async function drawFriends")));
	assert.match(draw, /if \(confirmAccept && gameData\?\.status == 200 && !\(gameData\.received_invites \|\| \[\]\)\.some\(\(invite\) => invite\.game_id == confirmAccept\)\) \{\s*confirmAccept = null;[^\n]*\n\s*inviteNote\.innerText = "";/);
	assert.ok(draw.indexOf("confirmAccept = null") < draw.indexOf("loadInvites(gameData)"), "before the invites are drawn");
});

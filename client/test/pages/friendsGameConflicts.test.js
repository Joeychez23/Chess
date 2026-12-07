// THE FRIENDS PAGE'S & HOME'S ANSWERS TO A 409: ONLY A 409 THAT CARRIES THE OPEN GAME'S game_id MEANS "ANOTHER GAME IS OPEN". A REFUSAL'S BODY
// SAYS ITS REAL STATUS (409 "Invite was already answered", "They're in another game now", "They already invited you",
// A SAVE CONFLICT), SO EACH OF THOSE KEEPS ITS OWN LINE. EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS experimentalCards.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t, tm } = require("../../src/js/i18n/index.js"); // THE PAGE'S t & tm, ENGLISH IN NODE

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const home = read("home/index.js"), friendsPage = read("friends/index.js"), invites = read("friends/invites.js");
const experimental = fs.readFileSync(path.join(__dirname, "../../src/js/pages/experimental/index.js"), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const EVENT = { preventDefault() {}, stopPropagation() {} };
const OPEN = "Friend game already open";

async function accept(response) {
	const calls = [], inviteNote = { innerText: "" };
	const run = new Function("e", "gameId", "acceptBtn", "FRIEND_GAME_ID", "confirmAccept", "inviteList", "inviteNote", "startLoading", "stopLoading", "acceptInvite", "CHESS_URL", "goToPage", "refreshFriends", "syncWaiting", "t",
		`return (async () => {${body(friendsPage, "handleAccept")}\n})();`);
	await run(EVENT, "g1", {}, null, null, {}, inviteNote, () => {}, () => {}, async () => response, "/api/chess", (url) => calls.push(`go:${url}`), async () => calls.push("refresh"), () => calls.push("sync"), t);
	assert.deepEqual(calls, ["refresh", "sync"], "the note is set after the redraw, then Waiting on you is kept up for it");
	return inviteNote.innerText;
}

test("Accept: only the 409 with the open game's id says a friend game is open", async () => {
	assert.equal(await accept({ status: 409, game_id: "f1", message: OPEN }), "You already have a friend game open");
	assert.equal(await accept({ status: 409, message: "They're in another game now" }), "They're in another game now, so the invite was removed");
	assert.equal(await accept({ status: 409, message: "Invite was already answered" }), "Couldn't accept. Try again");
	assert.equal(await accept({ status: 404, message: "Invite not found" }), "That invite was cancelled");
});

async function newGame(name, response, source = home) {
	const calls = [], note = { innerText: "" };
	const run = new Function("e", "CURRENT_GAME_ID", "confirmNewGame", "confirmNewCards", "optNewSoloBtn", "optNewCardsBtn", "soloNote", "cardsNote", "startLoading", "stopLoading", "newAiGame", "newCardsGame", "CHESS_URL", "aiColorSelect", "aiLevelSelect", "aiFenInput", "cardsColorSelect", "cardsLevelSelect", "loadCurrentGame", "goToPage", "console", "t", "tm",
		`return (async () => {${body(source, name)}\n})();`);
	const select = { value: "w" };
	await run(EVENT, null, false, false, {}, {}, note, note, () => {}, () => {}, async () => response, async () => response, "/api/chess", select, select, select, select, select,
		(id) => calls.push(`load:${id}`), (url) => calls.push(`go:${url}`), { log: () => calls.push("log") }, t, tm);
	return { note: note.innerText, calls };
}

test("Play AI & Chess Cards: a 409 without the open game's id loads no game", async () => {
	for (const [name, source] of [["handleNewSoloGame", home], ["handleNewCardsGame", experimental]]) {
		assert.deepEqual((await newGame(name, { status: 409, game_id: "a1", message: "AI game already open" }, source)).calls, ["load:a1"], name);
		assert.deepEqual((await newGame(name, { status: 409, message: "Game lists changed before the save: alice" }, source)).calls, ["log"], name);
	}
});

const NO_CLOCK = () => ({ takebacks: 0, daysPerMove: undefined, timeControl: undefined }); // THE FORM'S LIMITS WITH NO CLOCK PICKED (friendLimits)

async function invite(response) {
	const note = { innerText: "" };
	const run = new Function("e", "clearPlayerSearch", "multiEmailInput", "validateUsername", "FRIEND_GAME_ID", "confirmInvite", "multiNote", "multiEmailBtn", "initMultiplayerGame", "CHESS_URL", "PLAYER_ID", "friendColorSelect", "friendFenInput", "friendTakebacksSelect", "friendDaysSelect", "resetInviteBtn", "refreshFriends", "inviteError", "friendSpectatorsSelect", "spectatorsSetting", "t", "friendLimits",
		`return (async () => {${body(invites, "handleMultiSubmit")}\n})();`);
	const inviteError = (response) => new Function("response", "t", "tm", body(invites, "inviteError"))(response, t, tm);
	await run(EVENT, () => {}, { value: "bob" }, () => true, null, false, note, {}, async () => response, "/api/chess", "alice", { value: "w" }, { value: "" }, { value: "0" }, { value: "" }, () => {}, async () => {}, inviteError, { value: "1" }, () => undefined, t, NO_CLOCK);
	return note.innerText;
}

test("Invite: each refusal keeps its own line, only the open friend game's 409 says one is open", async () => {
	assert.equal(await invite({ status: 409, game_id: "f1", open: true, message: OPEN }), "You already have a friend game open");
	assert.equal(await invite({ status: 409, game_id: "f1", open: true, message: "A reworded message" }), "You already have a friend game open"); // THE FIELD SAYS IT, NOT THE TEXT
	assert.equal(await invite({ status: 409, game_id: "f1", message: OPEN }), "Couldn't send the invite. Try again");
	assert.equal(await invite({ status: 409, game_id: "i1", message: "They already invited you" }), "They already invited you. Accept it in Waiting on you");
	assert.equal(await invite({ status: 400, message: "That's your username" }), "That's your username, invite a friend");
	assert.equal(await invite({ status: 404, message: "Opponent not found" }), "No player has that username");
	assert.equal(await invite({ status: 400, message: "start_fen can't be played" }), "start_fen can't be played");
	assert.equal(await invite({ status: 429, message: "Too many new games" }), "Too many new games");
	assert.equal(await invite({ status: 409, message: "Game lists changed before the save: alice" }), "Couldn't send the invite. Try again");
});

async function challenge(response) {
	const note = { innerText: "" };
	const run = new Function("e", "FRIEND_GAME_ID", "confirmChallenge", "createChallengeBtn", "multiNote", "createChallenge", "CHESS_URL", "friendColorSelect", "friendFenInput", "friendTakebacksSelect", "friendDaysSelect", "resetInviteBtn", "refreshFriends", "friendSpectatorsSelect", "spectatorsSetting", "t", "tm", "friendLimits",
		`return (async () => {${body(invites, "handleCreateChallenge")}\n})();`);
	await run(EVENT, null, false, {}, note, async () => response, "/api/chess", { value: "w" }, { value: "" }, { value: "0" }, { value: "" }, () => {}, async () => {}, { value: "1" }, () => undefined, t, tm, NO_CLOCK);
	return note.innerText;
}

test("Challenge link: a 409 without the open game's id is the plain failure", async () => {
	assert.equal(await challenge({ status: 409, game_id: "f1", message: OPEN }), "You already have a friend game open");
	assert.equal(await challenge({ status: 409, message: "Game lists changed before the save: alice" }), "Couldn't create the link. Try again");
});

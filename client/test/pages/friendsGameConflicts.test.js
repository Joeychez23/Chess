// THE FRIENDS PAGE'S & HOME'S ANSWERS TO A 409: ONLY A 409 THAT CARRIES THE OPEN GAME'S game_id MEANS "ANOTHER GAME IS OPEN". A REFUSAL'S BODY
// SAYS ITS REAL STATUS (409 "Invite was already answered", "They're in another game now", "They already invited you",
// A SAVE CONFLICT), SO EACH OF THOSE KEEPS ITS OWN LINE. EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS experimentalCards.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { t, tm } = require("../../src/js/i18n/index.js"); // THE PAGE'S t & tm, ENGLISH IN NODE

const read = (file) => readSrc(`js/pages/${file}`);
const home = read("home/index.js"), invites = read("friends/invites.js");
const experimental = readSrc("js/pages/experimental/index.js");
const EVENT = { preventDefault() {}, stopPropagation() {} };
const OPEN = "Friend game already open";

async function accept(response) {
	const calls = [], inviteNote = { innerText: "" };
	const { handleAccept } = runFunctions(invites, ["handleAccept"], {
		state: { friendGameId: null, confirmAccept: null }, inviteList: {}, inviteNote, startLoading: () => {}, stopLoading: () => {}, acceptInvite: async () => response, CHESS_URL: "/api/chess",
		goToPage: (url) => calls.push(`go:${url}`), refreshFriends: async () => calls.push("refresh"), syncWaiting: () => calls.push("sync"), t
	});
	await handleAccept(EVENT, "g1", {});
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
	const select = { value: "w" };
	await runFunctions(source, [name], {
		CURRENT_GAME_ID: null, confirmNewGame: false, confirmNewCards: false, optNewSoloBtn: {}, optNewCardsBtn: {}, soloNote: note, cardsNote: note, startLoading: () => {}, stopLoading: () => {},
		newAiGame: async () => response, newCardsGame: async () => response, CHESS_URL: "/api/chess", aiColorSelect: select, aiLevelSelect: select, aiFenInput: select,
		cardsColorSelect: select, cardsLevelSelect: select, loadCurrentGame: (id) => calls.push(`load:${id}`), goToPage: (url) => calls.push(`go:${url}`), console: { log: () => calls.push("log") }, t, tm
	})[name](EVENT);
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
	const { handleMultiSubmit } = runFunctions(invites, ["handleMultiSubmit", "inviteError"], {
		clearPlayerSearch: () => {}, multiEmailInput: { value: "bob" }, isUsername: () => true, state: { friendGameId: null, playerId: "alice" }, confirmInvite: false, multiNote: note, multiEmailBtn: {},
		initMultiplayerGame: async () => response, CHESS_URL: "/api/chess", friendColorSelect: { value: "w" }, friendFenInput: { value: "" }, friendTakebacksSelect: { value: "0" }, friendDaysSelect: { value: "" },
		resetInviteBtn: () => {}, refreshFriends: async () => {}, friendSpectatorsSelect: { value: "1" }, spectatorsSetting: () => undefined, t, tm, friendLimits: NO_CLOCK
	});
	await handleMultiSubmit(EVENT);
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
	const { handleCreateChallenge } = runFunctions(invites, ["handleCreateChallenge"], {
		state: { friendGameId: null }, confirmChallenge: false, createChallengeBtn: {}, multiNote: note, createChallenge: async () => response, CHESS_URL: "/api/chess",
		friendColorSelect: { value: "w" }, friendFenInput: { value: "" }, friendTakebacksSelect: { value: "0" }, friendDaysSelect: { value: "" }, resetInviteBtn: () => {}, refreshFriends: async () => {},
		friendSpectatorsSelect: { value: "1" }, spectatorsSetting: () => undefined, t, tm, friendLimits: NO_CLOCK
	});
	await handleCreateChallenge(EVENT);
	return note.innerText;
}

test("Challenge link: a 409 without the open game's id is the plain failure", async () => {
	assert.equal(await challenge({ status: 409, game_id: "f1", message: OPEN }), "You already have a friend game open");
	assert.equal(await challenge({ status: 409, message: "Game lists changed before the save: alice" }), "Couldn't create the link. Try again");
});

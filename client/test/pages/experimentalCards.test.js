// THE EXPERIMENTAL PAGE'S CHESS CARDS BOX: NO 3D, NO START; THE 503 WHEN THE OPEN GAME COULDN'T BE CLOSED; WHICH OPEN GAME IT SHOWS.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS settingsUx.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody, runStrict, runFunctions } = require("../helpers/source.js");
const { t, tm } = require("../../src/js/i18n/index.js"); // THE PAGE'S t & tm, ENGLISH IN NODE

const source = readSrc("js/pages/experimental/index.js");
const body = (name) => functionBody(source, name);
const NO_3D = "Chess Cards needs 3D, which this device can't show.";
const NOT_CLOSED = "Your other game couldn't be closed. Try again.";
const markOpenGame = (btn) => runStrict(functionBody(readSrc("js/pages/utils/index.js"), "markOpenGame"), { btn, t }); // utils/index.js, SHARED WITH /experimental & GUEST

function blocked(webgl, coarse) {
	const window = { matchMedia: (q) => ({ matches: q === "(pointer: coarse)" && coarse }) };
	return runStrict(body("cardsBlocked"), { hasWebGL: () => webgl, window });
}

test("Chess Cards is blocked with no WebGL or on a touch-first device (can3D's media query), open with both", () => {
	assert.equal(blocked(false, false), true);
	assert.equal(blocked(true, true), true);
	assert.equal(blocked(false, true), true);
	assert.equal(blocked(true, false), false);
});

test("the start-up line disables Start with the no-3D text through cardsBlocked", () => {
	const line = source.split("\n").find((l) => l.includes("cardsBlocked()") && !l.includes("function"));
	assert.ok(line, "the page calls cardsBlocked() as it loads");
	assert.match(line, /optNewCardsBtn\.disabled = true/);
	assert.ok(line.includes(NO_3D));
	assert.ok(!/^\s*if \(!hasWebGL\(\)\)/m.test(source), "the WebGL-only check is gone");
});

async function press(response, confirm = true, open = "g1") {
	const calls = [];
	const cardsNote = { innerText: "before" }, optNewCardsBtn = { innerText: "Forfeit & start" };
	const { handleNewCardsGame } = runFunctions(source, ["handleNewCardsGame"], {
		CURRENT_GAME_ID: open, confirmNewCards: confirm, optNewCardsBtn, cardsNote, startLoading: () => calls.push("start"), stopLoading: () => calls.push("stop"),
		newCardsGame: async () => response, CHESS_URL: "/api/chess", cardsColorSelect: { value: "w" }, cardsLevelSelect: { value: "3" },
		loadCurrentGame: (id) => calls.push(`load:${id}`), goToPage: (url) => calls.push(`go:${url}`), t, tm
	});
	await handleNewCardsGame({ preventDefault() {}, stopPropagation() {} });
	return { note: cardsNote.innerText, calls };
}

test("a 503 from newCardsGame shows the not-closed line under the box and leaves the page as it was", async () => {
	const { note, calls } = await press({ status: 503, message: NOT_CLOSED });
	assert.equal(note, NOT_CLOSED);
	assert.deepEqual(calls, ["start", "stop"]); // LOADING UNDONE, NO PAGE CHANGE, NO GAME LOADED
	assert.equal((await press({ status: 503 })).note, NOT_CLOSED); // THE TEXT IS THE PAGE'S OWN, NOT ONLY THE SERVER'S
	assert.deepEqual((await press({ status: 200, game_id: "n/1" })).calls, ["start", "go:/play/n%2F1"]);
});

test("a 503 with no replace asked (the data service is down) is not the forfeit's: the plain line", async () => {
	const { note, calls } = await press({ status: 503, message: "Try again in a moment" }, false, null);
	assert.equal(note, "A new game couldn't be started. Try again.");
	assert.deepEqual(calls, ["start", "stop"]);
});

test("an open card game shows in the box; a plain AI game only turns Start into New game", async () => {
	const run = async (mode) => {
		const btn = { innerText: "Start", classList: { replace(a, b) { btn.swap = [a, b]; } } }, shown = [];
		const page = runFunctions(source, ["loadCurrentGame"], {
			CURRENT_GAME_ID: null, fetchOpenGame: async () => (mode ? { mode } : null), CHESS_URL: "/api/chess", PLAYER_ID: "p1", t, markOpenGame, optNewCardsBtn: btn,
			showCurrentGame: async (box, game, href) => shown.push(href), cardsBox: {}
		}, "current: () => CURRENT_GAME_ID");
		await page.loadCurrentGame("g1");
		return { current: page.current(), text: btn.innerText, swap: btn.swap, shown };
	};
	assert.deepEqual(await run("cards"), { current: "g1", text: "New game", swap: ["btnCream", "btnLine"], shown: ["/play/g1"] });
	assert.deepEqual(await run("ai"), { current: "g1", text: "New game", swap: ["btnCream", "btnLine"], shown: [] });
	assert.deepEqual(await run(null), { current: null, text: "Start", swap: undefined, shown: [] });
});

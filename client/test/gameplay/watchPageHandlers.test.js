// THE SPECTATOR BOARD'S REFETCH (watch/index.js refresh) & THE MENU'S COPY WATCH LINK (menu/index.js handleWatchLink), CUT FROM THEIR SOURCE &
// RUN ON STUBS: A 403 OR 404 STOPS FETCHING FOR GOOD, NO ANSWER TRIES AGAIN, & A LINK THE CLIPBOARD REFUSED STAYS IN THE MESSAGE AREA FOR 15 s

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH
const { refetchOutcome } = require("../../src/js/gameplay/watch/rules.js");

const quiet = { log() {} };

/**
 * @description refresh & done with every fetch answering `answer`, & what they said
 */
function watchPage(answer) {
	const said = [];
	let fetches = 0;
	const scope = {
		busy: false, again: false, game: { GAME_URL: "", GAME_ID: "g1" }, console: quiet, t, refetchOutcome,
		getWatchGame: async () => { fetches++; return answer; },
		showStatus: (kind, text) => said.push(["status", kind, text]),
		showRetry: (kind, text) => said.push(["retry", kind, text]),
		clearStatus: (kind) => said.push(["clear", kind]),
	};
	const page = runFunctions(readSrc("js/gameplay/watch/index.js"), ["refresh", "done"], scope, "busy: () => busy");
	return { ...page, said, fetches: () => fetches };
}

test("a refused refetch (403, 404) says the game can't be watched and never fetches again", async () => {
	for (const status of [403, 404]) {
		const page = watchPage({ status, message: "This game can't be watched" });
		await page.refresh();
		assert.deepEqual(page.said, [["status", "server", "This game can't be watched any more."]], `${status}`);
		assert.equal(page.busy(), true, `${status}`);
		await page.refresh(); // A LATER ROOM EVENT
		assert.equal(page.fetches(), 1, `${status}`);
	}
});

test("a refetch with no answer shows Retry and the next event fetches again", async () => {
	const page = watchPage(null);
	await page.refresh();
	assert.deepEqual(page.said, [["retry", "server", "The game couldn't be loaded. Trying again…"]]);
	assert.equal(page.busy(), false);
	await page.refresh();
	assert.equal(page.fetches(), 2);
});

/**
 * @description handleWatchLink with a clipboard that takes or refuses the link, & what it said
 */
function watchLinkButton(clipboardWorks) {
	const said = [];
	const timers = [];
	const optWatchLinkBtn = { innerText: "Copy Watch Link" };
	const source = readSrc("js/gameplay/menu/index.js");
	const scope = {
		game: { GAME_ID: "g 1" }, location: { origin: "https://chess.test" }, console: quiet, t, optWatchLinkBtn, copiedTimer: null,
		navigator: { clipboard: { writeText: async () => { if (!clipboardWorks) { throw new Error("denied"); } } } },
		showStatus: (...args) => said.push(args),
		LINK_TIME: Number(/const LINK_TIME = (\d+);/.exec(source)[1]), COPIED_TIME: Number(/const COPIED_TIME = (\d+);/.exec(source)[1]),
		setTimeout: (run, ms) => timers.push({ run, ms }), clearTimeout() {},
	};
	const { handleWatchLink } = runFunctions(source, ["handleWatchLink"], scope);
	const press = () => handleWatchLink({ preventDefault() {}, stopPropagation() {} });
	return { press, said, timers, optWatchLinkBtn };
}

test("a link the clipboard refused stays in the message area for 15 seconds", async () => {
	const button = watchLinkButton(false);
	await button.press();
	assert.deepEqual(button.said, [["watch", "https://chess.test/watch/g%201", 15000]]);
	assert.equal(button.optWatchLinkBtn.innerText, "Copy Watch Link");
});

test("a copied link says Copied on the button, then Copy Watch Link again after 2 seconds", async () => {
	const button = watchLinkButton(true);
	await button.press();
	assert.deepEqual(button.said, []);
	assert.equal(button.optWatchLinkBtn.innerText, "Copied");
	assert.deepEqual(button.timers.map((timer) => timer.ms), [2000]);
	button.timers[0].run();
	assert.equal(button.optWatchLinkBtn.innerText, "Copy Watch Link");
});

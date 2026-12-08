/*
 *  settingsPreview.test.js  --  chess frontend
 *	Settings "Your table" (pages/settings/preview.js)
 *	The group summaries, the colour words, the preview's text & bot chip, and the board picture (newest wins, copied beside the title), with no browser
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src/js");
const { t, tn } = require(path.join(SRC, "i18n/index.js")); // IN NODE THE MODULE READS ENGLISH

const IDS = ["previewTheme", "previewBot", "previewBotAvatar", "previewBotInitial", "previewAiColor", "previewFriendColor", "previewChat", "previewStatus",
	"titleTheme", "boardSum", "playSum", "notifySum", "accountSum", "peopleSum", "themePreview", "titleBoard"];

/**
 * @description Runs preview.js on stubs: a document of plain objects by id & a drawBoardPicture the test resolves by hand
 * @param  {[object]} i18n [{ t, tn }: English by default]
 * @return {[object]} page [{ groupSummaries, colourText, showTable, drawTable, els, draws, GAME }]
 */
function loadPreview(i18n = { t, tn }) {
	const els = {};
	for (const id of IDS) { els[id] = { id, textContent: "", hidden: false, dataset: {}, children: [], replaceChildren(...kids) { this.children = kids; } }; }
	const copies = [];
	els.titleBoard.width = 168;
	els.titleBoard.height = 138;
	els.titleBoard.getContext = () => ({ clearRect() {}, drawImage(...args) { copies.push(args); } });
	const document = { getElementById: (id) => els[id] || null, createElement: (tag) => ({ tag }) };
	const draws = [];
	const GAME = { game_board: "start" };
	const modules = {
		"../../i18n/index.js": i18n,
		"../utils/boardPicture.js": { START_PICTURE_GAME: GAME, drawBoardPicture: (canvas, game, theme) => new Promise((resolve, reject) => { canvas.theme = theme; draws.push({ canvas, game, theme, resolve, reject }); }) },
	};
	const source = fs.readFileSync(path.join(SRC, "pages/settings/preview.js"), "utf8").replace(/^export /gm, "");
	const exported = new Function("require", "document", "console", `${source}\nreturn { groupSummaries, colourText, showTable, drawTable };`)((name) => modules[name], document, { log() {} });
	return { ...exported, els, draws, copies, GAME };
}

const NOTIFY_PUSH = { email_turn: false, push_turn: true, email_invite: false, push_invite: true, email_deadline: false, push_deadline: true };
const STATE = {
	theme: "classic", themeLabel: "Classic", bot: { name: "Ada", elo: "≈1300", avatar: "https://cdn.test/images/bots/ada.webp" },
	aiColor: "alternate", friendColor: "alternate", chat: "on", statusDisplay: "badges", notify: NOTIFY_PUSH,
	username: "test", email: "test@test.com", blockedCount: 0,
};

test("colours read as words", () => {
	const { colourText } = loadPreview();
	assert.deepEqual(["alternate", "random", "w", "b"].map(colourText), ["Alternate", "Random", "White", "Black"]);
});

test("each group sums up its values in a line", () => {
	const { groupSummaries } = loadPreview();
	assert.deepEqual(groupSummaries(STATE), {
		board: "Classic · badges",
		play: "Ada · ≈1300 · alternate colours · chat on",
		notify: "Push: your turn, invites, deadlines",
		account: "test · test@test.com",
		people: "No one blocked",
	});
});

test("the summaries follow other values", () => {
	const { groupSummaries } = loadPreview();
	const sums = groupSummaries({ ...STATE, statusDisplay: "effects", bot: null, aiColor: "w", friendColor: "random", chat: "quick", blockedCount: 2,
		notify: { email_turn: true, push_turn: true, email_invite: true, push_invite: true, email_deadline: true, push_deadline: true }, username: null });
	assert.equal(sums.board, "Classic · effects");
	assert.equal(sums.play, "AI white, friend random · quick chat");
	assert.equal(sums.notify, "Email & push: your turn, invites, deadlines");
	assert.equal(sums.account, "test@test.com");
	assert.equal(sums.people, "2 blocked");
	assert.equal(groupSummaries({ ...STATE, blockedCount: null }).people, "", "nothing while the list loads");
	assert.equal(groupSummaries({ ...STATE, chat: "off" }).play.endsWith("chat off"), true);
	assert.equal(groupSummaries({ ...STATE, notify: {} }).notify, "Off");
	assert.equal(groupSummaries({ ...STATE, notify: { ...NOTIFY_PUSH, email_turn: true } }).notify, "Push: your turn, invites, deadlines · Email: your turn");
});

test("the table shows the state", () => {
	const { showTable, els } = loadPreview();
	showTable({ ...STATE, aiColor: "b", friendColor: "random", chat: "quick" });
	assert.equal(els.previewTheme.textContent, "Classic");
	assert.equal(els.previewBot.textContent, "Ada · ≈1300");
	assert.equal(els.previewAiColor.textContent, "Black");
	assert.equal(els.previewFriendColor.textContent, "Random");
	assert.equal(els.previewChat.textContent, "Quick messages");
	assert.equal(els.previewStatus.textContent, "Badges");
	assert.equal(els.titleTheme.textContent, "Classic");
	assert.equal(els.boardSum.textContent, "Classic · badges");
	assert.equal(els.playSum.textContent, "Ada · ≈1300 · AI black, friend random · quick chat");
	assert.equal(els.notifySum.textContent, "Push: your turn, invites, deadlines");
	assert.equal(els.accountSum.textContent, "test · test@test.com");
	assert.equal(els.peopleSum.textContent, "No one blocked");
	showTable({ ...STATE, chat: "off", statusDisplay: "effects" });
	assert.equal(els.previewChat.textContent, "Off");
	assert.equal(els.previewStatus.textContent, "Effects");
});

test("the bot chip shows the avatar, or the initial when it fails or there is none", () => {
	const { showTable, els } = loadPreview();
	showTable(STATE);
	assert.equal(els.previewBotAvatar.src, STATE.bot.avatar);
	assert.equal(els.previewBotAvatar.hidden, false);
	assert.equal(els.previewBotInitial.textContent, "A");
	assert.equal(els.previewBotInitial.hidden, true);
	els.previewBotAvatar.onerror();
	assert.equal(els.previewBotAvatar.hidden, true);
	assert.equal(els.previewBotInitial.hidden, false);
	showTable({ ...STATE, chat: "off" }); // A LATER CHANGE KEEPS THE INITIAL, THE SAME BROKEN PICTURE ISN'T SHOWN AGAIN
	assert.equal(els.previewBotAvatar.hidden, true);
	assert.equal(els.previewBotInitial.hidden, false);
	showTable({ ...STATE, bot: { name: "Pip", elo: "≈600", avatar: null } });
	assert.equal(els.previewBotAvatar.hidden, true);
	assert.equal(els.previewBotInitial.textContent, "P");
	assert.equal(els.previewBotInitial.hidden, false);
	showTable({ ...STATE, bot: null });
	assert.equal(els.previewBot.textContent, "");
	assert.equal(els.previewBotInitial.hidden, true);
});

test("only the newest board stays, copied into the board beside the title", async () => {
	const { drawTable, els, draws, copies, GAME } = loadPreview();
	const a = drawTable("classic");
	const b = drawTable("test-set");
	assert.equal(draws.length, 2);
	assert.notEqual(draws[0].canvas, draws[1].canvas, "each draw gets a fresh canvas");
	assert.equal(draws[1].game, GAME);
	draws[1].resolve();
	await b;
	draws[0].resolve(); // THE OLDER DRAW ENDS LAST
	await a;
	assert.equal(els.themePreview.children.length, 1);
	assert.equal(els.themePreview.children[0].theme, "test-set");
	assert.equal(copies.length, 1);
	assert.deepEqual(copies[0], [draws[1].canvas, 0, 0, 168, 138]);
});

test("a board that fails to draw keeps the old picture", async () => {
	const { drawTable, els, draws, copies } = loadPreview();
	els.themePreview.children = ["old canvas"];
	const a = drawTable("classic");
	draws[0].reject(new Error("image"));
	await a;
	assert.deepEqual(els.themePreview.children, ["old canvas"]);
	assert.equal(copies.length, 0);
});

test("in Spanish every summary word is translated, the ones passed to t() through a variable too", () => {
	const { makeI18n } = require(path.join(SRC, "i18n/index.js"));
	const es = Object.fromEntries(["home", "pages", "game", "monitor", "cardsUi"].map((file) => require(path.join(SRC, `i18n/es/${file}.json`))).flatMap(Object.entries)); // AS THE PAGE LOADS THEM (i18n/index.js)
	const { groupSummaries } = loadPreview(makeI18n({ lang: "es", words: es, patterns: [] }));
	const english = ["chat on", "quick chat", "chat off", "badges", "effects", "Classic", "alternate colours"];
	for (const [chat, statusDisplay] of [["on", "effects"], ["quick", "badges"], ["off", "effects"]]) {
		const { board, play } = groupSummaries({ themeLabel: "Classic", bot: { name: "Ada", elo: "≈1300" }, aiColor: "alternate", friendColor: "alternate", chat, statusDisplay, notify: {}, blockedCount: 0 });
		for (const word of english) { assert.ok(!`${board} · ${play}`.includes(word), `"${word}" left in "${board}" / "${play}"`); }
	}
});

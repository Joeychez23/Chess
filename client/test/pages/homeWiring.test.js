// homeWiring.test.js: Home's redraw (drawHome in home/index.js) on the real home.html: the open line & typed text survive a redraw,
// empty sections hide, lines are numbered, the panels & the menu counts are filled, Rematch opens the friend line.
// NO DOM LIBRARY HERE: home.html IS PARSED INTO A SMALL FAKE DOM; ledger.js, continue.js & panels.js RUN FOR REAL, THE SERVER IS STUBBED
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t, tn } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE

const pages = path.join(__dirname, "../../src/js/pages");
const read = (file) => fs.readFileSync(path.join(pages, file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const home = read("home/index.js");

// SELECTORS: tag, .class, #id, [attr], [attr=value], DESCENDANTS ("a b") & COMMA LISTS
function parseSel(sel) {
	return sel.split(",").map((part) => part.trim().split(/\s+/).map((compound) => {
		const want = { classes: [], attrs: [] };
		for (const m of compound.matchAll(/\[([\w-]+)(?:=([\w-]+))?\]|([a-z]+)|\.([\w-]+)|#([\w-]+)/g)) {
			if (m[1]) { want.attrs.push([m[1], m[2]]); } else if (m[3]) { want.tag = m[3]; } else if (m[4]) { want.classes.push(m[4]); } else { want.id = m[5]; }
		}
		return want;
	}));
}

class El {
	constructor(tag, attrs = {}) {
		this.tagName = tag.toUpperCase();
		this.attrs = new Map();
		this.classes = new Set();
		this.listeners = {};
		this.children = [];
		this.parentNode = null;
		this.textContent = "";
		this.value = "";
		for (const [k, v] of Object.entries(attrs)) { this.setAttribute(k, v); }
		const el = this;
		this.classList = {
			contains: (c) => el.classes.has(c),
			add: (c) => el.classes.add(c),
			remove: (c) => el.classes.delete(c),
			replace: (a, b) => { if (el.classes.delete(a)) { el.classes.add(b); } },
			toggle: (c, on) => { if (on ?? !el.classes.has(c)) { el.classes.add(c); } else { el.classes.delete(c); } return el.classes.has(c); },
		};
		this.dataset = new Proxy({}, {
			get: (_, k) => el.getAttribute(`data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`) ?? undefined,
			set: (_, k, v) => { el.setAttribute(`data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, v); return true; },
		});
	}
	setAttribute(k, v) { if (k === "class") { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); } else { this.attrs.set(k, String(v)); } }
	getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
	hasAttribute(k) { return this.attrs.has(k); }
	removeAttribute(k) { this.attrs.delete(k); }
	get id() { return this.getAttribute("id") || ""; }
	set id(v) { this.setAttribute("id", v); }
	get className() { return [...this.classes].join(" "); }
	set className(v) { this.setAttribute("class", v); }
	get innerText() { return this.textContent; }
	set innerText(v) { this.textContent = String(v); }
	get type() { return this.getAttribute("type") || ""; }
	set type(v) { this.setAttribute("type", v); }
	get href() { return this.getAttribute("href") || ""; }
	set href(v) { this.setAttribute("href", v); }
	get hidden() { return this.attrs.has("hidden"); }
	set hidden(v) { if (v) { this.attrs.set("hidden", ""); } else { this.attrs.delete("hidden"); } }
	get disabled() { return this.attrs.has("disabled"); }
	append(...cs) { for (const c of cs) { if (typeof c == "string") { this.textContent += c; continue; } c.parentNode = this; this.children.push(c); } }
	replaceChildren(...cs) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this.append(...cs); }
	matchesOne(w) {
		return (!w.tag || w.tag.toUpperCase() === this.tagName) && (!w.id || w.id === this.id) && w.classes.every((c) => this.classes.has(c)) && w.attrs.every(([a, v]) => this.attrs.has(a) && (v === undefined || this.attrs.get(a) === v));
	}
	matches(sel) { // THE LAST COMPOUND IS THIS ELEMENT, EACH EARLIER ONE SOME ANCESTOR, RIGHT TO LEFT
		return parseSel(sel).some((chain) => {
			if (!this.matchesOne(chain[chain.length - 1])) { return false; }
			let n = this.parentNode;
			for (let i = chain.length - 2; i >= 0; i--) {
				while (n && n.matchesOne && !n.matchesOne(chain[i])) { n = n.parentNode; }
				if (!n || !n.matchesOne) { return false; }
				n = n.parentNode;
			}
			return true;
		});
	}
	closest(sel) { for (let n = this; n && n.matches; n = n.parentNode) { if (n.matches(sel)) { return n; } } return null; }
	*walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
	querySelectorAll(sel) { return [...this.walk()].filter((n) => n.matches(sel)); }
	querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
	contains(n) { for (; n; n = n.parentNode) { if (n === this) { return true; } } return false; }
	addEventListener(type, f) { (this.listeners[type] ||= []).push(f); }
	focus() { global.document.activeElement = this; }
	click() { const event = { type: "click", target: this, preventDefault() {}, stopPropagation() {} }; for (let n = this; n; n = n.parentNode) { (n.listeners.click || []).forEach((f) => f(event)); } }
}

// home.html AS A TREE OF El: COMMENTS & <head> DROPPED, VOID TAGS CLOSE THEMSELVES, TEXT LEFT OUT
const VOID = new Set(["meta", "link", "input", "br", "img", "hr"]);
function loadPage() {
	const text = read("home/home.html").replace(/<!--[\s\S]*?-->/g, "").replace(/<head>[\s\S]*?<\/head>/, "");
	const doc = new El("#document");
	let node = doc;
	for (const [, close, tag, rest] of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const name = tag.toLowerCase();
		if (close) {
			while (node !== doc && node.tagName !== name.toUpperCase()) { node = node.parentNode; }
			if (node !== doc) { node = node.parentNode; }
			continue;
		}
		const attrs = {};
		for (const [, key, , value] of rest.matchAll(/([\w:-]+)(="([^"]*)")?/g)) { attrs[key] = value ?? ""; }
		const el = new El(name, attrs);
		node.append(el);
		if (!VOID.has(name) && !rest.trim().endsWith("/")) { node = el; }
	}
	doc.body = doc.querySelector("body");
	doc.getElementById = (id) => doc.querySelector(`#${id}`);
	doc.createElement = (tag) => new El(tag);
	global.document = doc;
	return doc;
}

// continue.js & panels.js MIX require/import WITH export: THEIR SOURCE RUNS ON STUBS (AS homeContinue.test.js DOES)
const strip = (source) => source.replace(/^import .*$/gm, "").replace(/^const \{[^}]*\} = require\([^)]*\);.*$/gm, "").replace(/^export /gm, "");
const C = new Function("t", `${strip(read("home/continue.js"))}\nreturn { yourTurn, gameLines, drawGameLines };`)(t);
const P = new Function("t", "tn", "yourTurn", "navCounts", "request", `${strip(read("home/panels.js"))}\nreturn { figureValues, showFigures, showPuzzlePanel, recentResults, showResults };`)(t, tn, C.yourTurn, () => ({ friends: 0 }), async () => ({}));

let L, doc, scope, calls;
const OPEN = { status: 200, state: "OPEN", game_board: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", player_color: "b", opponent_name: "Bob" };
const DATA = { open_game_list: [{ game_id: "g1", opponent_name: "Bob" }], friend_game_id: "g1", received_invites: [], closed_game_list: [], puzzle_rating: null };
const NO_FRIENDS = { status: 200, friends: [], sent: [], received: [] };

beforeEach(async () => {
	L ??= await import("../../src/js/pages/home/ledger.js");
	doc = loadPage();
	calls = [];
	const byId = (id) => doc.getElementById(id);
	scope = {
		gameData: DATA, friendData: NO_FRIENDS,
		getUserGameData: async () => scope.gameData, getFriends: async () => scope.friendData, botLevels: async () => ({}),
		CHESS_URL: "/api/chess", USER_URL: "/api/user", PLAYER_ID: "p1", USERNAME: "alice", SETTINGS: null, FULLS: {}, OPEN_GAMES: {},
		syncLanguage() {}, syncTheme() {}, saveLanguage() {}, saveTheme() {}, holdPageHeight: () => () => {},
		openGame: async (id) => (id == "g1" ? OPEN : null), showAiGame() {},
		selectedKey: L.selectedKey, restoreSelected: L.restoreSelected, hideEmptySections: L.hideEmptySections, numberLines: L.numberLines, openLine: L.openLine,
		gameLines: C.gameLines, drawGameLines: C.drawGameLines, opponentText: (game) => `vs ${game.opponent_name}`, timeLeftText: () => "", reasonText: () => "",
		recentResults: P.recentResults, showResults: P.showResults, figureValues: P.figureValues, showFigures: P.showFigures, showPuzzlePanel: P.showPuzzlePanel,
		listFinishedGames() {}, loadInvites() {}, loadFriends() {}, showOnlineBox() {}, loadFriendBox() {}, showReviewLine() {}, previewOpenLine() {},
		navCounts: (g, f) => ({ games: g.open_game_list.length, friends: f.friends.length }), setNavCounts: (counts) => calls.push(["counts", counts]),
		challengeFriend: (name) => { calls.push(["challenge", name]); byId("enterMultiEmail").value = name; },
		gameList: byId("gameList"), ledger: byId("ledger"), friendBox: byId("friendBox"), continueSection: byId("games"), soloBox: byId("soloBox"), resultsAll: byId("resultsAll"), document: doc,
	};
	scope.onRematch = (name) => new Function("scope", "name", `with (scope) { ${body(home, "onRematch")}\n}`)(scope, name);
});

const draw = (firstLoad = false) => new Function("scope", "firstLoad", `with (scope) { return (async () => { ${body(home, "drawHome")}\n})(); }`)(scope, firstLoad);
const shown = (el) => { for (let n = el; n && n.hasAttribute; n = n.parentNode) { if (n.hidden) { return false; } } return true; };
const byId = (id) => doc.getElementById(id);

test("a second drawHome with the same game keeps that Continue line open", async () => {
	await draw();
	const first = byId("gameList").querySelector("[data-game-id=g1]");
	L.openLine(first);
	await draw();
	const again = byId("gameList").querySelector("[data-game-id=g1]");
	assert.notEqual(again, first, "the line was drawn again");
	assert.ok(again.classList.contains("on"), "and is open");
});

test("text typed in the AI line's start position survives a redraw, and the line stays open", async () => {
	await draw();
	L.openLine(byId("soloBox"));
	byId("aiFen").value = "8/8/8/8/8/8/8/K6k w - - 0 1";
	await draw();
	assert.equal(byId("aiFen").value, "8/8/8/8/8/8/8/K6k w - - 0 1");
	assert.ok(byId("soloBox").classList.contains("on"));
	assert.equal(byId("soloSet").hidden, false);
});

test("with no games, invites or results, Continue and Recent results hide and the first line is Play the AI, No. 01", async () => {
	scope.gameData = { open_game_list: [], received_invites: [], closed_game_list: [] };
	await draw();
	assert.equal(byId("games").hidden, true);
	assert.equal(byId("results").hidden, true);
	const first = byId("ledger").querySelectorAll(".ln").find(shown);
	assert.equal(first.id, "soloBox");
	assert.equal(first.querySelector(".lnNo").textContent, "No. 01");
});

test("with no friends the friend lists hide while Add friend and the Puzzles panel stay shown", async () => {
	await draw();
	assert.equal(byId("friendLists").hidden, true);
	assert.ok(shown(byId("addFriendForm")));
	assert.ok(shown(byId("puzzlePanel")));
	assert.equal(byId("pzRating").textContent, "—", "the panel is filled on every draw");
});

test("the menu counts get navCounts of the same game and friend data", async () => {
	scope.friendData = { ...NO_FRIENDS, friends: [{ username: "carol", online: true }] };
	await draw();
	assert.deepEqual(calls.find(([k]) => k == "counts")[1], { games: 1, friends: 1 });
});

test("Rematch on a recent result opens the Play a friend line with the name filled", async () => {
	scope.gameData = { ...DATA, open_game_list: [], friend_game_id: null, closed_game_list: [{ game_id: "c1", opponent_name: "Dora", winner: "w", player_color: "w", reason: "checkmate" }] };
	await draw();
	const rematch = byId("resultsList").querySelectorAll("button").find((b) => b.textContent == "Rematch");
	rematch.click();
	assert.ok(byId("friendBox").classList.contains("on"), "the friend line is open");
	assert.equal(byId("friendSet").hidden, false);
	assert.deepEqual(calls.filter(([k]) => k == "challenge"), [["challenge", "Dora"]]);
	assert.equal(byId("enterMultiEmail").value, "Dora");
});

// ONE FUNCTION OF index.js RUN ON scope (async, SO ITS awaits WORK)
const run = (name, extra = {}) => new Function("scope", `with (scope) { return (async () => { ${body(home, name)}\n})(); }`)(Object.assign(scope, extra));
const STARTS = () => ({
	e: { preventDefault() {}, stopPropagation() {} }, t, tm: (m) => m, CURRENT_GAME_ID: null, confirmNewGame: false, confirmNewCards: false,
	startLoading() {}, stopLoading() {}, goToPage() {}, refreshHome: () => calls.push(["refresh"]),
	optNewSoloBtn: byId("optNewSolo"), optNewCardsBtn: byId("optNewCards"), soloNote: byId("soloNote"), cardsNote: byId("cardsNote"),
	aiColorSelect: byId("aiColor"), aiLevelSelect: byId("aiLevel"), aiFenInput: byId("aiFen"), cardsColorSelect: byId("cardsColor"), cardsLevelSelect: byId("cardsLevel"),
	soloBox: byId("soloBox"), cardsBox: byId("cardsBox"),
});

test("an AI game opened in another tab (409 with its id) redraws Home, so its Continue line shows at once", async () => {
	await run("handleNewSoloGame", { ...STARTS(), newAiGame: async () => ({ status: 409, game_id: "a9" }) });
	assert.deepEqual(calls, [["refresh"]], "Play the AI's Start");
	calls.length = 0;
	await run("handleNewCardsGame", { ...STARTS(), newCardsGame: async () => ({ status: 409, game_id: "a9" }) });
	assert.deepEqual(calls, [["refresh"]], "Chess Cards' Play");
});

test("an account with no Continue line opens Play the AI on the first draw, and a redraw does not open it again once closed", async () => {
	scope.gameData = { open_game_list: [], received_invites: [], closed_game_list: [] };
	await draw(true);
	assert.ok(byId("soloBox").classList.contains("on"), "opened on the first draw");
	L.openLine(null);
	await draw();
	assert.equal(byId("soloBox").classList.contains("on"), false, "the player closed it, the redraw keeps it closed");
});

test("an account with a Continue line opens no line on the first draw", async () => {
	await draw(true);
	assert.equal(byId("ledger").querySelector(".on"), null);
});

test("the preview's caption is the line's meta, the Puzzles line's is the puzzle rating, and only a link is repeated as the action", async () => {
	const shownPreviews = [];
	const preview = (line) => run("onPreview", { line, t, OPEN_GAMES: {}, FULLS: {}, showPreview: (p) => shownPreviews.push(p) });
	byId("soloMeta").textContent = "Ada · Alternate colors";
	await preview(byId("soloBox"));
	byId("pzRating").textContent = "1512";
	await preview(byId("puzzlesBox"));
	byId("analysisBox").querySelector(".lnMeta").textContent = "Engine and opening explorer";
	await preview(byId("analysisBox"));
	assert.equal(shownPreviews[0].caption, "Ada · Alternate colors");
	assert.equal(shownPreviews[0].action, undefined, "Start is a button, not repeated");
	assert.equal(shownPreviews[1].caption, "1512");
	assert.equal(shownPreviews[1].action.href, "/puzzles");
	assert.equal(shownPreviews[2].caption, "Engine and opening explorer");
	assert.equal(shownPreviews[2].action.href, "/analysis");
});

test("closing the AI or cards line puts back its pressed-once forfeit", async () => {
	Object.assign(scope, STARTS(), { CURRENT_GAME_ID: "a1" });
	byId("optNewSolo").classList.add("btnLine"); // AS showAiGame LEAVES IT: THE OPEN GAME IS AN AI GAME
	L.openLine(byId("soloBox"));
	await run("handleNewSoloGame");
	assert.equal(scope.confirmNewGame, true, "armed by the first press");
	L.openLine(byId("cardsBox"));
	await run("disarmNewGames");
	assert.equal(scope.confirmNewGame, false);
	assert.equal(byId("optNewSolo").textContent, "New game");
	assert.equal(byId("soloNote").textContent, "");
	await run("handleNewCardsGame");
	assert.equal(scope.confirmNewCards, true);
	L.openLine(null);
	await run("disarmNewGames");
	assert.equal(scope.confirmNewCards, false);
	assert.equal(byId("optNewCards").textContent, "Play", "the open game is an AI game, so the cards button goes back to Play, not New game");
	assert.equal(byId("cardsNote").textContent, "");
	assert.match(home, /new MutationObserver\(disarmNewGames\)/, "a line closing by any path (ledger.js) runs it");
	assert.match(home, /\[soloBox, cardsBox\]\.forEach\(\(line\) => closeWatch\.observe\(line/);
});

test("a pressed-once forfeit on a line that stays open is kept", async () => {
	Object.assign(scope, STARTS(), { CURRENT_GAME_ID: "a1" });
	L.openLine(byId("soloBox"));
	await run("handleNewSoloGame");
	await run("disarmNewGames");
	assert.equal(scope.confirmNewGame, true);
});

test("focus on a Continue line's Resume comes back to the same line's Resume after a redraw", async () => {
	await draw();
	byId("gameList").querySelector("[data-game-id=g1]").querySelector("a").focus();
	await draw();
	const again = byId("gameList").querySelector("[data-game-id=g1]");
	assert.equal(doc.activeElement, again.querySelector("a"));
});

test("focus on a Continue line's head comes back to that head after a redraw", async () => {
	await draw();
	byId("gameList").querySelector("[data-game-id=g1]").querySelector(".lnHead").focus();
	await draw();
	assert.equal(doc.activeElement, byId("gameList").querySelector("[data-game-id=g1]").querySelector(".lnHead"));
});

test("every draw re-shows the preview, not only the first", async () => {
	scope.previewOpenLine = () => calls.push(["preview"]);
	await draw();
	assert.deepEqual(calls.filter(([k]) => k == "preview"), [["preview"]]);
});

test("the preview re-shows the open line, or the first visible line with none open", async () => {
	const previewed = [];
	scope.onPreview = (line) => previewed.push(line);
	await draw();
	L.openLine(byId("friendBox"));
	await run("previewOpenLine");
	L.openLine(null);
	await run("previewOpenLine");
	assert.equal(previewed[0], byId("friendBox"));
	assert.equal(previewed[1], byId("gameList").querySelector("[data-game-id=g1]"));
});

test("All under Recent results shows only with more than three finished games", async () => {
	const games = (n) => Array.from({ length: n }, (_, i) => ({ game_id: `c${i}`, opponent_name: "Dora", winner: "w", player_color: "w", reason: "checkmate" }));
	scope.gameData = { ...DATA, closed_game_list: games(3) };
	await draw();
	assert.equal(byId("resultsAll").hidden, true);
	scope.gameData = { ...DATA, closed_game_list: games(4) };
	await draw();
	assert.equal(byId("resultsAll").hidden, false);
});

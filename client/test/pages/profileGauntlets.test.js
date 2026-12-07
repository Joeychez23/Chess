// THE PROFILE'S GAUNTLETS (client/src/js/pages/profile/gauntlets.js): WHAT A RECENT GAUNTLETS ROW'S BUTTONS SAY, ITS LINE OF FACTS,
// WHICH GAUNTLET BOXES A PROFILE SHOWS, AND THE BOXES' MARKUP IN profile.html

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH
const { cardButtons, cardFacts, gauntletSections } = require("../../src/js/pages/profile/gauntlets.js");

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 6, 12); // 6 DEC, NOON UTC: THE SAME DATE IN EVERY NEARBY TIME ZONE
const card = (fields) => ({ id: "1764979200000-a1b2c3d4", min: 1400, max: 1600, theme: "fork", length: 10, boxes: [], accuracy: 70, completedAt: now, saved: false, ...fields });

const featured = card({ id: "f", saved: true, boxes: Array(10).fill("solved") });
const saved = card({ id: "s", saved: true, accuracy: 64, length: 25, completedAt: now - 2 * DAY });
const fresh = card({ id: "n", accuracy: 100, length: 5, completedAt: now - 4 * DAY });
const forfeited = card({ id: "x", accuracy: 20, completedAt: now - 7 * DAY, boxes: ["solved", "missed", "solved", ...Array(7).fill("forfeited")] });

test("a row's buttons say what pressing them would do", () => {
	assert.deepEqual(cardButtons(featured, "f"), { save: "Unsave", feature: "Unfeature" });
	assert.deepEqual(cardButtons(saved, "f"), { save: "Unsave", feature: "Feature" });
	assert.deepEqual(cardButtons(fresh, "f"), { save: "Save", feature: "Feature" });
	assert.deepEqual(cardButtons(fresh, null), { save: "Save", feature: "Feature" });
});

test("a row's facts end with the card's state", () => {
	assert.equal(cardFacts(featured, "f", now, t), "70% · 10 puzzles · 6 Dec · Featured");
	assert.equal(cardFacts(saved, "f", now, t), "64% · 25 puzzles · 4 Dec · Saved");
	assert.equal(cardFacts(fresh, "f", now, t), "100% · 5 puzzles · 2 Dec · 17 days left");
});

test("a forfeited run says so before its days left", () => {
	assert.equal(cardFacts(forfeited, null, now, t), "20% · 10 puzzles · 29 Nov · Forfeited · 14 days left");
});

test("one puzzle and one day left read in the singular", () => {
	const one = card({ length: 1, accuracy: 0, completedAt: now - 20 * DAY });
	assert.equal(cardFacts(one, null, now, t), "0% · 1 puzzle · 16 Nov · 1 day left");
});

test("anyone's profile shows the featured card, only your own lists recent gauntlets", () => {
	assert.deepEqual(gauntletSections({ is_me: true, gauntlet: featured }), { featured: true, recent: true });
	assert.deepEqual(gauntletSections({ is_me: false, gauntlet: featured }), { featured: true, recent: false });
	assert.deepEqual(gauntletSections({ is_me: false, gauntlet: null }), { featured: false, recent: false });
	assert.deepEqual(gauntletSections({ is_me: true }), { featured: false, recent: true });
});

const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/profile/profile.html"), "utf8");
const tag = (id) => new RegExp(`<[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0];

test("the featured gauntlet and recent gauntlets boxes start hidden", () => {
	assert.match(tag("gauntletBox") || "", /\bhidden\b/);
	assert.match(tag("recentGauntletsBox") || "", /\bhidden\b/);
	const recent = html.slice(html.indexOf('id="recentGauntletsBox"'));
	const next = recent.search(/class="box[ "]/); // THE NEXT BOX STARTS HERE
	const inside = next === -1 ? recent : recent.slice(0, next);
	assert.match(inside, /id="gauntletList"/);
	assert.match(inside, /id="noGauntlets"/);
});

test("the puzzle rating line is gone", () => {
	assert.ok(!html.includes("profilePuzzleRating"));
});

test("Rating history comes before Recent gauntlets, so Record and the chart share a row while Recent gauntlets takes the full width", () => {
	assert.ok(html.indexOf('id="historyBox"') < html.indexOf('id="recentGauntletsBox"'));
	assert.ok(html.indexOf('id="recordBox"') < html.indexOf('id="historyBox"'));
});

const css = fs.readFileSync(path.join(__dirname, "../../src/css/profile.css"), "utf8");
const rule = (selector) => new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] || "";

test("the gauntlet notes set their own font and the mockup's size", () => {
	assert.match(rule(".gauntletNote"), /font-family:\s*var\(--font-mono\)/);
	assert.match(rule(".gauntletNote"), /font-size:\s*12px/);
});

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/profile/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];

test("a featured row's state word is drawn in gold, and the word stays", () => {
	assert.match(rule(".featuredWord"), /color:\s*var\(--gold\)/);
	const row = body("gauntletRow");
	assert.match(row, /className = "featuredWord"/);
	assert.match(row, /textContent = t\("Featured"\)/);
});

// pressCard & listGauntlets RUN TOGETHER ON STUBS: THE LIST RELOAD FAILS AFTER A PRESS
test("a row's buttons come back when the list can't reload after a press", async () => {
	const buttons = [{ disabled: false }, { disabled: false }];
	const noGauntlets = { textContent: "", hidden: true };
	const page = new Function("t", "tm", "cardAction", "getGauntlets", "noGauntlets", "profileNote", "document", `
		const CHESS_URL = "/api/chess";
		async function listGauntlets() {${body("listGauntlets")}
}
		async function pressCard(id, action, buttons) {${body("pressCard")}
}
		return { pressCard };`)(t, (m) => m, async () => ({ status: 200 }), async () => ({ status: 500 }), noGauntlets, { innerText: "" }, { getElementById: () => null });
	await page.pressCard("s", "save", buttons);
	assert.deepEqual(buttons.map((b) => b.disabled), [false, false]);
	assert.equal(noGauntlets.hidden, false);
});

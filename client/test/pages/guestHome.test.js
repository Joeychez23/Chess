// THE GUEST HOME IS LAID OUT LIKE HOME: THE SAME GRID & BOXES, PLAY THE AI, ANALYSIS & PUZZLES OPEN, THE REST SIGNS IN. PLAY ONLINE'S CLOCKS
// SIGN IN & COME BACK TO HOME AS /?online=<clock>, WHICH SEARCHES THAT CLOCK. THE SOURCE IS READ & searchLinkedClock RUNS ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const guest = src("pages/guest/guest.html");
const home = src("pages/home/home.html");
const words = Object.assign({}, require("../../src/js/i18n/es/home.json"), require("../../src/js/i18n/es/pages.json"), require("../../src/js/i18n/es/game.json"));

test("the guest home uses Home's grid, with the ways to play before the sign in rail", () => {
	const at = (text) => guest.indexOf(text);
	assert.ok(at('<div class="homeGrid">') > 0);
	assert.ok(at('class="homeMain"') < at('class="homeRailTop"') && at('class="homeRailTop"') < at('class="homeRailBottom"'), "a phone shows Play the AI before Sign in");
	for (const id of ["soloBox", "onlineBox", "friendBox", "finished", "signInBox", "analysisBox", "puzzlesBox", "loginNote", "aiLevel", "aiColor", "aiFen", "optNewSolo", "soloNote", "puzzleTheme"]) {
		assert.match(guest, new RegExp(`id="${id}"`), id);
	}
	assert.doesNotMatch(guest, /heroBoard|class="hero"/);
	const script = src("pages/guest/index.js");
	const css = script.indexOf('import "../../../css/home.css";');
	assert.ok(css > 0 && css < script.indexOf('import "../../../css/homeLayout.css";'));
	assert.doesNotMatch(script, /drawStartPicture/);
	assert.ok(script.indexOf("of THEMES)") < script.indexOf("startDropdowns();"), "the theme list is filled before its dropdown is built");
});

test("the guest Puzzles box is a plain GET to /puzzles with a range, a theme and Start, and says nothing of a rating", () => {
	const box = /<div class="box boxBaize" id="puzzlesBox">[\s\S]*?<\/form>/.exec(guest)[0];
	const form = /<form [^>]*id="puzzleStart"[^>]*>/.exec(box)[0];
	assert.match(form, /action="\/puzzles"/);
	assert.doesNotMatch(form, /method="post"/i);
	assert.match(form, /class="[^"]*\bfieldStack\b/);
	assert.match(box, /<select id="puzzleRange" name="range"/);
	assert.match(box, /<select id="puzzleTheme" name="theme"/);
	assert.match(box, /<button class="btn btnCream" type="submit">Start<\/button>/);
	assert.match(box, /Find the best move\. Puzzles from Lichess\./);
	assert.doesNotMatch(box.replace(/<svg[\s\S]*?<\/svg>/, ""), /rating|rated/i);
	const head = /<div class="homeFacts">[\s\S]*?<\/div>/.exec(guest)[0];
	assert.match(head, />Puzzles: no account needed</);
	assert.match(guest, /<span>Puzzle gauntlets<\/span><span class="spec">Keep your best runs<\/span>/);
	assert.doesNotMatch(guest, /A puzzle rating|Every solve counts|not rated|aren't rated/);
	const script = src("pages/guest/index.js");
	assert.doesNotMatch(script, /puzzleStack/);
	assert.ok(script.indexOf("fillRangeSelect(") > 0 && script.indexOf("fillRangeSelect(") < script.indexOf("startDropdowns();"), "the range list is filled before its dropdown is built");
});

test("each guest clock signs in and comes back to Home with one of Home's clocks", () => {
	const homeTimes = [...home.matchAll(/class="btn btnCream onlineTime" type="button" data-time="([^"]+)"/g)].map((m) => m[1]);
	const links = [...guest.matchAll(/<a class="btn btnCream onlineTime" href="([^"]+)">([^<]+)<small>/g)];
	assert.deepEqual(links.map((m) => m[2]), ["1+0", "3+2", "5+0", "10+0", "15+10"]);
	const back = links.map((m) => {
		const login = new URL(m[1], "https://chess.test");
		assert.equal(login.pathname, "/login");
		const returnTo = new URL(login.searchParams.get("returnTo"), "https://chess.test");
		assert.equal(returnTo.pathname, "/");
		return returnTo.searchParams.get("online");
	});
	assert.deepEqual(back, homeTimes, "the + survives both decodes");
});

test("Home searches a linked clock once, then drops it from the address", () => {
	const run = (href, times = ["60+0", "180+2"]) => {
		const seen = { searched: [], replaced: null };
		const window = { location: { href }, history: { replaceState: (s, t, url) => { seen.replaced = url; } } };
		new Function("window", "timeButtons", "search", body(src("pages/home/online.js"), "searchLinkedClock"))(window, times.map((time) => ({ dataset: { time } })), (v) => seen.searched.push(v));
		return seen;
	};
	assert.deepEqual(run("https://chess.test/?online=180%2B2#games"), { searched: ["180+2"], replaced: "/#games" });
	assert.deepEqual(run("https://chess.test/?challenge=ana&online=60%2B0"), { searched: ["60+0"], replaced: "/?challenge=ana" });
	assert.deepEqual(run("https://chess.test/?online=1%2B1"), { searched: [], replaced: "/" }, "not one of the box's clocks");
	assert.deepEqual(run("https://chess.test/"), { searched: [], replaced: null });
	assert.match(src("pages/home/index.js"), /homeDrawn\.then\(searchLinkedClock\);/, "after the first draw knows the open friend game");
});

test("every guest home string has its Spanish", () => {
	const cut = (html, open, close) => html.split(open).map((part, i) => (i ? part.slice(part.indexOf(close) + close.length) : part)).join(""); // DROPS EACH open...close, NOT A REGEX REPLACE (CodeQL)
	const main = cut(cut(/<main[\s\S]*<\/main>/.exec(guest)[0], "<!--", "-->"), "<svg", "</svg>");
	const texts = [...main.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter((text) => text && !/^[\d+]+$/.test(text));
	const labels = [...main.matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)].map((m) => m[1]);
	for (const text of [...texts, ...labels]) { assert.equal(typeof words[text], "string", text); }
});

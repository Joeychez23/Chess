/*
 *  homeOpenGamesStyles.test.js  --  client tests
 *	openGames.css: Home's Open games rows with small boards & its tiles, the one-line empty state, the phone order (the waiting line,
 *	the ways to play, Puzzles, Open games, Recent games), and the waiting line to /friends
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { rulesSquashed } = require("../helpers/cssRules.js");

const css = readSrc("css/openGames.css");

const all = rulesSquashed(css);
const find = (selector, media) => all.filter(r => r.selector == selector && r.media == media);
const ONE_COLUMN = "@media (max-width: 799px)";
const EMPTY = '#games[data-state="empty"]';

const WIDE = "@container games (min-width: 560px)";
const TILE = "@container game (min-width: 300px)";
const WIDE_TILE = "@container game (min-width: 520px)";

test("rows by default, tiles with the board beside the words when the box is 560px or wider", () => {
	assert.ok(find(".gameCards", "").some(r => /grid-template-columns:\s*minmax\(0, 1fr\)/.test(r.body)));
	assert.ok(find("#games", "").some(r => /container:\s*games \/ inline-size/.test(r.body)));
	assert.ok(find(".gameCards", WIDE).some(r => /display:\s*flex/.test(r.body) && /flex-wrap:\s*wrap/.test(r.body) && /gap:\s*12px/.test(r.body)));
	assert.ok(find(".gameCards li", WIDE).some(r => /min-width:\s*0/.test(r.body) && /container:\s*game \/ inline-size/.test(r.body)));
	assert.ok(find(".gameCards li + li", WIDE).some(r => /border-top:\s*0/.test(r.body)));
	const card = find(".gameCard", WIDE).map(r => r.body).join("\n");
	for (const re of [/grid-template-columns:\s*clamp\(88px, 30cqi, 150px\) minmax\(0, 1fr\)/, /align-items:\s*center/, /gap:\s*clamp\(14px, 3cqi, 28px\)/,
		/padding:\s*clamp\(10px, 2cqi, 16px\)/, /margin:\s*0/, /height:\s*100%/, /border:\s*1px solid color-mix\(in srgb, var\(--walnut\) 14%, transparent\)/]) {
		assert.ok(re.test(card), String(re));
	}
	assert.ok(find("li:first-child > .gameCard", WIDE).some(r => /margin-top:\s*0/.test(r.body)));
	assert.ok(find(".gameCard.yourMove", WIDE).some(r => /border-color:\s*color-mix\(in srgb, var\(--gold\) 55%, transparent\)/.test(r.body)));
	assert.ok(find(".gameWho", TILE).some(r => /font-size:\s*clamp\(24px, 4.4cqi, 40px\)/.test(r.body)));
	assert.ok(find(".gameText", TILE).some(r => /gap:\s*6px/.test(r.body)));
	assert.ok(find(".gameMeta, .gameClock", TILE).some(r => /font-size:\s*clamp\(12px, 1.6cqi, 13.5px\)/.test(r.body)));
});

test("one game fills the wide box and an odd count lets the first game lead", () => {
	assert.ok(find(".gameCards li", WIDE).some(r => /flex:\s*1 1 300px/.test(r.body)));
	assert.ok(find(".gameCards li:first-child:nth-last-child(odd)", WIDE).some(r => /flex-basis:\s*100%/.test(r.body)));
});

test("Continue game shows only in a wide tile", () => {
	assert.ok(find(".gameGo", "").some(r => /display:\s*none/.test(r.body)));
	const shown = find(".gameGo", WIDE_TILE);
	assert.ok(shown.some(r => /display:\s*inline-flex/.test(r.body)));
	const minHeight = shown.map(r => r.body.match(/min-height:\s*(\d+)px/)).filter(Boolean);
	assert.ok(minHeight.length > 0 && Number(minHeight[0][1]) >= 44, "a 44px touch target");
	assert.ok(find(".gameGo::after", WIDE_TILE).some(r => /transform:\s*rotate\(-45deg\)/.test(r.body)));
	assert.ok(find(".gameTop", WIDE_TILE).some(r => /justify-content:\s*flex-start/.test(r.body)));
	assert.ok(find(".yourMove .gameGo", WIDE_TILE).some(r => /border-color:\s*var\(--walnut\)/.test(r.body)));
	// YOUR MOVE'S IS A WALNUT KEY WITH CREAM WORDS, & ITS HOVER KEEPS A DARK FILL UNDER THEM
	assert.ok(find(".yourMove .gameGo", WIDE_TILE).some(r => /background-color:\s*var\(--walnut\)/.test(r.body) && /(^|[^-])color:\s*var\(--maple\)/.test(r.body)));
	assert.ok(find(".gameCard.yourMove:hover .gameGo", "@media (hover: hover)").some(r => /background-color:\s*var\(--walnut-3\)/.test(r.body)));
	assert.ok(find(".gameCard:hover .gameGo", "@media (hover: hover)").some(r => /background-color:\s*color-mix\(in srgb, var\(--walnut\) 10%, transparent\)/.test(r.body)));
});

test("Open games is a baize box until it has a game to show", () => {
	const quiet = find('#games:not([data-state="list"])', "").map(r => r.body).join("\n");
	const baize = rulesSquashed(readSrc("css/home.css")).find(r => r.selector == ".boxBaize" && r.media == "").body;
	for (const name of ["--inlay", "--key", "--ink2", "--rule", "background-color"]) { // .boxBaize's OWN VALUES, SO THE TWO NEVER DRIFT
		const value = new RegExp(`(^|[;{\\s])${name}:\\s*([^;]+);`).exec(baize)[2].replace(/\s*\/\*.*$/, "");
		assert.ok(quiet.includes(`${name}: ${value}`), name);
	}
	assert.match(quiet, /(^|[^-])color:\s*var\(--maple\)/);
});

test("the empty state shrinks Open games but never moves it", () => {
	assert.ok(all.length > 0, "openGames.css has rules");
	assert.ok(!all.some(r => r.selector.includes(":empty")), "no :empty selector");
	assert.ok(!all.some(r => r.selector.includes(EMPTY) && /order:/.test(r.body)), "no order for an empty box");
	assert.ok(find(EMPTY, "").some(r => /min-height:\s*0/.test(r.body)));
});

test("on phones: the waiting line, the ways to play, Puzzles, Open games, Recent games, and Invites is gone", () => {
	const order = (selector) => Number(find(selector, ONE_COLUMN).map(r => r.body.match(/order:\s*(\d+)/)).find(Boolean)?.[1]);
	assert.deepEqual([".waitingLink", ".playRow", "#puzzlesBox", "#games", "#finished"].map(order), [1, 2, 3, 4, 5]);
	assert.ok(!all.some(r => r.selector.includes("#invites") || r.selector.includes("#noInvites")));
});

test("a game's board is small in a row: 76 to 96px", () => {
	assert.ok(find(".gameCard", "").some(r => /grid-template-columns:\s*clamp\(76px, 24cqi, 96px\) minmax\(0, 1fr\)/.test(r.body)));
});

test("from 800px the notify buttons share a row, & the shown prompt alone is a flex row so a hidden one stays hidden", () => {
	const FROM_TABLET = "@media (min-width: 800px)";
	const row = find("#notifyPrompt:not([hidden])", FROM_TABLET).map(r => r.body).join("\n");
	for (const re of [/display:\s*flex/, /flex-wrap:\s*wrap/, /gap:\s*8px/]) { assert.ok(re.test(row), String(re)); }
	assert.ok(!all.some(r => r.selector == "#notifyPrompt" && /display:/.test(r.body)), "display on the bare id would show an emptied prompt");
	assert.ok(find("#notifyPrompt .note", FROM_TABLET).some(r => /flex:\s*1 1 100%/.test(r.body)), "its status line takes its own row");
	assert.ok(!all.some(r => r.media == "" && r.selector.startsWith("#notifyPrompt:not")), "phones keep the prompt as it was");
});

test("the notify buttons wrap their words inside a narrow box", () => {
	const body = find("#notifyPrompt .btn", "").map(r => r.body).join("\n");
	for (const re of [/max-width:\s*100%/, /white-space:\s*normal/]) { assert.ok(re.test(body), String(re)); }
});

test("the waiting line is one row: Play a friend's mark, its text, then a gold arrow", () => {
	const strip = find(".waitingLink", "").map(r => r.body).join("\n");
	for (const re of [/flex-direction:\s*row/, /align-items:\s*center/, /text-decoration:\s*none/]) { assert.ok(re.test(strip), String(re)); }
	assert.ok(find(".waitingLink .stripText", "").some(r => /flex:\s*1/.test(r.body) && /min-width:\s*0/.test(r.body)));
	assert.ok(find(".waitingLink .spec", "").some(r => /overflow-wrap:\s*anywhere/.test(r.body)));
	assert.ok(find(".waitingLink > svg:last-child", "").some(r => /stroke:\s*var\(--gold\)/.test(r.body)));
	assert.ok(find(".waitingLink .boxMark", "").some(r => /width:\s*48px/.test(r.body) && /height:\s*48px/.test(r.body)));
	assert.ok(!all.some(r => r.selector == ".waitingLink svg"), "the arrow's gold stroke stays off the mark");
	assert.ok(find(".waitingLink:hover", "@media (hover: hover)").length > 0);
});

test("one column flattens Open games' wrapper so the grid orders the waiting line & Open games apart", () => {
	const flat = find(".homeGames", ONE_COLUMN);
	assert.ok(flat.some(r => /display:\s*contents/.test(r.body)));
});

test("your move is a gold wash at or under 18%", () => {
	const wash = find(".gameCard.yourMove", "").map(r => r.body.match(/background-color:\s*color-mix\(in srgb, var\(--gold\) (\d+)%, transparent\)/)).filter(Boolean);
	assert.equal(wash.length, 1);
	assert.ok(Number(wash[0][1]) <= 18, `wash is ${wash[0][1]}%`);
	const hover = find(".gameCard.yourMove:hover", "@media (hover: hover)").map(r => r.body.match(/background-color:\s*color-mix\(in srgb, var\(--gold\) (\d+)%, transparent\)/)).filter(Boolean);
	assert.equal(hover.length, 1);
	assert.ok(Number(hover[0][1]) <= 18, `hover wash is ${hover[0][1]}%`);
	assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(all.map(r => r.body).join("\n")), "no hex colours");
});

test("names and notes wrap instead of widening the page", () => {
	for (const sel of [".gameWho", ".gameMeta"]) {
		assert.ok(find(sel, "").some(r => /overflow-wrap:\s*anywhere/.test(r.body)), sel);
	}
	assert.ok(find(".gameText", "").some(r => /min-width:\s*0/.test(r.body)));
});

test("the turn label drops under a long name instead of squeezing it", () => {
	assert.ok(find(".gameTop", "").some(r => /flex-wrap:\s*wrap/.test(r.body)));
	assert.ok(find(".gameWho", "").some(r => /flex:\s*1 1 8ch/.test(r.body) && /min-width:\s*0/.test(r.body)));
});

test("the empty list takes no room while the games load", () => {
	assert.ok(find("#games:not([data-state]) #gameList", "").some(r => /display:\s*none/.test(r.body)));
});

test("hover lives under hover: hover and motion stops for reduced motion", () => {
	const hovers = all.filter(r => r.selector.includes(":hover"));
	assert.ok(hovers.length > 0);
	assert.ok(hovers.every(r => r.media == "@media (hover: hover)"));
	assert.ok(all.some(r => r.media == "@media (prefers-reduced-motion: reduce)" && r.selector.includes(".gameCard") && /transition:\s*none/.test(r.body)));
	assert.ok(all.some(r => r.media == "@media (prefers-reduced-motion: reduce)" && r.selector.includes(".gameGo") && /transition:\s*none/.test(r.body)));
});

test("tiles only in a wide box: the per-game container lives inside the 560px rule, so phone and rail rows stay as they are", () => {
	const containers = all.filter(r => /container:\s*game\s*\//.test(r.body));
	assert.ok(containers.length > 0);
	assert.ok(containers.every(r => r.media == "@container games (min-width: 560px)"), containers.map(r => r.media).join(", "));
});

test("an empty Open games hides the notify prompt, so the strip stays one line", () => {
	assert.ok(all.some(r => r.media == "" && r.selector.split(",").map(x => x.trim()).includes(`${EMPTY} #notifyPrompt`) && /display:\s*none/.test(r.body)));
});

test("only Home loads it", () => {
	const home = readSrc("js/pages/home/index.js");
	const guest = readSrc("js/pages/guest/index.js");
	const layout = home.indexOf("homeLayout.css");
	const games = home.indexOf("../../../css/openGames.css");
	assert.ok(layout >= 0 && games > layout, "home imports openGames.css after homeLayout.css");
	assert.ok(!guest.includes("openGames.css"), "guest does not load it");
});

test("the socket-redrawn list never holds the scroll on one of its rows (a removed one made the page jump, #240)", () => {
	assert.ok(find(".gameCards", "").some(r => /overflow-anchor:\s*none/.test(r.body)));
});

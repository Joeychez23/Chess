/*
 *  sidePanelStyles.test.js  --  client tests
 *	panel.css: the side panel's look (#moveList: Moves, Analysis & Puzzle) with its head, sections, engine, moves & folds,
 *	its two columns in the board menu on a desktop, & the rules style.css gave up to it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panelPath = path.join(__dirname, "../../src/css/panel.css");
const panel = fs.existsSync(panelPath) ? fs.readFileSync(panelPath, "utf8") : "";
const style = fs.readFileSync(path.join(__dirname, "../../src/css/style.css"), "utf8");

/** Every rule as { selector, body, media } with comments dropped; media is the @ header around it, "" at the top level */
function rules(source) {
	const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");
	const out = [];
	const stack = [];
	let start = 0;
	for (let i = 0; i < plain.length; i++) {
		if (plain[i] == "{") {
			const head = plain.slice(start, i).split(";").pop().trim(); // NOT AN @import BEFORE IT
			const close = plain.indexOf("}", i);
			const next = plain.indexOf("{", i + 1);
			if (head.startsWith("@") || (next >= 0 && next < close)) { // AN AT-RULE WRAPS MORE RULES
				stack.push(head);
			} else {
				out.push({ selector: head, body: plain.slice(i + 1, close), media: stack.join(" ") });
				i = close;
			}
			start = i + 1;
		} else if (plain[i] == "}") {
			stack.pop();
			start = i + 1;
		}
	}
	return out;
}

const panelRules = rules(panel);
const styleRules = rules(style);

/** Splits a selector list on its top-level commas only (not the ones inside :has() or :not()) */
function selectors(list) {
	const out = [];
	let depth = 0;
	let from = 0;
	for (let i = 0; i < list.length; i++) {
		if (list[i] == "(") { depth++; } else if (list[i] == ")") { depth--; } else if (list[i] == "," && depth == 0) {
			out.push(list.slice(from, i).trim());
			from = i + 1;
		}
	}
	out.push(list.slice(from).trim());
	return out;
}

/** The rules whose selector list holds exactly `selector` */
const find = (all, selector, media = "") => all.filter((r) => r.media == media && selectors(r.selector).includes(selector));

/** One rule's body, failing when it's missing */
function body(all, selector, media = "") {
	const found = find(all, selector, media);
	assert.ok(found.length > 0, `${selector} has a rule${media ? ` in ${media}` : ""}`);
	return found.map((r) => r.body).join("\n");
}

const DESK = "@media (min-width: 700px)";
const GAME = "#moveList:not(:has(#panelTitle:not([hidden])))"; // A GAME PAGE: NO PANEL TITLE, THE TABS ARE THE HEAD

test("beside the board the panel is up to 340px wide", () => {
	assert.match(body(panelRules, "#moveList:not(.below)"), /max-width:\s*340px/);
});

test("the head's title is the serif at 32px and the opening is mono at 12px", () => {
	const title = body(panelRules, "#panelTitle");
	assert.match(title, /font-family:\s*var\(--font-title\)/);
	assert.match(title, /font-size:\s*32px/);
	const opening = body(panelRules, "#panelOpening");
	assert.match(opening, /font-family:\s*var\(--font-mono\)/);
	assert.match(opening, /font-size:\s*12px/);
});

test("a move row is 14px in three columns: number, White, Black", () => {
	const row = body(panelRules, "#moveListRows li");
	assert.match(row, /font-size:\s*14px/);
	assert.match(row, /grid-template-columns:\s*48px 1fr 1fr/);
});

test("the engine's score is 36px and its depth meter a 3px gold fill", () => {
	assert.match(body(panelRules, "#engineScore"), /font-size:\s*36px/);
	assert.match(body(panelRules, "#engineMeter"), /height:\s*3px/);
	assert.match(body(panelRules, "#engineMeter i"), /background(-color)?:\s*var\(--gold\)/);
});

test("engine lines have no border and the best line has a 14% gold wash", () => {
	const line = body(panelRules, ".engineLine");
	const borders = line.match(/border:\s*[^;]+/g) || [];
	assert.ok(borders.length > 0, ".engineLine sets its border");
	borders.forEach((b) => assert.match(b, /border:\s*(none|0)\s*$/));
	assert.match(body(panelRules, "#engineLines li:first-child .engineLine"), /background(-color)?:\s*color-mix\(in srgb, var\(--gold\) 14%, transparent\)/);
});

test("the explorer and the load box fold under 48px heads", () => {
	assert.match(body(panelRules, "#explorerBox summary"), /min-height:\s*48px/);
	assert.match(body(panelRules, "#analysisLoadBox summary"), /min-height:\s*48px/);
});

test("on a game page the tabs come first and read as the serif head", () => {
	assert.match(body(panelRules, `${GAME} #moveListTabs`), /order:\s*-1/);
	for (const tab of ["#moveListToggle", "#chatTab"]) {
		const head = body(panelRules, `${GAME} ${tab}`);
		assert.match(head, /font-family:\s*var\(--font-title\)/);
		assert.match(head, /font-size:\s*32px/);
	}
});

const MENU_PANEL = "#moveList.inMenu:has(#analysisPanel:not([hidden]), #puzzlePanel:not([hidden]))";

test("in the menu on a desktop the analysis or puzzle panel is two half-width columns with no head", () => {
	assert.match(body(panelRules, MENU_PANEL, DESK), /flex-wrap:\s*wrap/);
	assert.match(body(panelRules, `${MENU_PANEL} > *`, DESK), /width:\s*50%/);
	assert.match(body(panelRules, `${MENU_PANEL} > *`, DESK), /box-sizing:\s*border-box/);
	assert.match(body(panelRules, `${MENU_PANEL} #panelHead`, DESK), /display:\s*none/);
});

test("in the menu the panel's title hides at every width (the menu's tab names it) but a game page's opening stays in the head", () => {
	assert.match(body(panelRules, "#moveList.inMenu #panelTitle"), /display:\s*none/);
	assert.match(body(panelRules, "#moveList.inMenu #panelHead:not(:has(#panelOpening:not([hidden])))"), /display:\s*none/);
	assert.equal(find(panelRules, "#moveList.inMenu #panelHead", DESK).length, 0, "no rule hides the whole head on a game page");
});

test("in the two-column menu each column stacks on its own: no grid rows shared, a full-height break between the columns", () => {
	const wide = body(panelRules, MENU_PANEL, DESK);
	assert.doesNotMatch(wide, /display:\s*grid/, "a grid's shared rows let an open explorer squeeze the engine");
	assert.equal(panelRules.filter((r) => r.media == DESK && /grid-(row|column|template)/.test(r.body)).length, 0, "no grid placement left");
	const gap = body(panelRules, `${MENU_PANEL}::before`, DESK); // AS TALL AS THE BOX: A LINE OF ITS OWN
	assert.match(gap, /content:\s*""/);
	assert.match(gap, /height:\s*100%/);
	assert.match(gap, /width:\s*0/);
	for (const left of ["#analysisPanel", "#puzzlePanel", "#analysisLoadBox"]) {
		assert.match(body(panelRules, `${MENU_PANEL} ${left}`, DESK), /order:\s*-1/, `${left} goes in the left column, before the break`);
	}
});

test("in the two-column menu the engine or puzzle takes its column's free height and scrolls, never 0 high so the break can't join it", () => {
	const section = body(panelRules, `${MENU_PANEL} #analysisPanel`, DESK);
	assert.match(section, /flex:\s*1 1 1px/);
	assert.match(section, /min-height:\s*0/);
	assert.match(section, /overflow-y:\s*auto/);
});

test("in the two-column menu the moves take the right column's free height and the open explorer is capped and scrolls, so it never wraps out of view", () => {
	assert.match(body(panelRules, `${MENU_PANEL} #moveListRows`, DESK), /flex:\s*1 1 0/);
	const explorer = body(panelRules, `${MENU_PANEL} #explorerBox`, DESK);
	assert.match(explorer, /max-height:\s*calc\(100% - 128px\)/);
	assert.match(explorer, /overflow-y:\s*auto/);
});

test("in the menu on /analysis and /puzzles the Moves label stays, above the moves in the right column", () => {
	const label = "#moveList.inMenu:has(#panelTitle:not([hidden])) #moveListTabs"; // A GAME PAGE KEEPS style.css'S display: none
	assert.match(body(panelRules, label), /display:\s*flex/);
	assert.match(body(panelRules, `${MENU_PANEL} #moveListTabs`, DESK), /border-left:/); // RIGHT COLUMN: DOM ORDER AFTER THE BREAK
	assert.doesNotMatch(body(panelRules, `${MENU_PANEL} #moveListTabs`, DESK), /order:/);
	assert.match(body(styleRules, "#moveList.inMenu #moveListTabs"), /display:\s*none/);
});

test("text in the panel never falls back to style.css's * serif: the engine lines' and explorer's text set their font", () => {
	assert.match(body(panelRules, ".lineScore"), /font-family:\s*var\(--font-mono\)/);
	assert.match(body(panelRules, ".lineMoves"), /font-family:\s*var\(--font-mono\)/);
	for (const text of ["#explorerOpening", "#explorerStatus", "#explorerCredit", ".explorerGames", "#analysisLoadMessage"]) {
		assert.match(body(panelRules, text), /font-family:\s*var\(--font-mono\)/, text);
	}
	for (const inner of ["#explorerCredit a", "#chatUnread"]) {
		assert.match(body(panelRules, inner), /font-family:\s*inherit/, inner);
	}
});

test("the board's opening line hides while the panel beside the board shows the opening", () => {
	assert.match(body(panelRules, "body:has(#moveList:not([hidden]):not(.sheet):not(.inMenu)) #openingDisplay"), /display:\s*none/);
});

test("panel.css uses theme tokens, never a hex colour", () => {
	assert.ok(panel.length > 0, "panel.css exists");
	panelRules.forEach((r) => assert.doesNotMatch(r.body, /#[0-9a-f]{3,6}\b/i, `${r.selector} has no hex colour`));
});

test("the sheet keeps the full width although panel.css loads after style.css", () => {
	assert.match(body(panelRules, "#moveList.sheet"), /max-width:\s*none/);
});

test("style.css gave the panel's look to panel.css", () => {
	assert.ok(!style.includes("#engineToggle,"), "style.css has no #engineToggle, group");
	styleRules.filter((r) => r.selector.includes("#moveList")).forEach((r) =>
		assert.doesNotMatch(r.body, /max-width:\s*var\(--move-box-width\)/, `${r.selector} no longer caps at --move-box-width`));
});

const HOVER = "@media (hover: hover)";

test("Next puzzle is the cream button over style.css's #puzzlePanel button, and stays dark on cream on hover", () => {
	const next = body(panelRules, "#puzzlePanel #puzzleNext"); // (2,0,0) BEATS #puzzlePanel button (1,0,1)
	assert.match(next, /background-color:\s*var\(--maple\)/);
	assert.match(next, /color:\s*var\(--walnut\)/);
	assert.equal(find(panelRules, "#puzzleNext").filter((r) => /color:/.test(r.body)).length, 0, "no #puzzleNext colour rule that #puzzlePanel button outranks");
	const hover = body(panelRules, "#puzzlePanel #puzzleNext:hover", HOVER);
	assert.match(hover, /background-color:\s*var\(--maple-2\)/);
	assert.match(hover, /(^|[^-])color:\s*var\(--walnut\)/);
	assert.equal(find(panelRules, "#puzzleNext:hover", HOVER).length, 0, "no weaker hover rule left");
});

test("the current move is the mockup's row: an 18% gold wash, maple-2 and weight 600", () => {
	const now = body(panelRules, "#moveListRows .current");
	assert.match(now, /background-color:\s*color-mix\(in srgb, var\(--gold\) 18%, transparent\)/);
	assert.match(now, /(^|[^-])color:\s*var\(--maple-2\)/);
	assert.match(now, /font-weight:\s*600/);
	assert.match(now, /align-self:\s*stretch/);
});

test("a sentence in the engine's score place is 13px body text that wraps", () => {
	const message = body(panelRules, "#engineScore.message");
	assert.match(message, /font-size:\s*13px/);
	assert.match(message, /font-weight:\s*400/);
	assert.match(message, /(^|[^-])color:\s*var\(--maple\)/);
	assert.match(message, /white-space:\s*normal/);
});

test("a guest's solved and failed counts are 13px body text, not the 28px rating", () => {
	const counts = body(panelRules, "#puzzleRatingLabel[hidden] ~ #puzzleRatingValue");
	assert.match(counts, /font-size:\s*13px/);
	assert.match(counts, /font-weight:\s*400/);
});

test("the rating's top margin outranks #puzzlePanel p", () => {
	assert.match(body(panelRules, "#puzzlePanel #puzzleRating"), /margin-top:\s*6px/);
});

test("an empty explorer status collapses but stays rendered, so its live region still speaks", () => {
	const empty = body(panelRules, "#explorerStatus:empty");
	assert.doesNotMatch(empty, /display:\s*none/);
	assert.match(empty, /margin:\s*0/);
});

test("the best engine line also gets the hover wash", () => {
	assert.match(body(panelRules, "#engineLines .engineLine:hover", HOVER), /background-color:\s*var\(--walnut-2\)/);
});

test("beside, below the board or in the board menu a panel taller than its room scrolls as a whole, so the folds stay reachable", () => {
	assert.match(body(panelRules, "#moveList:not(.sheet)"), /overflow-y:\s*auto/);
	assert.equal([...panelRules, ...styleRules].filter((r) => /\.inMenu/.test(r.selector) && /overflow(-y)?:\s*hidden/.test(r.body)).length, 0, "nothing clips the panel in the menu");
});

test("there the moves keep two rows before the panel starts to scroll, none while there are no moves", () => {
	assert.match(body(panelRules, "#moveList:not(.sheet) #moveListRows:not(:empty)"), /min-height:\s*64px/);
});

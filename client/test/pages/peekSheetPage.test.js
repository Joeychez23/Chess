/*
 *  peekSheetPage.test.js  --  chess frontend tests
 *	play.html's peek row: the sheet's one line & main button on phones (/puzzles & /analysis), filled by gameplay/movelist/peekSheet.js
 *
 */

const { describe, test } = require("node:test");

describe("peek sheet markup", () => {
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/play.html"), "utf8");
	const tagOf = (id) => {
		const found = html.match(new RegExp(`<[a-z]+ id="${id}"[^>]*>`));
		assert.ok(found, `#${id} is in play.html`);
		return found[0];
	};

	test("the peek row is #moveList's first child, before the panel's head, and starts hidden", () => {
		assert.match(html, /<section id="moveList"[^>]*>[^\n]*\n\s*<div id="panelPeek" hidden>/);
		assert.ok(html.indexOf('id="panelPeek"') < html.indexOf('<header id="panelHead"'));
	});

	test("the toggle opens #moveList, starts closed and is named by its text", () => {
		const toggle = tagOf("panelPeekToggle");
		assert.match(toggle, /type="button"/);
		assert.match(toggle, /aria-expanded="false"/);
		assert.match(toggle, /aria-controls="moveList"/);
		assert.doesNotMatch(toggle, /aria-label/);
		assert.match(html, /<button id="panelPeekToggle"[^>]*><span id="panelPeekTitle"><\/span> <span id="panelPeekDetail"><\/span> <span id="panelPeekUnread" hidden><\/span><\/button>/); // THE UNREAD COUNT IS PART OF THE TOGGLE'S NAME
	});

	test("the peek's main button starts hidden", () => {
		const act = tagOf("panelPeekAct");
		assert.match(act, /type="button"/);
		assert.match(act, /\shidden[\s>]/);
	});

	test("the peek row holds a hidden live line, so the closed sheet's results are still announced", () => {
		const live = tagOf("panelPeekLive");
		assert.match(live, /^<p /);
		assert.match(live, /role="status"/);
		assert.match(live, /class="srOnly"/); // style.css: HEARD, NOT SEEN. NOT hidden: A HIDDEN LIVE REGION IS NEVER READ
		assert.doesNotMatch(live, /\shidden[\s>]/);
		const row = html.slice(html.indexOf('<div id="panelPeek"'), html.indexOf("</div>", html.indexOf('<div id="panelPeek"')));
		assert.ok(row.includes('id="panelPeekLive"'), "inside #panelPeek: the closed sheet hides everything else");
	});
});

/*
 *	peekSheet.css: the phone sheet docked above the tab bar on /puzzles & /analysis (--panel-peek), its peek & open heights,
 *	the closed sheet's hidden controls, its motion & hover guards, the replay bar above it & theme tokens only
 *
 */

describe("peek sheet styles", () => {
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const ROOT = path.join(__dirname, "../../..");
	const read = (file) => fs.readFileSync(path.join(ROOT, "client/src/css", file), "utf8");
	const sheetCss = (() => { try { return read("peekSheet.css"); } catch { return ""; } })();
	const nav = read("nav.css");
	const style = read("style.css");

	/** Every rule as { selector, body, media } with comments dropped; media is the @ header around it, "" at the top level (boardBarStyles.test.js) */
	function rules(source) {
		const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");
		const out = [];
		const stack = [];
		let start = 0;
		for (let i = 0; i < plain.length; i++) {
			if (plain[i] == "{") {
				const head = plain.slice(start, i).split(";").pop().trim();
				const close = plain.indexOf("}", i);
				const next = plain.indexOf("{", i + 1);
				if (head.startsWith("@") || (next >= 0 && next < close)) {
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

	/** A rule's selectors, split on the commas between them (not the ones inside :not(...) or :has(...)) */
	function selectors(r) {
		const out = [];
		let depth = 0;
		let start = 0;
		for (let i = 0; i <= r.selector.length; i++) {
			const c = r.selector[i];
			if (c == "(") { depth++; } else if (c == ")") { depth--; }
			if (c === undefined || (c == "," && depth == 0)) { out.push(r.selector.slice(start, i).trim()); start = i + 1; }
		}
		return out;
	}

	const sheet = rules(sheetCss);
	const decl = (r, prop) => {
		const found = r.body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
		return found ? found[1].trim() : undefined;
	};
	/** The value `prop` gets in the top-level rules whose selector list holds `selector` (the last one wins) */
	function value(selector, prop, media = "") {
		const found = sheet.filter((r) => r.media == media && selectors(r).includes(selector)).map((r) => decl(r, prop)).filter((v) => v !== undefined);
		assert.ok(found.length > 0, `${selector} sets ${prop}${media ? ` in ${media}` : ""}`);
		return found.at(-1);
	}
	const squash = (v) => v.replace(/\s+/g, " ").trim();

	test("--panel-peek is 96px only on a peek page with the 2D board bar, below 800px and upright (landscape phones keep the panel)", () => {
		const set = sheet.filter((r) => /--panel-peek\s*:\s*96px/.test(r.body) && !/\.peekFallback/.test(r.selector));
		assert.ok(set.length > 0);
		for (const r of set) {
			assert.match(r.media, /^@media\b/);
			assert.match(r.media, /\(max-width: 799px\)/);
			assert.match(r.media, /\(orientation: portrait\)/);
			for (const s of selectors(r)) {
				assert.match(s, /body\.panelPeek/);
				assert.match(s, /:has\(\.boardBar\)/);
			}
		}
	});

	test("anywhere else in 2D with no room for the panel (body.peekFallback), the sheet stands in at 96px", () => {
		const fallback = sheet.filter((r) => /\.peekFallback/.test(r.selector));
		assert.equal(fallback.length, 1);
		assert.equal(fallback[0].media, "");
		assert.match(fallback[0].body, /--panel-peek\s*:\s*96px/);
		assert.match(fallback[0].selector, /body\.panelPeek\.peekFallback:has\(\.boardBar\)/);
		const zero3D = sheet.findIndex((r) => /#board3D/.test(r.selector));
		assert.ok(sheet.indexOf(fallback[0]) < zero3D, "3D still zeroes it, after this rule");
	});

	test("every selector nav.css zeroes --bar-bottom with also zeroes --panel-peek, after the 96px rule", () => {
		const zeroing = rules(nav).filter((r) => r.media == "" && /--bar-bottom\s*:\s*0(px)?\s*;/.test(r.body)).flatMap(selectors);
		assert.ok(zeroing.includes("body:has(.boardBar):has(#board3D)"));
		assert.ok(zeroing.includes("body.wants3D:has(.boardBar)"));
		const at96 = sheet.findIndex((r) => /--panel-peek\s*:\s*96px/.test(r.body));
		for (const s of zeroing) {
			const i = sheet.findIndex((r) => r.media == "" && selectors(r).includes(s) && /--panel-peek\s*:\s*0px/.test(r.body));
			assert.ok(i >= 0, `${s} zeroes --panel-peek`);
			if (s != "body:has(.boardBar)") assert.ok(i > at96, `${s} comes after the 96px rule`);
		}
	});

	test("#moveList.peek docks full width above the tab bar, over the inline place, at the peek's height", () => {
		const P = "#moveList.peek";
		assert.equal(value(P, "position"), "fixed");
		assert.equal(value(P, "left"), "0 !important");
		assert.equal(value(P, "right"), "0");
		assert.equal(value(P, "top"), "auto !important");
		assert.equal(value(P, "width"), "auto !important");
		assert.equal(value(P, "max-height"), "none !important");
		assert.equal(value(P, "max-width"), "none !important");
		assert.equal(squash(value(P, "bottom")), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px))");
		assert.equal(value(P, "height"), "var(--panel-peek)");
		const z = Number(value(P, "z-index"));
		assert.ok(z > 18 && z < 23, `z-index ${z} is over #replayBar (18) & the eval bar (17), under .inMenu (23)`);
		assert.equal(value(P, "background-color"), "var(--walnut)");
		assert.equal(value(P, "border"), "0");
		assert.equal(value(P, "border-radius"), "var(--r) var(--r) 0 0");
		assert.equal(value(P, "box-shadow"), "0 -12px 30px rgba(0, 0, 0, 0.45)");
	});

	test("the open sheet leaves 96px of the board showing between the bars", () => {
		assert.equal(squash(value("#moveList.peek.open", "height")), "calc(100dvh - var(--bar-top) - var(--bar-bottom) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 96px)");
	});

	test("the closed sheet hides everything but the peek row", () => {
		assert.equal(value("#moveList.peek:not(.open) > :not(#panelPeek)", "visibility"), "hidden");
		assert.equal(value("#panelPeek[hidden]", "display"), "none");
		assert.equal(value("#moveList.peek:not(.open)", "overflow"), "clip", "not a scroll box: a game's current move can't scroll the peek row away");
		assert.equal(value("#moveList.peek", "padding-bottom"), "0");
	});

	test("a drag on the peek row moves the sheet, not the page, and shows the inside as it opens", () => {
		assert.equal(value("#panelPeek", "touch-action"), "none");
		assert.equal(value("#moveList.peek.dragging > :not(#panelPeek)", "visibility"), "visible");
	});

	test("the peek row comes first in the sheet, before any part the panel orders forward", () => {
		const orders = [...fs.readFileSync(path.join(__dirname, "../../src/css/panel.css"), "utf8").matchAll(/order:\s*(-?\d+)/g)].map((m) => Number(m[1]));
		assert.ok(Number(value("#moveList.peek > #panelPeek", "order")) < Math.min(0, ...orders));
	});

	test("the peek row stays over the depth slider while the open sheet scrolls under it", () => {
		assert.equal(value("#panelPeek", "position"), "sticky");
		assert.ok(Number(value("#panelPeek", "z-index")) > 2, "#engineLimit is z-index 2 (panel.css)");
	});

	test("the height moves only for people who allow motion, and hover only where there is a hover", () => {
		for (const r of sheet.filter((r) => /transition/.test(r.body))) assert.match(r.media, /prefers-reduced-motion: no-preference/);
		assert.equal(squash(value("#moveList.peek:not(.dragging)", "transition", "@media (prefers-reduced-motion: no-preference)")), "height 320ms cubic-bezier(0.16, 1, 0.3, 1)");
		const hovers = sheet.filter((r) => /:hover/.test(r.selector));
		assert.ok(hovers.length > 0);
		for (const r of hovers) assert.match(r.media, /\(hover: hover\)/);
	});

	test("the replay bar sits above the peek, on style.css's own bottom", () => {
		const own = rules(style).find((r) => r.media == "" && r.selector == "#replayBar");
		assert.equal(squash(decl(own, "bottom")), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px))");
		assert.equal(squash(value("body.panelPeek #replayBar", "bottom")), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px) + var(--panel-peek, 0px))");
	});

	test("the peek row: a title-face title, one --font-mono line of detail, a gold focus ring, touch-sized buttons", () => {
		assert.equal(value("#panelPeekTitle", "font-family"), "var(--font-title)");
		assert.equal(value("#panelPeekTitle", "font-size"), "24px");
		assert.equal(value("#panelPeekDetail", "font-family"), "var(--font-mono)");
		assert.equal(value("#panelPeekDetail", "font-size"), "13px");
		assert.equal(value("#panelPeekDetail", "color"), "var(--muted)");
		assert.equal(value("#panelPeekUnread", "color"), "var(--gold)", "a state word");
		assert.equal(value("#panelPeekUnread[hidden]", "display"), "none");
		assert.equal(value("#panelPeekTitle", "grid-column"), "1 / -1", "the title alone on its line");
		assert.equal(value("#panelPeekToggle", "grid-template-columns"), "minmax(0, max-content) minmax(0, 1fr)", "the detail & the unread count share the next: the peek keeps its 96px");
		assert.equal(value("#panelPeekDetail", "white-space"), "nowrap");
		assert.equal(value("#panelPeekDetail", "text-overflow"), "ellipsis");
		assert.equal(value("#panelPeekAct", "font-family"), "var(--font-label)");
		assert.equal(value("#panelPeekAct", "font-size"), "15px");
		assert.equal(value("#panelPeekAct", "min-height"), "44px");
		assert.ok(parseInt(value("#panelPeekToggle", "min-height")) >= 44);
		assert.equal(value("#panelPeekToggle:focus-visible", "outline"), "2px solid var(--gold)");
		assert.equal(value("#panelPeekAct:focus-visible", "outline"), "2px solid var(--gold)");
		assert.equal(value("#panelPeek::before", "background"), "color-mix(in srgb, var(--maple) 35%, transparent)");
	});

	test("theme tokens only: no hex colours", () => {
		assert.ok(sheetCss.length > 0);
		assert.doesNotMatch(sheetCss.replace(/\/\*[\s\S]*?\*\//g, ""), /#[0-9a-fA-F]{3,8}\b(?![\w-])/);
	});
});

/*
 *	The phone peek sheet's join lines on /analysis & /puzzles (pages/analysis, pages/puzzles) & the analysis bot's button & note
 *	(gameplay/freeboard/index.js onBot), read from the source: deleting any of them would leave the other tests green
 *
 */

describe("peek sheet wiring", () => {
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js", file), "utf8");
	const PAGES = { analysis: read("pages/analysis/index.js"), puzzles: read("pages/puzzles/index.js") };
	const freeboard = read("gameplay/freeboard/index.js");

	/** Where a line's text first appears, asserted present */
	function at(source, text, name) {
		const i = source.indexOf(text);
		assert.notEqual(i, -1, `${name}: ${text}`);
		return i;
	}

	for (const [name, source] of Object.entries(PAGES)) {
		test(`${name}: peekSheet.css loads after panel.css, so the sheet wins`, () => {
			assert.ok(at(source, 'import "../../../css/panel.css";', name) < at(source, 'import "../../../css/peekSheet.css";', name));
		});

		test(`${name}: body.panelPeek is set before the board's modules load, so the first layout leaves room for the peek`, () => {
			assert.ok(at(source, 'document.body.classList.add("panelPeek");', name) < at(source, 'require("../../gameplay/index.js")', name));
		});

		test(`${name}: the peek's listeners are added`, () => {
			assert.match(source, /require\("\.\.\/\.\.\/gameplay\/movelist\/peekSheet\.js"\)\.addPeekListeners\(require\("\.\.\/\.\.\/gameplay\/three\/constants\.js"\)\.DRAG_HOLD_MS\);/); // THE SHEET DRAGS AFTER THE SAME HOLD AS A PIECE
		});
	}

	/** onBot's text, from the file */
	const onBot = (() => {
		const start = at(freeboard, "function onBot(", "freeboard");
		return freeboard.slice(start, freeboard.indexOf("\n}", start));
	})();

	const play = read("pages/play/index.js");

	test("play: a game's moves peek; a replay peeks its review and docks its steps", () => {
		assert.ok(at(play, 'import "../../../css/panel.css";', "play") < at(play, 'import "../../../css/peekSheet.css";', "play"));
		const line = play.slice(at(play, 'document.body.classList.add("panelPeek", "peekMoves")', "play") - 80, at(play, 'document.body.classList.add("panelPeek", "peekMoves")', "play"));
		assert.match(line, /if \(!window\.location\.pathname\.startsWith\("\/replay\/"\)\)/);
		assert.ok(at(play, 'document.body.classList.add("panelPeek", "peekMoves")', "play") < at(play, 'require("../../gameplay/index.js")', "play"), "before the first layout");
		assert.match(play, /\.addPeekListeners\(require\("\.\.\/\.\.\/gameplay\/three\/constants\.js"\)\.DRAG_HOLD_MS\);/);
		assert.match(play, /peekSheet\(\)\.setText\(\{ title: t\("Moves"\), detail: "" \}\);/, "named before the first move");
	});

	test("play: a replay gets panelPeek and stepsInPanel, never peekMoves, before the first layout", () => {
		assert.match(play, /if \(!window\.location\.pathname\.startsWith\("\/replay\/"\)\) \{ document\.body\.classList\.add\("panelPeek", "peekMoves"\); \}[^\n]*\n\s*else \{ document\.body\.classList\.add\("panelPeek", "stepsInPanel"\); \}/, "the else of the not-a-replay test, exactly those two classes");
		assert.ok(at(play, 'else { document.body.classList.add("panelPeek", "stepsInPanel"); }', "play") < at(play, 'require("../../gameplay/index.js")', "play"), "before the first layout");
		assert.equal(play.match(/classList\.add\([^)]*peekMoves/g).length, 1, "peekMoves only for a game");
	});

	test("a friend game's unread count reaches the peek, and goes when the chat stops", () => {
		const chat = read("gameplay/chat/index.js");
		const fn = (name) => { const start = at(chat, `function ${name}(`, "chat"); return chat.slice(start, chat.indexOf("\n}", start)); };
		assert.match(fn("showUnread"), /peekSheet\(\)\.setUnread\(count \? tn\("Chat, \{count\} unread", "Chat, \{count\} unread", count\) : ""\);/);
		assert.match(fn("stopChat"), /peekSheet\(\)\.setUnread\(""\);/);
	});

	test("onBot hands the bot's button to the peek", () => {
		assert.match(onBot, /peekSheet\(\)\.setAct\(act\);/);
	});

	test("onBot says the bot's note on the peek's live line only when the reply failed", () => {
		assert.match(onBot, /if \(kind == "failed"\) \{ peekSheet\(\)\.say\(botNote\.textContent\); \}/);
		assert.equal(onBot.match(/\.say\(/g).length, 1);
	});
});

/*
 *  woodLanguage.test.js  --  chess frontend tests
 *	The site's look ("Wood"): slabs with an inlaid line & corner keys, keys (buttons) with an edge, wells (fields), one corner,
 *	the diamond marker, no capitals or tracking by CSS, on every stylesheet. Four parts, one per group of stylesheets, each in its
 *	own block so its helpers stay its own. The checks read the source; the pages only load in the browser
 *
 */

/* ---------------------------------------------------------------- */
// the base every regular page loads & Home (home.css, homeLayout.css, openGames.css)
/* ---------------------------------------------------------------- */
{
	/*
	 *  (this part was its own file during the build)
	 *	home.css, the base every regular page loads, draws the Wood language: the slab with its stringing line & corner keys, the three
	 *	materials' quiet text & rules, the keys (buttons), slab headings in the title face & Ortica body text. No uppercase, no wide letter-spacing
	 *	& one corner in home.css, homeLayout.css & openGames.css. Each material's quiet text reads at 4.5:1 in every theme
	 *
	 */

	const { test } = require("node:test");
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const CSS = path.join(__dirname, "../../src/css");
	const read = (file) => fs.readFileSync(path.join(CSS, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""); // COMMENTS OUT
	const home = read("home.css");

	/** Every rule as { selector, body, media } ; media is the @ header around it, "" at the top level */
	function rules(plain) {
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
					out.push({ selector: head.replace(/\s+/g, " "), body: plain.slice(i + 1, close), media: stack.join(" ") });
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

	const all = rules(home);
	const bodyOf = (selector, media = "") => all.filter((r) => r.selector == selector && r.media == media).map((r) => r.body).join("\n");

	/** The last value a body gives a property, so a later override counts */
	const last = (body, name) => [...body.matchAll(new RegExp(`${name}:\\s*([^;]+)`, "g"))].map((m) => m[1].trim()).pop();
	const MATERIAL = ".box:is(.boxBaize, .boxWalnut, .boxMaple)";

	test("a slab with a material has a stringing line 7px in and a 5px key at each corner, neither catching a press", () => {
		const line = bodyOf(`${MATERIAL}::before`);
		for (const re of [/content:\s*""/, /inset:\s*7px/, /border:\s*1px solid var\(--inlay\)/]) { assert.match(line, re); }
		assert.equal(last(line, "pointer-events"), "none");
		const keys = bodyOf(`${MATERIAL}::after`);
		for (const re of [/content:\s*""/, /inset:\s*5px/]) { assert.match(keys, re); }
		assert.equal(last(keys, "pointer-events"), "none");
		assert.equal((keys.match(/linear-gradient\(var\(--key\), var\(--key\)\)/g) || []).length, 4);
		assert.equal((keys.match(/5px 5px/g) || []).length, 4);
	});

	test("a box with no material (the login forms) draws no line and no keys", () => {
		for (const pseudo of ["::before", "::after"]) {
			const bare = all.filter((r) => r.selector.split(",").map((s) => s.trim()).includes(`.box${pseudo}`));
			assert.ok(bare.every((r) => !/content:/.test(r.body)), `.box${pseudo} has content`);
		}
		assert.doesNotMatch(bodyOf(".box"), /--inlay|--key/);
	});

	test("each material sets its line, key, quiet text and row rule", () => {
		for (const material of [".boxBaize", ".boxWalnut", ".boxMaple"]) {
			const body = bodyOf(material);
			for (const name of ["--inlay", "--key", "--ink2", "--rule"]) { assert.match(body, new RegExp(`${name}:`), `${material} ${name}`); }
		}
	});

	test("a slab is padded 28px with the one corner, and an open dropdown still lifts its box", () => {
		const box = bodyOf(".box");
		assert.match(box, /padding:\s*28px/);
		assert.match(box, /border-radius:\s*var\(--r\)/);
		assert.ok(all.some((r) => r.selector == ".box:has(.dropdownList:not([hidden]))"));
	});

	test("a key is 50px tall with the one corner, sentence case, and only moves when motion is allowed", () => {
		const btn = bodyOf(".btn");
		assert.match(btn, /min-height:\s*50px/);
		assert.match(btn, /border-radius:\s*var\(--r\)/);
		assert.doesNotMatch(btn, /text-transform/);
		assert.match(bodyOf(".btn:disabled"), /transform:\s*none/);
		const moves = all.filter((r) => /:active/.test(r.selector) && /(^|[^-])transform:\s*(?!none)/.test(r.body));
		assert.ok(moves.length > 0);
		assert.ok(moves.every((r) => r.media == "@media (prefers-reduced-motion: no-preference)"), moves.map((r) => r.media).join(", "));
	});

	test("body text is the label face at 15px, the quiet line is sentence case and a slab heading is the title face at 27px", () => {
		const body = bodyOf("body");
		assert.match(body, /font-family:\s*var\(--font-label\)/);
		assert.match(body, /font-size:\s*15px/);
		const spec = bodyOf(".spec");
		assert.doesNotMatch(spec, /text-transform|letter-spacing/);
		const head = bodyOf(".boxHead .label");
		assert.match(head, /font-family:\s*var\(--font-title\)/);
		assert.match(head, /font-size:\s*27px/);
		assert.match(bodyOf(".boxHead"), /flex-wrap:\s*wrap/); // A LONG ASIDE DROPS UNDER THE HEADING ON A PHONE
	});

	test("only a status note (.spec.note) is a bold diamond row; a plain .note description stays plain text", () => {
		assert.doesNotMatch(bodyOf(".note"), /display|font-weight/);
		assert.ok(!all.some((r) => /(^|[\s,])\.note[:\w.]*::before/.test(r.selector)), "a bare .note gets no diamond");
		assert.match(bodyOf(".spec.note"), /display:\s*flex/);
		assert.match(bodyOf(".spec.note:not(:empty)::before"), /content:\s*""/);
	});

	test("Home's sheets: no uppercase, no wide letter-spacing, and only the one corner, the picture corner, circles or none", () => {
		for (const file of ["home.css", "homeLayout.css", "openGames.css"]) {
			const css = read(file);
			assert.doesNotMatch(css, /text-transform:\s*uppercase/, file);
			for (const [, value] of css.matchAll(/letter-spacing:\s*([^;}]+)/g)) { assert.ok(!(parseFloat(value) > 0), `${file}: letter-spacing ${value}`); }
			for (const [, value] of css.matchAll(/border-radius:\s*([^;}]+)/g)) { assert.ok(["var(--r)", "var(--r-pic)", "50%", "0"].includes(value.trim()), `${file}: border-radius ${value}`); }
		}
	});

	/* CONTRAST: siteTheme.test.js'S HELPERS */
	function variables(body) {
		const vars = {};
		for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) { vars[m[1]] = m[2].trim(); }
		return vars;
	}

	function block(css, selector) {
		const at = css.indexOf(selector);
		assert.ok(at >= 0, `${selector} is missing`);
		const open = css.indexOf("{", at);
		return css.slice(open + 1, css.indexOf("}", open));
	}

	function rgb(color) {
		const hex = color.match(/^#([0-9a-f]{6})$/i);
		if (hex) { return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)); }
		const fn = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
		assert.ok(fn, `can't read the colour ${color}`);
		return fn.slice(1, 4).map(Number);
	}

	function contrast(a, b) {
		const lum = (c) => {
			const [r, g, bl] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
			return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
		};
		const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
		return (hi + 0.05) / (lo + 0.05);
	}

	/** color-mix(in srgb, a p%, b) of two opaque colours, as rgb() */
	const mix = (a, p, b) => `rgb(${rgb(a).map((v, i) => Math.round(v * p / 100 + rgb(b)[i] * (1 - p / 100))).join(", ")})`;

	test("each material's quiet text reads at 4.5:1 on its fill in every theme", () => {
		assert.match(bodyOf(".boxWalnut"), /--ink2:\s*var\(--muted\)/);
		assert.match(bodyOf(".boxBaize"), /--ink2:\s*color-mix\(in srgb, var\(--maple\) 78%, var\(--baize-2\)\)/);
		assert.match(bodyOf(".boxMaple"), /--ink2:\s*color-mix\(in srgb, var\(--walnut\) 72%, var\(--maple\)\)/);
		const themes = read("themes.css");
		const palettes = { classic: variables(block(read("nav.css"), ":root")) };
		for (const id of ["olympus", "armory", "club"]) { palettes[id] = variables(block(themes, `html[data-theme="${id}"]`)); }
		for (const [id, v] of Object.entries(palettes)) {
			assert.ok(contrast(v["--muted"], v["--walnut"]) >= 4.5, `${id}: walnut`);
			assert.ok(contrast(mix(v["--maple"], 78, v["--baize-2"]), v["--baize-2"]) >= 4.5, `${id}: baize`);
			assert.ok(contrast(mix(v["--walnut"], 72, v["--maple"]), v["--maple"]) >= 4.5, `${id}: maple`);
		}
	});
}

/* ---------------------------------------------------------------- */
// the site bar & the other regular pages (nav.css, settings, profile, login, friends, gauntlet)
/* ---------------------------------------------------------------- */
{
	/*
	 *  (this part was its own file during the build)
	 *	The Wood look on the regular pages: no capitals or tracking, corners on the 3px scale, sentence-case site links, & no "No. 0x" numbers
	 *
	 */

	const { test } = require("node:test");
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const src = (file) => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");
	const SHEETS = ["settings.css", "profile.css", "login.css", "friends.css", "gauntlet.css"];
	const PAGES = ["experimental/experimental", "join/join", "leaderboard/leaderboard", "unsubscribe/unsubscribe", "live/live", "legal/terms", "legal/licenses", "legal/privacy", "reports/reports"];
	const CORNER = /^(var\(--r\)|var\(--r-pic\)|50%|0)$/;

	/** The body of the first block that opens with `opener`, braces balanced */
	function block(source, opener) {
		const start = source.indexOf(opener);
		assert.ok(start >= 0, `${opener} is in the sheet`);
		let depth = 0;
		for (let i = source.indexOf("{", start); i < source.length; i++) {
			if (source[i] == "{") { depth++; }
			if (source[i] == "}" && --depth == 0) { return source.slice(source.indexOf("{", start) + 1, i); }
		}
		assert.fail(`${opener} is never closed`);
	}

	for (const sheet of SHEETS) {
		test(`${sheet}: no capitals, no positive tracking, corners only 3px, 2px, round or square`, () => {
			const css = src(`css/${sheet}`).replace(/\/\*[\s\S]*?\*\//g, "");
			assert.doesNotMatch(css, /text-transform:\s*uppercase/);
			const tracking = [...css.matchAll(/letter-spacing:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^(0|-[\d.]+(em|px)?|normal)$/.test(v));
			assert.deepEqual(tracking, []);
			for (const m of css.matchAll(/border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius:\s*([^;}]+)/g)) {
				m[1].trim().split(/\s+/).forEach((v) => assert.match(v, CORNER, m[0]));
			}
		});
	}

	test("the site links are 14.5px, weight 600, in sentence case", () => {
		const links = block(src("css/nav.css"), ".siteLinks a,\n.siteAccount a {");
		assert.match(links, /font-size:\s*14\.5px/);
		assert.match(links, /font-weight:\s*600/);
		assert.doesNotMatch(links, /text-transform/);
	});

	test("the sidebar menu items are sentence case, 14.5px, on the 3px corner", () => {
		const items = block(src("css/nav.css"), "\nbody:has(.siteBar) #menuContainer .menuButton {");
		assert.match(items, /text-transform:\s*none/);
		assert.doesNotMatch(items, /letter-spacing/);
		assert.match(items, /border-radius:\s*var\(--r\)/);
		assert.match(items, /font-size:\s*14\.5px/);
	});

	test("the site bar's menu and back buttons are on the 3px corner", () => {
		assert.match(block(src("css/nav.css"), ".siteBar #optBtn,\n.siteBar #siteBack {"), /border-radius:\s*var\(--r\)/);
	});

	test("the sidebar's shortcuts hint is a sentence: the label face at 13px, not --font-mono", () => {
		const keys = block(src("css/nav.css"), "body:has(.siteBar) #menuContainer .siteKeys {");
		assert.match(keys, /font-family:\s*var\(--font-label\)/);
		assert.match(keys, /font-size:\s*13px/);
	});

	test("the regular pages carry no numbered box labels", () => {
		for (const page of PAGES) {
			const html = src(`js/pages/${page}.html`);
			assert.ok(!html.includes("No. 0"), page);
			assert.ok(!html.includes("N.º 0"), `${page} (Spanish)`);
		}
	});
}

/* ---------------------------------------------------------------- */
// the game's side panel (panel.css, boardLeft.css, peekSheet.css)
/* ---------------------------------------------------------------- */
{
	/*
	 *  (this part was its own file during the build)
	 *	The side panel in Wood (panel.css, boardLeft.css, peekSheet.css): a walnut slab with a gold stringing line drawn on the box
	 *	(an outline & four corner keys as backgrounds: the panel scrolls & slides), sentence case, the corner scale, mono only for numbers
	 *
	 */

	const { test } = require("node:test");
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/css", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const SHEETS = { "panel.css": read("panel.css"), "boardLeft.css": read("boardLeft.css"), "peekSheet.css": read("peekSheet.css") };

	/** Every plain rule as { selector, body, media } */
	function rules(css) {
		const out = [];
		const walk = (text, media) => {
			let i = 0;
			while (i < text.length) {
				const open = text.indexOf("{", i);
				if (open == -1) { break; }
				const head = text.slice(i, open).trim();
				let depth = 1;
				let j = open + 1;
				while (depth && j < text.length) { depth += text[j] == "{" ? 1 : text[j] == "}" ? -1 : 0; j++; }
				const inner = text.slice(open + 1, j - 1);
				if (head.startsWith("@media")) { walk(inner, head); } else if (!head.startsWith("@")) { out.push({ selector: head, body: inner, media }); }
				i = j;
			}
		};
		walk(css, "");
		return out;
	}

	/** The declarations of the top-level rules whose selector list holds exactly this selector */
	function body(file, selector) {
		const found = rules(SHEETS[file] ?? read(file)).filter((r) => r.media == "" && r.selector.split(/,\s*(?![^()]*\))/).map((s) => s.trim()).includes(selector));
		assert.ok(found.length > 0, `${selector} has a rule in ${file}`);
		return found.map((r) => r.body).join("\n");
	}

	const squash = (s) => s.replace(/\s+/g, " ");
	const GOLD = "linear-gradient(var(--gold), var(--gold))";
	const HEX = /#[0-9a-fA-F]{3,8}\b(?![\w-])(?=[^{]*[;}])/; // A HEX VALUE, NOT AN ID SELECTOR: A DECLARATION'S ; OR ITS RULE'S } COMES BEFORE ANY {

	test("the hex guard catches a last declaration with no semicolon, not an id selector", () => {
		assert.match("a { color: #fff }", HEX);
		assert.match("a { color: #fff; }", HEX);
		assert.doesNotMatch("#add { color: red; }", HEX);
	});

	for (const [file, css] of Object.entries(SHEETS)) {
		test(`${file}: sentence case, no positive letter-spacing, no hex`, () => {
			assert.doesNotMatch(css, /text-transform:\s*uppercase/);
			for (const m of css.matchAll(/letter-spacing:\s*([^;]+)/g)) { assert.ok(!(parseFloat(m[1]) > 0), `letter-spacing: ${m[1]}`); }
			assert.doesNotMatch(css, HEX);
		});

		test(`${file}: corners only from the scale`, () => {
			for (const m of css.matchAll(/border-radius:\s*([^;]+)/g)) {
				for (const part of m[1].trim().split(/\s+/)) { assert.match(part, /^(var\(--r\)|var\(--r-pic\)|50%|0)$/, `border-radius: ${m[1]}`); }
			}
		});
	}

	test("the panel is a flat walnut slab with the scale's corner and no border of its own", () => {
		const panel = body("panel.css", "#moveList");
		assert.match(panel, /border:\s*0/);
		assert.match(panel, /border-radius:\s*var\(--r\)/);
		assert.match(panel, /background-color:\s*var\(--walnut\)/);
		assert.match(body("panel.css", "#moveList.sheet"), /border-radius:\s*var\(--r\) var\(--r\) 0 0/);
	});

	test("the panel's stringing line is an outline 7px in, so it stays put while the panel scrolls", () => {
		const panel = body("panel.css", "#moveList");
		assert.match(panel, /outline:\s*1px solid color-mix\(in srgb, var\(--gold\) 42%, transparent\)/);
		assert.match(panel, /outline-offset:\s*-7px/);
	});

	test("the four corner keys are 5px gold backgrounds on the panel box, one at each corner of the line", () => {
		const panel = squash(body("panel.css", "#moveList"));
		const images = panel.match(/background-image:\s*([^;]+)/)[1];
		assert.equal(images.split(GOLD).length - 1, 4, "four gold squares");
		assert.match(panel, /background-size:\s*5px 5px/);
		assert.match(panel, /background-repeat:\s*no-repeat/);
		assert.match(panel, /background-position:\s*left 4px top 4px, right 4px top 4px, left 4px bottom 4px, right 4px bottom 4px/);
		assert.match(panel, /background-origin:\s*border-box/, "measured from the border box, as the outline: a classic scrollbar doesn't pull the right keys in");
	});

	test("the scrollbar is a 5px gold bar with 1px corners, the width of the corner keys", () => {
		assert.match(body("nav.css", "::-webkit-scrollbar"), /width:\s*5px/);
		const thumb = body("nav.css", "::-webkit-scrollbar-thumb");
		assert.match(thumb, /border-radius:\s*1px/);
		assert.match(thumb, /background-color:\s*var\(--gold\)/);
	});

	test("on a slab that scrolls, the thumb rides the stringing line 4-9px in and stops short of the keys", () => {
		for (const slab of ["#moveList:not(.sheet)", ".dropdownList"]) {
			assert.match(body("nav.css", `${slab}::-webkit-scrollbar`), /width:\s*9px/, `${slab}: 5px of thumb plus 4px clear of the edge`);
			assert.match(body("nav.css", `${slab}::-webkit-scrollbar-thumb`), /border-right:\s*4px solid transparent/, `${slab}: the thumb 4-9px in, as the keys`);
			assert.match(body("nav.css", `${slab}::-webkit-scrollbar-track`), /margin-block:\s*11px/, `${slab}: clear of the keys, which end 9px in`);
		}
	});

	test("the panel's content ends 10px clear of the bottom line and keys, in one column or two", () => {
		const end = squash(body("panel.css", "#moveList:not(.sheet)::after"));
		assert.match(end, /content:\s*""/);
		assert.match(end, /flex:\s*none/);
		assert.match(end, /height:\s*10px/);
		assert.match(end, /order:\s*9/, "after every part, whatever order the panel gives them (boardLeft.css up to 2)");
		assert.match(end, /grid-column:\s*1 \/ -1/);
		assert.match(end, /grid-row:\s*-1/, "two columns: a row of its own after the grid's last one");
	});

	test("the phone's peek row, sticky over the sheet's top, leaves its sides clear for the panel's own line & keys and draws the top line between", () => {
		const row = squash(body("peekSheet.css", "#panelPeek"));
		assert.doesNotMatch(row, /background-color/, "no fill under the side strips: the panel's line & keys show there, at the window's edge or beside a scrollbar");
		assert.match(row, /--inlay:\s*color-mix\(in srgb, var\(--gold\) 42%, transparent\)/);
		assert.match(row, /background-image:\s*linear-gradient\(var\(--inlay\), var\(--inlay\)\), linear-gradient\(var\(--walnut\), var\(--walnut\)\);/);
		assert.match(row, /background-position:\s*left 10px top 6px, left 10px top 0;/, "the top line on the outline's 6-7px, the fill clear of the keys' 4-9px");
		assert.match(row, /background-size:\s*calc\(100% - 20px\) 1px, calc\(100% - 20px\) 100%;/);
		assert.match(row, /background-repeat:\s*no-repeat/);
	});

	test("the peek sheet keeps its float, on the scale's corner and without a border", () => {
		const peek = body("peekSheet.css", "#moveList.peek");
		assert.match(peek, /border-radius:\s*var\(--r\) var\(--r\) 0 0/);
		assert.match(peek, /border:\s*0/);
		assert.match(peek, /box-shadow:\s*0 -12px 30px rgba\(0, 0, 0, 0\.45\)/);
		assert.match(peek, /height:\s*var\(--panel-peek\)/);
	});

	test("moves keep the number face (--font-mono) and the current move is bold with the gold underline", () => {
		assert.match(body("panel.css", "#moveListRows span"), /font-family:\s*var\(--font-mono\)/);
		const now = body("panel.css", "#moveListRows .current");
		assert.match(now, /box-shadow:\s*inset 0 -2px 0 var\(--gold\)/);
		assert.match(now, /font-weight:\s*600/);
		assert.doesNotMatch(now, /background-color/);
	});

	test("a game page's tabs are the label face at 15px, weight 600, the open one underlined in gold", () => {
		const GAME = "#moveList:not(:has(#panelTitle:not([hidden])))";
		const tab = body("panel.css", `${GAME} #moveListToggle`);
		assert.match(tab, /font-family:\s*var\(--font-label\)/);
		assert.match(tab, /font-weight:\s*600/);
		assert.match(tab, /font-size:\s*15px/);
		assert.match(body("panel.css", `${GAME} #moveListTablist:has(#chatTab:not([hidden])) [aria-selected="true"]`), /box-shadow:\s*inset 0 -2px 0 var\(--gold\)/);
	});

	test("words are the label face, not --font-mono: the opening's name, the bot's note, the explorer's lines, the puzzle's info", () => {
		for (const id of ["#panelOpening", "#analysisBotNote", "#explorerOpening", "#explorerStatus", "#puzzleInfo", "#analysisLoadMessage"]) {
			assert.match(body("panel.css", id), /font-family:\s*var\(--font-label\)/, id);
		}
		assert.match(body("boardLeft.css", "body.boardLeft #botBio"), /font-family:\s*var\(--font-label\)/);
		const message = body("panel.css", "#engineScore.message");
		assert.match(message, /font-family:\s*var\(--font-label\)/, "the engine's sentences");
		assert.match(message, /font-size:\s*13\.5px/);
		assert.match(body("peekSheet.css", "#moveList:has(#puzzlePanel:not([hidden])) #panelPeekDetail"), /font-family:\s*var\(--font-label\)/, "the puzzle's sentences in the peek row");
	});

	test("a word leads the depth, so it is the label face with tabular figures", () => {
		const depth = body("panel.css", "#engineDepth");
		assert.match(depth, /font-family:\s*var\(--font-label\)/);
		assert.match(depth, /font-variant-numeric:\s*tabular-nums/);
	});

	test("numbers keep the number face (--font-mono): the score, the engine's lines, the explorer's counts", () => {
		for (const id of ["#engineScore", ".lineScore", ".lineMoves", ".explorerGames", "#engineLimitValue"]) {
			assert.match(body("panel.css", id), /font-family:\s*var\(--font-mono\)/, id);
		}
	});

	test("a docked clock uses the number face in a well, the running one gold", () => {
		const clock = squash(body("boardLeft.css", "body.boardLeft .playerClock .clock"));
		assert.match(clock, /font-family:\s*var\(--font-mono\)/);
		assert.match(clock, /background-color:\s*rgba\(0, 0, 0, 0\.28\)/);
		assert.match(clock, /box-shadow:\s*inset 0 2px 0 rgba\(0, 0, 0, 0\.32\)/);
		assert.match(clock, /border-radius:\s*var\(--r\)/);
		assert.match(body("boardLeft.css", "body.boardLeft .playerClock .clockRunning:not(.clockLow)"), /(^|[^-])color:\s*var\(--gold\)/);
		assert.match(squash(body("boardLeft.css", "body.boardLeft.boardSheet #panelPeekClocks .clock")), /background-color:\s*rgba\(0, 0, 0, 0\.28\)/);
	});

	test("the panel's dropdowns are wells: 48px, 16px in the number face, no border", () => {
		for (const id of ["#analysisBotSelect", "#puzzleForm select"]) {
			const well = squash(body("panel.css", id));
			assert.match(well, /min-height:\s*48px/);
			assert.match(well, /font-size:\s*16px/);
			assert.match(well, /border:\s*0/);
			assert.match(well, /background-color:\s*rgba\(0, 0, 0, 0\.28\)/);
			assert.match(well, /box-shadow:\s*inset 0 2px 0 rgba\(0, 0, 0, 0\.32\), inset 0 0 0 1px var\(--line\)/);
			assert.match(well, /(^|[^-])appearance:\s*none/, `${id}: no native arrow`);
			const stroke = "transparent calc\\(50% - 1px\\), var\\(--gold\\) calc\\(50% - 1px\\) calc\\(50% \\+ 1px\\), transparent calc\\(50% \\+ 1px\\)";
			assert.match(well, new RegExp(`background-image:\\s*linear-gradient\\(45deg, ${stroke}\\), linear-gradient\\(-45deg, ${stroke}\\)`), `${id}: a gold chevron, its two 2px strokes`);
			assert.match(well, /background-size:\s*5px 5px/, `${id}: two 5px halves: home's 7px chevron turned 45deg`);
			assert.match(well, /background-position:\s*right 23px center, right 18px center/);
			assert.match(well, /background-repeat:\s*no-repeat/);
			assert.match(well, /padding:\s*0 40px 0 14px/, `${id}: room for the caret`);
		}
	});

	test("the panel's buttons are quiet keys at 15px, weight 650, the cream key keeps its edge", () => {
		const quiet = squash(body("panel.css", "#puzzlePanel button"));
		assert.match(quiet, /box-shadow:\s*inset 0 0 0 1px color-mix\(in srgb, var\(--maple\) 42%, transparent\)/);
		assert.match(quiet, /font-size:\s*15px/);
		assert.match(quiet, /font-weight:\s*650/);
		assert.match(squash(body("panel.css", "#puzzlePanel #puzzleNext")), /box-shadow:\s*inset 0 -3px 0 color-mix\(in srgb, var\(--walnut\) 30%, var\(--maple\)\), 0 2px 0 rgba\(0, 0, 0, 0\.4\)/);
		for (const id of ["#puzzleNext", "#puzzleStart", "#gauntletNew"]) { // PRESSED: THE EDGE DROPS TO 1PX & THE DROP SHADOW GOES; IT MOVES ONLY WHERE MOTION IS WANTED, NEVER WHILE DISABLED
			const pressed = `#puzzlePanel ${id}:active:not(:disabled)`;
			assert.match(squash(body("panel.css", pressed)), /box-shadow:\s*inset 0 -1px 0 color-mix\(in srgb, var\(--walnut\) 30%, var\(--maple\)\);/, pressed);
			assert.doesNotMatch(body("panel.css", pressed), /transform/, `${pressed}: no move outside the motion query`);
			const moving = rules(SHEETS["panel.css"]).filter((r) => r.media.includes("prefers-reduced-motion: no-preference") && r.selector.split(/,\s*/).includes(pressed));
			assert.match(moving.map((r) => r.body).join(""), /transform:\s*translateY\(2px\)/, `${pressed} moves 2px`);
		}
		assert.match(squash(body("boardLeft.css", "body.boardLeft #panelHint:not([hidden])")), /font-weight:\s*650/);
	});
}

/* ---------------------------------------------------------------- */
// the board pages' chrome (style.css, board3D.css, nav.css)
/* ---------------------------------------------------------------- */
{
	/*
	 *  (this part was its own file during the build)
	 *	The Wood look on the board pages' chrome (style.css, board3D.css & nav.css): no capitals or tracking, corners on the 3px scale,
	 *	the board menu's items as keys, its group names in the title face over a gold rule, its tabs in sentence case
	 *
	 */

	const { test } = require("node:test");
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/css", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const CORNER = /^(var\(--r\)|var\(--r-pic\)|50%|0)$/;
	const BOARD = "body:not(:has(.siteBar)) #menuContainer";

	/** The body of the first block that opens with `opener`, braces balanced */
	function block(source, opener) {
		const start = source.indexOf(opener);
		assert.ok(start >= 0, `${opener} is in the sheet`);
		let depth = 0;
		for (let i = source.indexOf("{", start); i < source.length; i++) {
			if (source[i] == "{") { depth++; }
			if (source[i] == "}" && --depth == 0) { return source.slice(source.indexOf("{", start) + 1, i); }
		}
		assert.fail(`${opener} is never closed`);
	}

	/** The bodies of every `@media (prefers-reduced-motion: no-preference)` block, however it is spaced */
	function motionBlocks(source) {
		return [...source.matchAll(/@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/g)].map((m) => block(source.slice(m.index), m[0]));
	}

	for (const sheet of ["style.css", "board3D.css", "nav.css"]) {
		test(`${sheet}: no capitals, no positive tracking, corners only 3px, 2px, round or square`, () => {
			const css = src(sheet);
			assert.doesNotMatch(css, /text-transform:\s*uppercase/);
			const tracking = [...css.matchAll(/letter-spacing:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^(0|-[\d.]+(em|px)?|normal)$/.test(v));
			assert.deepEqual(tracking, []);
			for (const m of css.matchAll(/border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius:\s*([^;}]+)/g)) {
				const rule = css.slice(css.lastIndexOf("}", m.index) + 1, css.lastIndexOf("{", m.index)).trim();
				const corner = rule === "::-webkit-scrollbar-thumb" ? /^1px$/ : CORNER; // THE ONE EXCEPTION: THE 5PX SCROLLBAR THUMB, ALMOST SQUARE
				m[1].trim().split(/\s+/).forEach((v) => assert.match(v, corner, m[0]));
			}
		});
	}

	test("board menu items are keys: walnut-2 with a 3px dark edge and a line ring, 15px, weight 600", () => {
		const item = block(src("nav.css"), `\n${BOARD} .menuButton {`);
		assert.match(item, /box-shadow:\s*inset 0 -3px 0 rgba\(0, 0, 0, 0\.45\), inset 0 0 0 1px var\(--line\)/);
		assert.match(item, /font-size:\s*15px/);
		assert.match(item, /font-weight:\s*600/);
		assert.match(block(src("nav.css"), "#menuContainer .menuButton {"), /background-color:\s*var\(--walnut-2\)/);
	});

	test("a pressed board menu item sinks 2px only when motion is allowed, its edge drops to 1px either way", () => {
		const nav = src("nav.css");
		assert.match(block(nav, `${BOARD} .menuButton:active:not([aria-disabled="true"]) {`), /inset 0 -1px 0 rgba\(0, 0, 0, 0\.45\)/);
		const moving = motionBlocks(nav).filter((body) => /\.menuButton:active/.test(body));
		assert.equal(moving.length, 1, "one motion-allowed block presses the menu items");
		assert.match(moving[0], /transform:\s*translateY\(2px\)/);
		const still = nav.replace(moving[0], "");
		assert.doesNotMatch(still, /menuButton:active[^{]*\{[^}]*translate/);
	});

	test("a menu group's name is the title face at 24px over a 1px gold rule", () => {
		const name = block(src("nav.css"), `${BOARD} #menuButtonList li.menuGroupName {`);
		assert.match(name, /font-family:\s*var\(--font-title\)/);
		assert.match(name, /font-size:\s*24px/);
		assert.match(name, /border-bottom:\s*1px solid color-mix\(in srgb, var\(--gold\) 55%, transparent\)/);
	});

	test("the menu's selected tab is the label face, weight 600, over the gold line", () => {
		const nav = src("nav.css");
		assert.match(block(nav, `${BOARD} #menuTabs [role="tab"] {`), /font-family:\s*var\(--font-label\)/);
		const on = block(nav, `${BOARD} #menuTabs [role="tab"][aria-selected="true"] {`);
		assert.match(on, /font-weight:\s*600/);
		assert.match(on, /box-shadow:\s*inset 0 -2px 0 var\(--gold\)/);
	});

	test("the board bar's menu and back buttons are on the 3px corner", () => {
		const nav = src("nav.css");
		assert.match(block(nav, "body:has(.boardBar):not(:has(#board3D), .wants3D) .boardBar #optBtn {"), /border-radius:\s*var\(--r\)/);
		assert.match(block(nav, "\n#siteBack {"), /border-radius:\s*var\(--r\)/);
	});

	test("every element on the board pages reads the label face", () => {
		assert.match(block(src("style.css"), "* {"), /font-family:\s*var\(--font-label\)/);
	});

	test("the clocks use the number face (--font-mono)", () => {
		assert.match(block(src("style.css"), "\n.clock {"), /font-family:\s*var\(--font-mono\)/);
	});

	test("the floating clock and its name share one line height, so their text lines up in 2D and 3D", () => {
		const css = src("style.css");
		assert.match(block(css, "\n.clock {"), /line-height:\s*1\.2\b/);
		assert.match(block(css, "\n.clockName {"), /line-height:\s*1\.2\b/);
	});

	test("the review table's heads and the note's words are the label face; its numbers, the move and the score keep the number face (--font-mono)", () => {
		const css = src("style.css");
		assert.match(block(css, "#reviewPanel th {"), /font-family:\s*var\(--font-label\)/);
		assert.match(block(css, "#reviewPanel td {"), /font-family:\s*var\(--font-mono\)/);
		assert.doesNotMatch(css, /#reviewPanel td, #reviewPanel th \{[^}]*font-family:\s*var\(--font-mono\)/);
		assert.match(block(css, "#reviewNote span:nth-child(2), #reviewNote span:nth-child(3) {"), /font-family:\s*var\(--font-label\)/);
		assert.match(block(css, "#reviewNote span {"), /font-family:\s*var\(--font-mono\)/);
	});

	test("the board menu's unread chat count uses the number face (--font-mono)", () => {
		const count = block(src("style.css"), "}\n\n#optChatUnread {"); // ITS OWN RULE, NOT THE ONE IT SHARES WITH #chatUnread
		assert.match(count, /font-family:\s*var\(--font-mono\)/);
		assert.match(count, /font-variant-numeric:\s*tabular-nums/);
	});
}

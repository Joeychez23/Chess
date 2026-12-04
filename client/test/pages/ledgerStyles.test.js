/*
 *  ledgerStyles.test.js  --  chess frontend tests
 *	The signed-in Home's stylesheet (css/ledger.css): theme colours only, no tiny text, the phone layout drops the preview,
 *	long titles ellipsise & motion respects the player's setting
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../src/css/ledger.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// The body of the block whose "{" is at `open`, braces balanced
function blockAt(open) {
	let depth = 0;
	for (let i = open; i < css.length; i++) {
		if (css[i] == "{") depth++;
		else if (css[i] == "}" && --depth == 0) return css.slice(open + 1, i);
	}
	throw new Error("unbalanced braces");
}

// Every rule body whose selector list matches `re`
function rulesFor(re, source = css) {
	const out = [];
	for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (re.test(m[1])) out.push(m[2]);
	return out;
}

test("ledger.css uses no hex colours, only the theme variables", () => {
	for (const body of rulesFor(/./)) assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b/i);
});

test("ledger.css sets no px size under 11px on text", () => {
	for (const m of css.matchAll(/font(?:-size)?\s*:[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 11, m[0]);
});

test("ledger.css sizes text in em inside the page, scaled once by a clamp() on the page", () => {
	const page = rulesFor(/^\s*\.ledgerPage\s*$/).join("");
	assert.match(page, /font-size\s*:\s*clamp\(/);
	assert.doesNotMatch(css, /\bzoom\s*:/);
});

test("below 900px the preview is display: none", () => {
	const at = css.search(/@media[^{]*max-width\s*:\s*899px[^{]*\{/);
	assert.ok(at >= 0, "a max-width: 899px block");
	const body = blockAt(css.indexOf("{", at));
	assert.ok(rulesFor(/\.preview\b/, body).some((r) => /display\s*:\s*none/.test(r)));
});

test("from 900px the ledger has the three approved columns", () =>
	assert.match(css, /grid-template-columns\s*:\s*minmax\(380px,\s*1\.2fr\)\s+minmax\(330px,\s*1fr\)\s+minmax\(290px,\s*\.85fr\)/));

test("a line's title and meta ellipsise so the main button stays on the line", () => {
	for (const cls of ["lnTitle", "lnMeta"]) {
		const r = rulesFor(new RegExp(`\\.${cls}\\b`)).join("");
		assert.match(r, /text-overflow\s*:\s*ellipsis/, cls);
		assert.match(r, /white-space\s*:\s*nowrap/, cls);
		assert.match(r, /overflow\s*:\s*hidden/, cls);
	}
	assert.match(rulesFor(/\.lnHead\b/).join(""), /min-width\s*:\s*0/);
});

test("[hidden] always wins inside the ledger page", () =>
	assert.ok(rulesFor(/\.ledgerPage\s+\[hidden\]/).some((r) => /display\s*:\s*none\s*!important/.test(r))));

test("any transition has a prefers-reduced-motion block", () => {
	if (/transition\s*:/.test(css)) assert.match(css, /@media[^{]*prefers-reduced-motion/);
});

// The max-width: 899px block's body
function phoneBlock() {
	const at = css.search(/@media[^{]*max-width\s*:\s*899px[^{]*\{/);
	return blockAt(css.indexOf("{", at));
}

// Every em font size in a rule: [selector, em]
function emSizes() {
	const out = [];
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		for (const f of m[2].matchAll(/font(?:-size)?\s*:[^;]*?(\d*\.?\d+)em\b/g)) out.push([m[1].trim(), Number(f[1])]);
	}
	return out;
}

test("ledger.css sets no em size that lands under 11px at the 14px page size, nested ones included", () => {
	const sizes = emSizes();
	for (const [sel, em] of sizes) assert.ok(em * 14 >= 11 - 0.05, `${sel}: ${em}em`);
	// A rule inside another rule's element (".fig .spec" inside ".fig") multiplies
	for (const [outer, a] of sizes) {
		const last = outer.split(",").map((s) => s.trim().split(/\s+/).pop());
		for (const [inner, b] of sizes) {
			for (const cls of last) {
				if (inner.split(",").some((s) => s.trim().split(/\s+/).slice(0, -1).includes(cls))) assert.ok(a * b * 14 >= 11 - 0.05, `${cls} ${a}em > ${inner} ${b}em`);
			}
		}
	}
});

test("ledger.css colours come only from the theme variables: no rgb(), hsl() or other colour literals", () => {
	assert.doesNotMatch(css, /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
	const allowed = /^(?:var\([^)]*\)|color-mix\(in srgb,\s*var\([^)]*\)\s*\d+%,\s*(?:transparent|var\([^)]*\))\)|transparent|inherit|currentColor|none)$/;
	for (const m of css.matchAll(/(?:^|[;{\s])((?:background-|outline-|border(?:-\w+)?-|caret-)?color)\s*:\s*([^;}]+)/g)) {
		assert.match(m[2].replace(/\s*!important/, "").trim(), allowed, `${m[1]}: ${m[2]}`);
	}
});

test("below 900px every button, field and panel link is a 44px touch target", () => {
	const rule = [...phoneBlock().matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => /min-height\s*:\s*44px/.test(m[2]));
	assert.ok(rule, "a 44px rule");
	const sels = rule[1].split(",").map((s) => s.trim());
	for (const want of [".ledgerPage .btn", ".ledgerPage .lnHead", ".ledgerPage .lnSet input", ".ledgerPage .lnSet select", ".ledgerPage .lnSet .dropdownBtn", ".ledgerPage .panel input", "#friendsAll", "#resultsAll", ".ledgerPage .resTitle", "#topThreeList a", "#topThree > a"])
		assert.ok(sels.includes(want), want);
});

test("the preview board keeps the canvas's 880 x 720 shape", () => {
	const r = rulesFor(/#pvCanvas\b/).join("");
	assert.match(r, /aspect-ratio\s*:\s*880\s*\/\s*720/);
	assert.doesNotMatch(r, /aspect-ratio\s*:\s*1\s*;/);
});

test("the expanded results list reads on the baize: maple links, muted info, theme rules", () => {
	assert.ok(rulesFor(/\.ledgerPage \.panel \.gameRows a\s*$/m).some((r) => /color\s*:\s*var\(--maple\)/.test(r)));
	assert.ok(rulesFor(/\.ledgerPage \.gameRows \.gameInfo/).some((r) => /color\s*:\s*var\(--muted\)/.test(r)));
	assert.ok(rulesFor(/\.ledgerPage \.gameRows li/).some((r) => /border-top\s*:[^;]*var\(--line\)/.test(r)));
	assert.ok(rulesFor(/\.gameRows \.reviewLink:focus-visible/).some((r) => /outline-color\s*:\s*var\(--gold\)/.test(r)));
});

test("on an open line and a hovered figure, quiet text turns maple", () => {
	assert.ok(rulesFor(/\.ln\.on \.spec:not\(/).some((r) => /color\s*:\s*var\(--maple\)/.test(r)));
	assert.ok(rulesFor(/\.fig:hover \.spec/).some((r) => /color\s*:\s*var\(--maple\)/.test(r)));
});

test("panel links and the All buttons have the ledger's look, a bare .btn has a border", () => {
	assert.ok(rulesFor(/\.ledgerPage \.panel a:not\(\.btn\)/).some((r) => /color\s*:\s*inherit/.test(r)));
	const all = rulesFor(/#friendsAll[\s\S]*#resultsAll/).join("");
	assert.match(all, /border\s*:\s*1px solid/);
	assert.match(all, /text-transform\s*:\s*uppercase/);
	assert.ok(rulesFor(/\.ledgerPage \.btn:not\(\.btnCream/).some((r) => /border-color\s*:\s*var\(--line\)/.test(r) && /color\s*:\s*var\(--maple\)/.test(r)));
});

test("friend rows are plain lines, not the old rounded boxes", () => {
	const r = rulesFor(/\.ledgerPage \.panel \.inviteList li/).join("");
	for (const p of [/border\s*:\s*0/, /border-radius\s*:\s*0/, /background\s*:\s*none/, /padding\s*:\s*0\.5em 0/]) assert.match(r, p);
	assert.ok(rulesFor(/\.ledgerPage \.panel \.inviteList\s*$/m).some((b) => /gap\s*:\s*0/.test(b)));
});

test("a line's note and running search span the line, an empty note takes no room, .srOnly is carried", () => {
	assert.ok(rulesFor(/\.ln > \.note[\s\S]*\.ln > #onlineSearching|\.ln > #onlineSearching[\s\S]*\.ln > \.note/).some((r) => /grid-column\s*:\s*1\s*\/\s*-1/.test(r)));
	assert.ok(rulesFor(/\.ledgerPage \.note:empty/).some((r) => /min-height\s*:\s*0/.test(r)));
	assert.ok(rulesFor(/\.ledgerPage \.srOnly/).some((r) => /clip-path\s*:\s*inset\(50%\)/.test(r) && /position\s*:\s*absolute/.test(r)));
});

test("a result row: fixed-size mark, the title flexes and ellipsises", () => {
	assert.ok(rulesFor(/\.ledgerPage \.res\s*$/m).some((r) => /flex\s*:\s*none/.test(r) && /width\s*:/.test(r) && /height\s*:/.test(r)));
	const title = rulesFor(/\.ledgerPage \.resTitle\b/).join("");
	for (const p of [/flex\s*:\s*1/, /min-width\s*:\s*0/, /text-overflow\s*:\s*ellipsis/]) assert.match(title, p);
	assert.ok(rulesFor(/\.resAct/).some((r) => /flex\s*:\s*none/.test(r)));
	assert.equal(rulesFor(/\.panel li > :first-child/).length, 0, "the first-child stretch would land on the mark");
	assert.ok(rulesFor(/\.topName/).length);
});

test("empty notes take no room and the page opts out of scroll anchoring", () => {
	assert.ok(rulesFor(/\.ledgerPage \.note:empty/).some((r) => /min-height\s*:\s*0/.test(r)));
	assert.ok(rulesFor(/^\.ledgerPage\s*$/m).some((r) => /overflow-anchor\s*:\s*none/.test(r)));
});

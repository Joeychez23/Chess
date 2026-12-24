/*
 *  homeHead.test.js  --  client tests
 *	Home's head on one line: the greeting (the name upright in gold) & the lead on the left; the rating, a gold diamond &
 *	who is signed in on the right, a gold rule under them. The name goes in as text, never as HTML
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody, strictFunction } = require("../helpers/source.js");
const { stripComments } = require("../helpers/cssRules.js");
const { ratingText } = require("../../src/js/pages/utils/ratingText.js");

const read = readSrc;
let html = read("js/pages/home/home.html");
for (let previous; previous !== html; ) { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!-- (CodeQL js/incomplete-multi-character-sanitization)
	previous = html;
	html = html.replace(/<!--[\s\S]*?-->/g, "");
}
const script = read("js/pages/home/index.js");
const layout = stripComments(read("css/homeLayout.css"));
const es = JSON.parse(read("js/i18n/es/home.json"));
const body = (name) => functionBody(script, name);
const rule = (selector) => {
	const found = [...layout.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(",").map((s) => s.trim()).includes(selector));
	assert.ok(found.length > 0, selector);
	return found.map((m) => m[2]).join("\n");
};

test("the head holds the greeting and the lead, then the rating, a diamond and who is signed in", () => {
	const head = /<div class="homeHead">([\s\S]*?)\n\t\t<\/div>/.exec(html)[1];
	assert.match(head, /<div class="homeGreet">\s*<h1 class="title" id="welcome">[^<]*<\/h1>\s*<p class="lead">/);
	const facts = /<div class="homeFacts">([\s\S]*?)<\/div>/.exec(head)[1];
	assert.match(facts, /id="playerRating"[^>]*>[\s\S]*<span class="dia" aria-hidden="true"><\/span>[\s\S]*id="signedInAs"/);
	assert.ok(head.indexOf('class="homeGreet"') < head.indexOf('class="homeFacts"'));
	assert.doesNotMatch(html, /No\. 0/);
});

test("the name sits in an em as text, never as HTML", () => {
	const welcome = body("setWelcome");
	assert.match(welcome, /t\("Welcome back, \{name\}"\)/);
	assert.match(welcome, /createElement\("em"\)/);
	assert.match(welcome, /\.textContent = name/);
	assert.doesNotMatch(welcome, /innerHTML/);
	assert.match(script, /setWelcome\(name\);/);
	const em = { textContent: "" };
	const seen = [];
	strictFunction("name", "t", "welcome", "document", welcome)("<b>Ana</b>", (text) => text, { replaceChildren: (...kids) => seen.push(...kids) }, { createElement: () => em });
	assert.deepEqual(seen, ["Welcome back, ", em, ""]);
	assert.equal(em.textContent, "<b>Ana</b>");
});

test("the name is upright and gold, and the page loads no web font from Google", () => {
	assert.match(rule(".homeHead .title em"), /font-style:\s*normal;/);
	assert.match(rule(".homeHead .title em"), /color:\s*var\(--gold\);/);
	assert.doesNotMatch(html, /fonts\.googleapis/);
});

test("the rating reads Rating then the number as mono, and who is signed in reads Signed in as", () => {
	const rating = body("showRating");
	assert.match(rating, /t\("Rating"\)/);
	assert.match(rating, /className = "num"/);
	assert.match(script, /t\("Signed in as \{email\}", \{ email: sessionUser\.email \}\)/);
	assert.doesNotMatch(script, /Rating \/\/ \{rating\}|Signed in \/\/ \{email\}/);
	const num = { className: "", textContent: "" };
	const out = { title: "", hidden: true, kids: [], replaceChildren(...kids) { this.kids = kids; } };
	strictFunction("rating", "playerRating", "t", "document", "ratingText", rating)({ rating: 1520, provisional: true, rated_games: 3 }, out, (text) => text, { createElement: () => num }, ratingText);
	assert.deepEqual(out.kids, ["Rating", " ", num]); // A REAL SPACE, SO COPIED TEXT & SCREEN READERS GET "Rating 1520?"
	assert.equal(num.textContent, "1520?");
	assert.equal(num.className, "num");
	assert.equal(out.hidden, false);
	assert.match(out.title, /Provisional/);
});

test("the head and both its groups wrap, a long email breaks anywhere, and the diamond hides with the rating", () => {
	for (const selector of [".homeHead", ".homeGreet", ".homeFacts"]) { assert.match(rule(selector), /flex-wrap:\s*wrap/, selector); }
	assert.match(rule("#signedInAs"), /overflow-wrap:\s*anywhere/);
	assert.match(rule("#playerRating[hidden] + .dia"), /display:\s*none/);
	assert.match(rule(".homeHead"), /border-bottom:\s*1px solid color-mix\(in srgb, var\(--gold\) 55%, transparent\)/);
});

test("the head's two facts have their Spanish and the old lines are gone", () => {
	assert.equal(es["Rating"], "Puntuación");
	assert.equal(es["Signed in as {email}"], "Sesión iniciada como {email}");
	for (const key of ["Rating // {rating}", "Signed in // {email}"]) { assert.equal(es[key], undefined, key); }
	assert.ok(!Object.keys(es).some((key) => /^No\. 0\d$/.test(key)), "no box numbers");
});

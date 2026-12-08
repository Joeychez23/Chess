/*
 *  loginPage.test.js  --  chess frontend tests
 *	The sign in page's script & words: one page for /login & /signup flipped in place (Back leaves the page), & every word it shows reads in Spanish
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const es = require("../../src/js/i18n/es/pages.json");
const { TITLES } = require("../../src/js/pages/login/mode.js");
const { USERNAME_HINT, usernameProblem } = require("../../src/js/pages/login/username.js");

const LOGIN = path.join(__dirname, "../../src/js/pages/login");
const source = fs.readFileSync(path.join(LOGIN, "index.js"), "utf8");
const html = fs.readFileSync(path.join(LOGIN, "login.html"), "utf8");
let main = /<main[\s\S]*<\/main>/.exec(html)[0];
for (let previous; previous !== main;) { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!-- (CodeQL js/incomplete-multi-character-sanitization)
	previous = main;
	main = main.replace(/<!--[\s\S]*?-->/g, "");
}

test("the script loads the page's stylesheet after home.css", () => {
	assert.ok(source.indexOf('import "../../../css/login.css"') > source.indexOf('import "../../../css/home.css"'));
});

test("the switch replaces the URL, so Back leaves the page instead of flipping forms", () => {
	assert.match(source, /history\.replaceState\(/);
	assert.doesNotMatch(source, /pushState/);
	assert.doesNotMatch(source, /keepReturnTo/);
});

test("the page opens on the form its path names, before it is shown", () => {
	const open = source.search(/^setMode\(modeFromPath\(window\.location\.pathname\)\);/m);
	assert.ok(open > 0, "setMode(modeFromPath(location.pathname)) at startup");
	assert.ok(open < source.search(/^showPageWhenDrawn\(/m), "before showPageWhenDrawn");
});

test("the switch, forgot and back carry the typed email, and only keys move focus into the new form", () => {
	const fn = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
	assert.match(fn("handleSwitch"), /\[emailInput, signupEmail\] : \[signupEmail, emailInput\]/);
	assert.match(fn("handleSwitch"), /if \(from\.value && !to\.value\) \{ to\.value = from\.value; \}/);
	assert.match(fn("handleSwitch"), /if \(e\.detail == 0\) \{[^}]*\.focus\(\)/);
	assert.match(fn("openForgot"), /forgotEmail\.value = emailInput\.value;/);
	assert.match(fn("closeForgot"), /if \(forgotEmail\.value\) \{ emailInput\.value = forgotEmail\.value; \}/);
});

test("every word the page shows has a Spanish entry", () => {
	const texts = main.replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter((s) => s && s != "//" && s != "?");
	const labels = [...main.matchAll(/\b(?:aria-label|placeholder|title)="([^"]+)"/g)].map((m) => m[1]);
	const script = [...Object.values(TITLES), ...Object.values(TITLES).map((title) => `${title} // Chess`), USERNAME_HINT,
		usernameProblem("ab"), usernameProblem("a".repeat(21)), usernameProblem("joe smith"), "your name", "Hide", "Hide password"];
	// ONE PASS, SO AN &amp; THAT DECODES TO & IS NEVER DECODED AGAIN (CodeQL js/double-escaping)
	for (const text of [...texts, ...labels, ...script].map((s) => s.replace(/&(amp|#39|apos);/g, (_, name) => (name === "amp" ? "&" : "'")))) {
		assert.ok(text in es, `no Spanish for "${text}"`);
	}
});

test("words only the old pages used are gone from the Spanish list", () => {
	for (const text of ["Email & password", "Create an account", "Already have an account? Sign in"]) assert.ok(!(text in es), text);
	assert.ok(!Object.keys(es).some((key) => key.includes("Auth0")), "Auth0");
});

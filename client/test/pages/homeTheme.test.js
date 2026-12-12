// HOME & GUEST FOLLOW THE THEME: THE SITE THEME IS SET BEFORE THE PAGE'S TEXT & HOME LINES THE THEME UP WITH THE ACCOUNT. THE SOURCE IS READ (AS homeLanguage.test.js DOES), saveTheme RUNS ON A STUB
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");

const src = (file) => readSrc(`js/pages/${file}`);

test("Home lines up the theme with the account once the player's data is in", () => {
	const home = src("home/index.js");
	assert.match(home, /if \(firstLoad && gameData\?\.settings\) \{[^\n]*syncTheme\(gameData\.settings\.theme, \(id\) => saveTheme\(USER_URL, id\)\)/);
	const calls = [];
	runFunctions(readSrc("js/gameplay/validate/index.js"), ["saveUserSetting", "saveTheme"], { request: (url, options) => calls.push([url, options]) }).saveTheme("/api/user", "club");
	assert.equal(calls[0][0], "/api/user/settings/theme");
	assert.equal(calls[0][1].method, "PUT");
	assert.equal(calls[0][1].body, JSON.stringify({ theme: "club" }));
});

test("Home and guest take the site theme first", () => {
	for (const page of ["home", "guest"]) {
		const source = src(`${page}/index.js`);
		const at = source.indexOf("applySiteTheme();");
		assert.ok(at > 0, `${page} calls applySiteTheme()`);
		assert.ok(at < source.indexOf("startLanguage();"), `${page} before startLanguage()`);
		assert.ok(at > source.lastIndexOf('.css";'), `${page} after its CSS imports`);
	}
});

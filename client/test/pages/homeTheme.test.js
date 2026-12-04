// HOME & GUEST FOLLOW THE THEME: THE SITE THEME IS SET BEFORE THE PAGE'S TEXT, HOME LINES THE THEME UP WITH THE ACCOUNT, & BOTH
// DRAW THE CHOSEN THEME'S HOMEPAGE PICTURE OVER THE STATIC ONE. THE SOURCE IS READ (AS homeLanguage.test.js DOES), saveTheme RUNS ON A STUB
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];

test("Home lines up the theme with the account once the player's data is in", () => {
	const home = src("home/index.js");
	assert.match(home, /if \(firstLoad && gameData\?\.settings\) \{[^\n]*syncTheme\(gameData\.settings\.theme, saveTheme\)/);
	const calls = [];
	new Function("id", "request", "USER_URL", body(home, "saveTheme"))("club", (url, options) => calls.push([url, options]), "/api/user");
	assert.equal(calls[0][0], "/api/user/settings/theme");
	assert.equal(calls[0][1].method, "PUT");
	assert.equal(calls[0][1].body, JSON.stringify({ theme: "club" }));
});

test("Home and guest draw the chosen theme's homepage picture", () => {
	const guest = src("guest/index.js");
	assert.match(guest, /require\("\.\.\/utils\/boardPicture\.js"\)/, "guest imports drawStartPicture");
	assert.match(guest, /\n\s*drawStartPicture\(document\.getElementById\("heroBoard"\)\);/, "guest draws it, not awaited");
	assert.ok(guest.indexOf("preloadImages();") < guest.indexOf('drawStartPicture(document.getElementById("heroBoard"))'), "guest draws it after preloadImages");
	assert.match(src("guest/guest.html"), /<img id="heroBoard"/);
	// HOME: THE PREVIEW'S BOARD, THE START POSITION IN THE THEME UNTIL A GAME LINE IS IN FOCUS, FIRST DRAWN ONCE HOME IS IN
	assert.match(src("home/preview.js"), /require\("\.\.\/utils\/boardPicture\.js"\)/, "the preview draws with boardPicture.js");
	assert.match(src("home/preview.js"), /draw\(picture, game \|\| START_PICTURE_GAME\)/);
	assert.match(src("home/index.js"), /previewOpenLine\(\);/, "Home fills the preview on every draw");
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

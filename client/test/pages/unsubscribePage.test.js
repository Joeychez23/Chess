// THE UNSUBSCRIBE PAGE (/unsubscribe?t=<token>, ANYONE): ONE BUTTON THAT POSTS THE LINK'S TOKEN.
// THE MODULE'S SOURCE IS RUN WITHOUT ITS CSS IMPORTS, ON A STUB document, window & fetch
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "../../src/js/pages/unsubscribe");
const source = fs.readFileSync(path.join(dir, "index.js"), "utf8");
const html = fs.readFileSync(path.join(dir, "unsubscribe.html"), "utf8");
const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const TOKEN = "cGxheWVyMQ.c2lnbmF0dXJl";

function load(answer, search = `?t=${TOKEN}`) {
	const written = [];
	const elements = {};
	const element = (id) => elements[id] ??= {
		id, hidden: false, disabled: false, listeners: {},
		set textContent(text) { written.push(text); this._text = text; }, get textContent() { return this._text ?? ""; },
		set innerText(text) { written.push(text); this._text = text; }, get innerText() { return this._text ?? ""; },
		addEventListener(type, fn) { this.listeners[type] = fn; },
	};
	const calls = [];
	const fetch = async (url, options) => { calls.push({ url, options }); if (answer instanceof Error) { throw answer; } return { status: answer, ok: answer === 200, json: async () => ({ status: answer }) }; };
	const document = { getElementById: element };
	const window = { location: { search, href: `https://chess.example/unsubscribe${search}` } };
	const utils = { startNav() {}, showPageWhenDrawn() {} };
	const i18n = { t, startLanguage() {} }; // THE LANGUAGE NEEDS NO SIGN IN
	const fakeRequire = (name) => /utils\/index\.js$/.test(name) ? utils : /reportErrors/.test(name) ? { startErrorReports() {} } : /i18n\/index\.js$/.test(name) ? i18n : /themes\/index\.js$/.test(name) ? { applySiteTheme() {} } : assert.fail(`unexpected require ${name}`);
	const code = source.replace(/^import .*$/gm, "");
	new Function("require", "document", "window", "fetch", code)(fakeRequire, document, window, fetch);
	const button = Object.values(elements).find((e) => e.listeners.click);
	return { calls, written, button, elements };
}

test("the unsubscribe page posts the link's token when its button is pressed, not on load", async () => {
	const page = load(200);
	assert.equal(page.calls.length, 0);
	assert.ok(page.button, "a button with a click handler");
	await page.button.listeners.click({ preventDefault() {} });
	assert.equal(page.calls.length, 1);
	assert.equal(page.calls[0].url, "/api/notify/unsubscribe");
	assert.equal(page.calls[0].options.method, "POST");
	assert.deepEqual(JSON.parse(page.calls[0].options.body), { t: TOKEN });
});

test("it says email notifications are off after a 200 and that the link isn't valid after a 400", async () => {
	let page = load(200);
	await page.button.listeners.click({ preventDefault() {} });
	assert.ok(page.written.includes("Email notifications are off"));
	assert.equal(page.button.disabled, true); // DONE: NOTHING LEFT TO PRESS
	page = load(400);
	await page.button.listeners.click({ preventDefault() {} });
	assert.ok(page.written.includes("That link isn't valid"));
	page = load(new Error("offline"));
	await page.button.listeners.click({ preventDefault() {} });
	assert.match(page.written.at(-1), /try again/i);
	assert.equal(page.button.disabled, false);
});

test("it shows no token and no name on the page", async () => {
	const page = load(200);
	await page.button.listeners.click({ preventDefault() {} });
	assert.ok(page.written.every((text) => !String(text).includes(TOKEN) && !String(text).includes("cGxheWVyMQ")));
	assert.doesNotMatch(html, /<%=(?! process\.env\.CHESS_ASSETS_URL %>| siteBar\(\{ signedIn, current \}\) %>| siteMenuFoot\(\{ signedIn \}\) %>)/); // NO TEMPLATE SLOT BUT THE ASSETS URL & THE BUILD-TIME SITE BAR AND MENU FOOT
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});

test("it calls no signed-in route and no signed-in menu", () => {
	assert.doesNotMatch(source, /\/api\/(user|chess|auth)|InternalAuth|startLogoutButtons|validate\/index/);
	assert.doesNotMatch(html, /logoutBtn/);
});

test("a link with no token says it isn't valid straight away, with nothing to press", () => {
	const page = load(200, "");
	assert.ok(page.written.includes("That link isn't valid"));
	assert.equal(page.elements.unsubscribeBtn.disabled, true);
	assert.equal(page.calls.length, 0);
});

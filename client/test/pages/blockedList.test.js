// BLOCKING: THE PROFILE'S BLOCK BUTTON (pages/profile/index.js blockLabel) & THE SETTINGS PAGE'S BLOCKED PLAYERS & CHAT SETTING (pages/settings/index.js).
// THE PAGES NEED THEIR DOM AS THEY LOAD, SO THE HELPERS' SOURCE IS RUN ON ITS OWN (CUT BY test/helpers/source.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, HTML_WRITES, functionBody: body, strictFunction } = require("../helpers/source.js");
const { source: settings, html: settingsHtml, el, pageScope, run } = require("../helpers/settingsPage.js");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const read = (file) => readSrc(`js/pages/${file}`);
const profile = read("profile/index.js");

test("a blocked profile offers Unblock, any other Block", () => {
	const blockLabel = (blocked) => strictFunction("blocked", "t", body(profile, "blockLabel"))(blocked, t);
	assert.equal(blockLabel(true), "Unblock");
	assert.equal(blockLabel(false), "Block");
	assert.equal(blockLabel(undefined), "Block");
});

test("the saved chat setting is selected, and anything else reads as on", () => {
	const chatValue = strictFunction("chat", body(settings, "chatValue"));
	assert.equal(chatValue("quick"), "quick");
	assert.equal(chatValue("off"), "off");
	assert.equal(chatValue("on"), "on");
	assert.equal(chatValue(undefined), "on");
	assert.equal(chatValue("loud"), "on");
});

test("the settings page offers On, Quick messages and Off", () => {
	const options = [...settingsHtml.matchAll(/<input type="radio" name="chat" value="(on|quick|off)"[^>]*><span>([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(options, [["on", "On"], ["quick", "Quick messages"], ["off", "Off"]]);
});

test("no blocked players reads You haven't blocked anyone", async () => {
	const noBlocked = el({ innerText: "Loading..." });
	const blockedList = el({ children: ["old"] });
	const scope = pageScope({ getFriends: async () => ({ status: 200, blocked: [] }), blockedList, noBlocked, BLOCKED_COUNT: null, showState() {} });
	await run("loadBlocked", scope);
	assert.deepEqual([noBlocked.hidden, noBlocked.innerText, blockedList.children, scope.BLOCKED_COUNT], [false, "You haven't blocked anyone.", [], 0]);
});

test("neither page writes server text as HTML", () => {
	assert.doesNotMatch(profile + settings, HTML_WRITES);
});

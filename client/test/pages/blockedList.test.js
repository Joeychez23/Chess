// BLOCKING: THE PROFILE'S BLOCK BUTTON (pages/profile/index.js blockLabel) & THE SETTINGS PAGE'S BLOCKED PLAYERS & CHAT SETTING (pages/settings/index.js).
// THE PAGES NEED THEIR DOM AS THEY LOAD, SO THE HELPERS' SOURCE IS RUN ON ITS OWN (AS profile.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const profile = read("profile/index.js");
const settings = read("settings/index.js");

test("a blocked profile offers Unblock, any other Block", () => {
	const blockLabel = (blocked) => new Function("blocked", "t", body(profile, "blockLabel"))(blocked, t);
	assert.equal(blockLabel(true), "Unblock");
	assert.equal(blockLabel(false), "Block");
	assert.equal(blockLabel(undefined), "Block");
});

test("the saved chat setting is selected, and anything else reads as on", () => {
	const chatValue = new Function("chat", body(settings, "chatValue"));
	assert.equal(chatValue("quick"), "quick");
	assert.equal(chatValue("off"), "off");
	assert.equal(chatValue("on"), "on");
	assert.equal(chatValue(undefined), "on");
	assert.equal(chatValue("loud"), "on");
});

test("the settings page offers On, Quick messages and Off", () => {
	const options = [...read("settings/settings.html").matchAll(/<input type="radio" name="chat" value="(on|quick|off)"[^>]*><span>([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(options, [["on", "On"], ["quick", "Quick messages"], ["off", "Off"]]);
});

test("no blocked players reads You haven't blocked anyone", () => {
	assert.match(settings, /"You haven't blocked anyone\."/);
});

test("neither page writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(profile + settings));
});

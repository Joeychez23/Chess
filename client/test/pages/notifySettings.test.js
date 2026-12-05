// THE SETTINGS PAGE'S NOTIFICATIONS BOX (pages/settings/index.js & settings.html): THE SWITCHES, THEIR SAVE & THE DEVICE ROW.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH HELPER'S SOURCE IS RUN ON STUBS (AS blockedList.test.js DOES); notify/push.js IS PASSED IN AS A FAKE
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t, tm } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const source = read("settings/index.js");
const html = read("settings/settings.html");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const FIELDS = ["email_turn", "email_invite", "email_deadline", "push_turn", "push_invite", "push_deadline"];
const el = (extra = {}) => ({ hidden: false, textContent: "", disabled: false, checked: false, dataset: {}, ...extra });

const notifyBoxHtml = /<div class="box [^"]*" id="notifyBox">([\s\S]*?)\n\t\t\t<\/div>/.exec(html)[1];

function showNotify(boxes, settings) {
	new Function("notifyBoxes", "settings", body("showNotify"))(boxes, settings);
}

async function saveNotify(box, response) {
	const calls = [], notifySettingNote = el({ textContent: "x" });
	const run = new Function("e", "request", "notifySettingNote", "NOTIFY_URL", "t", "tm", `return (async () => {${body("handleSaveNotify")}\n})();`);
	await run({ target: box }, async (url, options) => { calls.push({ url, options }); return response; }, notifySettingNote, "/api/user/settings/notify", t, tm);
	return { calls, note: notifySettingNote.textContent };
}

function device() {
	const row = { notifyDevice: el({ hidden: true }), notifyDeviceBtn: el({ hidden: true }), notifyDeviceText: el({ hidden: true }) };
	row.show = (state) => new Function("state", "notifyDevice", "notifyDeviceBtn", "notifyDeviceText", "t", body("showDevice"))(state, row.notifyDevice, row.notifyDeviceBtn, row.notifyDeviceText, t);
	return row;
}

test("the box shows three events by two channels, checked from the player's settings", () => {
	const fields = [...notifyBoxHtml.matchAll(/<input type="checkbox"[^>]*data-field="([a-z_]+)"[^>]*>/g)].map((m) => m[1]);
	assert.deepEqual([...fields].sort(), [...FIELDS].sort());
	const rows = [...notifyBoxHtml.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);
	assert.deepEqual(rows, ["Your turn", "Invites", "Deadlines"]);
	for (const m of notifyBoxHtml.matchAll(/<input type="checkbox"[^>]*>/g)) { assert.match(m[0], /aria-label="[^"]+"/); } // EACH ONE SAYS ITS EVENT & CHANNEL
	assert.ok(html.indexOf('id="uxBox"') < html.indexOf('id="notifyBox"') && html.indexOf('id="notifyBox"') < html.indexOf('id="friendsBox"'));

	const boxes = FIELDS.map((field) => el({ dataset: { field }, checked: !field.startsWith("email") }));
	showNotify(boxes, { email_turn: true, email_invite: false, email_deadline: true, push_turn: false, push_invite: true, push_deadline: false });
	assert.deepEqual(boxes.map((b) => b.checked), [true, false, true, false, true, false]);
	showNotify(boxes, {}); // AN OLDER SERVER SENDS NONE: EMAIL OFF, PUSH ON
	assert.deepEqual(boxes.map((b) => b.checked), [false, false, false, true, true, true]);
});

test("the boxes are numbered in order, Notifications after Theme", () => {
	const numbers = [...html.matchAll(/<span class="spec">No\. (\d\d)<\/span>/g)].map((m) => m[1]);
	assert.deepEqual(numbers, ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"]);
	assert.match(/id="notifyBox">[\s\S]*?No\. (\d\d)/.exec(html)[1], /06/);
});

test("ticking a box saves only that field and says Saved", async () => {
	const box = el({ dataset: { field: "email_turn" }, checked: true });
	const { calls, note } = await saveNotify(box, { status: 200, settings: { email_turn: true, push_turn: true }, message: "Saved" });
	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, "/api/user/settings/notify");
	assert.equal(calls[0].options.method, "PUT");
	assert.deepEqual(JSON.parse(calls[0].options.body), { email_turn: true });
	assert.match(note, /^Saved/);
	assert.equal(box.checked, true);
	assert.equal(box.disabled, false);
});

test("a failed save puts the box back and says why", async () => {
	const box = el({ dataset: { field: "push_invite" }, checked: false });
	let result = await saveNotify(box, { status: 400, message: "Invalid settings" });
	assert.equal(box.checked, true);
	assert.equal(result.note, "Invalid settings");
	box.checked = true;
	result = await saveNotify(box, undefined); // NO ANSWER
	assert.equal(box.checked, false);
	assert.equal(result.note, "Couldn't save. Try again");
	box.checked = true;
	result = await saveNotify(box, { status: 429, message: "Too many" });
	assert.equal(box.checked, false);
	assert.match(result.note, /Too many changes/);
	assert.equal(box.disabled, false);
});

test("the device button reads Turn on notifications on this device when off and Turn off on this device when on", () => {
	const row = device();
	row.show("off");
	assert.equal(row.notifyDevice.hidden, false);
	assert.equal(row.notifyDeviceBtn.hidden, false);
	assert.equal(row.notifyDeviceBtn.textContent, "Turn on notifications on this device");
	assert.equal(row.notifyDeviceText.hidden, true);
	row.show("on");
	assert.equal(row.notifyDeviceBtn.textContent, "Turn off on this device");
	assert.equal(row.notifyDeviceBtn.hidden, false);
});

test("denied shows how to allow notifications in the browser, with no button", () => {
	const row = device();
	row.show("denied");
	assert.equal(row.notifyDevice.hidden, false);
	assert.equal(row.notifyDeviceBtn.hidden, true);
	assert.equal(row.notifyDeviceText.hidden, false);
	assert.match(row.notifyDeviceText.textContent, /blocked/i);
	assert.match(row.notifyDeviceText.textContent, /allow them in your browser/i);
});

test("unsupported hides the device row and the push column still saves", async () => {
	const row = device();
	row.show("off");
	row.show("unsupported");
	assert.equal(row.notifyDevice.hidden, true);
	assert.doesNotMatch(body("showDevice"), /notifyBoxes|checkbox/); // THE SWITCHES ARE NEVER TOUCHED BY THE DEVICE'S STATE
	const box = el({ dataset: { field: "push_turn" }, checked: false });
	const { calls, note } = await saveNotify(box, { status: 200, settings: { push_turn: false } });
	assert.deepEqual(JSON.parse(calls[0].options.body), { push_turn: false });
	assert.match(note, /^Saved/);
});

test("ios-install shows the Add to Home Screen line", () => {
	const row = device();
	row.show("ios-install");
	assert.equal(row.notifyDevice.hidden, false);
	assert.equal(row.notifyDeviceBtn.hidden, true);
	assert.equal(row.notifyDeviceText.textContent, "Add this site to your Home Screen to get notifications: Share, then Add to Home Screen.");
});

test("pressing the device button asks inside the click, then redraws the row", async () => {
	const order = [];
	const press = async (state, answer) => {
		const row = device();
		row.show(state);
		const note = el();
		const fakes = { turnOnPush: () => { order.push("on"); return Promise.resolve(answer); }, turnOffPush: () => { order.push("off"); return Promise.resolve(answer); } };
		const run = new Function("turnOnPush", "turnOffPush", "showDevice", "notifyDeviceBtn", "notifyDeviceNote", "t", `return (async () => {${body("handleDevice")}\n})();`);
		const done = run(fakes.turnOnPush, fakes.turnOffPush, row.show, row.notifyDeviceBtn, note, t);
		order.push("returned"); // turnOnPush WAS CALLED BEFORE THE HANDLER FIRST AWAITED: THE BROWSER ONLY ASKS PERMISSION FROM A CLICK
		await done;
		return { row, note };
	};
	let { row, note } = await press("off", "on");
	assert.deepEqual(order, ["on", "returned"]);
	assert.equal(row.notifyDeviceBtn.textContent, "Turn off on this device");
	assert.equal(row.notifyDeviceBtn.disabled, false);
	assert.match(note.textContent, /on/i);
	order.length = 0;
	({ row } = await press("on", "off"));
	assert.deepEqual(order, ["off", "returned"]);
	assert.equal(row.notifyDeviceBtn.textContent, "Turn on notifications on this device");
	({ row, note } = await press("off", "off")); // REFUSED BY THE SERVER, OR THE BROWSER FAILED
	assert.match(note.textContent, /Try again/);
	({ row, note } = await press("on", "on")); // TURNING OFF FAILED: STILL ON, AND IT SAYS SO
	assert.equal(note.textContent, "Couldn't turn them off. Try again");
	({ row, note } = await press("off", "denied"));
	assert.equal(row.notifyDeviceBtn.hidden, true);
	assert.equal(note.textContent, "");
});

test("the email column says which address gets the mail, and that it must be verified", () => {
	const notifyEmailText = (email) => new Function("email", "t", body("notifyEmailText"))(email, t);
	assert.equal(notifyEmailText("joe@example.com"), "Email goes to joe@example.com; it must be verified.");
	assert.match(notifyEmailText(undefined), /it must be verified\.$/);
	assert.match(body("startSettings"), /notifyEmail\.textContent = notifyEmailText\(sessionUser\.email\)/);
	assert.match(notifyBoxHtml, /id="notifyEmail"/);
});

test("the notify box writes no text as HTML and imports the push client by its names", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
	assert.match(source, /const \{ pushState, turnOnPush, turnOffPush, removeThisDevice \} = require\("\.\.\/\.\.\/notify\/push\.js"\)/);
});

test("the switches save to the user routes, where the server serves them", () => {
	const user = /const USER_URL = "([^"]+)"/.exec(source)[1];
	const notify = /const NOTIFY_URL = `\$\{(\w+)\}([^`]+)`/.exec(source);
	assert.equal(`${notify[1] === "USER_URL" ? user : notify[1]}${notify[2]}`, "/api/user/settings/notify");
});

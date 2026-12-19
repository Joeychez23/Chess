// THE SETTINGS PAGE'S NOTIFICATIONS GROUP (pages/settings/index.js & settings.html): THE SWITCHES, THEIR SAVE & THE DEVICE ROW.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH HELPER'S SOURCE IS RUN ON STUBS (test/helpers/settingsPage.js); notify/push.js IS PASSED IN AS A FAKE
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { source, html, body, savingRig, t } = require("../helpers/settingsPage.js");
const { HTML_WRITES } = require("../helpers/source.js");
const FIELDS = ["email_turn", "email_invite", "email_deadline", "push_turn", "push_invite", "push_deadline"];
const el = (extra = {}) => ({ hidden: false, textContent: "", disabled: false, checked: false, dataset: {}, ...extra });

const notifyBoxHtml = /<div class="groupRows" id="notifyBox">([\s\S]*?)\n\t\t\t\t<\/div>\n\t\t\t<\/details>/.exec(html)[1];

function showNotify(boxes, settings) {
	new Function("notifyBoxes", "settings", body("showNotify"))(boxes, settings);
}

/** a switch ticked or unticked, then the save autosave would send; note: what the note would say */
async function saveNotify(field, checked, response) {
	const rig = savingRig();
	const box = rig.scope.notifyBoxes.find((b) => b.dataset.field === field);
	box.checked = checked;
	box.fire("change");
	const options = rig.options[field];
	const answer = await rig.send(field, response);
	const note = answer?.status === 200 ? "Saved" : options.refused(answer);
	return { rig, box, options, calls: rig.scope.calls.requests, changed: rig.changed, note };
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
	assert.ok(html.indexOf('id="playGroup"') < html.indexOf('id="notifyBox"') && html.indexOf('id="notifyBox"') < html.indexOf('id="accountGroup"'));

	const boxes = FIELDS.map((field) => el({ dataset: { field }, checked: !field.startsWith("email") }));
	showNotify(boxes, { email_turn: true, email_invite: false, email_deadline: true, push_turn: false, push_invite: true, push_deadline: false });
	assert.deepEqual(boxes.map((b) => b.checked), [true, false, true, false, true, false]);
	showNotify(boxes, {}); // AN OLDER SERVER SENDS NONE: EMAIL OFF, PUSH ON
	assert.deepEqual(boxes.map((b) => b.checked), [false, false, false, true, true, true]);
});

test("each switch's aria-label says its event and its channel", () => {
	const labels = Object.fromEntries([...notifyBoxHtml.matchAll(/<input type="checkbox" data-field="([a-z_]+)" aria-label="([^"]+)"/g)].map((m) => [m[1], m[2]]));
	assert.deepEqual(labels, {
		email_turn: "Email when it's your turn", push_turn: "Push when it's your turn",
		email_invite: "Email when a friend invites you", push_invite: "Push when a friend invites you",
		email_deadline: "Email when your move's deadline is close", push_deadline: "Push when your move's deadline is close"
	});
});

test("a switch stays enabled and keeps focus while it saves; a tick during the save is sent after it, never alongside", async () => {
	const { saveOnChange } = await import("../../src/js/pages/settings/autosave.js");
	const rig = savingRig();
	const box = rig.scope.notifyBoxes.find((b) => b.dataset.field === "email_invite");
	const answers = [];
	const saver = saveOnChange({ ...rig.options.email_invite, send: (value) => new Promise((resolve) => answers.push({ value, resolve })), wait: 0 });
	box.focus();
	box.checked = true; saver.changed();
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.deepEqual(answers.map((a) => a.value), ["true"]);
	assert.equal(box.disabled, false);
	assert.equal(box.focused, true);
	box.checked = false; saver.changed(); // UNTICKED BEFORE THE FIRST SAVE ANSWERED
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.equal(answers.length, 1, "one request at a time");
	answers[0].resolve({ status: 200, settings: { email_invite: true } });
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.deepEqual(answers.map((a) => a.value), ["true", "false"]);
	assert.equal(box.checked, false, "the first answer doesn't tick it back");
	answers[1].resolve({ status: 200, settings: { email_invite: false } });
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(saver.saved(), "false");
	assert.doesNotMatch(body("startSaving"), /\.disabled\b|aria-busy/); // NOTHING IN THE SAVES DISABLES A CONTROL
});

test("the groups come in order, Notifications after Play", () => {
	const ids = [...html.matchAll(/<details class="group" id="(\w+)"/g)].map((m) => m[1]);
	assert.deepEqual(ids, ["boardGroup", "playGroup", "notifyGroup", "accountGroup", "peopleGroup"]);
	assert.match(html, /<details class="group" id="notifyGroup" open>[\s\S]*?<div class="groupRows" id="notifyBox">/);
});

test("ticking a box saves only that field and says Saved", async () => {
	const { calls, changed, options, note, rig } = await saveNotify("email_turn", true, { status: 200, settings: { email_turn: true, push_turn: true }, message: "Saved" });
	assert.deepEqual(changed, [options]);
	assert.deepEqual(calls, [{ url: "/api/user/settings/notify", method: "PUT", body: { email_turn: true } }]);
	assert.equal(note, "Saved");
	assert.equal(options.note(), rig.scope.notifySettingNote);
	assert.equal(options.accept({ status: 200, settings: { email_turn: false } }, "true"), "false", "the server's answer wins");
	assert.equal(options.accept({ status: 200 }, "true"), "true");
});

test("a failed save puts the box back and says why", async () => {
	let result = await saveNotify("push_invite", false, { status: 400, message: "Invalid settings" });
	assert.equal(result.options.revert ?? true, true); // autosave.js PUTS THE SAVED VALUE BACK
	result.options.write("true");
	assert.equal(result.box.checked, true);
	assert.equal(result.note, "Push when a friend invites you: Invalid settings"); // ONE NOTE FOR SIX SWITCHES: IT NAMES THIS ONE
	result = await saveNotify("push_invite", true, null); // NO ANSWER
	result.options.write("false");
	assert.equal(result.box.checked, false);
	assert.equal(result.note, "Push when a friend invites you: Couldn't save. Try again");
	result = await saveNotify("push_invite", true, { status: 429, message: "Too many" });
	assert.match(result.note, /^Push when a friend invites you: Too many changes/);
	assert.deepEqual(Object.keys(result.rig.options).filter((name) => FIELDS.includes(name)).sort(), [...FIELDS].sort(), "one save per switch");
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
	const { calls, note } = await saveNotify("push_turn", false, { status: 200, settings: { push_turn: false } });
	assert.deepEqual(calls[0].body, { push_turn: false });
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
	assert.doesNotMatch(source, HTML_WRITES);
	assert.match(source, /const \{ pushState, turnOnPush, turnOffPush, removeThisDevice \} = require\("\.\.\/\.\.\/notify\/push\.js"\)/);
});

test("the switches save to the user routes, where the server serves them", () => {
	const user = /const USER_URL = "([^"]+)"/.exec(source)[1];
	const notify = /const NOTIFY_URL = `\$\{(\w+)\}([^`]+)`/.exec(source);
	assert.equal(`${notify[1] === "USER_URL" ? user : notify[1]}${notify[2]}`, "/api/user/settings/notify");
});

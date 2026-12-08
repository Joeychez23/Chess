// THE SETTINGS PAGE'S PLAY & PIECE STATUS SAVES (pages/settings/index.js startSaving): THE PIECE STATUSES (TASK 21 m2), THE START SETTINGS & CHAT,
// EACH SAVED AS IT CHANGES THROUGH autosave.js (RECORDED HERE: test/helpers/settingsPage.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { savingRig, run, pageScope } = require("../helpers/settingsPage.js");

test("a 429 (one status display save per 5 minutes, shared with the in-game toggle) says it can be saved again in 5 minutes, not try again", () => {
	const { options } = savingRig();
	const note = options.status.refused({ status: 429, message: "Too many status display changes. Try again in 300 seconds" });
	assert.match(note, /saved again in 5 minutes/);
	assert.doesNotMatch(note, /try again/);
	assert.equal(options.status.refused({ status: 500 }), "Couldn't save. Try again");
	assert.equal(options.status.refused(null), "Couldn't save. Try again");
});

test("the piece statuses save only that field, waiting 800 ms so quick flips send once", async () => {
	const rig = savingRig();
	assert.equal(rig.options.status.wait, 800);
	assert.equal(rig.options.status.note(), rig.scope.uxNote);
	rig.scope.setRadio("status_display", "badges");
	rig.scope.statusField.fire("change");
	assert.deepEqual(rig.changed, [rig.options.status]);
	await rig.send("status");
	assert.deepEqual(rig.scope.calls.requests, [{ url: "/api/user/settings/status-display", method: "PUT", body: { status_display: "badges" } }]);
	rig.options.status.write("effects"); // A REFUSAL PUTS THE SAVED ONE BACK (autosave.js)
	assert.equal(rig.scope.checkedValue("status_display"), "effects");
});

test("the start settings send the bot and both colours as one PUT", async () => {
	const rig = savingRig();
	assert.equal(rig.options.start.wait, 500);
	rig.scope.aiLevelSelect.value = "1500";
	rig.scope.setRadio("ai_color", "w");
	rig.scope.setRadio("friend_color", "random");
	rig.scope.aiLevelSelect.fire("change");
	rig.scope.friendColorField.fire("change");
	assert.deepEqual(rig.changed, [rig.options.start, rig.options.start], "the same autosave, so its wait folds them into one request");
	await rig.send("start");
	assert.deepEqual(rig.scope.calls.requests, [{ url: "/api/user/settings", method: "PUT", body: { ai_level: "1500", ai_color: "w", friend_color: "random" } }]);
});

test("the start settings' note is the field changed last, and a refusal puts all three back", () => {
	const rig = savingRig();
	rig.scope.aiColorField.fire("change");
	assert.equal(rig.options.start.note(), rig.scope.aiColorNote);
	rig.scope.friendColorField.fire("change");
	assert.equal(rig.options.start.note(), rig.scope.friendColorNote);
	rig.scope.aiLevelSelect.fire("change");
	assert.equal(rig.options.start.note(), rig.scope.aiLevelNote);
	rig.options.start.write(JSON.stringify({ ai_level: "1100", ai_color: "b", friend_color: "w" }));
	assert.equal(rig.scope.aiLevelSelect.value, "1100");
	assert.equal(rig.scope.checkedValue("ai_color"), "b");
	assert.equal(rig.scope.checkedValue("friend_color"), "w");
	assert.equal(rig.options.start.refused({ status: 500 }), "Couldn't save. Try again");
});

test("chat saves only that field, keeps what the server answers and says why a refusal didn't stay", async () => {
	const rig = savingRig();
	rig.scope.setRadio("chat", "quick");
	rig.scope.chatField.fire("change");
	assert.deepEqual(rig.changed, [rig.options.chat]);
	await rig.send("chat");
	assert.deepEqual(rig.scope.calls.requests, [{ url: "/api/user/settings/chat", method: "PUT", body: { chat: "quick" } }]);
	assert.equal(rig.options.chat.accept({ status: 200, settings: { chat: "off" } }, "quick"), "off");
	assert.equal(rig.options.chat.accept({ status: 200 }, "quick"), "quick");
	assert.equal(rig.options.chat.accept({ status: 200, settings: { chat: "loud" } }, "quick"), "on");
	assert.equal(rig.options.chat.note(), rig.scope.chatSettingNote);
	assert.match(rig.options.chat.refused({ status: 429 }), /Too many changes/);
	assert.equal(rig.options.chat.refused(null), "Couldn't save. Try again");
});

test("every change and every answer redraws the table", () => {
	const rig = savingRig();
	for (const name of ["theme", "status", "start", "chat", "push_turn"]) { assert.equal(rig.options[name].onSettled, rig.scope.showState, name); }
	const before = rig.scope.calls.shown;
	rig.scope.statusField.fire("change");
	rig.scope.aiColorField.fire("change");
	rig.scope.chatField.fire("change");
	rig.scope.notifyBoxes[0].fire("change");
	assert.equal(rig.scope.calls.shown, before + 4);
});

test("the loaded settings are marked saved, so only a change sends", () => {
	const rig = savingRig();
	rig.scope.setRadio("chat", "off");
	rig.scope.SAVES = rig.saves;
	run("markSaved", rig.scope);
	assert.equal(rig.options.chat.savedValue, "off");
	assert.equal(rig.options.status.savedValue, "effects");
	assert.equal(rig.options.start.savedValue, JSON.stringify({ ai_level: "1300", ai_color: "alternate", friend_color: "alternate" }));
	assert.equal(rig.options.push_turn.savedValue, "true");
	assert.equal(rig.options.email_turn.savedValue, "false");
});

test("a radio group only takes a value it offers", () => {
	const scope = pageScope();
	scope.setRadio("ai_color", "purple"); // A NEWER SERVER'S VALUE
	assert.equal(scope.checkedValue("ai_color"), "alternate");
	scope.setRadio("ai_color", "b");
	assert.deepEqual(scope.groups.ai_color.map((radio) => radio.checked), [false, false, false, true]);
	assert.equal(scope.checkedValue("nothing"), "");
});

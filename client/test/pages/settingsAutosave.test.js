/*
 *  settingsAutosave.test.js  --  chess frontend tests
 *	Settings Autosave (pages/settings/autosave.js): every change saves on its own, one request at a time, with a Saved mark or the reason it didn't stay
 *
 */

const { test, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

let saveOnChange;
const settle = () => new Promise((resolve) => setImmediate(resolve)); // LETS THE AWAITED SEND FINISH (setImmediate ISN'T MOCKED)

beforeEach(async () => {
	({ saveOnChange } = await import("../../src/js/pages/settings/autosave.js"));
	mock.timers.enable({ apis: ["setTimeout"] });
});
afterEach(() => mock.timers.reset());

/**
 * @description A fake control, note and server: send waits until the test answers it
 */
function rig(options = {}) {
	const control = { value: "a" };
	const classes = new Set();
	const noteEl = { textContent: "", classList: { add: (c) => classes.add(c), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) } };
	const sent = [];
	const settled = [];
	const calls = [];
	const saver = saveOnChange({
		read: () => control.value,
		write: (v) => { control.value = v; },
		send: (v) => { sent.push(v); return new Promise((resolve) => calls.push(resolve)); },
		note: () => noteEl,
		refused: (res) => `refused ${res ? res.status : "none"}`,
		onSettled: (v) => settled.push(v),
		...options,
	});
	saver.setSaved("a");
	return { control, noteEl, classes, sent, settled, calls, saver };
}

test("changes within the wait send once, with the newest value", async () => {
	const r = rig({ wait: 800 });
	r.control.value = "b"; r.saver.changed();
	mock.timers.tick(400);
	r.control.value = "c"; r.saver.changed();
	mock.timers.tick(799);
	assert.deepEqual(r.sent, []);
	mock.timers.tick(1);
	assert.deepEqual(r.sent, ["c"]);
});

test("wait 0 sends on the next macrotask, and nothing when the value is the saved one", async () => {
	const r = rig();
	r.saver.changed();
	mock.timers.tick(0);
	assert.deepEqual(r.sent, []); // STILL "a"
	r.control.value = "b"; r.saver.changed();
	assert.deepEqual(r.sent, []);
	mock.timers.tick(0);
	assert.deepEqual(r.sent, ["b"]);
});

test("one request in flight; a change during it saves the newest value after it", async () => {
	const r = rig();
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(0);
	r.control.value = "d"; r.saver.changed(); mock.timers.tick(0);
	assert.deepEqual(r.sent, ["b"]);
	r.calls[0]({ status: 200 }); await settle();
	assert.equal(r.control.value, "d"); // NO WRITE-BACK OF "b" OVER THE NEWER CHOICE
	assert.deepEqual(r.sent, ["b"]); // THE FOLLOW-UP WAITS OUT THE DEBOUNCE TOO
	mock.timers.tick(0);
	assert.deepEqual(r.sent, ["b", "d"]);
	r.calls[1]({ status: 200 }); await settle();
	assert.equal(r.saver.saved(), "d");
	assert.deepEqual(r.settled, ["b", "d"]);
});

test("success writes back what accept returns and shows Saved for 1600 ms", async () => {
	const r = rig({ accept: (res) => res.settings.chat });
	r.control.value = "on"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0]({ status: 200, settings: { chat: "quick" } }); await settle();
	assert.equal(r.saver.saved(), "quick");
	assert.equal(r.control.value, "quick");
	assert.equal(r.noteEl.textContent, "Saved");
	assert.ok(r.classes.has("isSaved"));
	assert.deepEqual(r.settled, ["quick"]);
	mock.timers.tick(1599);
	assert.equal(r.noteEl.textContent, "Saved");
	mock.timers.tick(1);
	assert.equal(r.noteEl.textContent, "");
	assert.ok(!r.classes.has("isSaved"));
});

test("a refusal puts the saved value back and keeps the reason until the next change", async () => {
	const r = rig();
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0]({ status: 429 }); await settle();
	assert.equal(r.control.value, "a");
	assert.equal(r.saver.saved(), "a");
	assert.equal(r.noteEl.textContent, "refused 429");
	assert.ok(r.classes.has("isError"));
	assert.deepEqual(r.settled, ["a"]);
	mock.timers.tick(10000);
	assert.equal(r.noteEl.textContent, "refused 429"); // NO TIMER ON THE REASON
	r.control.value = "c"; r.saver.changed();
	assert.equal(r.noteEl.textContent, "");
	assert.ok(!r.classes.has("isError"));
});

test("a failed send (null or a throw) is a refusal too", async () => {
	const r = rig({ send: () => Promise.reject(new Error("offline")) });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0); await settle();
	assert.equal(r.control.value, "a");
	assert.equal(r.noteEl.textContent, "refused none");
});

test("revert false leaves the control as chosen on a refusal", async () => {
	const r = rig({ revert: false });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0](null); await settle();
	assert.equal(r.control.value, "b");
	assert.equal(r.saver.saved(), "a");
	assert.equal(r.noteEl.textContent, "refused none");
});

test("no revert when the value changed during the refused request", async () => {
	const r = rig({ wait: 500 });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(500);
	r.control.value = "c"; r.saver.changed(); // DEBOUNCE STILL WAITING
	r.calls[0]({ status: 500 }); await settle();
	assert.equal(r.control.value, "c");
	mock.timers.tick(500);
	assert.deepEqual(r.sent, ["b", "c"]);
});

test("a new Saved restarts the 1600 ms clear", async () => {
	const r = rig();
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0]({ status: 200 }); await settle();
	mock.timers.tick(1000);
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(0);
	r.calls[1]({ status: 200 }); await settle();
	mock.timers.tick(1000);
	assert.equal(r.noteEl.textContent, "Saved");
	mock.timers.tick(600);
	assert.equal(r.noteEl.textContent, "");
});

test("setSaved sets the saved value without sending", async () => {
	const r = rig();
	r.saver.setSaved("z");
	assert.equal(r.saver.saved(), "z");
	mock.timers.tick(5000);
	assert.deepEqual(r.sent, []);
	r.control.value = "z"; r.saver.changed(); mock.timers.tick(0);
	assert.deepEqual(r.sent, []); // ALREADY SAVED
});

test("a Saved by one field's note still clears when the next save shows in another field's note", async () => {
	const other = { textContent: "", classList: { add() {}, remove() {}, contains: () => false } };
	const notes = [];
	const r = rig({ note: () => notes.at(-1) });
	notes.push(r.noteEl);
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0]({ status: 200 }); await settle();
	notes.push(other);
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(0);
	r.calls[1]({ status: 200 }); await settle();
	mock.timers.tick(1600);
	assert.equal(r.noteEl.textContent, "");
});

test("changes during a slow request still wait out the debounce: quick flips send once after it", async () => {
	const r = rig({ wait: 800 });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(800);
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(800); // DUE DURING THE FLIGHT
	r.control.value = "d"; r.saver.changed();
	r.calls[0]({ status: 200 }); await settle();
	mock.timers.tick(799);
	assert.deepEqual(r.sent, ["b"]);
	mock.timers.tick(1);
	assert.deepEqual(r.sent, ["b", "d"]);
});

test("a refusal of a value the player already moved on from shows no reason", async () => {
	const r = rig();
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.control.value = "a"; r.saver.changed(); // BACK TO THE SAVED VALUE DURING THE FLIGHT
	r.calls[0]({ status: 500 }); await settle();
	mock.timers.tick(0);
	assert.equal(r.noteEl.textContent, "");
	assert.equal(r.control.value, "a");
	assert.deepEqual(r.sent, ["b"]); // NOTHING MORE TO SAVE
});

test("a Saved after a refusal on the same note isn't blanked by the next change", async () => {
	const r = rig({ wait: 500 });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(500);
	r.calls[0]({ status: 500 }); await settle();
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(500);
	r.calls[1]({ status: 200 }); await settle();
	assert.equal(r.noteEl.textContent, "Saved");
	r.control.value = "d"; r.saver.changed(); // STILL IN THE WAIT: THE MARK STAYS UNTIL ITS 1600 MS
	assert.equal(r.noteEl.textContent, "Saved");
});

test("a Saved's clear never wipes a reason shown after it on the same note", async () => {
	const r = rig();
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0);
	r.calls[0]({ status: 200 }); await settle();
	r.control.value = "c"; r.saver.changed(); mock.timers.tick(0);
	r.calls[1]({ status: 429 }); await settle();
	mock.timers.tick(1600);
	assert.equal(r.noteEl.textContent, "refused 429");
	assert.ok(r.classes.has("isError"));
});

test("a send that throws at once is a refusal too", async () => {
	const r = rig({ send: () => { throw new Error("bad"); } });
	r.control.value = "b"; r.saver.changed(); mock.timers.tick(0); await settle();
	assert.equal(r.control.value, "a");
	assert.equal(r.noteEl.textContent, "refused none");
});


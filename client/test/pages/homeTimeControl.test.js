// PLAY A FRIEND'S CLOCK: THE TIME CONTROL PICKED ON HOME GOES OUT WITH THE INVITE & THE CHALLENGE LINK (TAKEBACKS OFF, NO TIME PER MOVE),
// & A TIMED GAME'S START SETTINGS SAY IT. HOME NEEDS ITS DOM AS IT LOADS, SO THE FUNCTIONS' SOURCE IS RUN ON STUBS (AS homeChallenge.test.js DOES)
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { initMultiplayerGame, createChallenge } = require("../../src/js/gameplay/validate/index.js");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const invites = src("home/invites.js");
const readTimeSelect = (value) => new Function("value", body(invites, "readTimeSelect"))(value);
const friendLimits = (time, takebacks, days) => new Function("friendTimeSelect", "friendTakebacksSelect", "friendDaysSelect", "readTimeSelect", body(invites, "friendLimits"))({ value: time }, { value: takebacks }, { value: days }, readTimeSelect);
const en = makeI18n({ lang: "en", words: {} });
const colorText = (color, params) => new Function("playerColor", "startParams", "t", "tn", body(src("utils/index.js"), "colorText"))(color, params, en.t, en.tn);

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function sentBody() {
	const sent = [];
	globalThis.fetch = async (url, options) => { sent.push(JSON.parse(options.body)); return { status: 200, ok: true, json: async () => ({ status: 200 }) }; };
	return sent;
}

test("readTimeSelect turns the select's value into a time control", () => {
	assert.deepEqual(readTimeSelect("180+2"), { initial: 180, increment: 2 });
	assert.deepEqual(readTimeSelect("900+10"), { initial: 900, increment: 10 });
	assert.equal(readTimeSelect(""), undefined);
});

test("an invite with a clock sends time_control, no days per move and takebacks off", async () => {
	const limits = friendLimits("180+2", "3", "3"); // A CLOCK WINS OVER WHAT THE DISABLED SELECTS STILL HOLD
	assert.deepEqual(limits, { takebacks: 0, daysPerMove: undefined, timeControl: { initial: 180, increment: 2 } });
	assert.deepEqual(friendLimits("", "3", "7"), { takebacks: 3, daysPerMove: 7, timeControl: undefined });
	const sent = sentBody();
	await initMultiplayerGame("/api/chess", "p1", "Bob", false, "w", "", limits.takebacks, limits.daysPerMove, undefined, limits.timeControl);
	assert.deepEqual(sent[0].time_control, { initial: 180, increment: 2 });
	assert.equal(sent[0].takebacks, 0);
	assert.equal("days_per_move" in sent[0], false);
	assert.match(invites, /initMultiplayerGame\([^;]*limits\.takebacks, limits\.daysPerMove, spectatorsSetting\(friendSpectatorsSelect\), limits\.timeControl\)/);
});

test("a challenge link with a clock sends the same", async () => {
	const limits = friendLimits("900+10", "3", "1");
	const sent = sentBody();
	await createChallenge("/api/chess", false, "random", "", limits.takebacks, limits.daysPerMove, undefined, limits.timeControl);
	assert.deepEqual(sent[0].time_control, { initial: 900, increment: 10 });
	assert.equal(sent[0].takebacks, 0);
	assert.equal("days_per_move" in sent[0], false);
	assert.match(invites, /createChallenge\([^;]*limits\.takebacks, limits\.daysPerMove, spectatorsSetting\(friendSpectatorsSelect\), limits\.timeControl\)/);
});

test("picking a clock disables Time per move and Takebacks, none enables them", () => {
	const time = { value: "300+0" }, takebacks = { value: "3", disabled: false }, days = { value: "7", disabled: false };
	const change = () => new Function("friendTimeSelect", "friendTakebacksSelect", "friendDaysSelect", body(invites, "handleTimeChange"))(time, takebacks, days);
	change();
	assert.deepEqual([takebacks.disabled, takebacks.value, days.disabled, days.value], [true, "0", true, ""]); // THEY SHOW WHAT IS SENT
	time.value = "";
	change();
	assert.deepEqual([takebacks.disabled, days.disabled], [false, false]);
	assert.match(src("home/index.js"), /friendTimeSelect\.addEventListener\("change", handleTimeChange\)/);
	const html = src("home/home.html");
	assert.match(html, /<select id="friendTime" aria-label="Clock">[\s\S]*<select id="friendDays"/);
	for (const [value, text] of [["", "Clock: none"], ["60+0", "Clock: 1+0 bullet"], ["180+2", "Clock: 3+2 blitz"], ["300+0", "Clock: 5+0 blitz"], ["600+0", "Clock: 10+0 rapid"], ["900+10", "Clock: 15+10 rapid"]]) {
		assert.ok(html.includes(`<option value="${value}"${value ? "" : " selected"}>${text}</option>`), text);
	}
});

test("colorText shows the time control", () => {
	assert.equal(colorText("w", { color: "w", takebacks: 0, time_control: { initial: 180, increment: 2 } }), "You play white // 3+2");
	assert.equal(colorText("b", { color: "random", time_control: { initial: 900, increment: 10 }, takebacks: 0, spectators: 0 }), "You play black (random) // 15+10 // No spectators");
});

test("an untimed game's text is unchanged", () => {
	assert.equal(colorText("w", { color: "w", takebacks: 0, days_per_move: 3 }), "You play white // No takebacks // 3 days per move");
});

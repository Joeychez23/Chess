// THE SETTINGS PAGE'S WIRING (pages/settings/index.js): THE GROUPS THAT FOLD, THE LEAD, THE FIRST VISIT & "YOUR TABLE"'S STATE FROM THE CONTROLS.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (test/helpers/settingsPage.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { source, body, run, pageScope, savingRig, el } = require("../helpers/settingsPage.js");

/** moves the mocked clock on by ms, then lets the saves' promises settle (setImmediate stays real) */
async function wait(t, ms) {
	t.mock.timers.tick(ms);
	await new Promise(setImmediate);
}

const GROUPS = ["boardGroup", "playGroup", "notifyGroup", "accountGroup", "peopleGroup"];

/** foldGroups on five open groups at a width */
function fold(wide, firstRun) {
	const groups = GROUPS.map((id) => el({ id, open: true }));
	const queries = [];
	const scope = pageScope({
		window: { matchMedia: (query) => { queries.push(query); return { matches: wide }; } },
		groups, boardGroup: groups[0], accountGroup: groups[3], WIDE: "(min-width: 1024px)"
	});
	run("foldGroups", scope, { firstRun });
	assert.deepEqual(queries, ["(min-width: 1024px)"]);
	return groups.filter((group) => group.open).map((group) => group.id);
}

test("under 1024px only Board stays open, or Account on the first visit; wider, every group stays open", () => {
	assert.deepEqual(fold(false, false), ["boardGroup"]);
	assert.deepEqual(fold(false, true), ["accountGroup"]);
	assert.deepEqual(fold(true, false), GROUPS);
	assert.deepEqual(fold(true, true), GROUPS);
	assert.match(source, /const WIDE = "\(min-width: 1024px\)";/);
});

/** startSettings up to its server calls, on a session */
async function start(sessionUser) {
	const order = [];
	const scope = pageScope({
		sessionCheck: Promise.resolve(sessionUser),
		auth: { login: (to) => order.push(["login", to]) },
		fillSiteBar: () => {}, notifyEmailText: (email) => `mail:${email}`,
		settingsTitle: el(), settingsLead: el({ textContent: "Changes save as you make them; the table shows what they do." }), accountEmail: el(), notifyEmail: el(),
		USERNAME: null, EMAIL: null, LEVELS: null,
		showUsername: (screenname) => run("showUsername", scope, { screenname }),
		suggestUsername: (screenname) => run("suggestUsername", scope, { screenname }),
		usernameInput: el({ focus: (options) => order.push(["focus", options]) }),
		accountGroup: el({ open: false, scrollIntoView: (options) => order.push(["scroll", options]) }),
		foldGroups: (firstRun) => order.push(["fold", firstRun]),
		showState: () => order.push(["state", scope.USERNAME, scope.EMAIL]),
		loadLevels: async () => ({ levels: [] }), levelsIn: () => {}, loadSettings: async () => {}, markSaved: () => {}, loadBlocked: async () => {},
		pushState: async () => "off", showDevice: () => {}, showPageWhenDrawn: (drawn) => order.push(["drawn", drawn.length])
	});
	await run("startSettings", scope);
	return { scope, order };
}

test("the lead says who is signed in and that changes save as they're made", async () => {
	const { scope, order } = await start({ userId: "auth0|p1", username: "test", email: "test@test.com", screenname: "" });
	assert.equal(scope.settingsLead.textContent, "Signed in as test@test.com. Changes save as you make them; the table shows what they do.");
	assert.equal(scope.accountEmail.innerText, "test@test.com");
	assert.equal(scope.settingsTitle.innerText, "");
	assert.deepEqual(order.filter(([what]) => what === "fold"), [["fold", false]]);
	assert.deepEqual(order.find(([what]) => what === "state"), ["state", "test", "test@test.com"], "the table shows the account before the settings load");
	assert.deepEqual(order.at(-1), ["drawn", 4]);
	const noEmail = await start({ userId: "auth0|p1", username: "test", screenname: "" }); // AN OLDER SESSION: THE MARKUP'S LEAD STAYS
	assert.equal(noEmail.scope.settingsLead.textContent, "Changes save as you make them; the table shows what they do.");
});

test("the first visit asks for a username: Account open and in view, the field focused", async () => {
	const { scope, order } = await start({ userId: "auth0|p1", username: null, email: "test@test.com", screenname: "Joe Sanchez" });
	assert.equal(scope.settingsTitle.innerText, "Pick a username");
	assert.match(scope.settingsLead.innerText, /Save it to start playing/);
	assert.equal(scope.usernameInput.value, "Joe_Sanchez");
	assert.equal(scope.accountGroup.open, true);
	const steps = order.filter(([what]) => what === "scroll" || what === "focus" || what === "fold");
	assert.deepEqual(steps, [["fold", true], ["scroll", { block: "start" }], ["focus", { preventScroll: true }]], "the groups above Account fold before the scroll, or it lands short on a phone");
	const gone = await start(null); // A SESSION THAT ENDED
	assert.deepEqual(gone.order, [["login", "/settings"]]);
});

test("the table's state is built from the controls", () => {
	const scope = pageScope({
		LEVELS: { levels: [{ level: 1100, name: "Bo", elo: 1100 }, { level: 1300, name: "Ada", elo: 1300, avatar: "images/bots/ada.webp" }] },
		USERNAME: "test", EMAIL: "test@test.com", BLOCKED_COUNT: 2,
		process: { env: { CHESS_ASSETS_URL: "https://assets.test" } }
	});
	scope.setRadio("theme", "test-set");
	scope.setRadio("ai_color", "w");
	scope.setRadio("friend_color", "random");
	scope.setRadio("chat", "quick");
	scope.setRadio("status_display", "badges");
	scope.notifyBoxes.find((box) => box.dataset.field === "email_turn").checked = true;
	assert.deepEqual(run("tableState", scope), {
		theme: "test-set", themeLabel: "Test set",
		bot: { name: "Ada", elo: 1300, avatar: "https://assets.test/images/bots/ada.webp" },
		aiColor: "w", friendColor: "random", chat: "quick", statusDisplay: "badges",
		notify: { email_turn: true, push_turn: true, email_invite: false, push_invite: true, email_deadline: false, push_deadline: true },
		username: "test", email: "test@test.com", blockedCount: 2
	});
	scope.aiLevelSelect.value = "1100";
	assert.deepEqual(run("tableState", scope).bot, { name: "Bo", elo: 1100, avatar: null });
	Object.assign(scope, { LEVELS: undefined, USERNAME: null, EMAIL: null, BLOCKED_COUNT: null }); // STILL LOADING, OR NO LEVELS
	const loading = run("tableState", scope);
	assert.deepEqual([loading.bot, loading.username, loading.email, loading.blockedCount], [null, "", "", null]);
});

test("the blocked list and a new username redraw the table", async () => {
	const shown = [];
	const scope = pageScope({
		getFriends: async () => ({ status: 200, blocked: [{ username: "a" }, { username: "b" }] }),
		blockedList: el(), noBlocked: el(), BLOCKED_COUNT: null,
		showState: () => shown.push(scope.BLOCKED_COUNT)
	});
	scope.document.createElement = (tag) => el({ tag });
	await run("loadBlocked", scope);
	assert.deepEqual(shown, [2]);
	assert.match(body("handleSaveUsername"), /fillSiteBar\(\{ username: USERNAME \}\);[\s\S]*?showState\(\);[\s\S]*?if \(firstName\)/);
});

test("the page keeps the menu but not the box keys: it has no boxes, and the browser's keys work its radios and groups", () => {
	assert.doesNotMatch(source, /startBoxNav/);
	assert.match(source, /^startNav\(\);/m);
	assert.match(source, /^import "\.\.\/\.\.\/\.\.\/css\/home\.css";[^\n]*\nimport "\.\.\/\.\.\/\.\.\/css\/settings\.css";/m);
	assert.ok(source.indexOf("showThemes();") < source.indexOf("const SAVES = startSaving();") && source.indexOf("const SAVES = startSaving();") < source.indexOf("\nstartSettings();"));
});

test("an Unblock whose reload fails still counts the player gone", async () => {
	const shown = [];
	const row = { removed: false, remove() { this.removed = true; } };
	const scope = pageScope({
		friendAction: async () => ({ status: 200 }),
		getFriends: async () => null, // THE RELOAD GETS NO ANSWER
		blockedList: el(), noBlocked: el(), blockedNote: el(), BLOCKED_COUNT: 2,
		showState: () => shown.push(scope.BLOCKED_COUNT)
	});
	scope.loadBlocked = () => run("loadBlocked", scope);
	await run("handleUnblock", scope, { player: { username: "a" }, button: el({ closest: () => row }) });
	assert.equal(row.removed, true);
	assert.equal(scope.BLOCKED_COUNT, 1);
	assert.deepEqual(shown, [1], "the People & data summary says 1 blocked");
});

test("a blocked player without a username is unblocked by its ref and named Player", async () => {
	const sent = [];
	const blockedNote = el();
	const scope = pageScope({
		friendAction: async (...args) => { sent.push(args.slice(1)); return { status: 200 }; },
		loadBlocked: async () => {},
		blockedList: el(), noBlocked: el(), blockedNote, BLOCKED_COUNT: 1, showState: () => {}
	});
	await run("handleUnblock", scope, { player: { username: null, ref: "r123" }, button: el({ closest: () => ({ remove() {} }) }) });
	assert.deepEqual(sent, [["unblock", undefined, "r123"]]);
	assert.equal(blockedNote.innerText, "Player is unblocked.");
});

test("after an Unblock focus goes to the next row's Unblock, the last row's when it was the last, or the note when none are left", async () => {
	for (const [rows, picked, want] of [[3, 0, 1], [3, 2, 1], [1, 0, "note"]]) { // want: THE NAME OF THE ROW WHOSE BUTTON GETS FOCUS
		const list = Array.from({ length: rows }, (_, i) => ({ button: el({ name: i }), remove() { list.splice(list.indexOf(this), 1); } }));
		const blockedList = el({ children: list });
		const blockedNote = el();
		const scope = pageScope({ friendAction: async () => ({ status: 200 }), loadBlocked: async () => {}, blockedList, noBlocked: el(), blockedNote, BLOCKED_COUNT: rows, showState: () => {} });
		scope.document = { activeElement: null }; // THE REMOVED BUTTON TOOK FOCUS WITH IT
		const row = list[picked];
		await run("handleUnblock", scope, { player: { username: "a" }, button: el({ closest: () => row }) });
		const focused = [...list.map((item) => item.button), blockedNote].filter((item) => item.focused);
		assert.deepEqual(focused, [want === "note" ? blockedNote : list.find((item) => item.button.name === want).button], `${rows} rows, Unblock ${picked}`);
	}
});

test("a refused Unblock gives focus back to its button, unless the player moved on", async () => {
	for (const [active, want] of [[null, true], [{ id: "elsewhere" }, undefined]]) {
		const button = el({ closest: () => ({ remove() {} }) });
		const scope = pageScope({ friendAction: async () => ({ status: 500 }), blockedList: el(), noBlocked: el(), blockedNote: el(), BLOCKED_COUNT: 1, showState: () => {} });
		scope.document = { activeElement: active };
		await run("handleUnblock", scope, { player: { username: "a" }, button });
		assert.equal(button.focused, want);
		assert.equal(button.disabled, false);
	}
});

/** startSaving() through the real autosave.js, the page's other functions on stubs, on a mocked setTimeout so the waits don't ride on the machine's load */
async function realSaving(t, over = {}) {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const { saveOnChange } = await import("../../src/js/pages/settings/autosave.js");
	const rig = savingRig({ saveOnChange, ...over });
	rig.scope.SAVES = rig.saves;
	return rig;
}

test("a flip of the piece statuses back and forth sends once, after its wait, through the real autosave", async (t) => {
	const rig = await realSaving(t);
	run("markSaved", rig.scope);
	for (const value of ["badges", "effects", "badges"]) {
		rig.scope.setRadio("status_display", value);
		rig.scope.statusField.fire("change");
	}
	await wait(t, 799);
	assert.deepEqual(rig.scope.calls.requests, [], "still inside the 800ms wait");
	await wait(t, 1);
	assert.deepEqual(rig.scope.calls.requests, [{ url: "/api/user/settings/status-display", method: "PUT", body: { status_display: "badges" } }]);
	assert.equal(rig.scope.uxNote.textContent, "Saved");
});

test("a refused save before the settings load puts the control back as the page showed it, with the reason", async (t) => {
	const rig = await realSaving(t, { response: { status: 500 } });
	const failures = [];
	const fail = (error) => failures.push(error);
	process.on("unhandledRejection", fail);
	try {
		rig.scope.setRadio("ai_color", "b");
		rig.scope.aiColorField.fire("change");
		const pushTurn = rig.scope.notifyBoxes.find((box) => box.dataset.field === "push_turn");
		pushTurn.checked = false; // ON IN THE MARKUP
		pushTurn.fire("change");
		await wait(t, 600);
		assert.deepEqual(failures, []);
		assert.equal(rig.scope.aiColorNote.textContent, "Couldn't save. Try again");
		assert.equal(rig.scope.checkedValue("ai_color"), "alternate");
		assert.equal(rig.scope.notifySettingNote.textContent, "Push when it's your turn: Couldn't save. Try again");
		assert.equal(pushTurn.checked, true, "not unticked");
	} finally {
		process.off("unhandledRejection", fail);
	}
});

/** loadSettings() on a savingRig, with the account's settings answering slowly */
function loadOn(rig, settings) {
	const synced = [];
	Object.assign(rig.scope, {
		SAVES: rig.saves,
		getUserGameData: async () => ({ status: 200, games_finished: 1, settings }),
		syncLanguage: () => {}, gamesFinished: el(),
		syncTheme: (account) => synced.push(account)
	});
	rig.scope.showNotify = (boxes, loaded) => run("showNotify", rig.scope, { notifyBoxes: boxes, settings: loaded });
	return { synced, loaded: run("loadSettings", rig.scope, { playerId: "p1", levelsLoaded: Promise.resolve() }).then(() => run("markSaved", rig.scope)) };
}

test("a slow load doesn't undo what the player already changed, and what they didn't change takes the account's", async () => {
	const rig = savingRig();
	rig.scope.setRadio("chat", "off");
	rig.scope.chatField.fire("change");
	const email = rig.scope.notifyBoxes.find((box) => box.dataset.field === "email_turn");
	email.checked = true;
	email.fire("change");
	const { loaded } = loadOn(rig, { ai_level: 1300, ai_color: "b", friend_color: "random", chat: "quick", status_display: "badges", email_turn: false, push_turn: false });
	await loaded;
	assert.equal(rig.scope.checkedValue("chat"), "off");
	assert.equal(email.checked, true);
	assert.equal(rig.options.chat.savedValue, "on", "the change still differs from the saved value, so its save still goes");
	assert.equal(rig.options.email_turn.savedValue, "false");
	assert.equal(rig.scope.checkedValue("ai_color"), "b");
	assert.equal(rig.scope.checkedValue("status_display"), "badges");
	assert.equal(rig.scope.notifyBoxes.find((box) => box.dataset.field === "push_turn").checked, false);
	assert.equal(rig.options.status.savedValue, "badges");
});

test("a change refused & put back before a slow load is no change: the account's value shows", async () => {
	const rig = savingRig();
	rig.scope.setRadio("chat", "off");
	rig.scope.chatField.fire("change");
	rig.scope.setRadio("chat", "on"); // AUTOSAVE PUT THE MARKUP'S VALUE BACK AFTER A REFUSAL
	const { loaded } = loadOn(rig, { ai_level: 1300, chat: "quick" });
	await loaded;
	assert.equal(rig.scope.checkedValue("chat"), "quick");
	assert.equal(rig.options.chat.savedValue, "quick");
});

test("a start change refused before a slow load, with the bot list empty when the page started, is no change: the account's values show", async (t) => {
	const rig = await realSaving(t, { aiLevelSelect: el({ value: "" }), LEVELS: null, response: { status: 500 } }); // NO OPTIONS YET WHEN startSaving() RUNS
	rig.scope.aiLevelSelect.value = "1300"; // THE LEVELS CAME, THEIR DEFAULT PICKED
	run("levelsIn", rig.scope, { levels: { levels: [] } });
	rig.scope.setRadio("ai_color", "b");
	rig.scope.aiColorField.fire("change");
	await wait(t, 600);
	assert.equal(rig.scope.checkedValue("ai_color"), "alternate", "put back after the refusal");
	const { loaded } = loadOn(rig, { ai_level: 1700, ai_color: "w", friend_color: "random", chat: "on" });
	await loaded;
	assert.equal(rig.scope.aiLevelSelect.value, "1700");
	assert.equal(rig.scope.checkedValue("ai_color"), "w");
	assert.equal(rig.scope.checkedValue("friend_color"), "random");
	assert.equal(rig.saves.start.touched, false);
	assert.equal(rig.saves.start.saved(), JSON.stringify({ ai_level: "1700", ai_color: "w", friend_color: "random" }));
});

test("the start settings put back before the levels load leave the bot dropdown alone", () => {
	const rig = savingRig({ aiLevelSelect: require("../helpers/settingsPage.js").el({ value: "1300" }) });
	rig.options.start.write(JSON.stringify({ ai_level: "", ai_color: "w", friend_color: "b" }));
	assert.equal(rig.scope.aiLevelSelect.value, "1300");
	assert.equal(rig.scope.checkedValue("ai_color"), "w");
});

test("a theme picked before the load lands isn't sent again by the account sync", async () => {
	const rig = savingRig();
	rig.scope.setRadio("theme", "test-set");
	rig.scope.themeTiles.fire("change");
	const { synced, loaded } = loadOn(rig, { ai_level: 1300, theme: "classic" });
	await loaded;
	assert.deepEqual(synced, [], "autosave sends the pick; the sync would PUT it a second time");
	assert.equal(rig.scope.checkedValue("theme"), "test-set");
	const untouched = savingRig();
	const other = loadOn(untouched, { ai_level: 1300, theme: "classic" });
	await other.loaded;
	assert.deepEqual(other.synced, ["classic"]);
});

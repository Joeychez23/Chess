/*
 *  backButton.test.js  --  chess frontend tests
 *	The installed app's Back button (pages/utils/backButton.js on stubs): hidden in a browser tab, shown when installed, dimmed
 *	with nowhere to go, a press runs the page's leave steps then goes back once, worked out again when the page is restored
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { backState, startBackButton } = require("../../src/js/pages/utils/backButton.js");

// A #siteBack STUB: ATTRIBUTES, hidden & ONE click HANDLER
function stubButton() {
	const attrs = {};
	return {
		hidden: true,
		handlers: {},
		setAttribute(k, v) { attrs[k] = String(v); },
		removeAttribute(k) { delete attrs[k]; },
		getAttribute(k) { return k in attrs ? attrs[k] : null; },
		addEventListener(type, fn) { this.handlers[type] = fn; },
		click() { this.handlers.click?.(); },
	};
}

// A WINDOW STUB. standalone: "ios" | "display" | false
function stubWin({ standalone = false, length = 2, navigation, calls = [] } = {}) {
	const win = {
		handlers: {},
		navigator: { standalone: standalone == "ios" ? true : undefined },
		matchMedia: () => ({ matches: standalone == "display" }),
		history: { length, back() { calls.push("back"); } },
		addEventListener(type, fn) { this.handlers[type] = fn; },
	};
	if (navigation !== undefined) { win.navigation = navigation; }
	return win;
}

function stubDoc(btn) {
	return { getElementById: (id) => (id == "siteBack" ? btn : null) };
}

test("backState: not installed hides the button", () => {
	assert.equal(backState({ standalone: false, canGoBack: true }).hidden, true);
});

test("backState: installed with somewhere to go shows it enabled", () => {
	assert.deepEqual(backState({ standalone: true, canGoBack: true }), { hidden: false, disabled: false });
});

test("backState: installed with nowhere to go shows it dimmed", () => {
	assert.deepEqual(backState({ standalone: true, canGoBack: false }), { hidden: false, disabled: true });
});

test("in a browser tab the button stays hidden", () => {
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin() });
	assert.equal(btn.hidden, true);
});

test("installed on iOS the button shows", () => {
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "ios" }) });
	assert.equal(btn.hidden, false);
});

test("installed elsewhere (display-mode standalone) the button shows", () => {
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "display" }) });
	assert.equal(btn.hidden, false);
	assert.equal(btn.getAttribute("aria-disabled"), null);
});

test("a press goes back once", () => {
	const calls = [];
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "display", calls }) });
	btn.click();
	assert.deepEqual(calls, ["back"]);
});

test("a press with nowhere to go does nothing, and the button says so to a screen reader", () => {
	const calls = [];
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "display", length: 1, calls }), beforeLeave: () => calls.push("beforeLeave") });
	assert.equal(btn.getAttribute("aria-disabled"), "true");
	assert.equal(btn.getAttribute("disabled"), null);
	btn.click();
	assert.deepEqual(calls, []);
});

test("on a board page the leave steps run before going back", () => {
	const calls = [];
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "display", calls }), beforeLeave: () => calls.push("beforeLeave") });
	btn.click();
	assert.deepEqual(calls, ["beforeLeave", "back"]);
});

test("the Navigation API decides when it is there", () => {
	const disabled = (opts) => {
		const btn = stubButton();
		startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "display", ...opts }) });
		return btn.getAttribute("aria-disabled") == "true";
	};
	assert.equal(disabled({ navigation: { canGoBack: false }, length: 5 }), true);
	assert.equal(disabled({ navigation: { canGoBack: true }, length: 1 }), false);
	assert.equal(disabled({ navigation: {}, length: 1 }), true); // NO BOOLEAN: FALLS BACK TO HISTORY
	assert.equal(disabled({ navigation: {}, length: 2 }), false);
	assert.equal(disabled({ length: 1 }), true);
	assert.equal(disabled({ length: 2 }), false);
});

test("a page without the button is left alone", () => {
	const calls = [];
	const win = stubWin({ standalone: "display", calls });
	assert.doesNotThrow(() => startBackButton({ doc: stubDoc(null), win, beforeLeave: () => calls.push("beforeLeave") }));
	assert.deepEqual(calls, []);
	assert.deepEqual(win.handlers, {});
});

test("a browser without matchMedia or the Navigation API doesn't throw", () => {
	const btn = stubButton();
	const win = { navigator: {}, history: { length: 1, back() {} } };
	assert.doesNotThrow(() => startBackButton({ doc: stubDoc(btn), win }));
	assert.equal(btn.hidden, true);
});

test("a display-mode change works the state out again", () => {
	const btn = stubButton();
	const mq = { matches: false, addEventListener(type, fn) { this.handlers = { [type]: fn }; } };
	const win = stubWin();
	win.matchMedia = () => mq;
	startBackButton({ doc: stubDoc(btn), win });
	assert.equal(btn.hidden, true);
	mq.matches = true;
	mq.handlers.change();
	assert.equal(btn.hidden, false);
});

test("a page restored from the back/forward cache works its state out again", () => {
	const btn = stubButton();
	const win = stubWin({ standalone: "display", length: 1 });
	startBackButton({ doc: stubDoc(btn), win });
	assert.equal(btn.getAttribute("aria-disabled"), "true");
	win.history.length = 3;
	win.handlers.pageshow();
	assert.equal(btn.getAttribute("aria-disabled"), null);
});

test("a page that starts the button twice still goes back once", () => {
	const calls = [];
	const btn = stubButton();
	const win = stubWin({ standalone: "ios", calls });
	let wired = 0;
	const add = btn.addEventListener;
	btn.addEventListener = function (type, fn) { wired++; add.call(this, type, fn); };
	startBackButton({ doc: stubDoc(btn), win });
	startBackButton({ doc: stubDoc(btn), win });
	assert.equal(wired, 1);
	btn.click();
	assert.deepEqual(calls, ["back"]);
});

test("opened in a tab again, the button hides again", () => {
	const btn = stubButton();
	const mode = { matches: true, addEventListener(type, fn) { this.change = fn; } };
	const win = stubWin();
	win.matchMedia = () => mode;
	startBackButton({ doc: stubDoc(btn), win });
	assert.equal(btn.hidden, false);
	mode.matches = false;
	mode.change();
	assert.equal(btn.hidden, true);
});

test("a page whose document or window is only half there is left alone", () => {
	const btn = stubButton();
	assert.doesNotThrow(() => startBackButton({ doc: {}, win: {} })); // NO getElementById
	assert.doesNotThrow(() => startBackButton({ doc: stubDoc(btn), win: {} })); // NO history, navigator OR matchMedia
	assert.equal(btn.hidden, true);
	assert.doesNotThrow(() => startBackButton({ doc: stubDoc(stubButton()), win: undefined })); // NO window AT ALL
});

test("a second tap while the page is leaving doesn't go back twice", () => {
	const calls = [];
	const btn = stubButton();
	const win = stubWin({ standalone: "ios", calls });
	startBackButton({ doc: stubDoc(btn), win });
	btn.click();
	btn.click();
	assert.deepEqual(calls, ["back"]);
	win.handlers.pageshow(); // BACK ON THIS PAGE (THE BACK/FORWARD CACHE): THE BUTTON WORKS AGAIN
	btn.click();
	assert.deepEqual(calls, ["back", "back"]);
});

test("leave steps that throw don't keep the page from going back", () => {
	const calls = [];
	const btn = stubButton();
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "ios", calls }), beforeLeave() { throw new Error("socket gone"); } });
	assert.throws(() => btn.click(), /socket gone/);
	assert.deepEqual(calls, ["back"]);
});

test("the button notices history changing under it, where the browser says so", () => {
	const btn = stubButton();
	const navigation = { canGoBack: false, addEventListener(type, fn) { this[type] = fn; } };
	startBackButton({ doc: stubDoc(btn), win: stubWin({ standalone: "ios", navigation }) });
	assert.equal(btn.getAttribute("aria-disabled"), "true");
	navigation.canGoBack = true;
	navigation.currententrychange();
	assert.equal(btn.getAttribute("aria-disabled"), null);
});

test("a button the page shows by mistake is hidden again in a browser tab", () => {
	const btn = stubButton();
	btn.hidden = false;
	startBackButton({ doc: stubDoc(btn), win: stubWin() });
	assert.equal(btn.hidden, true);
});

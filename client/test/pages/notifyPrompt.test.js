/*
 *  notifyPrompt.test.js  --  chess frontend tests
 *	Home's push prompt (client/src/js/pages/home/notifyPrompt.js): shown only while push is off on this device & not dismissed,
 *	the button turns push on, Not now hides it for good, iOS outside a home-screen app gets the Add to Home Screen line.
 *	The DOM, navigator, Notification, fetch & localStorage are stubbed by hand
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

/** A bare element: text, class, children, listeners & click() */
function element(tag) {
	const listeners = {};
	return {
		tag, textContent: "", className: "", children: [], hidden: false, disabled: false,
		addEventListener: (type, listener) => { listeners[type] = listener; },
		append(...children) { this.children.push(...children); },
		replaceChildren(...children) { this.children = children; },
		click: () => listeners.click?.(),
		set innerHTML(_) { throw new Error("innerHTML used"); }
	};
}
const all = (node) => [node, ...node.children.flatMap(all)];
const buttons = (container) => all(container).filter((node) => node.tag === "button");
const text = (container) => all(container).map((node) => node.textContent).join(" ");
const settle = () => new Promise((resolve) => setImmediate(resolve));

let seen;
/** A browser whose push is in this state; saving the subscription answers saveStatus */
function browser({ permission = "default", askAnswer = "granted", key = "AQIDBA", ios = false, saveStatus = 200, stored = {} } = {}) {
	seen = { requestPermission: 0, register: 0, saved: 0, store: { ...stored } };
	let current = null;
	const subscription = { endpoint: "https://fcm.googleapis.com/x", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { current = null; } };
	const registration = { pushManager: { getSubscription: async () => current, subscribe: async () => (current = subscription) } };
	let registered = false;
	put("navigator", {
		userAgent: ios ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" : "Mozilla/5.0 Chrome/130",
		platform: ios ? "iPhone" : "Linux", maxTouchPoints: ios ? 5 : 0, standalone: false,
		serviceWorker: {
			register: async () => { seen.register++; registered = true; return registration; },
			getRegistration: async () => (registered ? registration : undefined),
			get ready() { return Promise.resolve(registration); }
		}
	});
	if (ios) { delete globalThis.PushManager; } else { put("PushManager", function PushManager() {}); }
	put("Notification", { permission, requestPermission: async () => { seen.requestPermission++; globalThis.Notification.permission = askAnswer; return askAnswer; } });
	put("matchMedia", () => ({ matches: false }));
	put("document", { createElement: element });
	put("localStorage", { getItem: (name) => seen.store[name] ?? null, setItem: (name, value) => { seen.store[name] = String(value); } });
	put("fetch", async (url) => {
		const answer = (status, body) => ({ status, ok: status < 400, json: async () => body });
		if (url === "/api/notify/key") { return answer(200, { status: 200, key }); }
		if (url === "/api/notify/push") { seen.saved++; return answer(saveStatus, { status: saveStatus }); }
		return answer(200, { status: 200 });
	});
}

const { startNotifyPrompt } = require("../../src/js/pages/home/notifyPrompt.js");
beforeEach(() => browser());

/** The prompt drawn into a fresh container */
async function prompt() {
	const container = element("div");
	await startNotifyPrompt(container);
	return container;
}

test("the Home button shows only in state off and not after it was dismissed", async () => {
	let container = await prompt();
	assert.deepEqual(buttons(container).map((button) => button.textContent), ["Notify me when it's my turn", "Not now"]);
	assert.equal(container.hidden, false);
	for (const setup of [{ permission: "denied" }, { key: null }, { stored: { "notify-prompt-dismissed": "1" } }]) {
		browser(setup);
		container = await prompt();
		assert.deepEqual(container.children, [], JSON.stringify(setup));
		assert.equal(container.hidden, true);
	}
	browser({ permission: "granted" }); // ON ALREADY
	await navigator.serviceWorker.register();
	await (await navigator.serviceWorker.getRegistration()).pushManager.subscribe();
	container = await prompt();
	assert.deepEqual(container.children, []);
});

test("drawing the prompt asks for no permission and registers nothing", async () => {
	await prompt();
	assert.equal(seen.requestPermission, 0);
	assert.equal(seen.register, 0);
});

test("pressing it turns push on and removes it; Not now removes it for good", async () => {
	let container = await prompt();
	buttons(container)[0].click();
	await settle(); await settle();
	assert.equal(seen.requestPermission, 1);
	assert.equal(seen.saved, 1);
	assert.deepEqual(container.children, []);
	assert.equal(container.hidden, true);

	browser();
	container = await prompt();
	buttons(container)[1].click();
	assert.deepEqual(container.children, []);
	assert.equal(seen.store["notify-prompt-dismissed"], "1");
	assert.equal(seen.requestPermission, 0);
	assert.deepEqual((await prompt()).children, []);
});

test("saying no to the browser's prompt removes it", async () => {
	browser({ askAnswer: "denied" });
	const container = await prompt();
	buttons(container)[0].click();
	await settle(); await settle();
	assert.deepEqual(container.children, []);
});

test("a failed turn-on keeps the button and says to try again", async () => {
	browser({ saveStatus: 500 });
	const container = await prompt();
	buttons(container)[0].click();
	await settle(); await settle();
	assert.equal(buttons(container).length, 2);
	assert.equal(buttons(container)[0].disabled, false);
	assert.match(text(container), /Couldn't turn on notifications\. Try again\./);
});

test("closing the browser's prompt keeps the button with no error", async () => {
	browser({ askAnswer: "default" });
	const container = await prompt();
	buttons(container)[0].click();
	await settle(); await settle();
	assert.equal(buttons(container).length, 2);
	assert.equal(buttons(container)[0].disabled, false);
	assert.doesNotMatch(text(container), /Couldn't/);
});

test("ios-install shows the Add to Home Screen line with a Not now that hides it for good", async () => {
	browser({ ios: true });
	const container = await prompt();
	assert.deepEqual(buttons(container).map((button) => button.textContent), ["Not now"]);
	assert.match(text(container).trim(), /^Add this site to your Home Screen to get notifications: Share, then Add to Home Screen\. Not now$/);
	assert.equal(container.hidden, false);
	buttons(container)[0].click();
	assert.deepEqual(container.children, []);
	assert.equal(container.hidden, true);
	assert.equal(seen.store["notify-prompt-dismissed"], "1");
	assert.equal(seen.requestPermission, 0);
	assert.deepEqual((await prompt()).children, []);
});

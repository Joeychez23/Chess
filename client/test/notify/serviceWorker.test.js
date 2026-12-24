/*
 *  serviceWorker.test.js  --  chess frontend tests
 *	The service worker (client/src/sw.js): a push shows a notification, a click focuses or opens its page, and nothing else
 *	is handled (no fetch, no cache). Its source runs with a stubbed self
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, strictFunction } = require("../helpers/source.js");

const source = readSrc("sw.js");
const ORIGIN = "https://chess.example";

/** Runs the worker against a fake self with these open tabs; returns its listeners & what it did */
function worker(tabs = []) {
	const listeners = {};
	const seen = { shown: [], opened: [], focused: [] };
	const self = {
		location: new URL(`${ORIGIN}/sw.js`),
		addEventListener: (type, listener) => { listeners[type] = listener; },
		registration: { showNotification: async (title, options) => { seen.shown.push({ title, options }); } },
		clients: {
			matchAll: async (options) => { seen.matchAll = options; return tabs.map((url) => ({ url, focus: async () => { seen.focused.push(url); } })); },
			openWindow: async (url) => { seen.opened.push(url); }
		}
	};
	strictFunction("self", source)(self);
	return { listeners, seen };
}

/** Fires an event at the worker & waits for its waitUntil */
async function fire(listener, event) {
	let wait;
	listener({ ...event, waitUntil: (promise) => { wait = promise; } });
	await wait;
}
const pushEvent = (data) => ({ data });
const payload = (value) => ({ json: () => JSON.parse(typeof value === "string" ? value : JSON.stringify(value)) });
const click = (url) => {
	const notification = { data: { url }, closed: false, close() { this.closed = true; } };
	return { notification };
};

test("the worker handles push and notificationclick and no fetch", () => {
	const { listeners } = worker();
	assert.deepEqual(Object.keys(listeners).sort(), ["notificationclick", "push"]);
	assert.ok(!/addEventListener\(\s*["']fetch/.test(source));
	assert.ok(!/caches\./.test(source));
});

test("a push shows a notification with the payload's title, body and tag", async () => {
	const { listeners, seen } = worker();
	await fire(listeners.push, pushEvent(payload({ title: "Chess", body: "It's your move against Bob", url: "/play/g1", tag: "g1" })));
	assert.equal(seen.shown.length, 1);
	assert.equal(seen.shown[0].title, "Chess");
	assert.equal(seen.shown[0].options.body, "It's your move against Bob");
	assert.equal(seen.shown[0].options.tag, "g1");
	assert.deepEqual(seen.shown[0].options.data, { url: "/play/g1" });
});

test("a push with no data or broken JSON shows a plain 'Chess' notification instead of throwing", async () => {
	for (const data of [null, undefined, payload("{not json"), payload("5"), payload("null")]) {
		const { listeners, seen } = worker();
		await fire(listeners.push, pushEvent(data));
		assert.equal(seen.shown.length, 1);
		assert.equal(seen.shown[0].title, "Chess");
		assert.equal(seen.shown[0].options.tag, undefined);
		assert.deepEqual(seen.shown[0].options.data, { url: "/" });
	}
});

test("clicking focuses a tab already on that game", async () => {
	const { listeners, seen } = worker(["https://chess.example/", "https://chess.example/play/g1"]);
	const event = click("/play/g1");
	await fire(listeners.notificationclick, event);
	assert.equal(event.notification.closed, true);
	assert.deepEqual(seen.matchAll, { type: "window", includeUncontrolled: true });
	assert.deepEqual(seen.focused, ["https://chess.example/play/g1"]);
	assert.deepEqual(seen.opened, []);
});

test("clicking opens the game when no tab has it", async () => {
	const { listeners, seen } = worker(["https://chess.example/", "https://chess.example/play/g2"]);
	await fire(listeners.notificationclick, click("/play/g1"));
	assert.deepEqual(seen.focused, []);
	assert.deepEqual(seen.opened, ["/play/g1"]);
});

test("a url that isn't a path on this site opens Home", async () => {
	const tricks = [
		"/\t/evil.example", "/\n/evil.example", "/\r/evil.example", "/\r\\evil.example", "/\t\\evil.example", "\t//evil.example",
		"/\t\n\r/evil.example", "/\\\\evil.example", "/\\/evil.example", "\\\\evil.example", "\\/evil.example", " //evil.example"
	];
	for (const url of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "play/g1", 5, undefined, "/.//evil.example", "/..//evil.example", "/%2e//evil.example", ...tricks]) {
		const { listeners, seen } = worker();
		await fire(listeners.notificationclick, click(url));
		assert.deepEqual(seen.opened, ["/"], String(url));
	}
	const { listeners, seen } = worker();
	await fire(listeners.push, pushEvent(payload({ title: "Chess", url: "//evil.example/x" })));
	assert.deepEqual(seen.shown[0].options.data, { url: "/" });
});

test("whatever a click opens or focuses is on the worker's own origin", async () => {
	const pieces = ["/", "\\", "\t", "\n", "\r", "\x00", "\x0b", "\x0c", " ", ":", "@", ".", "%2f", "%5c", "evil.example", "?", "#", "play", "javascript:"];
	const seed = Number(process.env.SW_SEED) || 1 + Date.now() % 2147483646; // A FAILURE PRINTS ITS SEED: SW_SEED=<seed> RUNS THE SAME 3000 URLS AGAIN
	let state = seed;
	const random = () => (state = (state * 48271) % 2147483647) / 2147483647; // PARK-MILLER, SEEDED
	const pick = () => pieces[Math.floor(random() * pieces.length)];
	for (let run = 0; run < 3000; run++) {
		const url = Array.from({ length: 1 + Math.floor(random() * 8) }, pick).join("");
		const { listeners, seen } = worker([`${ORIGIN}/`, `${ORIGIN}/play/g1`]);
		const which = `${JSON.stringify(url)} (SW_SEED=${seed})`;
		await fire(listeners.notificationclick, click(url));
		for (const target of [...seen.opened, ...seen.focused]) {
			assert.equal(new URL(target, `${ORIGIN}/sw.js`).origin, ORIGIN, which);
		}
		assert.equal(seen.opened.length + seen.focused.length, 1, which);
	}
});

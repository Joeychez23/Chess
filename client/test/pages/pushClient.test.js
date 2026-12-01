/*
 *  pushClient.test.js  --  chess frontend tests
 *	The push client (client/src/js/notify/push.js): the device's push state, turning push on & off, and that loading it asks
 *	for nothing. navigator, Notification, PushManager, matchMedia & fetch are stubbed by hand
 *
 */

const { test, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");

const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

/** A browser with these traits; every call is recorded on the returned object */
function browser({
	ua = "Mozilla/5.0 (X11; Linux x86_64) Chrome/130", platform = "Linux x86_64", touch = 0, standalone, displayStandalone = false,
	serviceWorker = true, pushManager = true, permission = "default", askAnswer = "granted", key = "AQIDBA", subscribed = false,
	saveStatus = 200, subscribedKey = [1, 2, 3, 4], askRejects = false, readyHangs = false, checkAnswer
} = {}) {
	const seen = { requestPermission: 0, register: [], subscribe: [], fetch: [], unsubscribe: 0, fetchesBeforeAsk: null, fetchesBeforeUnsubscribe: null };
	let current = null;
	let registered = subscribed;
	/** A subscription made with these key bytes (its options.applicationServerKey is an ArrayBuffer, as in a browser) */
	const subscriptionFor = (bytes) => {
		const endpoint = `https://fcm.googleapis.com/fcm/send/abc${String(bytes) === "1,2,3,4" ? "" : `-${bytes.join("-")}`}`; // ANOTHER KEY, ANOTHER ENDPOINT
		const made = {
			endpoint,
			options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(bytes).buffer },
			toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "p256", auth: "au" } }),
			unsubscribe: async () => { seen.unsubscribe++; seen.fetchesBeforeUnsubscribe ??= seen.fetch.length; if (current === made) { current = null; } return true; }
		};
		return made;
	};
	if (subscribed) { current = subscriptionFor(subscribedKey); }
	const registration = {
		pushManager: {
			getSubscription: async () => current,
			subscribe: async (options) => {
				seen.subscribe.push(options);
				const wanted = [...options.applicationServerKey];
				if (current && String([...new Uint8Array(current.options.applicationServerKey)]) !== String(wanted)) {
					throw Object.assign(new Error("A subscription with a different applicationServerKey already exists"), { name: "InvalidStateError" });
				}
				current = current || subscriptionFor(wanted);
				return current;
			}
		}
	};
	const nav = { userAgent: ua, platform, maxTouchPoints: touch };
	if (standalone !== undefined) { nav.standalone = standalone; }
	if (serviceWorker) {
		nav.serviceWorker = {
			register: async (url, options) => { seen.register.push([url, options]); registered = true; return registration; },
			getRegistration: async () => (registered ? registration : undefined),
			get ready() { return readyHangs ? new Promise(() => {}) : Promise.resolve(registration); }
		};
	}
	put("navigator", nav);
	put("PushManager", pushManager ? function PushManager() {} : undefined);
	if (!pushManager) { delete globalThis.PushManager; }
	put("Notification", { permission, requestPermission: async () => {
		seen.requestPermission++;
		seen.fetchesBeforeAsk ??= seen.fetch.length;
		if (askRejects) { throw new Error("Permission request refused in this context"); }
		globalThis.Notification.permission = askAnswer;
		return askAnswer;
	} });
	put("matchMedia", (query) => ({ matches: displayStandalone && query === "(display-mode: standalone)" }));
	put("fetch", async (url, options = {}) => {
		seen.fetch.push({ url, method: options.method || "GET", body: options.body && JSON.parse(options.body), headers: options.headers });
		const answer = (status, body) => ({ status, ok: status < 400, json: async () => body });
		if (url === "/api/notify/key") { return answer(200, { status: 200, key }); }
		if (url === "/api/notify/push") { return answer(saveStatus, { status: saveStatus, message: saveStatus === 200 ? "Saved" : "Unknown push service" }); }
		if (url === "/api/notify/push/remove") { return answer(200, { status: 200, message: "Removed" }); }
		if (url === "/api/notify/push/check" && checkAnswer === "throws") { throw new TypeError("Failed to fetch"); }
		if (url === "/api/notify/push/check" && checkAnswer) { return answer(checkAnswer.status, checkAnswer); }
		return answer(404, { status: 404 });
	});
	return seen;
}

// LOADED WITH EVERY API A SPY, SO THE LOAD ITSELF IS SEEN
const loadSpy = browser();
const { pushState, turnOnPush, turnOffPush, removeThisDevice } = require("../../src/js/notify/push.js");
const loadCalls = { ...loadSpy, register: [...loadSpy.register], fetch: [...loadSpy.fetch] };
beforeEach(() => browser());

test("loading the module asks for no permission and registers nothing", () => {
	assert.equal(loadCalls.requestPermission, 0);
	assert.deepEqual(loadCalls.register, []);
	assert.deepEqual(loadCalls.fetch, []);
});

test("the state is unsupported without a service worker, PushManager or a server key", async () => {
	browser({ serviceWorker: false });
	assert.equal(await pushState(), "unsupported");
	browser({ pushManager: false });
	assert.equal(await pushState(), "unsupported");
	browser({ key: null });
	assert.equal(await pushState(), "unsupported");
	browser();
	assert.equal(await pushState(), "off");
});

test("an iPhone or iPad in Safari outside a home-screen app is ios-install; inside one it is off", async () => {
	const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
	const ipad = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
	const ipadAsMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
	// SAFARI OUTSIDE A HOME-SCREEN APP HAS NO PushManager
	for (const [ua, platform, touch] of [[iphone, "iPhone", 5], [ipad, "iPad", 5], [ipadAsMac, "MacIntel", 5]]) {
		browser({ ua, platform, touch, standalone: false, pushManager: false });
		assert.equal(await pushState(), "ios-install", ua);
		browser({ ua, platform, touch, standalone: true });
		assert.equal(await pushState(), "off", ua);
		browser({ ua, platform, touch, displayStandalone: true });
		assert.equal(await pushState(), "off", ua);
	}
	browser({ ua: ipadAsMac, platform: "MacIntel", touch: 0 }); // A REAL MAC
	assert.equal(await pushState(), "off");
	browser({ ua: iphone, platform: "iPhone", touch: 5, standalone: false, pushManager: false, key: null });
	assert.equal(await pushState(), "unsupported");
});

test("a denied permission is denied and nothing is registered", async () => {
	let seen = browser({ permission: "denied", askAnswer: "denied" });
	assert.equal(await pushState(), "denied");
	assert.equal(await turnOnPush(), "denied");
	assert.deepEqual(seen.register, []);
	assert.deepEqual(seen.subscribe, []);
	seen = browser({ askAnswer: "denied" }); // THE PLAYER SAYS NO TO THE PROMPT
	assert.equal(await turnOnPush(), "denied");
	assert.equal(seen.requestPermission, 1);
	assert.deepEqual(seen.register, []);
	assert.ok(!seen.fetch.some((call) => call.url === "/api/notify/push"));
});

test("pushState asks for no permission and registers nothing", async () => {
	const seen = browser();
	assert.equal(await pushState(), "off");
	assert.equal(seen.requestPermission, 0);
	assert.deepEqual(seen.register, []);
});

test("turning on registers /sw.js, subscribes with the server's key and posts the subscription", async () => {
	const seen = browser();
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.requestPermission, 1);
	assert.deepEqual(seen.register, [["/sw.js", { scope: "/" }]]);
	assert.equal(seen.subscribe.length, 1);
	assert.equal(seen.subscribe[0].userVisibleOnly, true);
	assert.ok(seen.subscribe[0].applicationServerKey instanceof Uint8Array);
	assert.deepEqual([...seen.subscribe[0].applicationServerKey], [1, 2, 3, 4]); // "AQIDBA" IS BASE64URL OF 1, 2, 3, 4
	const save = seen.fetch.find((call) => call.url === "/api/notify/push");
	assert.equal(save.method, "POST");
	assert.equal(save.headers["Content-Type"], "application/json");
	assert.deepEqual(save.body, { endpoint: "https://fcm.googleapis.com/fcm/send/abc", expirationTime: null, keys: { p256dh: "p256", auth: "au" } });
	assert.equal(await pushState(), "on");
});

test("a base64url key with - and _ and no padding becomes its bytes", async () => {
	const seen = browser({ key: "-_8" }); // BYTES 251, 255
	await turnOnPush();
	assert.deepEqual([...seen.subscribe[0].applicationServerKey], [251, 255]);
});

test("a server refusal unsubscribes the browser again and reports off", async () => {
	const seen = browser({ saveStatus: 400 });
	assert.equal(await turnOnPush(), "off");
	assert.equal(seen.unsubscribe, 1);
	assert.equal(await pushState(), "off");
});

test("turning off unsubscribes and posts the endpoint", async () => {
	const seen = browser({ permission: "granted", subscribed: true });
	assert.equal(await pushState(), "on");
	assert.equal(await turnOffPush(), "off");
	assert.equal(seen.unsubscribe, 1);
	const remove = seen.fetch.find((call) => call.url === "/api/notify/push/remove");
	assert.equal(remove.method, "POST");
	assert.deepEqual(remove.body, { endpoint: "https://fcm.googleapis.com/fcm/send/abc" });
	assert.equal(seen.requestPermission, 0);
	assert.deepEqual(seen.register, []);
});

test("turning off with no subscription posts nothing and reports off", async () => {
	const seen = browser({ permission: "granted" });
	assert.equal(await turnOffPush(), "off");
	assert.ok(!seen.fetch.some((call) => call.url === "/api/notify/push/remove"));
});

test("turning on asks permission before any fetch", async () => {
	const seen = browser();
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.fetchesBeforeAsk, 0);
	assert.ok(seen.fetch.length > 0);
});

test("a rejected permission request reports the current state instead of throwing", async () => {
	let seen = browser({ askRejects: true });
	assert.equal(await turnOnPush(), "off");
	assert.deepEqual(seen.register, []);
	seen = browser({ askRejects: true, permission: "granted", subscribed: true });
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.unsubscribe, 0);
});

test("a worker that never activates gives up after a bound and reports off", async () => {
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		const seen = browser({ readyHangs: true });
		let result;
		turnOnPush().then((value) => { result = value; });
		for (let i = 0; i < 20 && !seen.register.length; i++) { await new Promise((resolve) => setImmediate(resolve)); }
		assert.equal(seen.register.length, 1);
		await new Promise((resolve) => setImmediate(resolve));
		mock.timers.tick(60 * 1000);
		for (let i = 0; i < 20 && result === undefined; i++) { await new Promise((resolve) => setImmediate(resolve)); }
		assert.equal(result, "off");
		assert.deepEqual(seen.subscribe, []);
	} finally { mock.timers.reset(); }
});

test("a subscription made with an old server key is replaced with one on the current key", async () => {
	const seen = browser({ permission: "granted", subscribed: true, subscribedKey: [9, 9, 9] });
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.unsubscribe, 1);
	assert.equal(seen.subscribe.length, 1);
	assert.deepEqual([...seen.subscribe[0].applicationServerKey], [1, 2, 3, 4]);
	assert.ok(seen.fetch.some((call) => call.url === "/api/notify/push"));
});

test("a subscription on an old key is removed from the server before the new one is made", async () => {
	const seen = browser({ permission: "granted", subscribed: true, subscribedKey: [9, 9, 9] });
	assert.equal(await turnOnPush(), "on");
	const posts = seen.fetch.filter((call) => call.method === "POST").map((call) => [call.url, call.body.endpoint]);
	assert.deepEqual(posts, [["/api/notify/push/remove", "https://fcm.googleapis.com/fcm/send/abc-9-9-9"], ["/api/notify/push", "https://fcm.googleapis.com/fcm/send/abc"]]);
	assert.ok(seen.fetch.slice(0, seen.fetchesBeforeUnsubscribe).some((call) => call.url === "/api/notify/push/remove"), "the remove is posted before the old subscription is unsubscribed");
});

test("a failed remove of the old key's subscription still makes the new one", async () => {
	const seen = browser({ permission: "granted", subscribed: true, subscribedKey: [9, 9, 9] });
	const fetchOk = globalThis.fetch;
	put("fetch", async (url, options) => { if (url === "/api/notify/push/remove") { throw new TypeError("Failed to fetch"); } return fetchOk(url, options); });
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.subscribe.length, 1);
	assert.ok(seen.fetch.some((call) => call.url === "/api/notify/push"));
});

test("a subscription the server dropped reads off and nothing is saved", async () => {
	const seen = browser({ permission: "granted", subscribed: true, checkAnswer: { status: 200, saved: false } });
	assert.equal(await pushState(), "off");
	assert.deepEqual(seen.fetch.map((call) => [call.method, call.url, call.body]), [
		["GET", "/api/notify/key", undefined],
		["POST", "/api/notify/push/check", { endpoint: "https://fcm.googleapis.com/fcm/send/abc" }]
	]);
	assert.equal(seen.unsubscribe, 0);
});

test("a subscription the server still has is not saved again", async () => {
	const seen = browser({ permission: "granted", subscribed: true, checkAnswer: { status: 200, saved: true } });
	assert.equal(await pushState(), "on");
	assert.ok(!seen.fetch.some((call) => call.url === "/api/notify/push"));
});

test("no answer from the check still reads on", async () => {
	for (const checkAnswer of ["throws", { status: 429, message: "Too many requests" }, { status: 500, message: "Broke" }]) {
		const seen = browser({ permission: "granted", subscribed: true, checkAnswer });
		assert.equal(await pushState(), "on", JSON.stringify(checkAnswer));
		assert.ok(!seen.fetch.some((call) => call.url === "/api/notify/push"), JSON.stringify(checkAnswer));
	}
});

test("a subscription already on the current key is kept and saved again", async () => {
	const seen = browser({ permission: "granted", subscribed: true });
	assert.equal(await turnOnPush(), "on");
	assert.equal(seen.unsubscribe, 0);
	assert.ok(seen.fetch.some((call) => call.url === "/api/notify/push"));
});

test("removing this device unsubscribes and posts the endpoint, without the key, a worker or a permission prompt", async () => {
	const seen = browser({ permission: "granted", subscribed: true });
	assert.equal(await removeThisDevice(), undefined);
	assert.equal(seen.unsubscribe, 1);
	assert.deepEqual(seen.fetch.map((call) => [call.method, call.url, call.body]), [["POST", "/api/notify/push/remove", { endpoint: "https://fcm.googleapis.com/fcm/send/abc" }]]);
	assert.deepEqual(seen.register, []);
	assert.equal(seen.requestPermission, 0);
});

test("removing this device with no subscription or no push support fetches and registers nothing", async () => {
	for (const traits of [{ permission: "granted" }, { serviceWorker: false }, { pushManager: false, subscribed: true }]) {
		const seen = browser(traits);
		await removeThisDevice();
		assert.deepEqual(seen.fetch, [], JSON.stringify(traits));
		assert.deepEqual(seen.register, [], JSON.stringify(traits));
		assert.equal(seen.unsubscribe, 0, JSON.stringify(traits));
		assert.equal(seen.requestPermission, 0, JSON.stringify(traits));
	}
});

test("removing this device resolves on a rejected lookup, unsubscribe or post", async () => {
	browser({ subscribed: true });
	navigator.serviceWorker.getRegistration = async () => { throw new Error("SecurityError"); };
	assert.equal(await removeThisDevice(), undefined);
	browser({ subscribed: true });
	const registration = await navigator.serviceWorker.getRegistration("/");
	(await registration.pushManager.getSubscription()).unsubscribe = async () => { throw new Error("unsubscribe failed"); };
	assert.equal(await removeThisDevice(), undefined);
	browser({ subscribed: true });
	put("fetch", async () => { throw new TypeError("Failed to fetch"); });
	assert.equal(await removeThisDevice(), undefined);
});

test("removing this device gives up after 2 seconds when the post hangs", async (t) => {
	browser({ subscribed: true });
	put("fetch", () => new Promise(() => {}));
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let done = false;
	const removing = removeThisDevice().then(() => { done = true; });
	for (let i = 0; i < 10; i++) { await Promise.resolve(); } // LET IT REACH THE HANGING POST
	t.mock.timers.tick(1999);
	await Promise.resolve();
	assert.equal(done, false);
	t.mock.timers.tick(1);
	await removing;
	assert.equal(done, true);
});

/*
 *  push.test.js  --  chess server tests
 *	Sending Push
 *  utils/notify/push.js: which endpoints may be saved & sent to, what a valid subscription is, and what each push service answer becomes.
 *  The send function is a fake, so nothing leaves the machine
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { useConfig } = require("../helpers/testKit.js");
const config = require("../../config.js");
const { validSubscription, sendPush } = require("../../utils/notify/push.js");
const { pushAllowed } = require("../../utils/pushHosts.js");

const KEYS = { p256dh: "BL7ELU24fJTAlH5Kyl8N6BDCac8u8li_U5PIwG963MOvdYs9s7LSzj8x_7v7RFdLZ9Eap50PiiyF5K0TDAis7t0", auth: "juarI8x__VnHvsOgfeAPHg" };
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123secret", keys: KEYS };
const PAYLOAD = { title: "Chess", body: "It's your move against Ann", url: "/play/g1", tag: "g1" };

function statusError(statusCode) { return Object.assign(new Error("Received unexpected response code"), { statusCode, endpoint: SUB.endpoint }); }

describe("pushAllowed", () => {
	test("endpoints on the four push services are allowed", () => {
		for (const endpoint of [
			"https://fcm.googleapis.com/fcm/send/dX1:APA91b",
			"https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
			"https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
			"https://web.push.apple.com/QGuQyavXutnMH"
		]) { assert.equal(pushAllowed(endpoint), true, endpoint); }
	});

	test("http, an IP address, localhost, a look-alike host and a non-URL are refused", () => {
		for (const endpoint of [
			"https://fcm.googleapis.com.evil.example/x", "https://evilfcm.googleapis.com.example", "http://fcm.googleapis.com/x",
			"https://169.254.169.254/", "x", "https://localhost/x", "https://evilfcm.googleapis.com/x", "https://push.apple.com/x",
			"https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com./x", "", null, 42,
			"https://web.push.apple.com.evil.example/x", "https://updates.push.services.mozilla.com.evil.example/x", "https://x.notify.windows.com.evil.example/x"
		]) { assert.equal(pushAllowed(endpoint), false, String(endpoint)); }
	});
});

describe("validSubscription", () => {
	test("a subscription with a missing key, a non-string key or an over-long field is not valid", () => {
		for (const body of [
			null, "x", {}, { endpoint: SUB.endpoint }, { endpoint: SUB.endpoint, keys: { p256dh: KEYS.p256dh } },
			{ endpoint: SUB.endpoint, keys: { p256dh: 1, auth: KEYS.auth } }, { endpoint: SUB.endpoint, keys: { p256dh: KEYS.p256dh, auth: ["a"] } },
			{ endpoint: 7, keys: KEYS }, { endpoint: SUB.endpoint + "a".repeat(1000), keys: KEYS },
			{ endpoint: SUB.endpoint, keys: { p256dh: "a".repeat(201), auth: KEYS.auth } }, { endpoint: SUB.endpoint, keys: { p256dh: KEYS.p256dh, auth: "a".repeat(101) } },
			{ endpoint: "http://169.254.169.254/", keys: KEYS }, { endpoint: SUB.endpoint, keys: { p256dh: "", auth: KEYS.auth } }
		]) { assert.equal(validSubscription(body), null, JSON.stringify(body)); }
	});

	test("a valid subscription comes back with only endpoint and keys", () => {
		const got = validSubscription({ endpoint: SUB.endpoint, expirationTime: null, extra: "x", keys: { ...KEYS, more: "y" } });
		assert.deepEqual(got, SUB);
	});
});

describe("sendPush", () => {
	const logs = [];
	let realError;
	useConfig(config, { pushEnabled: true, vapidPublicKey: "pub", vapidPrivateKey: "priv", vapidSubject: "mailto:a@b.test" });
	beforeEach(() => {
		logs.length = 0;
		realError = console.error;
		console.error = (...args) => { logs.push(args.join(" ")); };
	});
	afterEach(() => { console.error = realError; });

	test("a delivered push answers sent", async () => {
		assert.equal(await sendPush(SUB, PAYLOAD, async () => ({ statusCode: 201 })), "sent");
	});

	test("404 and 410 answer gone", async () => {
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw statusError(404); }), "gone");
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw statusError(410); }), "gone");
	});

	test("any other failure answers failed and logs the host, not the endpoint", async () => {
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw statusError(500); }), "failed");
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw new Error("socket hang up"); }), "failed");
		assert.equal(await sendPush(SUB, PAYLOAD, () => { throw new Error("sync throw"); }), "failed");
		assert.equal(logs.length, 3);
		for (const line of logs) {
			assert.match(line, /fcm\.googleapis\.com/);
			assert.doesNotMatch(line, /abc123secret/);
		}
	});

	test("the payload is the JSON of title, body, url and tag, with a 24 hour TTL", async () => {
		let call;
		await sendPush({ ...SUB, extra: "x" }, { ...PAYLOAD, more: "dropped" }, async (...args) => { call = args; return { statusCode: 201 }; });
		assert.deepEqual(call[0], SUB);
		assert.deepEqual(JSON.parse(call[1]), PAYLOAD);
		assert.equal(call[2].TTL, 24 * 3600);
		assert.equal(call[2].timeout, 10000);
		assert.deepEqual(call[2].vapidDetails, { subject: "mailto:a@b.test", publicKey: "pub", privateKey: "priv" });
	});

	test("the VAPID keys are read from config on each send", async () => {
		let call;
		config.vapidPublicKey = "pub2";
		await sendPush(SUB, PAYLOAD, async (...args) => { call = args; });
		assert.equal(call[2].vapidDetails.publicKey, "pub2");
	});

	test("a null or non-object payload answers failed, sends nothing and never rejects", async () => {
		let sent = 0;
		const send = async () => { sent++; };
		for (const payload of [null, "x", 42]) { assert.equal(await sendPush(SUB, payload, send), "failed", String(payload)); }
		assert.equal(sent, 0);
	});

	test("a subscription whose fields throw when read answers failed and never rejects", async () => {
		const sub = { get endpoint() { throw new Error("getter"); }, keys: KEYS };
		assert.equal(await sendPush(sub, PAYLOAD, async () => {}), "failed");
	});

	test("a failure whose status, code and message throw when read answers failed and never rejects", async () => {
		const boom = () => { throw new Error("getter"); };
		const err = Object.defineProperties({}, { statusCode: { get: boom }, code: { get: boom }, message: { get: boom } });
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw err; }), "failed");
		assert.equal(logs.length, 1);
		assert.match(logs[0], /fcm\.googleapis\.com/);
		assert.doesNotMatch(logs[0], /abc123secret/);
	});

	test("a failure whose code or message cannot become a string answers failed and logs unknown", async () => {
		const badString = { toString() { throw new Error("toString"); } };
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw Object.assign(new Error(""), { code: Symbol("s") }); }), "failed");
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw { message: badString }; }), "failed");
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw { statusCode: badString }; }), "failed");
		assert.equal(logs.length, 3);
		assert.match(logs[0], /Symbol\(s\)$/);
		assert.match(logs[1], /unknown$/);
		assert.match(logs[2], /unknown$/);
	});

	test("a failure with no status or message logs its code, or unknown", async () => {
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw Object.assign(new AggregateError([], ""), { code: "ECONNREFUSED" }); }), "failed");
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { throw null; }), "failed");
		assert.match(logs[0], /ECONNREFUSED$/);
		assert.match(logs[1], /unknown$/);
	});

	test("with push off nothing is sent and the answer is failed", async () => {
		config.pushEnabled = false;
		let sent = 0;
		assert.equal(await sendPush(SUB, PAYLOAD, async () => { sent++; }), "failed");
		assert.equal(sent, 0);
	});

	test("an endpoint off the allow-list or a bad subscription answers failed and is never fetched", async () => {
		let sent = 0;
		const send = async () => { sent++; };
		assert.equal(await sendPush({ endpoint: "https://169.254.169.254/", keys: KEYS }, PAYLOAD, send), "failed");
		assert.equal(await sendPush(null, PAYLOAD, send), "failed");
		assert.equal(sent, 0);
	});
});

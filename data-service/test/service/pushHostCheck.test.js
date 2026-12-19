/*
 *  pushHostCheck.test.js  --  data service tests
 *	Push Service Check (controllers/notifyController.js savePush, utils/pushHosts.js)
 *  A push subscription is saved only when its endpoint is on a known push service
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek } = service;

useService();

const { alice } = players;

const keys = { p256dh: "p256dh-1", auth: "auth-1" };
const save = (endpoint) => call("POST", "/users/me/push", { as: alice, body: { endpoint, keys } });
const subs = () => JSON.parse(peek("user_db", "alice")?.push_subs?.S || "[]");

describe("push service check", () => {
	test("an endpoint off the push service list is refused with 400 and not saved", async () => {
		for (const endpoint of ["https://evil.example.com/push", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com:8443/fcm/send/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x", "not a url"]) {
			const refused = await save(endpoint);
			assert.equal(refused.http, 400, endpoint);
			assert.equal(refused.message, "Unknown push service", endpoint);
		}
		assert.deepEqual(subs(), []);
	});

	test("an endpoint on a known push service is saved", async () => {
		const endpoints = ["https://fcm.googleapis.com/fcm/send/a", "https://updates.push.services.mozilla.com/wpush/v2/b", "https://web.push.apple.com/c"];
		for (const endpoint of endpoints) { assert.equal((await save(endpoint)).http, 200, endpoint); }
		assert.deepEqual(subs().map((saved) => saved.endpoint), endpoints);
	});
});

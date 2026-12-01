/*
 *  reports.test.js  --  chess server tests
 *	Reporting a chat message or a player, & the admins' reports (#110)
 *  Real requests through the routes & the data service: a report saved & limited, the reports list & the /reports page for the ids in
 *  ADMIN_PLAYER_IDS only, and no answer naming a player id
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const testServer = require("../helpers/server.js");
const { call, page, player, named, listen } = testServer;
const config = require("../../config");
const dataConfig = require("../../../data-service/config");

let server;
let sentPage; // THE PAGE A ROUTE SENT, THE SERVER TESTS DON'T BUILD client/dist
const sendFile = express.response.sendFile;
const saved = { chatEnabled: config.chatEnabled, admins: config.adminPlayerIds, dataAdmins: dataConfig.adminPlayerIds };
before(async () => {
	server = await testServer.start();
	express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
});
after(() => {
	express.response.sendFile = sendFile;
	Object.assign(config, { chatEnabled: saved.chatEnabled, adminPlayerIds: saved.admins });
	dataConfig.adminPlayerIds = saved.dataAdmins;
	testServer.reset();
	server.close();
});
beforeEach(() => {
	testServer.reset();
	sentPage = null;
	config.chatEnabled = true;
	config.adminPlayerIds = ["carol"];
	dataConfig.adminPlayerIds = ["carol"];
});

const body = async (...args) => { const { http, retry_after, ...rest } = await call(...args); return { http, ...rest }; };
const report = (who, gameId, sent) => body("POST", `/api/chess/game/${gameId}/report`, { as: who, body: sent });
const SECRETS = ['"alice"', '"bob"', '"carol"', "auth0|", "player_id", "reporter_id", "reported_id", "@test"];

/**
 * @description Alice (white) invites Bob, Bob accepts, Alice says something
 * @return {[object]} game [{ gameId, alice, bob, at (her message's time) }]
 */
async function chattedGame() {
	const alice = player("alice");
	const bob = player("bob");
	await named(alice);
	const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} })).status, 200);
	const tab = await listen(alice, invite.game_id);
	assert.equal((await tab.chat(invite.game_id, "you are bad")).status, 200);
	const { at } = await tab.heard("chat");
	return { gameId: invite.game_id, alice, bob, at };
}

describe("reports", () => {
	test("POST /api/chess/game/:gameId/report saves a report and answers 200", async () => {
		const { gameId, bob, at } = await chattedGame();
		const answer = await report(bob, gameId, { at, reason: "abuse", note: "rude", block: false });
		assert.deepEqual([answer.http, answer.status], [200, 200]);
		const listed = await body("GET", "/api/admin/reports", { as: player("carol") });
		assert.equal(listed.reports.length, 1);
		const [saved] = listed.reports;
		assert.deepEqual([saved.reporter, saved.reported, saved.reason, saved.note, saved.message_at, saved.game_id], ["Bob", "Alice", "abuse", "rude", at, gameId]);
		assert.deepEqual(saved.messages, [{ color: "w", at, text: "you are bad" }]);
		assert.equal(typeof saved.created_at, "number");
		assert.deepEqual(await report(bob, gameId, { at, reason: "abuse" }), { http: 409, status: 409, message: "Already reported" });
		assert.equal((await report(bob, gameId, { reason: "loud" })).http, 400);
	});

	test("the sixth report in ten minutes answers 429", async () => {
		const { gameId, bob } = await chattedGame();
		for (let i = 0; i < 5; i++) { assert.notEqual((await report(bob, gameId, { reason: "nope" })).http, 429); }
		const limited = await call("POST", `/api/chess/game/${gameId}/report`, { as: bob, body: { reason: "spam" } });
		assert.equal(limited.http, 429);
		assert.ok(limited.retry_after);
	});

	test("GET /api/admin/reports answers the list for an admin and 403 for anyone else", async () => {
		const { gameId, bob } = await chattedGame();
		assert.equal((await report(bob, gameId, { reason: "spam" })).status, 200);
		const listed = await body("GET", "/api/admin/reports", { as: player("carol") });
		assert.deepEqual([listed.http, listed.status, listed.reports.length], [200, 200, 1]);
		assert.deepEqual(await body("GET", "/api/admin/reports", { as: bob }), { http: 403, status: 403, message: "Not allowed" });
		assert.equal((await call("GET", "/api/admin/reports")).http, 401);
	});

	test("/reports serves the page to an admin and sends anyone else Home", async () => {
		assert.equal((await page("/reports")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/reports")}`);
		assert.equal((await page("/reports", { as: player("bob") })).location, "/");
		assert.equal(sentPage, null);
		await page("/reports", { as: player("carol") });
		assert.equal(sentPage, "reports.html");
	});

	test("no report answer carries a player id", async () => {
		const { gameId, bob, at } = await chattedGame();
		const answers = [
			await report(bob, gameId, { at, reason: "abuse", block: true }),
			await report(bob, gameId, { at, reason: "abuse" }),
			await body("GET", "/api/admin/reports", { as: player("carol") }),
			await body("GET", "/api/admin/reports", { as: bob }),
		];
		assert.equal(answers[0].status, 200);
		for (const answer of answers) {
			for (const secret of SECRETS) { assert.ok(!JSON.stringify(answer).includes(secret), `${JSON.stringify(answer)} says ${secret}`); }
		}
	});
});

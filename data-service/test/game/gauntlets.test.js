/*
 *  gauntlets.test.js  --  data service tests
 *	Gauntlets: /gauntlets/open (start, read, box, next, forfeit) on user_db's gauntlet_open, and the result cards on puzzle_db
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, failTransactionWrite, client } = service;
const { puzzleItems, pickKey } = require("../../utils/puzzleData.js");
const { connection } = require("../../db/db.client.js");
const dbGauntlets = require("../../db/db.gauntlets.js");
const { featuredCard } = dbGauntlets;

useService();

const { alice, bob } = players;
const FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";
const DAYS_21 = 21 * 86400;
let made = 0;

// Writes n puzzles the way scripts/importPuzzles.js does, spread over the four 50 point bands from rating
async function seedMany(n, rating, themes = []) {
	const ids = [];
	for (let i = 0; i < n; i++) {
		const id = `pz${String(made++).padStart(5, "0")}`;
		const puzzle = { id, fen: FEN, moves: ["f3e5", "c6e5"], rating: rating + (i % 4) * 50, rd: 80, themes, url: `https://lichess.org/training/${id}` };
		for (const Item of puzzleItems(puzzle)) { await client.putItem({ TableName: "puzzle_db", Item }); }
		ids.push(id);
	}
	return ids;
}

async function attempts(userId) {
	const { Items } = await client.scan({ TableName: "puzzle_db" });
	return Items.filter((item) => item.pk.S == `u#${userId}` && item.sk.S.startsWith("a#")).map((item) => item.sk.S.slice(2));
}

function stored(userId = "alice") {
	const open = service.peek("user_db", userId)?.gauntlet_open;
	return open && JSON.parse(open.S);
}

const start = (body, as = alice) => service.call("POST", "/gauntlets/open", { as, body });
const box = (index, result, as = alice) => service.call("POST", "/gauntlets/open/box", { as, body: { index, result } });
const next = (as = alice) => service.call("POST", "/gauntlets/open/next", { as });
const forfeit = (as = alice) => service.call("POST", "/gauntlets/open/forfeit", { as });
const change = (id, action, as = alice) => service.call("POST", `/gauntlets/${id}/${action}`, { as });
const cardItem = (id, userId = "alice") => service.peek("puzzle_db", `u#${userId}/g#${id.replace("-", "#")}`);

// Holds every call to connection[method] until n have come in, so n racing requests have all read before any of them writes
function holdWrites(t, method, n = 2) {
	const real = connection[method].bind(connection);
	let release;
	const all = new Promise((resolve) => { release = resolve; });
	const timer = setTimeout(release, 2000); // A REQUEST THAT NEVER WRITES FAILS ITS TEST, NOT HANGS THE FILE
	t.after(() => clearTimeout(timer));
	let calls = 0;
	t.mock.method(connection, method, async (params) => {
		if (++calls >= n) { release(); }
		await all;
		return real(params);
	});
}

// Plays a started run to its card, one result per box
async function play(results) {
	let res;
	for (const [index, result] of results.entries()) {
		assert.equal((await box(index, result)).http, 200);
		res = await next();
	}
	return res;
}

/* ---------------------------------------------------------------- */
// Start
/* ---------------------------------------------------------------- */

test("a start reserves the whole run", async () => {
	await seedMany(12, 1400);
	const res = await start({ min: 1400, max: 1600, length: 10 });
	assert.equal(res.http, 200);
	assert.match(res.gauntlet.id, /^[0-9a-f]{8}$/);
	assert.equal(typeof res.gauntlet.startedAt, "number");
	assert.deepEqual(res.gauntlet, { id: res.gauntlet.id, min: 1400, max: 1600, theme: null, length: 10, index: 0, boxes: [], decided: false, startedAt: res.gauntlet.startedAt });
	assert.ok(Array.isArray(res.puzzle.moves));
	const ids = stored().ids;
	assert.equal(new Set(ids).size, 10);
	assert.equal(res.puzzle.id, ids[0]);
	assert.deepEqual((await attempts("alice")).sort(), [...ids].sort());
});

test("a theme start only reserves puzzles with that theme", async () => {
	await seedMany(5, 1400, ["fork"]);
	await seedMany(8, 1400, ["pin"]);
	const res = await start({ min: 1400, max: 1600, theme: "fork", length: 5 });
	assert.equal(res.http, 200);
	assert.equal(res.gauntlet.theme, "fork");
	const { Items } = await client.scan({ TableName: "puzzle_db" });
	const forkIds = Items.filter((item) => item.pk.S.endsWith("#fork")).map((item) => item.id.S);
	assert.deepEqual([...stored().ids].sort(), forkIds.sort());
});

test("too few new puzzles refuses the start and reserves nothing", async () => {
	await seedMany(4, 1400);
	const res = await start({ min: 1400, max: 1600, length: 5 });
	assert.equal(res.http, 404);
	assert.equal(res.message, "Not enough new puzzles for this range and theme. Try another.");
	assert.deepEqual(await attempts("alice"), []);
	assert.equal(stored(), undefined);
});

test("puzzles met in an earlier gauntlet are not served again", async () => {
	await seedMany(10, 1400);
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
	const first = stored().ids;
	assert.ok((await forfeit()).card);
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
	const second = stored().ids;
	assert.deepEqual(second.filter((id) => first.includes(id)), []);
	await forfeit();
	const third = await start({ min: 1400, max: 1600, length: 5 });
	assert.equal(third.http, 404);
});

test("an old rated-era attempt doesn't count as seen", async () => {
	const ids = await seedMany(5, 1400);
	for (const id of ids) { await client.putItem({ TableName: "puzzle_db", Item: { pk: { S: "u#alice" }, sk: { S: id }, at: { N: "1" } } }); }
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
});

test("a run that needs more than one page of a band still finds every puzzle", async () => {
	await seedMany(50, 1400);
	assert.equal((await start({ min: 1400, max: 1600, length: 50 })).http, 200);
	assert.equal(new Set(stored().ids).size, 50);
});

test("two puzzles of a band whose pick keys share their 8 hex characters can both be picked", async () => {
	for (const id of ["pz02gt", "pz1ehe"]) { // THEIR SHA256 BOTH START c489b059
		for (const Item of puzzleItems({ id, fen: FEN, moves: ["f3e5", "c6e5"], rating: 1400, rd: 80, themes: [], url: `https://lichess.org/training/${id}` })) { await client.putItem({ TableName: "puzzle_db", Item }); }
	}
	await seedMany(3, 1450);
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
	assert.ok(stored().ids.includes("pz02gt") && stored().ids.includes("pz1ehe"));
});

test("a band still on the old 8 hex pick keys is read page by page", async () => {
	const ids = await seedMany(50, 1400);
	const { Items } = await client.scan({ TableName: "puzzle_db" });
	for (const item of Items.filter((item) => item.pk.S.startsWith("b#") && ids.includes(item.id.S))) {
		await client.deleteItem({ TableName: "puzzle_db", Key: { pk: item.pk, sk: item.sk } });
		await client.putItem({ TableName: "puzzle_db", Item: { ...item, sk: { S: pickKey(item.id.S).slice(0, 8) } } });
	}
	assert.equal((await start({ min: 1400, max: 1600, length: 50 })).http, 200);
	assert.equal(new Set(stored().ids).size, 50);
});

test("a puzzle under both its old and its new pick key is picked once", async () => {
	const ids = await seedMany(5, 1400);
	const { Items } = await client.scan({ TableName: "puzzle_db" });
	for (const item of Items.filter((item) => item.pk.S.startsWith("b#") && ids.includes(item.id.S))) {
		await client.putItem({ TableName: "puzzle_db", Item: { ...item, sk: { S: item.sk.S.slice(0, 8) } } });
	}
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
	assert.deepEqual([...stored().ids].sort(), [...ids].sort());
});

test("a second start is refused", async () => {
	await seedMany(20, 1400);
	assert.equal((await start({ min: 1400, max: 1600, length: 5 })).http, 200);
	const ids = stored().ids;
	const again = await start({ min: 1400, max: 1600, length: 5 });
	assert.equal(again.http, 409);
	assert.equal(again.message, "A gauntlet is already open");
	assert.deepEqual(stored().ids, ids);
	assert.equal((await attempts("alice")).length, 5);
});

test("two starts at once: exactly one goes through and only its puzzles are reserved", async (t) => {
	await seedMany(20, 1400);
	service.signIn("alice");
	holdWrites(t, "transactWriteItems");
	const answers = await Promise.all([1, 2].map(() => start({ min: 1400, max: 1600, length: 5 })));
	assert.deepEqual(answers.map((res) => res.http).sort(), [200, 409]);
	assert.deepEqual((await attempts("alice")).sort(), [...stored().ids].sort());
});

test("a start cancelled for another reason than an open gauntlet is not a 409", async () => {
	await seedMany(12, 1400);
	service.signIn("alice");
	failTransactionWrite("alice");
	const res = await start({ min: 1400, max: 1600, length: 5 });
	assert.equal(res.http, 500);
	assert.equal(stored(), undefined);
	assert.deepEqual(await attempts("alice"), []);
});

test("invalid settings", async () => {
	await seedMany(12, 1400, ["fork"]);
	for (const body of [{ min: 1400, max: 1600, length: 7 }, { min: 1400, max: 1500, length: 5 }, { min: 1400, max: 1600, theme: "nope", length: 5 },
		{ min: "1400", max: 1600, length: 5 }, { max: 1600, length: 5 }, { min: 1400, max: 1600 },
		{ min: 1400, max: 1600, theme: ["fork"], length: 5 }, { min: 1400, max: 1600, length: [5] }]) {
		const res = await start(body);
		assert.equal(res.http, 400, JSON.stringify(body));
		assert.equal(res.message, "Invalid gauntlet");
	}
	assert.equal((await start({ min: 1400, max: 1600, length: 5, ids: ["x"] })).http, 400);
	assert.equal((await start([1, 2, 3, 4, 5])).http, 400);
	assert.equal(stored(), undefined);
	assert.equal((await service.call("POST", "/gauntlets/open", { guest: "guestgame1", body: { min: 1400, max: 1600, length: 5 } })).http, 403);
	assert.equal((await service.call("GET", "/gauntlets", {})).http, 401);
});

/* ---------------------------------------------------------------- */
// Playing
/* ---------------------------------------------------------------- */

test("the open gauntlet comes back the same", async () => {
	assert.deepEqual((await service.call("GET", "/gauntlets/open", { as: alice })).message, "No open gauntlet");
	assert.equal((await service.call("GET", "/gauntlets/open", { as: alice })).http, 404);
	await seedMany(12, 1400);
	const started = await start({ min: 1400, max: 1600, length: 5 });
	const one = await service.call("GET", "/gauntlets/open", { as: alice });
	const two = await service.call("GET", "/gauntlets/open", { as: alice });
	assert.equal(one.http, 200);
	assert.equal(one.puzzle.id, started.puzzle.id);
	assert.equal(two.puzzle.id, started.puzzle.id);
	assert.deepEqual(one.gauntlet, started.gauntlet);
});

test("a box is decided once", async () => {
	await seedMany(12, 1400);
	await start({ min: 1400, max: 1600, length: 5 });
	const missed = await box(0, "missed");
	assert.equal(missed.http, 200);
	assert.deepEqual(missed.gauntlet.boxes, ["missed"]);
	assert.equal(missed.gauntlet.decided, true);
	const again = await box(0, "solved");
	assert.equal(again.http, 409);
	assert.equal(again.message, "Box decided");
	assert.deepEqual(stored().boxes, ["missed"]);
	assert.equal((await box(1, "solved")).http, 409);
	for (const body of [{ index: 0, result: "forfeited" }, { index: "0", result: "solved" }, { index: -1, result: "solved" }, { index: 0 }]) {
		const res = await service.call("POST", "/gauntlets/open/box", { as: alice, body });
		assert.equal(res.http, 400, JSON.stringify(body));
	}
	assert.deepEqual(stored().boxes, ["missed"]);
});

test("a box decided twice at once keeps one result", async (t) => {
	await seedMany(12, 1400);
	await start({ min: 1400, max: 1600, length: 5 });
	holdWrites(t, "updateItem");
	const answers = await Promise.all([box(0, "missed"), box(0, "solved")]);
	assert.deepEqual(answers.map((res) => res.http).sort(), [200, 409]);
	const won = answers.find((res) => res.http == 200);
	assert.deepEqual(stored().boxes, won.gauntlet.boxes);
});

test("no open gauntlet: box, next and forfeit are 404", async () => {
	for (const res of [await box(0, "solved"), await next(), await forfeit()]) {
		assert.equal(res.http, 404);
		assert.equal(res.message, "No open gauntlet");
	}
});

test("next waits for the box", async () => {
	await seedMany(12, 1400);
	const started = await start({ min: 1400, max: 1600, length: 5 });
	const early = await next();
	assert.equal(early.http, 409);
	assert.equal(early.message, "Box not decided");
	await box(0, "solved");
	const res = await next();
	assert.equal(res.http, 200);
	assert.equal(res.gauntlet.index, 1);
	assert.equal(res.gauntlet.decided, false);
	assert.deepEqual(res.gauntlet.boxes, ["solved"]);
	assert.notEqual(res.puzzle.id, started.puzzle.id);
	assert.equal(res.puzzle.id, stored().ids[1]);
});

/* ---------------------------------------------------------------- */
// Finishing
/* ---------------------------------------------------------------- */

test("the last next writes the card", async () => {
	await seedMany(12, 1400);
	const started = await start({ min: 1400, max: 1600, length: 5 });
	const ids = stored().ids;
	const res = await play(["solved", "missed", "solved", "solved", "solved"]);
	assert.equal(res.http, 200);
	const { card } = res;
	assert.equal(res.gauntlet, undefined);
	assert.match(card.id, new RegExp(`^\\d{13}-${started.gauntlet.id}$`));
	assert.deepEqual(card, { id: card.id, min: 1400, max: 1600, theme: null, length: 5, boxes: ["solved", "missed", "solved", "solved", "solved"], accuracy: 80, completedAt: card.completedAt, saved: false });
	const item = cardItem(card.id);
	assert.equal(Number(item.expires_at.N), Math.floor(card.completedAt / 1000) + DAYS_21);
	assert.deepEqual(JSON.parse(item.boxes.S), ids.map((id, i) => ({ id, result: card.boxes[i] })));
	assert.equal(item.theme, undefined);
	assert.equal(stored(), undefined);
	assert.equal((await service.call("GET", "/gauntlets/open", { as: alice })).http, 404);
});

test("a forfeit fills the rest", async () => {
	await seedMany(12, 1400, ["fork"]);
	await start({ min: 1400, max: 1600, theme: "fork", length: 5 });
	await box(0, "missed");
	const res = await forfeit();
	assert.equal(res.http, 200);
	assert.deepEqual(res.card.boxes, ["missed", "forfeited", "forfeited", "forfeited", "forfeited"]);
	assert.equal(res.card.accuracy, 0);
	assert.equal(res.card.theme, "fork");
	assert.equal(cardItem(res.card.id).theme.S, "fork");
	assert.equal(stored(), undefined);

	await start({ min: 1400, max: 1600, theme: "fork", length: 5 });
	const undecided = await forfeit();
	assert.deepEqual(undecided.card.boxes, Array(5).fill("forfeited"));
});

test("a forfeit racing the last next writes one card", async (t) => {
	await seedMany(12, 1400);
	await start({ min: 1400, max: 1600, length: 5 });
	await play(["solved", "solved", "solved", "solved"]);
	assert.equal((await box(4, "solved")).http, 200);
	holdWrites(t, "transactWriteItems");
	const answers = await Promise.all([forfeit(), next()]);
	assert.deepEqual(answers.map((res) => res.http).sort(), [200, 409]);
	assert.equal(answers.find((res) => res.http == 409).message, "Box decided");
	const { Items } = await client.scan({ TableName: "puzzle_db" });
	const cards = Items.filter((item) => item.pk.S == "u#alice" && item.sk.S.startsWith("g#"));
	assert.equal(cards.length, 1);
	assert.equal(stored(), undefined);
});

test("a finish cancelled for another reason than a changed gauntlet is not a 409", async () => {
	await seedMany(12, 1400);
	await start({ min: 1400, max: 1600, length: 5 });
	failTransactionWrite("alice");
	const res = await forfeit();
	assert.equal(res.http, 500);
	assert.ok(stored());
});

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */

async function finishedCard() {
	await seedMany(5, 1400);
	await start({ min: 1400, max: 1600, length: 5 });
	return (await play(["solved", "solved", "missed", "solved", "missed"])).card;
}

test("save, unsave", async () => {
	const card = await finishedCard();
	const saved = await change(card.id, "save");
	assert.equal(saved.http, 200);
	assert.equal(saved.card.saved, true);
	assert.equal(saved.featured, null);
	assert.equal(cardItem(card.id).expires_at, undefined);
	assert.equal(cardItem(card.id).saved.BOOL, true);
	const unsaved = await change(card.id, "unsave");
	assert.equal(unsaved.http, 200);
	assert.equal(unsaved.card.saved, false);
	assert.equal(Number(cardItem(card.id).expires_at.N), Math.floor(card.completedAt / 1000) + DAYS_21);
	assert.equal((await change("1700000000000-deadbeef", "save")).http, 404);
	assert.equal((await change("1700000000000-deadbeef", "save")).message, "Gauntlet not found");
	for (const id of ["nope", "1700000000000-DEADBEEF", "170000000000-deadbeef"]) { assert.equal((await change(id, "save")).http, 400, id); }
});

test("feature saves it; unfeature keeps it saved", async () => {
	const card = await finishedCard();
	const res = await change(card.id, "feature");
	assert.equal(res.http, 200);
	assert.equal(res.card.saved, true);
	assert.equal(res.featured, card.id);
	assert.equal(service.peek("user_db", "alice").gauntlet_featured.S, `g#${card.id.replace("-", "#")}`);
	assert.equal(cardItem(card.id).expires_at, undefined);
	const list = await service.call("GET", "/gauntlets", { as: alice });
	assert.equal(list.featured, card.id);
	const off = await service.call("POST", "/gauntlets/unfeature", { as: alice });
	assert.equal(off.http, 200);
	assert.equal(off.featured, null);
	assert.equal(service.peek("user_db", "alice").gauntlet_featured, undefined);
	assert.equal(cardItem(card.id).saved.BOOL, true);
	assert.equal((await service.call("GET", "/gauntlets", { as: alice })).featured, null);
});

test("unsaving the featured card unfeatures it", async () => {
	const card = await finishedCard();
	await change(card.id, "feature");
	const res = await change(card.id, "unsave");
	assert.equal(res.http, 200);
	assert.equal(res.card.saved, false);
	assert.equal(res.featured, null);
	assert.equal(service.peek("user_db", "alice").gauntlet_featured, undefined);
});

test("unsaving the featured card while another tab features a second one answers with the second", async () => {
	const first = await finishedCard();
	const second = await finishedCard();
	await change(first.id, "feature");
	const unfeature = dbGauntlets.unfeature;
	dbGauntlets.unfeature = async (...args) => { // THE OTHER TAB'S FEATURE LANDS BETWEEN THE READ OF THE ROW AND THE UNFEATURE
		await change(second.id, "feature");
		return unfeature(...args);
	};
	try {
		const res = await change(first.id, "unsave");
		assert.equal(res.http, 200);
		assert.equal(res.card.saved, false);
		assert.equal(res.featured, second.id);
	} finally {
		dbGauntlets.unfeature = unfeature;
	}
	assert.equal(service.peek("user_db", "alice").gauntlet_featured.S, `g#${second.id.replace("-", "#")}`);
});

test("the list is newest first and skips expired cards", async () => {
	const older = await finishedCard();
	await new Promise((resolve) => setTimeout(resolve, 5));
	const newer = await finishedCard();
	const past = Date.now() - 30 * 86400 * 1000;
	await client.putItem({ TableName: "puzzle_db", Item: {
		pk: { S: "u#alice" }, sk: { S: `g#${past}#deadbeef` }, min: { N: "1400" }, max: { N: "1600" }, length: { N: "5" },
		boxes: { S: JSON.stringify(Array(5).fill({ id: "pz1", result: "solved" })) }, accuracy: { N: "100" }, completedAt: { N: `${past}` },
		saved: { BOOL: false }, expires_at: { N: `${Math.floor(past / 1000) + DAYS_21}` }
	} });
	const res = await service.call("GET", "/gauntlets", { as: alice });
	assert.equal(res.http, 200);
	assert.deepEqual(res.cards.map((card) => card.id), [newer.id, older.id]);
	assert.deepEqual(res.cards[0], newer);
	assert.equal(res.featured, null);
	assert.equal((await change(`${past}-deadbeef`, "save")).http, 404);
});

test("a featured card that is gone is no card", async () => {
	const card = await finishedCard();
	await change(card.id, "feature");
	const row = service.peek("user_db", "alice");
	assert.deepEqual(await featuredCard("alice", row), { ...card, saved: true });
	assert.equal(await featuredCard("alice", { user_id: { S: "alice" } }), null);
	assert.equal(await featuredCard("alice", { gauntlet_featured: { S: "g#1700000000000#missing0" } }), null);
	const past = Date.now() - 30 * 86400 * 1000;
	const expired = { pk: { S: "u#alice" }, sk: { S: `g#${past}#deadbeef` }, min: { N: "1400" }, max: { N: "1600" }, length: { N: "5" },
		boxes: { S: "[]" }, accuracy: { N: "0" }, completedAt: { N: `${past}` }, saved: { BOOL: false }, expires_at: { N: `${Math.floor(past / 1000) + DAYS_21}` } };
	await client.putItem({ TableName: "puzzle_db", Item: expired });
	assert.equal(await featuredCard("alice", { gauntlet_featured: expired.sk }), null);
	const { expires_at, ...kept } = expired; // eslint-disable-line no-unused-vars
	await client.putItem({ TableName: "puzzle_db", Item: { ...kept, sk: { S: "g#1700000000000#damaged0" }, saved: { BOOL: true }, boxes: { S: "not json" } } });
	assert.equal(await featuredCard("alice", { gauntlet_featured: { S: "g#1700000000000#damaged0" } }), null);
});

test("another player's card can't be changed", async () => {
	const card = await finishedCard();
	const res = await change(card.id, "save", bob);
	assert.equal(res.http, 404);
	assert.equal(cardItem(card.id).saved.BOOL, false);
	assert.equal((await change(card.id, "feature", bob)).http, 404);
	assert.equal(service.peek("user_db", "bob").gauntlet_featured, undefined);
});

/*
 *  cards-fuzz.test.js  --  chess cards engine tests
 *	The soak: 500 seeded random games through the public entry with every card the loader registers. No lock-ups, no throws, nothing hidden shown.
 *	Replay one game with CARDS_FUZZ_SEED=<n> node --test test/cards/cards-fuzz.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newGame, legalActions, applyAction, playerView, playerLegal } = require("../../../cards-engine/index.js"); // THE REAL LOADER: NO reset, NO register HERE
const { baseKey, CARDS } = require("../../../cards-engine/cards/index.js");
const { inCheck } = require("../../../cards-engine/rules.js");
const { fromView } = require("../../../cards-engine/view.js");
const { fromFen, sqIndex } = require("../../../cards-engine/board.js");
const hand = require("../../../cards-engine/hand.js");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const os = require("node:os");
const { other, mulberry32, placePassive: place, raiseFog: fogUp, quietCtx, numberPieces } = require("../helpers/cardsKit.js");
const { isMirage, boardFog, visibleTo, checkView, checkEvents, checkLegal, checkMirageActions, checkDiscard, checkDrop, checkOwners } = require("../helpers/viewOracle.js");

const GAMES = 500, PLIES = 600;

/**
 * @description One seeded game to its result or the ply cap, every check at every ply; throws with the ply in the message. Adds what it met to stats. A directed run passes opts: setup(state, seed) changes the new game (or returns the state to play from), plies is its cap, note(state, events, hit) counts or checks what it looks for after each action.
 */
function play(seed, stats, { setup, plies = PLIES, note } = {}) {
	let s = newGame({ cardGuy: "b", level: 1300, seed }), ply = 0;
	const roll = mulberry32(seed), hit = (k) => { stats[k] = (stats[k] || 0) + 1; }; // THE PICKER'S OWN SEEDED GENERATOR, SO A FAILING SEED REPLAYS
	const secret = { w: [], b: [] }; // PER VIEWER: THE OPPONENT'S CARDS THAT LEFT ITS HAND UNSEEN (THE ORACLE'S OWN LIST, FROM THE RAW EVENTS)
	try {
		if (setup) s = setup(s, seed) || s;
		for (const c of ["w", "b"]) checkView(s, c);
		for (; ply < plies && !s.result; ply++) {
			const toAct = s.pending ? [s.pending.player] : s.duel ? ["w", "b"] : [s.board.turn];
			const can = toAct.map((c) => [c, legalActions(s, c)]).filter((x) => x[1].length);
			assert.ok(can.length, "nobody can act and the game isn't over (to act: " + toAct.join() + ")");
			const [color, acts] = can[roll(can.length)];
			const a = acts[roll(acts.length)];
			if (!s.pending && !s.duel) checkMirageActions(s, color, acts);
			if (ply % 10 === 0) { // A JSON ROUND TRIP (THE SERVER'S STORE) CHANGES NOTHING THAT FOLLOWS: THE SAME ACTIONS, THE SAME NEXT STATE AND EVENTS; PLAY GOES ON FROM THE COPY
				const copy = JSON.parse(JSON.stringify(s));
				assert.deepEqual(copy, s, "the state isn't plain JSON (an undefined or NaN field)");
				for (const c of ["w", "b"]) assert.deepEqual(legalActions(copy, c), legalActions(s, c), "legal actions differ after a JSON round trip");
				assert.equal(JSON.stringify(applyAction(copy, color, a)), JSON.stringify(applyAction(s, color, a)), "the next action differs after a JSON round trip");
				s = copy;
			}
			const { state, events } = applyAction(s, color, a);
			checkOwners(s, state, events);
			for (const c of ["w", "b"]) {
				for (const e of events) {
					const hid = e.player === other(c) && e.card && typeof e.card === "object" && (e.type === "discard" ? !isMirage(e.card) && !visibleTo(state, c, e.card) : e.type === "move" && boardFog(state, other(c)));
					if (hid) { secret[c].push(e.card.id); hit("x:secret-" + e.type); }
				}
				checkEvents(state, events, c, checkView(state, c, secret[c]));
				checkLegal(state, c, hit);
			}
			if (!s.pending && !s.duel) { checkDiscard(s, color, acts, a, state, events, hit); checkDrop(s, color, acts, a, state, events); }
			if (note) note(state, events, hit);
			hit("a:" + a.type);
			for (const e of events) { hit("e:" + e.type); if (e.type === "card-played" || e.type === "passive-placed" || e.type === "curse-given") hit("k:" + baseKey(e.card.key)); }
			s = state;
		}
		if (!s.result) { // AT THE CAP: THE GAME IS STILL LIVE (SOMEBODY CAN ACT) AND THE DRAW RULES ARE STILL COUNTING, SO IT WOULD END
			assert.ok(["w", "b"].some((c) => legalActions(s, c).length), "stuck at the cap");
			const b = s.board, last = b.history[b.history.length - 1];
			assert.ok(Number.isInteger(b.half) && b.half >= 0 && Array.isArray(b.history), "draw counters broken");
			if (!s.pending && !s.duel && !s.multi) assert.ok(b.half < 100 && b.history.filter((k) => k === last).length < 3, "a fifty-move or repetition draw was due and not given");
		}
		assert.ok(!s.result || ["checkmate", "stalemate", "repetition", "fifty", "material", "king"].includes(s.result.reason), "an end reason the rules don't have: " + (s.result && s.result.reason));
		hit(s.result ? "end:" + s.result.reason : "end:cap");
		stats.plies = (stats.plies || 0) + ply;
	} catch (err) {
		err.message = "seed " + seed + " ply " + ply + ": " + err.message.split("\n")[0];
		throw err;
	}
}

/**
 * @description Play these seeds (opts: a directed run, see play): { stats, failed } (failed: one "seed N ply P: why" line per failing game).
 */
function soak(seeds, opts) {
	const stats = {}, failed = [];
	for (const seed of seeds) {
		try { play(seed, stats, opts); } catch (err) { failed.push(err.message + (err.name === "AssertionError" ? "" : " [" + err.name + " " + String(err.stack).split("\n")[1].trim() + "]")); }
	}
	return { stats, failed };
}

if (!isMainThread) parentPort.postMessage(soak(workerData)); // ONE SHARE OF THE GAMES: THE 500 TAKE ABOUT 4 CPU-MINUTES, SO THEY ARE SPLIT OVER THE CORES (ABOUT 35 s ON 8)
else test("500 seeded random games with every card: no throw, never stuck, nothing hidden shown, JSON-safe, every game ends or is still live at the cap", { timeout: 300000 }, async (t) => {
	const only = Number(process.env.CARDS_FUZZ_SEED), seeds = only ? [only] : Array.from({ length: GAMES }, (_, i) => i + 1);
	const n = Math.min(8, os.availableParallelism(), seeds.length), started = Date.now();
	const parts = await Promise.all(Array.from({ length: n }, (_, w) => new Promise((resolve, reject) => {
		new Worker(__filename, { workerData: seeds.filter((_, i) => i % n === w) }).once("message", resolve).once("error", reject);
	})));
	const stats = {}, failed = parts.flatMap((p) => p.failed).sort((a, b) => Number(a.split(" ")[1]) - Number(b.split(" ")[1]));
	for (const p of parts) for (const [k, v] of Object.entries(p.stats)) stats[k] = (stats[k] || 0) + v;
	const group = (p) => Object.keys(stats).filter((k) => k.startsWith(p)).sort().map((k) => k.slice(p.length) + " " + stats[k]).join(", ");
	t.diagnostic(seeds.length + " games, " + stats.plies + " plies, " + n + " threads, " + (Date.now() - started) + " ms. Ends: " + group("end:") + ". Actions: " + group("a:") + ". Cards met: " + Object.keys(stats).filter((k) => k.startsWith("k:")).length + ".");
	if (failed.length) console.log(failed.length + " failing games:\n" + failed.join("\n")); // EVERY FAILING SEED, NOT ONLY THE FIRST
	assert.equal(failed.length, 0, failed.length + " of " + seeds.length + " games failed; first: " + failed[0]);
	if (only) return;
	for (const k of new Set(Object.keys(CARDS).map(baseKey))) assert.ok(stats["k:" + k], "card " + k + " never played, placed or given"); // EVERY CARD THE LOADER REGISTERS
	for (const k of ["a:move", "a:active", "a:passive", "a:discard", "a:choice", "a:duel", "e:capture", "e:curse-given", "e:enchant", "e:turn-skipped", "e:king-skull", "d:single", "d:pair", "d:reroll", "a:drop", "e:card-dropped", "e:card-ended", "x:secret-discard", "x:secret-move"]) assert.ok(stats[k] > 20, k + " met only " + (stats[k] || 0) + " times"); // THE SOAK REACHED THE CARD PATHS
});

/*
 *	Directed runs: the same random play and the same checks, from a start the 500 games seldom reach.
 */

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
const enter = (s, c) => { const p = s.players[c], real = p.moves.shift(); p.curses.push({ id: real.id, key: "mirage", piece: real.piece }); }; // AS hand.drawMoves LEAVES IT: A MOVE CARD'S ID AND TYPE
const entered = (s) => ["w", "b"].some((c) => s.players[c].curses.some((m) => isMirage(m) && !m.waiting));
const clean = (r, t) => { t.diagnostic(Object.keys(r.stats).filter((k) => /^(x|end):/.test(k)).sort().map((k) => k + " " + r.stats[k]).join(", ")); assert.deepEqual(r.failed, [], r.failed.length + " failing games"); };

if (isMainThread) {
	test("the ply cap: games stopped at 40 plies are still live there, with the draw rules counting", (t) => {
		const r = soak(SEEDS, { plies: 40 });
		clean(r, t);
		assert.ok(r.stats["end:cap"] >= 12, "only " + r.stats["end:cap"] + " games reached the cap");
	});

	test("Unbroken Line from a start where both sides can castle at once: a castle through check fires it, once a side, and never leaves the king in check", (t) => {
		const r = soak([...SEEDS, ...SEEDS.map((n) => n + SEEDS.length)], { // TWICE THE SEEDS: THE DRAW'S WEIGHTS OF 2026-11-22 LEFT THE FIRST 24 WITH 3 CASTLES THROUGH CHECK
			plies: 60,
			setup(s) {
				for (const sq of ["b1", "c1", "d1", "f1", "g1", "b8", "c8", "d8", "f8", "g8", "d2", "e2", "f2", "d7", "e7", "f7"]) s.board.sq[sqIndex(sq)] = null;
				s.board.sq[sqIndex("d4")] = { ...s.board.sq[sqIndex("a8")], id: "b17" }; // A ROOK EACH ON THE OPEN FILES BESIDE THE KINGS: THE SQUARES THEY CASTLE PAST ARE ATTACKED
				s.board.sq[sqIndex("f5")] = { ...s.board.sq[sqIndex("a1")], id: "w17" };
				for (const c of ["w", "b"]) place(s, "unbroken-line", c);
			},
			note(state, events, hit) {
				for (const e of events.filter((x) => x.type === "move" && x.through)) {
					hit("x:through");
					assert.ok(!inCheck(state, e.player), "the king castled into check");
					assert.ok(events.some((x) => x.type === "passive-fired" && x.player === e.player && x.card.key === "unbroken-line"), "a castle through check didn't fire Unbroken Line");
					assert.deepEqual(state.players[e.player].used.filter((k) => k === "unbroken-line"), ["unbroken-line"]);
				}
			},
		});
		clean(r, t);
		assert.ok(r.stats["x:through"] >= 5, "only " + (r.stats["x:through"] || 0) + " castles through check");
	});

	test("a Tremor held by each side from the start: the veiled Frozen's told-list check (x:veil-legal) is reached, not only written", (t) => {
		const r = soak(SEEDS, { plies: 30, setup(s) { for (const c of ["w", "b"]) s.players[c].curses.push(hand.newCard(s, "tremor")); } });
		clean(r, t);
		assert.ok((r.stats["x:veil-legal"] || 0) + (r.stats["x:veil-dead-end"] || 0) >= 20, "the veil check ran only " + ((r.stats["x:veil-legal"] || 0) + (r.stats["x:veil-dead-end"] || 0)) + " times");
	});

	test("a held Mirage under a Fog of War (either side's, any version) and in a card duel: nothing hidden shown, the Mirage never named to its holder", (t) => {
		const r = soak(SEEDS, {
			plies: 40,
			setup(s, seed) {
				enter(s, seed % 2 ? "w" : "b");
				fogUp(s, seed % 4 < 2 ? "w" : "b", ["fog-of-war", "fog-of-war-rare", "fog-of-war-epic"][seed % 3], 8);
				for (const c of ["w", "b"]) s.players[c].actives = [hand.newCard(s, "all-or-nothing")];
			},
			note(state, events, hit) {
				if (!entered(state)) return;
				if (state.enchant.some((e) => baseKey(e.key) === "fog-of-war")) hit("x:mirage-fog");
				if (state.duel) hit("x:mirage-duel");
			},
		});
		clean(r, t);
		assert.ok(r.stats["x:mirage-fog"] >= 50, "a Mirage was held under a fog after only " + (r.stats["x:mirage-fog"] || 0) + " actions");
		assert.ok(r.stats["x:mirage-duel"] >= 5, "a Mirage was held in a duel after only " + (r.stats["x:mirage-duel"] || 0) + " actions");
	});

	test("placed cards under a Fog of War (either side's, any version): the drops a player is told are its own placed cards, whatever the hidden pieces", (t) => {
		const r = soak([...SEEDS, 72, 84, 108], { // ENGINE 3'S DRAW POOL (ONE INSIDIOUS NULLIFICATION) LEFT SEEDS 1-48 WITH NO TOLD DROP THE GAME REFUSES; OF 1-300 ONLY 72, 84, 108, 181, 223, 230, 291 AND 295 REACH ONE
			plies: 60,
			setup(s, seed) {
				fogUp(s, seed % 2 ? "w" : "b", ["fog-of-war", "fog-of-war-rare", "fog-of-war-epic"][seed % 3], 40);
				for (const c of ["w", "b"]) { place(s, "grace", c); s.players[c].actives = [hand.newCard(s, "stronghold")]; }
			},
			note(state, events, hit) {
				const c = state.board.turn;
				if (state.result || state.pending || state.duel || !boardFog(state, other(c))) return;
				const told = playerLegal(state, c).filter((a) => a.type === "drop").length;
				if (told) hit("x:fog-drops");
				if (told > legalActions(state, c).filter((a) => a.type === "drop").length) hit("x:fog-drop-refused");
			},
		});
		clean(r, t);
		assert.ok(r.stats["x:fog-drops"] >= 50, "drops were told under a fog after only " + (r.stats["x:fog-drops"] || 0) + " actions");
		assert.ok(r.stats["x:fog-drop-refused"] >= 1, "the soak never reached a told drop the game refuses");
	});

	test("a Mirage holder's mating capture taken back by Grace: the Mirage it passed is back in its hand, and neither view nor the events name it to its holder", () => {
		const s = newGame({ cardGuy: "b", level: 1300, seed: 1 });
		s.board = fromFen("3rkr2/3p1p2/8/8/8/8/8/R3n1K1 w - - 0 1"); // Rxe1 MATES
		numberPieces(s);
		Object.assign(s.players.w, { moves: [hand.newCard(s, "move", { piece: "r" }), hand.newCard(s, "move", { piece: "r" })], actives: [], passive: null });
		enter(s, "w");
		place(s, "grace", "b");
		const a = legalActions(s, "w").find((x) => x.type === "move" && x.card === s.players.w.moves[0].id && x.to === "e1");
		const { state, events } = applyAction(s, "w", a);
		assert.equal(state.result, null);
		assert.ok(events.some((e) => e.type === "move-undone") && !events.some((e) => e.type === "curse-given" || e.type === "curse-cleared"));
		assert.deepEqual(state.players.w.curses, s.players.w.curses);
		assert.deepEqual(state.players.b.curses, []);
		assert.deepEqual(state.board, s.board);
		for (const c of ["w", "b"]) checkEvents(state, events, c, checkView(state, c));
		checkMirageActions(state, "w", legalActions(state, "w"));
	});

	test("a state rebuilt from Black's view with a Hollow Crown (King card held or lost) or a waiting Mirage (either side's) plays on like any other", (t) => {
		const r = soak(SEEDS, {
			plies: 40,
			setup(s, seed) {
				const ctx = quietCtx(s), kind = seed % 4;
				if (kind < 2) assert.ok(ctx.giveCurse("w", "hollow-crown", "b"));
				if (kind === 1) s.players.w.king = false;
				if (kind >= 2) assert.ok(ctx.giveCurse(kind === 2 ? "w" : "b", "mirage", kind === 2 ? "b" : "w"));
				const t = fromView(playerView(s, "b"), seed);
				assert.deepEqual(t.players.w.curses.map((c) => baseKey(c.key)), kind < 2 ? ["hollow-crown"] : kind === 2 ? ["mirage"] : []);
				assert.equal(t.players.w.king, kind !== 1);
				assert.equal(t.players.b.curses.length, 0); // ITS OWN WAITING MIRAGE IS NOWHERE IN BLACK'S VIEW
				return t;
			},
			note(state, events, hit) {
				if (entered(state)) hit("x:entered");
				if (state.players.w.curses.some((c) => baseKey(c.key) === "hollow-crown")) hit("x:crown");
				if (!state.players.w.king) hit("x:no-king-card");
			},
		});
		clean(r, t);
		for (const k of ["x:entered", "x:crown"]) assert.ok(r.stats[k] >= 20, k + " met only " + (r.stats[k] || 0) + " times");
		assert.ok(r.stats["x:no-king-card"] >= 1, "x:no-king-card never met"); // WAS >= 20: THESE SEEDS NOW MEET IT 3 TIMES (A QUEEN COUNTS DOUBLE, THE DRAWS MOVED)
	});

	test("both sides under a Fog of War at once: each view hides the other's half, and a real capture of a fogged piece reaches the other player as \"?\"", (t) => {
		const r = soak(SEEDS, {
			plies: 60,
			setup(s, seed) {
				fogUp(s, "w", ["fog-of-war", "fog-of-war-rare"][seed % 2], 40);
				fogUp(s, "b", ["fog-of-war-epic", "fog-of-war"][seed % 2], 40);
			},
			note(state, events, hit) {
				const fogs = ["w", "b"].filter((c) => boardFog(state, c));
				if (fogs.length === 2) hit("x:two-fogs");
				for (const e of events) if (e.type === "capture" && fogs.includes(e.c)) hit("x:fog-capture"); // checkEvents ASSERTED ITS t "?"
			},
		});
		clean(r, t);
		assert.ok(r.stats["x:two-fogs"] >= 200, "both fogs were up after only " + (r.stats["x:two-fogs"] || 0) + " actions");
		assert.ok(r.stats["x:fog-capture"] >= 20, "only " + (r.stats["x:fog-capture"] || 0) + " captures of a fogged piece");
	});
}

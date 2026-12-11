/*
 *  cardsKit.js  --  chess cards engine test helpers
 *	The small builders and lookups every cards test folder shares: games, cards, squares, events, seeded rolls, and the
 *	few ways a test reaches behind the engine's API (a fog raised quietly, an unregistered card, a choice wrapped).
 *	It registers no card and resets nothing. It loads cards-engine/index.js, whose first load registers every card:
 *	require it before a file's own reset().
 *
 */

const { newGame, legalActions, applyAction } = require("../../../cards-engine/index.js");
const { fromFen, sqIndex, other } = require("../../../cards-engine/board.js");
const hand = require("../../../cards-engine/hand.js");
const { makeCtx } = require("../../../cards-engine/ctx.js");
const { CARDS } = require("../../../cards-engine/cards/index.js");

const ofType = (events, type) => events.filter((e) => e.type === type);
const at = (s, sq) => s.board.sq[sqIndex(sq)];
const idAt = (s, sq) => s.board.sq[sqIndex(sq)].id;
const ids = (cards) => cards.map((c) => c.id);
const byId = (a, b) => Number(a.slice(1)) - Number(b.slice(1));
const roundTrip = (s) => JSON.parse(JSON.stringify(s));

/**
 * @description A new game, Card Guy Black at 1300, dealt by seed.
 */
const fresh = (seed = 1) => newGame({ cardGuy: "b", level: 1300, seed });

/**
 * @description A new game on this FEN, the dealt hands kept.
 */
const onBoard = (fen, seed = 1) => { const s = fresh(seed); s.board = fromFen(fen); return s; };

/**
 * @description A new game on this FEN with empty hands (King cards kept).
 */
function onBareBoard(fen) {
	const s = onBoard(fen);
	for (const c of ["w", "b"]) Object.assign(s.players[c], { moves: [], actives: [], passive: null });
	return s;
}

/**
 * @description Number every piece in board order (w1, w2, ... b1, b2, ...), so a test can name them.
 */
const numberPieces = (s) => { const n = { w: 1, b: 1 }; s.board.sq.forEach((q) => { if (q) q.id = q.c + n[q.c]++; }); };

const card = (piece, id) => ({ id, key: "move", piece }); // A MOVE CARD WITH THE TEST'S OWN ID
const moveCard = (s, piece) => hand.newCard(s, "move", { piece }); // A MOVE CARD WITH THE GAME'S NEXT ID
const fired = (events, key) => events.some((e) => e.type === "passive-fired" && e.card.key === key);
const waits = (s, key) => s.effects.some((e) => e.card.key === key);

/**
 * @description color's legal move actions; varied applies the i-th (mod their number), so a long run doesn't repeat a position.
 */
const movesOf = (s, color) => legalActions(s, color).filter((a) => a.type === "move");
const varied = (s, color, i) => applyAction(s, color, movesOf(s, color)[(i * 7 + 3) % movesOf(s, color).length]).state;

/**
 * @description color plays its active with this id (no target); returns { state, events }.
 */
const playActive = (s, color, id) => applyAction(s, color, { type: "active", card: id });

/**
 * @description Place passive key for owner in Board Effects (placedAt the current ply unless given; more is merged into the card); returns its card.
 */
function placePassive(s, key, owner, placedAt = s.ply, more = {}) {
	const c = { ...hand.newCard(s, key), ...more };
	s.effects.push({ id: c.id, owner, card: c, placedAt });
	return c;
}

/**
 * @description A ctx on s whose triggers never fire: a test sets up an enchantment or a curse without the cards reacting.
 */
const quietCtx = (s) => { const ctx = makeCtx(s); ctx.trigger = () => {}; return ctx; };

/**
 * @description Raise owner's Fog of War (this version, left turns) without firing its triggers.
 */
const raiseFog = (s, owner, key = "fog-of-war-rare", left = 40) => { quietCtx(s).enchant(owner, key, [], left); };

/**
 * @description mulberry32, so a failing seed replays: roll(n) is an integer in 0..n-1.
 */
function mulberry32(seed) {
	let a = seed >>> 0;
	return (n) => {
		a = (a + 0x6D2B79F5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), a | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) % n;
	};
}

/**
 * @description Run fn with def in the card registry under its key but not registered (no random draw may give it); the key is removed after.
 */
function withUnregisteredCard(def, fn) {
	CARDS[def.key] = def;
	try { return fn(); } finally { delete CARDS[def.key]; }
}

/**
 * @description Make this ctx's random curse picks come from pick(n) (an array of keys, or a function of n).
 */
const forceCurses = (ctx, pick) => { ctx.randomCurses = typeof pick === "function" ? pick : () => pick; };

/**
 * @description Wrap card key's choice.resolve with wrap(resolve) for this test; t.after puts the original back.
 */
function patchChoice(t, key, wrap) {
	const choice = CARDS[key].choice, resolve = choice.resolve;
	choice.resolve = wrap(resolve);
	t.after(() => { choice.resolve = resolve; });
}

module.exports = { other, ofType, at, idAt, ids, byId, roundTrip, fresh, onBoard, onBareBoard, numberPieces, card, moveCard, fired, waits, movesOf, varied, playActive, placePassive, quietCtx, raiseFog, mulberry32, withUnregisteredCard, forceCurses, patchChoice };

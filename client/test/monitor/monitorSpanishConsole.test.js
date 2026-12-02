/*
 *  monitorSpanishConsole.test.js  --  chess frontend tests
 *	The monitor's console on a Spanish page: a refused move prints its reason in Spanish, the typed move & square kept as typed.
 *	Run with npm run test:client
 *
 */

globalThis.localStorage = { getItem: () => "es", setItem() {}, removeItem() {} }; // THE PAGE'S SAVED CHOICE, READ ONCE WHEN i18n LOADS

globalThis.CHESS_SPANISH = true; // SPANISH IS OFF IN THE APP UNTIL IT IS FINISHED; THESE TESTS KEEP IT WORKING
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { run } = require("../../src/js/gameplay/three/monitor/commands.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const data = { gameId: "g1", who: "Ana", signedIn: true, cards: false, ai: true, over: false, yourTurn: true, playerColor: "w", offline: false, thinking: false, saving: false,
	fen: START, check: false, result: null, material: 0, moves: [], opening: null, opponent: "Bot", hint: null, offers: { draw: null, takeback: null }, sound: true, actions: [] };
const refuse = (line, reply) => run(line, { data, handlers: { move: () => reply }, term: { flipped: false, confirm: null } });

test("a refused move prints its reason in Spanish", () => {
	assert.deepEqual(refuse("e2e4", { reason: "Not your turn" }), [["Rechazada: No es tu turno", "hot"]]);
	assert.deepEqual(refuse("e2e4", { reason: "The game is over" }), [["Rechazada: La partida terminó", "hot"]]);
	assert.deepEqual(refuse("e2e4", { reason: "Moves can't be typed in this game" }), [["Rechazada: En esta partida no se pueden escribir jugadas", "hot"]]);
	assert.deepEqual(refuse("e2e4", null), [["Rechazada: No disponible.", "hot"]]);
});

test("a refused promotion names its square as typed, in Spanish", () => {
	assert.deepEqual(refuse("e7e8", { reason: "Add the piece, like e8=Q", square: "e8" }), [["Rechazada: Añade la pieza, como e8=Q", "hot"]]);
});

test("an illegal move is still named as typed", () => {
	assert.deepEqual(refuse("e2e5", { reason: "Illegal move" }), [["Rechazada: e2e5 no es legal.", "hot"]]);
});

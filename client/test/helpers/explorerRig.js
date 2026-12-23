/*
 *  explorerRig.js  --  chess frontend tests
 *	The real opening explorer panel (gameplay/explorer/index.js) on plain-object elements, a fake get & fake timers
 *
 */

const assert = require("node:assert/strict");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { createExplorerPanel } = require("../../src/js/gameplay/explorer/index.js");

const english = makeI18n({ lang: "en", words: {} });
const flush = () => new Promise((resolve) => setImmediate(resolve));

/**
 * @description A panel & what it did
 * @param  {[array]} answers [what each get answers in turn, a function is called for its promise]
 * @param  {[object]} options [{ open: the box, canPlay, onPlay, i18n, playedText }]
 * @return {[object]} { panel, elements, seen: { gets, played, timers, cleared, focused }, run: the pending timer, fire: run & the answer drawn }
 */
function explorerRig(answers = [], { open = true, canPlay = () => true, onPlay, i18n: { t, tn } = english, playedText } = {}) {
	const el = (tag) => ({
		tag, hidden: false, open: false, textContent: "", className: "", type: "", attrs: {}, listeners: {}, children: [], style: {},
		setAttribute(name, value) { this.attrs[name] = String(value); },
		addEventListener(type, fn) { this.listeners[type] = fn; },
		replaceChildren(...children) { this.children = children; },
		append(...children) { this.children.push(...children); },
		focus() { seen.focused = this; },
	});
	const elements = { box: Object.assign(el("details"), { open }), lichess: el("button"), masters: el("button"), opening: el("p"), status: el("p"), rows: el("ol") };
	const seen = { gets: [], played: [], timers: [], cleared: [] };
	const get = (fen, db) => { seen.gets.push({ fen, db }); const next = answers.shift(); return typeof next === "function" ? next() : Promise.resolve(next); };
	const panel = createExplorerPanel({
		get, elements, t, tn, canPlay, playedText,
		createElement: (tag) => el(tag),
		onPlay: (move) => { seen.played.push(move); onPlay?.(move); },
		setTimer: (fn, ms) => { seen.timers.push({ fn, ms, id: seen.timers.length + 1 }); return seen.timers.length; },
		clearTimer: (id) => seen.cleared.push(id),
	});
	// RUNS THE ONE TIMER STILL PENDING (NOT CLEARED, NOT RUN), AS IF ITS 300 ms WENT BY; FAILS IF THERE IS NONE
	const run = () => {
		const pending = seen.timers.filter((timer) => !timer.ran && !seen.cleared.includes(timer.id));
		assert.equal(pending.length, 1, "exactly one pending timer");
		pending[0].ran = true;
		pending[0].fn();
	};
	const fire = async () => { run(); await flush(); };
	return { panel, elements, seen, run, fire };
}

module.exports = { english, flush, explorerRig };

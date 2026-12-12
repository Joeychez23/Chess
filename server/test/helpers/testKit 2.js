/*
 *  testKit.js  --  chess server tests
 *	Timing & Config Helpers
 *  Waiting on something that happens soon, and changing config (or any settings object) for a test and putting it back
 *
 */

const { beforeEach, afterEach } = require("node:test");
const { setTimeout: sleep } = require("node:timers/promises"); // sleep(ms)

/**
 * @description Lets the promises a fired (mocked) timer started settle: setImmediate isn't mocked
 */
async function settle() {
	for (let i = 0; i < 20; i++) { await new Promise((resolve) => setImmediate(resolve)); }
}

/**
 * @description The promise's value, or onTimeout()'s when ms pass first (a throw rejects). The timer never keeps the run alive
 * @param  {[function]} onTimeout [e.g. () => false]
 */
const raceTimeout = (promise, ms, onTimeout) => Promise.race([promise, sleep(ms, undefined, { ref: false }).then(onTimeout)]);

/**
 * @description Checks every few ms until check() is true
 * @param  {[object]} options [{ every: ms between checks, max: how many waits before giving up (left out = never) }]
 * @return {[boolean]} met [false when it gave up]
 */
async function until(check, { every, max = Infinity }) {
	for (let waits = 0; !check(); waits++) {
		if (waits >= max) { return false; }
		await sleep(every);
	}
	return true;
}

/**
 * @description Sets these fields of target for this test, put back when it ends
 * @param  {[object]} t [the test's context]
 * @param  {[object]} target [config, or any settings object]
 * @param  {[object]} values [{ field: value }]
 */
function setConfig(t, target, values) {
	const saved = Object.fromEntries(Object.keys(values).map((key) => [key, target[key]]));
	Object.assign(target, values);
	t.after(() => Object.assign(target, saved));
}

/**
 * @description Sets these fields of target before each test of this file or describe, put back after each
 * @param  {[object]} target [config, or any settings object]
 * @param  {[object]} values [{ field: value }]
 */
function useConfig(target, values) {
	let saved;
	beforeEach(() => {
		saved = Object.fromEntries(Object.keys(values).map((key) => [key, target[key]]));
		Object.assign(target, values);
	});
	afterEach(() => Object.assign(target, saved));
}

module.exports = { sleep, settle, raceTimeout, until, setConfig, useConfig };

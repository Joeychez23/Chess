/*
 *  handler.js  --  chess server tests
 *	Calling A Route Handler Directly
 *  A fake request & response for one controller handler, and the data service client's calls faked per test
 *
 */

const { beforeEach, afterEach } = require("node:test");
const dataClient = require("../../dataClient.js");

/**
 * @description Calls a handler with a fake request & response
 * @param  {[function]} handler
 * @param  {[object]} req [{ query, params, body, user }, left out: query & params {}, user null]
 * @return {[object]} result [{ status (200 unless set), body: what json() got, headers: what set() got, by lower-case name }]
 */
async function callHandler(handler, req = {}) {
	const result = { status: 200, body: undefined, headers: {} };
	const res = {
		status(code) { result.status = code; return res; },
		set(name, value) { result.headers[name.toLowerCase()] = String(value); return res; },
		json(body) { result.body = body; return res; },
	};
	await handler({ query: {}, params: {}, user: null, ...req }, res);
	return result;
}

/**
 * @description Fakes these data service client calls before each test & puts the real ones back after it
 * @param  {[function]} makeAnswers [() => { name: what the fake resolves, or a function it calls (so it can throw) }, fresh for each test]
 * @return {[object]} fake [{ calls: [name, ...args] for each faked call this test, answers: this test's answers (a test may change them),
 * real: the real calls, by name }]
 */
function stubDataClient(makeAnswers) {
	const names = Object.keys(makeAnswers());
	const real = Object.fromEntries(names.map((name) => [name, dataClient[name]]));
	const calls = [];
	const answers = {};
	beforeEach(() => {
		calls.length = 0;
		for (const name of Object.keys(answers)) { delete answers[name]; }
		Object.assign(answers, makeAnswers());
		for (const name of names) {
			dataClient[name] = async (...args) => {
				calls.push([name, ...args]);
				if (typeof answers[name] == "function") { return answers[name](); }
				return answers[name];
			};
		}
	});
	afterEach(() => { Object.assign(dataClient, real); });
	return { calls, answers, real };
}

module.exports = { callHandler, stubDataClient };

/*
 *  dataService.js  --  chess server tests
 *	Stand-in Data Service Interception
 *  Every request to the real data service (config.dataServiceUrl) is recorded, and can be answered, stalled, held or handled
 *  by a test instead; anything else for it goes to the real data service
 *
 */

const config = require("../../../config");
const { realFetch, json, noAnswer } = require("./respond.js");

const requests = []; // EVERY REQUEST SINCE THE LAST reset(): { pathname, body (the raw body, parsed when a test reads it) }
const handlers = []; // A TEST'S OWN ANSWERS: { path (RegExp), answer(url, options, pass) } (dataServiceWillHandle)
const answers = []; // QUEUED DATA SERVICE ANSWERS: { path, status, message } (dataServiceWillAnswer), THE REAL DATA SERVICE WHEN NONE MATCHES
const stalls = []; // DATA SERVICE PATHS WHOSE NEXT ANSWER NEVER ARRIVES, AFTER THE DATA SERVICE DID THE WORK (dataServiceWillStall)
const holds = []; // DATA SERVICE PATHS WHOSE NEXT REQUEST WAITS UNTIL THE TEST LETS IT GO: { path, arrived, released } (dataServiceWillWait)

/**
 * @description Records a data service request and answers it, undefined for any other host
 */
function handle(url, options) {
	if (!url.startsWith(config.dataServiceUrl)) { return undefined; }
	const { pathname } = new URL(url);
	requests.push({ pathname, body: options?.body });
	const handler = handlers.find(({ path }) => path.test(pathname));
	return handler ? handler.answer(url, options, () => queuedOrReal(url, options, pathname)) : queuedOrReal(url, options, pathname);
}

/**
 * @description A queued answer, hold or stall for this path, or the real data service's answer
 */
async function queuedOrReal(url, options, pathname) {
	const queued = answers.findIndex((answer) => answer.path == pathname);
	if (queued != -1) {
		const [answer] = answers.splice(queued, 1);
		return json({ ...answer.extra, status: answer.status, message: answer.message }, answer.status);
	}
	const held = holds.findIndex((hold) => hold.path == pathname);
	if (held != -1) {
		const [hold] = holds.splice(held, 1);
		hold.arrived();
		await hold.released; // THEN IT GOES TO THE DATA SERVICE AS NORMAL
	}
	const stalled = stalls.indexOf(pathname);
	if (stalled != -1) {
		stalls.splice(stalled, 1);
		const res = await realFetch(url, { ...options, signal: undefined }); // THE DATA SERVICE DOES THE WORK & SAVES
		await res.arrayBuffer();
		return noAnswer(options); // ITS ANSWER NEVER COMES, THE CALLER TIMES OUT
	}
	return realFetch(url, options);
}

function reset() {
	requests.length = 0;
	handlers.length = 0;
	answers.length = 0;
	stalls.length = 0;
	holds.length = 0;
}

/**
 * @description The data service's next answer to this path is this refusal instead (a 404 "No such action" while the two instances run different code)
 * @param  {[string]} path [data service path, "/session/refresh"]
 * @param  {[number]} status [HTTP status]
 * @param  {[string]} message [refusal message]
 * @param  {[object]} extra [optional, more fields of the answer's body ({ open: true })]
 */
function dataServiceWillAnswer(path, status, message, extra = {}) {
	answers.push({ path, status, message, extra });
}

/**
 * @description The data service's next answer to this path comes too late: it saves, then the caller times out (a throttled DynamoDB, #281)
 * @param  {[string]} path [data service path, "/games/<id>/move"]
 */
function dataServiceWillStall(path) {
	stalls.push(path);
}

/**
 * @description The next request to this path waits before it reaches the data service, until the test lets it go (a request that lost a race)
 * @param  {[string]} path [data service path, "/games/<id>/cards"]
 * @return {[object]} hold [{ reached: resolves once the request is waiting, release(): lets it go }]
 */
function dataServiceWillWait(path) {
	const { promise: reached, resolve: arrived } = Promise.withResolvers();
	const { promise: released, resolve: release } = Promise.withResolvers();
	holds.push({ path, arrived, released });
	return { reached, release };
}

/**
 * @description Until the next reset(), the test answers every data service request whose path matches
 * @param  {[RegExp]} path [e.g. /^\/games\/([^/]+)\/review$/]
 * @param  {[function]} answer [(url, options, pass) => Response, pass() = what the data service would answer]
 */
function dataServiceWillHandle(path, answer) {
	handlers.push({ path, answer });
}

const bodiesTo = (sent, suffix) => sent.filter(({ pathname }) => pathname.endsWith(suffix)).map(({ body }) => JSON.parse(body));

/**
 * @description The JSON bodies sent to data service paths ending with suffix since the last reset(), in order
 * @param  {[string]} suffix [e.g. "/users/me/settings"]
 */
const dataServiceBodies = (suffix) => bodiesTo(requests, suffix);

/**
 * @description The JSON bodies sent to data service paths ending with suffix while run() runs
 * @return {[array]} bodies [in order]
 */
async function recordDataService(suffix, run) {
	const from = requests.length;
	await run();
	return bodiesTo(requests.slice(from), suffix);
}

module.exports = { handle, reset, dataServiceWillAnswer, dataServiceWillStall, dataServiceWillWait, dataServiceWillHandle, dataServiceBodies, recordDataService };

/*
 *  respond.js  --  chess server tests
 *	Stand-in Answers
 *  What the stand-ins (auth0.js, dataService.js, engine.js) answer with, and the real fetch captured before start() swaps in the stand-in
 *
 */

const realFetch = globalThis.fetch; // LOADED BY server.js BEFORE start() SETS THE STAND-IN

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * @description An answer that never comes: the caller's own timeout aborts it
 */
const noAnswer = (options) => new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));

module.exports = { realFetch, json, noAnswer };

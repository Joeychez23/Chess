/*
 *  server.js  --  chess server tests
 *	Test Server
 *  Starts the real /api routes & page routes on a random local port, and the real data service (data-service/) next to it on the
 *  in-memory tables, so every test goes server -> data service -> tables like the live site. The server's other calls out
 *  (Auth0 and the Stockfish engine API) are answered by the stand-ins in standIn/ instead of the network. Socket.IO runs on the API like index.js,
 *  listen() (clients.js) hears what a player's tabs get. Every helper a test needs is exported from here
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const http = require("http");
const fakeDynamo = require("../../../data-service/test/helpers/fakeDynamo.js"); // THE DATA SERVICE'S TABLES (IT'S THE ONLY CODE WITH DYNAMODB)
const config = require("../../config");
const { resetLimits } = require("../../middleware/rateLimit.js");
const { resetHealth } = require("../../utils/health.js");
const { realFetch } = require("./standIn/respond.js");
const auth0 = require("./standIn/auth0.js");
const dataService = require("./standIn/dataService.js");
const engine = require("./standIn/engine.js");
const clients = require("./clients.js");

const STAND_INS = [auth0, dataService, engine]; // THEIR HOSTS DON'T OVERLAP, THE FIRST TO ANSWER WINS

/* ---------------------------------------------------------------- */
// Start
/* ---------------------------------------------------------------- */
/**
 * @description Starts the data service (on the in-memory tables) & the API on 127.0.0.1, with the stand-in Auth0 & engine
 * @return {[object]} server [call .close() when the tests are done, it closes the data service too; server.io is its Socket.IO server]
 */
async function start() {
	fakeDynamo.install();
	globalThis.fetch = standInFetch;

	const dataServer = require("../../../data-service/index.js").listen(0, "127.0.0.1");
	await new Promise((resolve) => dataServer.once("listening", resolve));
	config.dataServiceUrl = `http://127.0.0.1:${dataServer.address().port}`; // dataClient.js READS IT ON EVERY CALL

	const app = require("../../app.js").createApp((req, res, next) => next()); // THE SAME STACK AS index.js (app.js), MINUS client/dist, WHICH THE SERVER TESTS DON'T BUILD. REQUIRED HERE, SO THE ROUTES LOAD AT start() AS BEFORE

	const server = http.createServer(app);
	server.io = require("../../controllers/socketController.js").initSocket(server); // SAME AS index.js
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	clients.useServer(`http://127.0.0.1:${server.address().port}`);
	const close = server.close.bind(server);
	server.close = (done) => { dataServer.close(); return close(done); };
	return server;
}

/**
 * @description Clears the tables, the stand-ins' users, queues & records, the guests' cookies & tabs, the new game limits and the chat flood limits between tests
 */
function reset() {
	fakeDynamo.reset();
	[...STAND_INS, clients].forEach((standIn) => standIn.reset()); // clients CLOSES THE TABS BEFORE THE LIMITS RESET
	resetLimits();
	require("../../controllers/socketController.js").resetChatLimits();
	require("../../utils/abortStrikes.js").abortStrikes.reset();
	resetHealth();
}

/**
 * @description Answers fetch for the Auth0 tenant, the engine API & the data service requests a test set up from the stand-ins,
 * everything else goes out as normal (the test's own requests & the real data service)
 */
async function standInFetch(url, options) {
	for (const standIn of STAND_INS) {
		const answer = await standIn.handle(url, options);
		if (answer) { return answer; }
	}
	return realFetch(url, options);
}

/* ---------------------------------------------------------------- */
// Players
/* ---------------------------------------------------------------- */
/**
 * @description A signed in player: their session user, and their Auth0 account
 * @param  {[string]} name [e.g. "alice", also their player id]
 * @return {[object]} player [{ id, email, password, user }]
 */
function player(name) {
	const user = { user_id: `auth0|${name}`, email: `${name}@test`, email_verified: true, user_metadata: { screenname: name[0].toUpperCase() + name.slice(1) } };
	const password = `${name}-password`;
	auth0.addUser(user, password);
	return { id: name, email: user.email, password, user };
}

/**
 * @description Gives a player a username (their screenname), so friends can invite them
 * @param  {[object]} who [from player()]
 * @return {[string]} username [what an invite finds them by]
 */
async function named(who) {
	const username = who.user.user_metadata.screenname;
	await call("PUT", "/api/user/username", { as: who, body: { username } });
	return username;
}

const { call, callBody, send, logIn, page, listen, ourOrigin } = clients;
const { auth0WillRefuseDeletes, hasAuth0User, auth0WillSign, auth0WillBlock, auth0WillStall, auth0Logins, auth0Signups, auth0Resets } = auth0;
const { engineWillPlay, engineWillScore, engineWillThrottle, engineCalls, engineBodies } = engine;
const { dataServiceWillAnswer, dataServiceWillStall, dataServiceWillWait, dataServiceWillHandle, dataServiceBodies, recordDataService } = dataService;

module.exports = {
	start, reset, player, named,
	call, callBody, send, logIn, page, listen, ourOrigin,
	auth0WillRefuseDeletes, hasAuth0User, auth0WillSign, auth0WillBlock, auth0WillStall, auth0Logins, auth0Signups, auth0Resets,
	engineWillPlay, engineWillScore, engineWillThrottle, engineCalls, engineBodies,
	dataServiceWillAnswer, dataServiceWillStall, dataServiceWillWait, dataServiceWillHandle, dataServiceBodies, recordDataService,
	peek: fakeDynamo.peek, poke: fakeDynamo.poke, throttleBatchReads: fakeDynamo.throttleBatchReads,
};

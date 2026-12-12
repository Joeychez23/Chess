/*
 *  app.js  --  chess server
 *	App
 *	The express app: headers, the API's own-page check, cookies, JSON bodies, the data service context, the client bundles (client/dist),
 *	the pages & the api (routes/), then the 503 & error answers. index.js serves it, the server tests start the same stack (test/helpers/server.js)
 *
 */

const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const routes = require("./routes");
const { playerContext, dataServiceDown } = require("./dataClient.js");
const { securityHeaders, staticHeaders } = require("./middleware/securityHeaders.js");
const { logServerErrors } = require("./middleware/logServerErrors.js");
const { requireOurPage } = require("./middleware/csrf.js");
const { serverError } = require("./middleware/serverError.js");

/**
 * @description Serves a client build folder: bundles, manifest & local assets. /sw.js is never cached long (staticHeaders)
 * @param  {[string]} dir [e.g. client/dist]
 * @return {[function]} middleware
 */
function staticBuild(dir) {
	return express.static(dir, { index: false, setHeaders: staticHeaders(dir) });
}

/**
 * @description Builds the express app with the whole middleware stack, in its production order
 * @param  {[function]} serveBuild [middleware serving client/dist (staticBuild); the server tests pass one that serves nothing]
 * @return {[object]} app
 */
function createApp(serveBuild) {
	const app = express();
	app.disable("x-powered-by"); // NO "X-Powered-By: Express" (#191)
	app.set("trust proxy", "loopback"); // nginx ON THE SAME MACHINE SENDS X-Forwarded-For, SO req.ip IS THE PLAYER'S ADDRESS (THE NEW GAME LIMITS)
	app.use(logServerErrors); // A LOG LINE FOR EACH 5xx ANSWER, AN ALARM COUNTS THEM (#194)
	app.use(securityHeaders); // CSP, NO FRAMING, nosniff, Referrer-Policy & HSTS IN PRODUCTION (middleware/securityHeaders.js)
	app.use("/api", requireOurPage); // A WRITE TO THE API FROM ANYWHERE BUT OUR OWN PAGE GETS 403 (middleware/csrf.js)
	app.use(cookieParser()); // SESSION TOKENS ARE READ FROM COOKIES (req.cookies)
	app.use(express.json()); // CHESS ROUTES SEND JSON BODIES (req.body)
	app.use(playerContext); // EACH DATA SERVICE CALL KNOWS WHOSE REQUEST IT'S FOR (dataClient.js)
	app.use((req, res, next) => path.extname(req.path) == ".html" ? next() : serveBuild(req, res, next)); // PAGES ONLY COME FROM THE PAGE ROUTES (routes/pageRoutes.js), SO THEIR SIGN IN CHECK CAN'T BE SKIPPED
	app.use(routes);

	app.use(dataServiceDown); // THE DATA SERVICE DIDN'T ANSWER: 503 "Try again in a moment"
	app.use(serverError); // ANYTHING ELSE: ITS 4XX, OR 500 (LOGGED)
	return app;
}

module.exports = { createApp, staticBuild };

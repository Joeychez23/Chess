/*
 *  errors.js  --  chess server
 *	Errors
 *	The two errors a request can end on that aren't the player's fault: a service that didn't answer (DataServiceDown, answered
 *	503 "Try again in a moment") & an access token that ran out mid-request (SessionExpired, answered 401 "SESSION EXPIRED").
 *	A leaf: dataClient.js, middleware/auth.js & utils/auth0.js build them here, everything else checks them here
 *
 */

const DOWN = "DataServiceDown";
const EXPIRED = "SessionExpired";

/**
 * @description The error for a service that can't answer (the data service, Auth0, or a session key we don't have)
 * @param  {[string]} message [logged as it is]
 */
function serviceDown(message) {
	const err = new Error(message);
	err.name = DOWN;
	return err;
}

/**
 * @description The error a data service call throws when the signed in player's access token ran out mid-request
 */
function sessionExpired() {
	const err = new Error("Data service: the player's access token ran out mid-request");
	err.name = EXPIRED;
	return err;
}

const isDown = (err) => err.name == DOWN;
const isSessionExpired = (err) => err.name == EXPIRED;

/**
 * @description A .catch() for a read or write that may fail on a service being down: null then, any other error is thrown on
 */
function nullIfDown(err) {
	if (!isDown(err)) { throw err; }
	return null;
}

module.exports = { serviceDown, sessionExpired, isDown, isSessionExpired, nullIfDown };

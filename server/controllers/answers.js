/*
 *  answers.js  --  chess server
 *	Answers
 *	Who the signed in requester is (userPlayerId) & answering with the real HTTP status (reply, httpStatus, relay, refusal, answerSaved), for every controller
 *	& the socket hub. A data service message wrapped as status: 500 (a lost save) gets its real status back, in the body & the HTTP status
 *
 */

// A status: 500 in the body that isn't the server breaking (data-service/db/). Any other 500 is
const NOT_FOUND = /^(Game data not found|User data not found)/;
const CONFLICT = /^(Board changed|Game is already over|Game lists changed|Invite was already answered|It's not the AI's turn)/;

/**
 * @description Player id for a signed in user
 * @param  {[object]} user [session user]
 * @return {[string]} playerId [auth0 user id without "auth0|", same as the client]
 */
function userPlayerId(user) {
	return user.user_id.split("auth0|")[1];
}

/**
 * @description Sends a body with its real status (httpStatus) as both the HTTP status & the body's status, for answers that can be a game or a refusal
 * @param  {[object]} res [express response]
 * @param  {[object]} body [{ status, ..., message }]
 */
function reply(res, body) {
	const status = httpStatus(body);
	return res.status(status).json({ ...body, status });
}

/**
 * @description Only the status & message of a data service answer, the body a refusal is passed on with (reply)
 * @param  {[object]} response [{ status, message, ... }]
 * @return {[object]} body [{ status, message }]
 */
function refusal(response) {
	return { status: response.status, message: response.message };
}

/**
 * @description Sends a data service answer as it is, or only its status & message when it refused
 * @param  {[object]} res
 * @param  {[object]} response [{ status, ... }]
 */
function relay(res, response) {
	if (response.status != 200) { return reply(res, refusal(response)); }
	return res.json(response);
}

/**
 * @description The real HTTP status of an answer that may say status: 500 for a refusal: the data service answers 404 & 409 itself, but
 * some handlers here wrap its message as a 500 (reply sends the real one as the body's status too).
 * A 500 nothing here recognizes stays a 500: those are what the 5xx alarm is for (terraform/modules/monitoring)
 * @param  {[object]} response [an answer with { status, message }]
 * @return {[number]} status [404 not found, 409 conflict, otherwise the answer's own status]
 */
function httpStatus(response) {
	if (response.status != 500) { return response.status; }
	if (NOT_FOUND.test(response.message)) { return 404; }
	if (CONFLICT.test(response.message)) { return 409; }
	return 500;
}

/**
 * @description Answers a save: our own line on a 200, since the data service's can name the player id. A refusal keeps its line & gets its real status
 * @param  {[object]} res [express response]
 * @param  {[object]} response [the data service's { status, message }]
 * @param  {[string]} saved [the 200's message]
 * @param  {[object]} echoed [what else the body carries, e.g. { settings }, left out = nothing]
 */
function answerSaved(res, response, saved, echoed) {
	const status = httpStatus(response);
	return res.status(status).json({ status, ...echoed, message: response.status == 200 ? saved : response.message });
}

module.exports = { userPlayerId, reply, refusal, relay, httpStatus, answerSaved };

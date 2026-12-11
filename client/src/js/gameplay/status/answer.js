/*
 *  answer.js  --  chess frontend
 *	No Answer
 *	Whether a request to the chess server got a usable answer. No page state: the play page's moves & the spectator board's rules
 *	(watch/rules.js, run by the client tests) share it
 *
 */

/**
 * @description The request got no usable answer: the network failed or the server broke (validate/index.js returns nothing
 * when fetch or the JSON fails, serverError is an HTTP 5xx). Any other answer that isn't a 200 is the server saying no
 * @param  {[object]} response [from validate/index.js]
 * @return {[boolean]}
 */
function noAnswer(response) {
	return !response || !!response.serverError;
}

module.exports = { noAnswer };

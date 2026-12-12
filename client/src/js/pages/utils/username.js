/*
 *  username.js  --  chess frontend
 *	The username rule on the client: Create account's check, said in words while the player types, & the Friends page's yes or no
 *	before an invite or a request is sent (server/utils/username.js has the full rules).
 *	Same rule as the input's pattern="[A-Za-z0-9_\-]+", minlength="3" & maxlength="20"
 *
 */

const USERNAME_HINT = "3 to 20 letters, numbers, _ or -. Friends see it on invites and games.";

/**
 * @description What is wrong with a username, if anything
 * @param  {[string]} value [the username input's value]
 * @return {[string|null]} problem [English message (callers pass it through t()), or null when fine or still empty]
 */
function usernameProblem(value) {
	const name = value; // NOT TRIMMED: THE INPUT'S pattern CHECKS THE RAW VALUE, SO A SPACE IS WRONG HERE TOO
	if (!name) { return null; } // NOTHING TYPED YET, NOTHING TO SCOLD
	if (name.length < 3) { return "At least 3 characters."; }
	if (name.length > 20) { return "20 characters at most."; }
	if (!/^[A-Za-z0-9_-]+$/.test(name)) { return "Only letters, numbers, _ and -."; }
	return null;
}

/**
 * @description Whether what was typed could be a username
 * @param  {[string]} name [what was typed]
 * @return {[boolean]} valid [false when empty]
 */
function isUsername(name) {
	return Boolean(name) && !usernameProblem(name);
}

module.exports = { USERNAME_HINT, usernameProblem, isUsername };

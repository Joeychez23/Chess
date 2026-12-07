/*
 *  waiting.js  --  chess frontend
 *	Home's waiting line: "3 waiting on you // 2 game invites // 1 friend request", a link to /friends, hidden while nothing waits.
 *	It names counts, not people (no name lists to word in two languages)
 *
 */

const { tn } = require("../../i18n/index.js");

/**
 * @description What waits on the player: the game invites they got & the friend requests they got
 * @param  {[object]} gameData [GET /api/chess/user/:userId response, or null]
 * @param  {[object]} friendData [GET /api/user/friends response, or null]
 * @return {[object]} counts [{ invites, requests }]
 */
function waitingCounts(gameData, friendData) {
	return {
		invites: gameData?.received_invites?.length || 0,
		requests: friendData?.status == 200 ? friendData.received?.length || 0 : 0, // A FAILED READ COUNTS NONE
	};
}

/**
 * @description Draws the waiting line from the counts, or hides it when nothing waits
 * @param  {[object]} line [{ link, title, detail }: #waitingLink, #waitingTitle, #waitingDetail]
 * @param  {[object]} counts [waitingCounts()]
 */
function renderWaiting({ link, title, detail }, { invites, requests }) {
	const total = invites + requests;
	link.hidden = !total;
	if (!total) { return; }
	title.textContent = tn("{count} waiting on you", "{count} waiting on you", total);
	const parts = [];
	if (invites > 0) { parts.push(tn("{count} game invite", "{count} game invites", invites)); }
	if (requests > 0) { parts.push(tn("{count} friend request", "{count} friend requests", requests)); }
	detail.textContent = parts.join(" // ");
}

module.exports = { waitingCounts, renderWaiting };

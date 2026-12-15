/*
 *  friends.js  --  data service
 *	Friend Requests (#40)
 *  What each action does to the two players' friend lists, & when it's refused. Both rows are saved together (changeFriends in db/)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const MAX_FRIENDS = 50; // WITH THE REQUESTS BELOW, AT MOST 100 NAMES TO LOOK UP: ONE BATCH GET
const MAX_REQUESTS = 25; // SENT & RECEIVED EACH, SO NOBODY'S ROW CAN BE FILLED WITH REQUESTS
const MAX_BLOCKED = 50; // BLOCKED PLAYERS ON ONE ROW (#111), READ BY THEMSELVES IN A SECOND BATCH GET

const crypto = require("crypto");

const drop = (list, id) => { const at = list.indexOf(id); if (at >= 0) { list.splice(at, 1); } return at >= 0; };
const blocks = (mine, theirs, me, them) => mine.blocked.includes(them) || theirs.blocked.includes(me); // EITHER WAY, THE BLOCKED PLAYER IS NEVER TOLD

/* ---------------------------------------------------------------- */
// Actions
/* ---------------------------------------------------------------- */
/**
 * @description Each action edits both players' lists, or answers why it can't. They can run more than once, on fresh lists (changeFriends)
 * @param  {[object]} mine [the requester's { friends, sent, received, blocked }, arrays of player ids]
 * @param  {[object]} theirs [the other player's]
 * @param  {[string]} me [the requester's id]
 * @param  {[string]} them [the other player's id]
 * @return {[object]} refused [{ status, message }, nothing when the lists were edited]
 */
const FRIEND_ACTIONS = {
	request(mine, theirs, me, them) {
		if (blocks(mine, theirs, me, them)) { return { status: 403, message: "You can't send them a request" }; }
		if (mine.friends.includes(them)) { return { status: 409, message: "You're already friends" }; }
		if (mine.sent.includes(them)) { return { status: 409, message: "You already sent them a request" }; }
		if (mine.received.includes(them)) { return { status: 409, message: "They already sent you a request, accept it in Friends" }; }
		if (mine.friends.length >= MAX_FRIENDS) { return { status: 409, message: "Your friends list is full" }; }
		if (mine.sent.length >= MAX_REQUESTS) { return { status: 409, message: "You have too many requests waiting" }; }
		if (theirs.received.length >= MAX_REQUESTS) { return { status: 409, message: "They have too many requests waiting" }; }
		mine.sent.push(them);
		theirs.received.push(me);
	},
	accept(mine, theirs, me, them) {
		if (!mine.received.includes(them)) { return { status: 404, message: "That request was cancelled" }; }
		if (blocks(mine, theirs, me, them)) { return { status: 403, message: "You can't send them a request" }; }
		if (mine.friends.length >= MAX_FRIENDS) { return { status: 409, message: "Your friends list is full" }; }
		if (theirs.friends.length >= MAX_FRIENDS) { return { status: 409, message: "Their friends list is full" }; }
		drop(mine.received, them);
		drop(theirs.sent, me);
		mine.friends.push(them);
		theirs.friends.push(me);
	},
	decline(mine, theirs, me, them) {
		if (!drop(mine.received, them)) { return { status: 404, message: "That request was cancelled" }; }
		drop(theirs.sent, me);
	},
	cancel(mine, theirs, me, them) {
		if (!drop(mine.sent, them)) { return { status: 404, message: "That request was already answered" }; }
		drop(theirs.received, me);
	},
	remove(mine, theirs, me, them) {
		if (!drop(mine.friends, them)) { return { status: 404, message: "You're not friends" }; }
		drop(theirs.friends, me);
	},
	block(mine, theirs, me, them) { // ENDS THE FRIENDSHIP & ANY REQUEST EITHER WAY, IN THE SAME SAVE
		if (mine.blocked.includes(them)) { return { status: 409, message: "You already blocked them" }; }
		if (mine.blocked.length >= MAX_BLOCKED) { return { status: 409, message: "Your block list is full" }; }
		unlinkFriends(mine, theirs, me, them);
		mine.blocked.push(them);
	},
	unblock(mine, theirs, me, them) {
		if (!drop(mine.blocked, them)) { return { status: 404, message: "You haven't blocked them" }; }
	},
};

/**
 * @description Takes two players off each other's lists, whatever they are to each other (Delete my data)
 */
function unlinkFriends(mine, theirs, me, them) {
	for (const list of ["friends", "sent", "received"]) {
		drop(mine[list], them);
		drop(theirs[list], me);
	}
}

/**
 * @description The handle the settings page unblocks a player without a username by (#536), never their id. It hashes both ids, so it only
 * matches on the blocker's own list & doesn't give the blocked id away
 * @param  {[string]} me [the blocker's id]
 * @param  {[string]} them [the blocked player's id]
 * @return {[string]} ref [16 base64url characters]
 */
function blockRef(me, them) {
	return crypto.createHash("sha256").update(`${me}:${them}`).digest("base64url").slice(0, 16);
}


module.exports = { FRIEND_ACTIONS, unlinkFriends, blockRef, MAX_FRIENDS, MAX_REQUESTS, MAX_BLOCKED };

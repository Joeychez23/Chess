/*
 *  createOffer.js  --  chess frontend
 *	Menu: one ask of the opponent, a draw offer or a takeback request (offers.js makes one of each). Its state, its menu item & the
 *	Accept / Decline prompt, what a game from the server & the socket's event say about it, & Decline. The words & the request are each kind's
 *
 */

const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { showStatus, clearStatus, MESSAGE_TIME } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE
const { setUnavailable, setFill, stopFill } = require("../../pages/utils/menuItem.js"); // THE MENU ITEMS' STATES, LIKE THE OTHER PAGES

/**
 * @description One kind of ask
 * @param  {[object]} kind [{ button: the menu item, prompt: Accept & Decline, slot: the message area's ("draw" | "takeback"), field: the game's
 * ("draw_offer" | "takeback_request"), asked: the socket's state for a new one ("offered" | "requested"), label(offer): the item's words,
 * incomingText(), declinedText(): the opponent's ask & their decline, decline(url, id): Decline's request, declineLog, declineFailedText() }]
 * @return {[object]} offer [{ board, sent, incoming, loading, render(), sync(response), showIncoming(), event(state, mine), decline(e), reset() }]
 */
function createOffer({ button, prompt, slot, field, asked, label, incomingText, declinedText, decline, declineLog, declineFailedText }) {
	const offer = {
		board: null, // THE BOARD sent & incoming ARE ABOUT, A MOVE ENDS THEM
		sent: false, // THIS PLAYER ASKED FOR THIS MOVE (A DRAW: USED THEIR OFFER)
		incoming: false, // THE OPPONENT'S IS STANDING
		loading: false, // THE REQUEST IS SAVING (THE AI CAN TAKE A FEW SECONDS TO ANSWER)

		// THE ITEM'S WORDS & STATE, ACCEPT / DECLINE WHILE THE OPPONENT'S STANDS. ASKED ALREADY: NOTHING TO PRESS UNTIL A MOVE
		render() {
			prompt.hidden = !offer.incoming;
			setUnavailable(button, offer.sent && !offer.incoming && !offer.loading);
			if (offer.loading) { setFill(button); }
			else { stopFill(button); }
			button.innerText = label(offer);
		},

		// A NEW BOARD MEANS A MOVE (OR A TAKEBACK), WHICH ENDS ANY ASK. ON THE SAME BOARD THIS ONLY ADDS WHAT IT FINDS, A READ CAN BE FROM BEFORE THE ASK THE SOCKET JUST TOLD ABOUT
		sync(response) {
			if (response.game_board != offer.board) {
				offer.board = response.game_board;
				offer.sent = false;
				offer.incoming = false;
				clearStatus(slot);
			}
			if (response[field] == game.playerColor) { offer.sent = true; }
			else if (response[field]) { offer.showIncoming(); }
			offer.render();
		},

		// THE OPPONENT'S IS STANDING, THE MESSAGE AREA READS IT OUT
		showIncoming() {
			offer.incoming = true;
			showStatus(slot, incomingText());
		},

		// THE SOCKET'S EVENT, ANOTHER TAB OF THIS PLAYER'S COUNTS TOO
		event(state, mine) {
			if (state == asked && mine) { offer.sent = true; }
			else if (state == asked) { offer.showIncoming(); }
			else if (mine) { offer.incoming = false; clearStatus(slot); }
			else {
				offer.sent = true;
				showStatus(slot, declinedText(), MESSAGE_TIME);
			}
			offer.render();
		},

		// DECLINE: THE GAME GOES ON & THE OPPONENT IS TOLD. WHEN IT FAILS THE ASK STANDS, A MOVE TURNS IT DOWN TOO
		async decline(e) {
			e.preventDefault();
			e.stopPropagation();
			if (!offer.incoming) { return; }
			const response = await decline(game.GAME_URL, game.GAME_ID);
			if (response?.status == 200 || response?.status == 409) { // 409: IT ALREADY ENDED
				offer.incoming = false;
				clearStatus(slot);
				offer.render();
				return;
			}
			console.log(response?.message || declineLog);
			showStatus("action", declineFailedText(), MESSAGE_TIME);
		},

		// THE GAME ENDED: NOTHING STANDS
		reset() {
			offer.sent = false;
			offer.incoming = false;
			clearStatus(slot);
			offer.render();
		},
	};
	return offer;
}

module.exports = { createOffer };

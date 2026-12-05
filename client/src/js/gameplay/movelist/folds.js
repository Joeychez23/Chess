/*
 *  folds.js  --  chess frontend
 *	Side panel folds
 *	A <details> in the side panel (the explorer, Load FEN or PGN) opens as the player left it: "open" or "closed" in localStorage
 *	under its key (FOLD_EXPLORER, FOLD_LOAD), like the move list's MOVE_LIST. Storage blocked (private mode): it still opens & closes
 *
 */

/**
 * @description Opens the fold if it was left open & saves each toggle
 * @param  {[HTMLDetailsElement]} details
 * @param  {[string]} key [localStorage key]
 * @param  {[Storage]} storage [localStorage when not given]
 */
function rememberOpen(details, key, storage) {
	const store = () => storage || localStorage; // READ INSIDE THE try: A BLOCKED localStorage THROWS ON ACCESS
	try { if (store().getItem(key) == "open") { details.open = true; } } catch { } // STORAGE BLOCKED -> CLOSED
	details.addEventListener("toggle", function () {
		try { store().setItem(key, details.open ? "open" : "closed"); } catch { } // NOT SAVED (PRIVATE MODE) -> ONLY UNTIL THE PAGE RELOADS
	});
}

module.exports = { rememberOpen };

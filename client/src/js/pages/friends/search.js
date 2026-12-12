// Owns the Challenge form's player search: usernames starting with what's typed, listed under the field, pressing one fills it
const { searchPlayers } = require("../../gameplay/validate/index.js");
const { t, tn, tm } = require("../../i18n/index.js");
import { USER_URL, multiEmailInput, playerResults, playerSearchNote } from "./page.js";

const SEARCH_DELAY = 250; // MS AFTER THE LAST KEY BEFORE A PLAYER SEARCH, SO A NAME TYPED QUICKLY IS ONE OR TWO SEARCHES

let searchTimer = null; // THE PLAYER SEARCH WAITING FOR SEARCH_DELAY
let searchTurn = 0; // A NEWER KEY PRESS MAKES AN OLDER SEARCH'S ANSWER STALE

/**
 * @description Searches for players as a username is typed, once the keys stop for SEARCH_DELAY
 */
export function handlePlayerSearch() {
	clearPlayerSearch();
	const prefix = multiEmailInput.value.trim();
	if (!/^[A-Za-z0-9_-]{2,20}$/.test(prefix)) { return; } // server/utils/username.js readSearchPrefix
	const turn = searchTurn;
	searchTimer = setTimeout(() => showPlayers(prefix, turn), SEARCH_DELAY);
}

/**
 * @description Asks for the usernames & lists them under the field, unless another key was pressed since
 * @param  {[string]} prefix [what was typed]
 * @param  {[number]} turn [searchTurn when it was typed]
 */
async function showPlayers(prefix, turn) {
	const response = await searchPlayers(USER_URL, prefix);
	if (turn != searchTurn) { return; }
	if (response?.status == 429) { return playerSearchNote.innerText = tm(response.message); }
	if (response?.status != 200) { return playerSearchNote.innerText = t("Couldn't search for players. Try again"); }
	if (!response.usernames.length) { return playerSearchNote.innerText = t("No players found"); }
	playerResults.replaceChildren(...response.usernames.map(playerResult));
	playerResults.hidden = false;
	playerSearchNote.innerText = tn("{count} player found", "{count} players found", response.usernames.length);
}

/**
 * @description One found player: pressing it fills the field, ready for Invite
 * @param  {[string]} username [as they wrote it]
 * @return {[element]} item [the list item]
 */
function playerResult(username) {
	const item = document.createElement("li");
	const button = document.createElement("button");
	button.type = "button";
	button.className = "btn btnLine";
	button.textContent = username;
	button.addEventListener("click", () => pickPlayer(username));
	item.append(button);
	return item;
}

/**
 * @description A found player was pressed: their username goes in the field & the list closes
 * @param  {[string]} username [as they wrote it]
 */
function pickPlayer(username) {
	multiEmailInput.value = username;
	clearPlayerSearch();
	multiEmailInput.focus();
}

/**
 * @description Clears the found players & cancels a search still waiting or on its way
 */
export function clearPlayerSearch() {
	clearTimeout(searchTimer);
	searchTurn++;
	playerResults.replaceChildren();
	playerResults.hidden = true;
	playerSearchNote.innerText = "";
}

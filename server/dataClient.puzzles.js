/*
 *  dataClient.puzzles.js  --  chess server
 *	Data Service Client: the opening explorer cache, puzzles & gauntlets
 *  Part of dataClient.js, which every other file requires (the tests patch its functions there)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { call, serverCall } = require("./dataClient.call.js");


/* ---------------------------------------------------------------- */
// Explorer, Puzzles & Gauntlets
/* ---------------------------------------------------------------- */
/**
 * @description A cached opening explorer answer (a chess server call, no player)
 * @param  {[string]} key [utils/explorer.js explorerKey()]
 * @return {[object]} response [{ status: 200, data } | { status: 404 }]
 */
function loadExplorer(key) {
	return serverCall("GET", `/explorer/${encodeURIComponent(key)}`);
}

/**
 * @description Caches an opening explorer answer for 30 days (a chess server call, no player)
 * @param  {[string]} key [utils/explorer.js explorerKey()]
 * @param  {[object]} data [utils/explorer.js trimAnswer()]
 * @return {[object]} response [{ status: 200 } | 400]
 */
function saveExplorer(key, data) {
	return serverCall("PUT", `/explorer/${encodeURIComponent(key)}`, { data });
}

/**
 * @description A random puzzle in a 200 point range (unlimited), for a signed in player or a guest. Nothing is saved
 * @param  {[string]} theme [one of the themes, undefined for any]
 * @param  {[number]} min [one of the range starts, 600 ... 2800]
 * @param  {[number]} max [min + 200]
 * @return {[object]} response [{ status: 200, puzzle (with its moves) } | 400 | 404]
 */
function nextPuzzle(theme, min, max) {
	return call("POST", "/puzzles/next", { theme, min, max });
}

/**
 * @description A puzzle with its solution, to check a move against (a chess server call, no player)
 * @param  {[string]} puzzleId
 * @return {[object]} response [{ status: 200, puzzle } | 400 | 404]
 */
function loadPuzzle(puzzleId) {
	return serverCall("GET", `/puzzles/${encodeURIComponent(puzzleId)}`);
}

/**
 * @description Starts a gauntlet for the signed in player, reserving all its puzzles
 * @param  {[object]} settings [{ min, max, theme (undefined for any), length }]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle (with its moves) } | 400 | 404 | 409]
 */
function startGauntlet(settings) {
	return call("POST", "/gauntlets/open", settings);
}

/**
 * @description The signed in player's open gauntlet and its current puzzle
 * @return {[object]} response [{ status: 200, gauntlet, puzzle (with its moves) } | 404 "No open gauntlet"]
 */
function openGauntlet() {
	return call("GET", "/gauntlets/open");
}

/**
 * @description Records the current box's result, once
 * @param  {[number]} index [the current box]
 * @param  {[string]} result ["solved" | "missed"]
 * @return {[object]} response [{ status: 200, gauntlet } | 400 | 404 | 409 "Box decided"]
 */
function decideGauntletBox(index, result) {
	return call("POST", "/gauntlets/open/box", { index, result });
}

/**
 * @description Moves on from a decided box: the next puzzle, or the card after the last box
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | { status: 200, card } | 404 | 409 "Box not decided"]
 */
function nextGauntletBox() {
	return call("POST", "/gauntlets/open/next");
}

/**
 * @description Ends the open gauntlet, its unplayed boxes forfeited
 * @return {[object]} response [{ status: 200, card } | 404]
 */
function forfeitGauntlet() {
	return call("POST", "/gauntlets/open/forfeit");
}

/**
 * @description The signed in player's cards from the last 21 days and their saved ones, newest first
 * @return {[object]} response [{ status: 200, cards, featured (card id | null) }]
 */
function listGauntlets() {
	return call("GET", "/gauntlets");
}

/**
 * @description Saves, unsaves or features one of the player's cards
 * @param  {[string]} id [a card id, "<ms>-<8 hex>"]
 * @param  {[string]} action ["save" | "unsave" | "feature"]
 * @return {[object]} response [{ status: 200, card, featured } | 400 | 404 "Gauntlet not found"]
 */
function changeGauntlet(id, action) {
	return call("POST", `/gauntlets/${encodeURIComponent(id)}/${action}`);
}

/**
 * @description Takes the featured card off the player's profile (it stays saved)
 * @return {[object]} response [{ status: 200, featured: null }]
 */
function unfeatureGauntlet() {
	return call("POST", "/gauntlets/unfeature");
}


module.exports = { loadExplorer, saveExplorer, nextPuzzle, loadPuzzle, startGauntlet, openGauntlet, decideGauntletBox, nextGauntletBox, forfeitGauntlet, listGauntlets, changeGauntlet, unfeatureGauntlet };

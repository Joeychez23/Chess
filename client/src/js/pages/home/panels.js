/*
 *  panels.js  --  chess frontend
 *	Home's figures strip (your turn, invites, rating, puzzle rating, friends online), the right column's Puzzles panel,
 *	Recent results (the last three finished games with Review & Rematch) & the leaderboard top three.
 *	Everything from the server is written as text, never as HTML
 *
 */

import { yourTurn } from "./continue.js";
import { navCounts } from "../utils/siteNav.js";
import { request } from "../../gameplay/validate/index.js";
import { t, tn } from "../../i18n/index.js";

const DASH = "—"; // A figure with no meaning yet (no rating, no puzzle tried)
const MARK_WORDS = { W: "Won", L: "Lost", D: "Draw", A: "Aborted" };


/* ---------------------------------------------------------------- */
// Figures
/* ---------------------------------------------------------------- */
/**
 * @description A rating as Home has always shown it: the number, with a ? while it's provisional
 * @param  {[object]} rating [{ rating, provisional }]
 * @return {[string]} text ["1412?"]
 */
function ratingText(rating) {
	return `${rating.rating}${rating.provisional ? "?" : ""}`;
}

/**
 * @description The five figures' values, as text
 * @param  {[object]} data [{ gameData: GET /api/chess/user/:userId, friendData: GET /api/user/friends, fulls: { [gameId]: full game or null } }]
 * @return {[object]} values [{ turn, invites, rating, puzzles, friends }, "0" counts & "—" ratings when there's no data]
 */
export function figureValues({ gameData, friendData, fulls } = {}) {
	const turn = Object.values(fulls || {}).filter((full) => full && yourTurn(full)).length;
	return {
		turn: String(turn),
		invites: String(gameData?.received_invites?.length || 0),
		rating: gameData?.rating ? ratingText(gameData.rating) : DASH,
		puzzles: gameData?.puzzle_rating?.attempts ? ratingText(gameData.puzzle_rating) : DASH,
		friends: String(navCounts(gameData, friendData).friends),
	};
}

/**
 * @description Fills the figures strip, the rating figure links to the player's profile
 * @param  {[object]} values [figureValues()]
 * @param  {[object]} options [{ profileHref }]
 */
export function showFigures(values, { profileHref } = {}) {
	const ids = { turn: "figTurn", invites: "figInvites", rating: "figRating", puzzles: "figPuzzles", friends: "figFriends" };
	for (const [key, id] of Object.entries(ids)) {
		const number = document.getElementById(id)?.querySelector("b");
		if (number) { number.textContent = values[key]; }
	}
	const ratingLink = document.getElementById("figRating");
	if (ratingLink && profileHref) { ratingLink.href = profileHref; }
}


/* ---------------------------------------------------------------- */
// Puzzles
/* ---------------------------------------------------------------- */
/**
 * @description The Puzzles panel: the puzzle rating (— before the first puzzle) & how many were tried. Always shown
 * @param  {[object]} rating [gameData.puzzle_rating: { rating, provisional, attempts }, or left out]
 */
export function showPuzzlePanel(rating) {
	const attempts = rating?.attempts || 0;
	document.getElementById("pzRating").textContent = attempts ? ratingText(rating) : DASH;
	const count = document.getElementById("pzAttempts");
	count.textContent = attempts ? tn("{count} puzzle tried", "{count} puzzles tried", attempts) : "";
	count.hidden = !attempts;
}


/* ---------------------------------------------------------------- */
// Recent Results
/* ---------------------------------------------------------------- */
/**
 * @description The last finished games as Recent results rows
 * @param  {[array]} closedGames [gameData.closed_game_list, newest first]
 * @param  {[number]} limit [how many]
 * @return {[array]} rows [{ gameId, mark: "W" | "L" | "D" | "A", href, reviewHref or null, rematchName or null }]
 */
export function recentResults(closedGames, limit = 3) {
	return (closedGames || []).slice(0, limit).map(function (game) {
		const aborted = game.reason == "abort";
		const mark = aborted ? "A" : game.winner == "draw" ? "D" : game.winner == game.player_color ? "W" : "L";
		const cards = game.mode === "cards"; // A card game opens on its page and has no review: the replay doesn't know the cards
		const id = encodeURIComponent(game.game_id);
		return {
			gameId: game.game_id,
			mark,
			href: cards ? `/play/${id}` : `/replay/${id}`,
			reviewHref: cards || aborted ? null : `/replay/${id}?review=1`,
			rematchName: !game.ai && !cards && !aborted && game.opponent_name ? game.opponent_name : null,
		};
	});
}

/**
 * @description Draws #resultsList: the mark, the game's title as a link to it, Review & Rematch where there is one
 * @param  {[array]} rows [recentResults()]
 * @param  {[object]} options [{ titleFor(row) -> "vs Ada // Checkmate", opponentFor(row) -> "vs Ada" (Review's name), onRematch(name): fills the friend invite with them }]
 */
export function showResults(rows, { titleFor = () => "", opponentFor = () => "", onRematch = () => {} } = {}) {
	const items = rows.map(function (row) {
		const item = document.createElement("li");
		const mark = document.createElement("span");
		mark.className = `res ${row.mark}`;
		mark.textContent = t(row.mark, {}, "mark"); // The short mark, the full word is its label
		mark.setAttribute("role", "img"); // The letter is read as its word
		mark.setAttribute("aria-label", row.mark == "D" ? t("Draw", {}, "result") : t(MARK_WORDS[row.mark]));
		const title = document.createElement("a");
		title.className = "resTitle";
		title.href = row.href;
		title.innerText = titleFor(row); // innerText: a name is never HTML
		const actions = document.createElement("span");
		actions.className = "resAct";
		if (row.reviewHref) {
			const review = document.createElement("a");
			review.className = "btn";
			review.href = row.reviewHref;
			review.textContent = t("Review");
			review.setAttribute("aria-label", t("Review the game against {opponent}", { opponent: opponentFor(row) }));
			actions.append(review);
		}
		if (row.rematchName) {
			const rematch = document.createElement("button");
			rematch.className = "btn";
			rematch.type = "button";
			rematch.textContent = t("Rematch");
			rematch.setAttribute("aria-label", t("Rematch {name}", { name: row.rematchName }));
			rematch.addEventListener("click", () => onRematch(row.rematchName));
			actions.append(rematch);
		}
		item.append(mark, title, actions);
		return item;
	});
	document.getElementById("resultsList").replaceChildren(...items); // Built first, then swapped in one step
}


/* ---------------------------------------------------------------- */
// Leaderboard Top Three
/* ---------------------------------------------------------------- */
/**
 * @description The leaderboard's first three, plus the player's own row when they're further down
 * @param  {[array]} players [GET /api/user/leaderboard players: { rank, username, rating, rated_games }, highest first]
 * @param  {[string]} username [the signed in player's, or null]
 * @return {[array]} rows [3 or 4 players]
 */
export function topThreeRows(players, username) {
	const rows = (players || []).slice(0, 3);
	const name = username && String(username).toLowerCase();
	const own = name && (players || []).find((player) => String(player.username).toLowerCase() == name);
	if (own && own.rank > 3) { rows.push(own); }
	return rows;
}

/**
 * @description GETs the leaderboard & shows its top three in #topThree. Any failure or an empty list hides the panel
 * @param  {[string]} userUrl ["/api/user"]
 * @param  {[string]} username [the signed in player's: their row gets aria-current]
 */
export async function loadTopThree(userUrl, username) {
	let shown = false;
	try {
		const response = await request(`${userUrl}/leaderboard`);
		if (response?.status != 200) { return; }
		const rows = topThreeRows(response.players, username);
		if (!rows.length) { return; }
		const name = username && String(username).toLowerCase();
		const items = rows.map(function (player) {
			const item = document.createElement("li");
			const link = document.createElement("a");
			link.href = `/u/${encodeURIComponent(player.username)}`;
			const rank = document.createElement("span");
			rank.className = "spec";
			rank.textContent = String(player.rank);
			const who = document.createElement("span");
			who.className = "topName";
			who.textContent = String(player.username);
			const rating = document.createElement("span");
			rating.className = "spec";
			rating.textContent = String(player.rating);
			link.append(rank, who, rating);
			if (name && String(player.username).toLowerCase() == name) { link.setAttribute("aria-current", "true"); }
			item.append(link);
			return item;
		});
		document.getElementById("topThreeList").replaceChildren(...items);
		shown = true;
	} catch {
		// Home draws without the panel
	} finally {
		const panel = document.getElementById("topThree");
		if (panel) { panel.hidden = !shown; } // A failure after an earlier success hides the old rows too
	}
}

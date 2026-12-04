/*
 *  preview.js  --  chess frontend
 *	Preview (Home)
 *	Home's middle column shows the line in focus: its title, caption, a board picture in the device's theme, the opening & one action.
 *	The picture is drawn off screen & copied in only if no later call came first, so pointing across lines never shows a stale board
 *
 */

const { drawBoardPicture, START_PICTURE_GAME } = require("../utils/boardPicture.js");

let latest = 0; // NUMBER OF THE NEWEST CALL, AN OLDER DRAW THAT FINISHES AFTER IT IS DROPPED

/* ---------------------------------------------------------------- */
// Show Preview
/* ---------------------------------------------------------------- */
/**
 * @description Fills the preview column for a line & draws its board (the start position without a game)
 * @param  {[object]} preview [{ title, caption, game, opening, action: { text, href } or absent }, text already translated]
 * @param  {[function]} draw [(canvas, game) -> Promise, drawBoardPicture by default]
 * @return {[object]} Promise [resolves once drawn or dropped; a failed newest draw blanks the board, so it never shows another line's game]
 */
export async function showPreview({ title = "", caption = "", game, opening = "", action } = {}, draw = drawBoardPicture) {
	const call = ++latest;
	document.getElementById("pvTitle").innerText = title;
	document.getElementById("pvCaption").innerText = caption;
	const openingEl = document.getElementById("pvOpening");
	openingEl.innerText = opening;
	openingEl.hidden = !opening;
	const actionEl = document.getElementById("pvAction");
	actionEl.hidden = !action;
	if (action) {
		actionEl.href = action.href;
		actionEl.innerText = action.text;
	}

	const picture = document.createElement("canvas");
	try {
		await draw(picture, game || START_PICTURE_GAME);
	} catch (err) {
		console.log(err);
		if (call == latest) { const blank = document.getElementById("pvCanvas"); blank.getContext("2d").clearRect(0, 0, blank.width, blank.height); blank.setAttribute("aria-label", title); }
		return;
	}
	if (call != latest) { return; }
	const canvas = document.getElementById("pvCanvas");
	canvas.width = picture.width;
	canvas.height = picture.height;
	canvas.getContext("2d").drawImage(picture, 0, 0);
	canvas.setAttribute("aria-label", title); // role="img" needs a name; the board belongs to the titled line
}

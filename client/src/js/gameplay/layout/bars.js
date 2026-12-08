/*
 *  bars.js  --  chess frontend
 *	The Board Pages' Bars
 *	How much of the screen the top bar & the phone's tab bar take (css/nav.css --bar-top & --bar-bottom: 56px & 57px in 2D, 0 in 3D
 *	& on a page without the bar). For the pieces JavaScript places by pixel: the move list panel & the move box
 *
 */

/**
 * @description The bars' heights in CSS pixels
 * @param  {[object]} doc [document]
 * @param  {[function]} read [getComputedStyle]
 * @return {[object]} { top, bottom } [0 without a bar]
 */
function barInsets(doc = document, read = getComputedStyle) {
	const style = read(doc.body);
	const px = (name) => parseFloat(style.getPropertyValue(name)) || 0;
	return { top: px("--bar-top"), bottom: px("--bar-bottom") };
}

module.exports = { barInsets };

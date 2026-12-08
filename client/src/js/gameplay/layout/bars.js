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
 * @return {[object]} { top, bottom, safeBottom } [0 without a bar. safeBottom: the screen's bottom inset (a phone's home indicator), which
 * the tab bar stands on: whoever takes bottom off the page takes it off too, as css/nav.css & css/style.css do]
 */
function barInsets(doc = document, read = getComputedStyle) {
	const style = read(doc.body);
	const px = (name) => parseFloat(style.getPropertyValue(name)) || 0;
	const bottom = px("--bar-bottom");
	return { top: px("--bar-top"), bottom, safeBottom: bottom ? safeBottom(doc, read) : 0 };
}

let probe = null; // ITS PADDING IS THE BOTTOM INSET, MADE THE FIRST TIME IT'S ASKED FOR

/**
 * @description env(safe-area-inset-bottom) in CSS pixels, 0 on a screen without one
 */
function safeBottom(doc, read) {
	if (!probe) {
		probe = doc.createElement("div");
		probe.style.cssText = "position: fixed; visibility: hidden; pointer-events: none; padding-bottom: env(safe-area-inset-bottom, 0px)";
		doc.body.appendChild(probe);
	}
	return parseFloat(read(probe).paddingBottom) || 0;
}

module.exports = { barInsets };

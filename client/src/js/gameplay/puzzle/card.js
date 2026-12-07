/*
 *  card.js  --  chess frontend
 *	Gauntlet Box Row & Result Card
 *	Draws a gauntlet's boxes, a finished gauntlet's card & the range & length lists, for /puzzles, Home & the profile. No page
 *	state: each draw takes the element to fill & a last doc argument so the tests can pass a fake document
 *
 */

const { t: pageT, tn, lang } = require("../../i18n/index.js"); // THE BOXES' LABELS IN THE PLAYER'S LANGUAGE (i18n/es/pages.json)
const { RANGE_MINS, LENGTHS, DEFAULT_MIN, DEFAULT_LENGTH, rangeLabel, rangeParam, cardLine, boxWord } = require("./gauntlet.js");

/* ---------------------------------------------------------------- */
// Boxes
/* ---------------------------------------------------------------- */
/**
 * @description What a box says to a screen reader
 * @param  {[number]} n [the box, counted from 1]
 * @param  {[string]} result [the box's result, undefined when not played]
 * @param  {[boolean]} current [the box being played]
 * @return {[string]} label ["Box 3: missed", "Box 4: current", "Box 4: missed, current"]
 */
function boxLabel(n, result, current) {
	const words = { solved: pageT("solved"), missed: pageT("missed"), forfeited: pageT("forfeited"), "not played": pageT("not played") };
	if (!current) { return pageT("Box {n}: {state}", { n, state: words[boxWord(result)] }); }
	return result ? pageT("Box {n}: {state}, current", { n, state: words[boxWord(result)] }) : pageT("Box {n}: current", { n });
}

/**
 * @description Fill a list with a gauntlet's boxes: a decided box by its class (the CSS draws its mark), an unplayed one by its number
 * @param  {[object]} el [the <ol>]
 * @param  {[object]} state [{ boxes: ["solved" | "missed" | "forfeited", ...], length, current: index of the box being played, left out for none }]
 * @param  {[object]} options [{ small: a list row's boxes, numbers left out }]
 * @param  {[object]} doc [document]
 */
function drawBoxes(el, { boxes, length, current }, { small = false } = {}, doc = document) {
	el.classList.add("gauntletBoxes");
	el.classList.toggle("small", small);
	const items = [];
	for (let i = 0; i < length; i++) {
		const li = doc.createElement("li");
		li.className = boxes[i] ? `gauntletBox ${boxes[i]}` : "gauntletBox";
		if (!boxes[i] && !small) { li.textContent = String(i + 1); }
		if (i === current) { li.setAttribute("aria-current", "step"); }
		li.setAttribute("aria-label", boxLabel(i + 1, boxes[i], i === current));
		items.push(li);
	}
	el.replaceChildren(...items);
}

/* ---------------------------------------------------------------- */
// Card
/* ---------------------------------------------------------------- */
/**
 * @description Fill an element with a finished gauntlet's card: its name, boxes, accuracy, length & date
 * @param  {[object]} el [the card's <article>; its aria-label is the page's]
 * @param  {[object]} card [{ theme, min, length, boxes, accuracy, completedAt }]
 * @param  {[function]} t [the language's t]
 * @param  {[object]} doc [document]
 */
function drawCard(el, card, t, doc = document) {
	const make = (tag, className, text) => {
		const node = doc.createElement(tag);
		if (className) { node.className = className; }
		if (text !== undefined) { node.textContent = text; }
		return node;
	};
	const boxes = make("ol");
	drawBoxes(boxes, { boxes: card.boxes, length: card.length }, {}, doc);
	const solved = card.boxes.filter((box) => box === "solved").length;
	boxes.setAttribute("aria-label", t("{solved} of {length} solved on the first try", { solved, length: card.length }));
	const acc = make("p", "acc", `${card.accuracy}%`);
	acc.append(make("small", "", t("Accuracy")));
	const date = new Date(card.completedAt);
	const time = make("time", "", date.toLocaleDateString(lang() === "en" ? "en-GB" : lang(), { day: "numeric", month: "short", year: "numeric" }) /* THE SITE'S LANGUAGE: "6 Dec 2026" */);
	time.setAttribute("datetime", date.toISOString());
	const length = make("p", "length", tn("{count} puzzle", "{count} puzzles", card.length));
	length.append(doc.createElement("br"), time);
	const foot = make("div", "foot");
	foot.append(acc, length);
	el.classList.add("gauntletCard");
	el.replaceChildren(make("h3", "name", cardLine(card, t)), boxes, foot);
}

/* ---------------------------------------------------------------- */
// Lists
/* ---------------------------------------------------------------- */
/**
 * @description Fill a select with the rating ranges, 1400-1600 chosen
 * @param  {[object]} select
 * @param  {[function]} t [the language's t]
 * @param  {[object]} doc [document]
 */
function fillRangeSelect(select, t, doc = document) {
	select.replaceChildren(...RANGE_MINS.map((min) => option(doc, rangeParam(min), rangeLabel(min, t))));
	select.value = rangeParam(DEFAULT_MIN);
}

/**
 * @description Fill a select with the gauntlet lengths, 10 chosen
 * @param  {[object]} select
 * @param  {[object]} doc [document]
 */
function fillLengthSelect(select, doc = document) {
	select.replaceChildren(...LENGTHS.map((n) => option(doc, String(n), String(n))));
	select.value = String(DEFAULT_LENGTH);
}

function option(doc, value, text) {
	const node = doc.createElement("option");
	node.value = value;
	node.textContent = text;
	return node;
}

module.exports = { drawBoxes, drawCard, fillRangeSelect, fillLengthSelect };

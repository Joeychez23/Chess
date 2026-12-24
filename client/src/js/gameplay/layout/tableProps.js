/*
 *  tableProps.js  --  chess frontend
 *	The Table's Props
 *	A lit candle left of the board, a deck of cards & a steaming coffee right of the panel, on an ultrawide screen's spare table
 *	(2D, layout/boardLeft.js propSpots). HTML over the canvas, so the flame & the steam move without the board being drawn again
 *	(css/tableProps.css). Decoration: hidden from screen readers, clicks go through. The images (made by generator/table-props.js, one
 *	set a theme) download the first time the props show, a prop whose image fails never shows
 *
 */

const { canvas } = require("../state/index.js");
const { themeUrl, readTheme } = require("../themes/index.js");

const FOLDER = `${process.env.CHESS_ASSETS_URL}/images/board/props`;

let layer = null; // #tableProps, MADE THE FIRST TIME THE PROPS SHOW
let shownFor = ""; // THE SPOTS THEY STAND AT, "" WHILE HIDDEN: renderBoard() CALLS EVERY FRAME

/** The props' HTML. Each is its image over its shadow in one rectangle; the flame & the steam are strips of frames (css/tableProps.css) */
function makeLayer() {
	const theme = readTheme();
	const image = (name) => `url("${FOLDER}/${name}.webp")`; // THE LOOPS ARE THE SAME IN EVERY THEME
	const made = document.createElement("div");
	made.id = "tableProps";
	made.setAttribute("aria-hidden", "true");
	const add = (parent, className, background) => {
		const el = document.createElement("div");
		el.className = className;
		if (background) { el.style.backgroundImage = background; }
		parent.append(el);
		return el;
	};
	const addProp = (className, name, before) => {
		const [picture, shadow] = ["", "-shdw"].map((part) => themeUrl(`${FOLDER}/${name}${part}.webp`, theme));
		const prop = add(made, `tableProp ${className}`);
		if (before) { add(prop, before); }
		add(prop, "propBody", `url("${picture}"), url("${shadow}")`);
		prop.hidden = true; // UNTIL ITS PICTURE IS IN: NO GLOW, FLAME OR STEAM OVER A BARE TABLE
		const loading = new Image();
		loading.onload = () => { prop.hidden = false; };
		loading.src = picture;
		return prop;
	};
	add(addProp("propCandle", "candle", "propGlow"), "propFlame", image("flame")); // THE GLOW IS UNDER THE CANDLE
	addProp("propDeck", "deck");
	add(addProp("propCup", "cup"), "propSteam", image("steam"));
	return made;
}

/**
 * @description Puts the props on the spare table, or takes them off it
 * @param  {[object|null]} spots [layout/boardLeft.js propSpots, null: no room for them or another layout]
 */
function placeTableProps(spots) {
	const wanted = spots ? Object.values(spots).join() : "";
	if (wanted == shownFor) { return; }
	shownFor = wanted;
	if (spots && !layer) {
		layer = makeLayer();
		canvas.after(layer);
	}
	layer.hidden = !spots;
	if (!spots) { return; }
	const { square, leftMiddle, rightMiddle, top, height } = spots;
	for (const [name, value] of Object.entries({ square, "left-middle": leftMiddle, "right-middle": rightMiddle, top, height })) { layer.style.setProperty(`--${name}`, `${value}px`); }
}

module.exports = { placeTableProps };

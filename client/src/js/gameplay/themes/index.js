/*
 *  index.js  --  chess frontend
 *	Themes
 *	The board & piece themes: the listed ones, the device's choice (localStorage), its sync with the account,
 *	& each themed file's url, the Classic url with its first /images/ moved to /images/themes/<id>/ (#153)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const DEFAULT_THEME = "classic";
const THEMES = [ // frame3d: THE 3D FRAME, EACH 2D FRAME'S COLOUR AT CLASSIC'S RATIO
	{ id: "classic", label: "Classic", frame3d: 0x2E1B10 },
	{ id: "olympus", label: "Olympus", frame3d: 0x1D140D },
	{ id: "armory", label: "Armory", frame3d: 0x151312 },
	{ id: "club", label: "Club", frame3d: 0x2C0F0B },
];
const STORAGE_KEY = "chess_theme";
const THEMED_NUMBERS = Array.from({ length: 88 }, (_, n) => n).filter((n) => n < 52 || n > 57); // 52 - 57 ARE THE PROPS, ALWAYS CLASSIC'S

/* ---------------------------------------------------------------- */
// Functions
/* ---------------------------------------------------------------- */

/**
 * @description The id when it is a listed theme, else Classic, so a tampered value never reaches a url
 * @param  {[any]} id [a theme id from storage, the account or a picker]
 * @return {[string]} id
 */
function knownTheme(id) {
	return THEMES.some((theme) => theme.id === id) ? id : DEFAULT_THEME;
}

/**
 * @description This device's theme, or Classic where there is none or storage is blocked
 * @return {[string]} id
 */
function readTheme() {
	try { return knownTheme(localStorage.getItem(STORAGE_KEY)); } catch (e) { return DEFAULT_THEME; }
}

/**
 * @description Save this device's theme
 * @param  {[string]} id [a theme id]
 * @return {[boolean]} kept [false when storage is blocked]
 */
function storeTheme(id) {
	try { localStorage.setItem(STORAGE_KEY, id); return true; } catch (e) { return false; }
}

/**
 * @description A file's url in a theme
 * @param  {[string]} url [the Classic url]
 * @param  {[string]} id [a theme id]
 * @return {[string]} url [unchanged for Classic or an unlisted id]
 */
function themeUrl(url, id) {
	const theme = knownTheme(id);
	return theme === DEFAULT_THEME || typeof url != "string" ? url : url.replace("/images/", `/images/themes/${theme}/`);
}

/**
 * @description The sprite list in a theme, the props kept as Classic's
 * @param  {[array]} sprites [the Classic urls, in image number order]
 * @param  {[string]} id [a theme id]
 * @return {[array]} urls [same length & order]
 */
function themedSprites(sprites, id) {
	return sprites.map((url, n) => (THEMED_NUMBERS.includes(n) ? themeUrl(url, id) : url));
}

/**
 * @description Line the account's theme up with this device's (as the language sync does, with no reload: the next page uses it)
 * @param  {[string|null]} accountTheme [the account's theme setting]
 * @param  {[function]} save [(id) -> Promise, saves the account's theme]
 * @return {[Promise]} done [never rejects]
 */
async function syncTheme(accountTheme, save) {
	try {
		let stored = null;
		try { stored = localStorage.getItem(STORAGE_KEY); } catch (e) { /* BLOCKED STORAGE: NOTHING STORED */ }
		const saved = knownTheme(stored) === stored ? stored : null;
		const account = knownTheme(accountTheme) === accountTheme ? accountTheme : null;
		if (saved) {
			if (saved !== account) { await save(saved); } // THIS DEVICE'S CHOICE GOES TO THE ACCOUNT
		} else if (account) {
			storeTheme(account); // A NEW DEVICE TAKES THE ACCOUNT'S THEME, AND DOES NOT SAVE CLASSIC OVER IT
		} else if (accountTheme == null) {
			await save(DEFAULT_THEME); // AN ACCOUNT WITH NONE GETS THE DEVICE'S
		} // AN ACCOUNT THEME THIS CLIENT DOESN'T LIST (A NEWER ONE) IS LEFT AS IT IS
	} catch (e) { /* THE ACCOUNT KEEPS WHAT IT HAD; THE PAGE CARRIES ON */ }
}

/**
 * @description The CSS background-image for the table behind the board: the theme's table over Classic's, so a missing themed file shows Classic's
 * @param  {[string]} classicUrl [Classic's table.webp url]
 * @param  {[string]} id [a theme id, this device's by default]
 * @return {[string]} value [one url for Classic, two layers for a theme]
 */
function tableBackground(classicUrl, id = readTheme()) {
	const url = themeUrl(classicUrl, id);
	return url === classicUrl ? `url("${classicUrl}")` : `url("${url}"), url("${classicUrl}")`;
}

/**
 * @description The 3D board frame's colour in a theme
 * @param  {[string]} id [a theme id]
 * @return {[number]} colour [Classic's for an unlisted id]
 */
function frameColor(id) {
	return THEMES.find((theme) => theme.id === knownTheme(id)).frame3d;
}

/**
 * @description Mark the page with this device's theme, which picks the site's colours in nav.css (Classic has no mark)
 * @param  {[object]} root [the element to mark, left out = <html>]
 * @return {[void]}
 */
function applySiteTheme(root = document.documentElement) {
	const theme = readTheme();
	if (theme === DEFAULT_THEME) { delete root.dataset.theme; } else { root.dataset.theme = theme; }
	try {
		// The mobile browser bar follows the theme; Classic keeps the colour the page html ships (the play page's is brown)
		const meta = typeof document === "undefined" ? null : document.querySelector('meta[name="theme-color"]');
		if (!meta) { return; }
		if (theme === DEFAULT_THEME) {
			if (meta.dataset.classic !== undefined) { meta.content = meta.dataset.classic; }
			return;
		}
		const baize = getComputedStyle(root).getPropertyValue("--baize").trim();
		if (!baize) { return; }
		if (meta.dataset.classic === undefined) { meta.dataset.classic = meta.content; }
		meta.content = baize;
	} catch (err) { /* no page to style */ }
}

module.exports = { DEFAULT_THEME, THEMES, STORAGE_KEY, THEMED_NUMBERS, knownTheme, readTheme, storeTheme, themeUrl, themedSprites, syncTheme, tableBackground, frameColor, applySiteTheme };

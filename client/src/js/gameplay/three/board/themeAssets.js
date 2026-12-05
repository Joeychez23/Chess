/*
 *  themeAssets.js  --  chess frontend
 *	3D Theme Files
 *	Which urls the 3D view tries for the player's theme, in order. The piece model & its six textures fall back as one set
 *	(a theme's model never gets Classic's textures); board.jpg falls back on its own. Urls are passed in, so no process.env
 *
 */

import { DEFAULT_THEME, knownTheme, themeUrl } from "../../themes/index.js";

/**
 * @description The piece sets to try, the theme's first
 * @param  {[string]} theme [a theme id]
 * @param  {[object]} classic [Classic's set: { model: url, atlases: [url × 6] }]
 * @return {[Array<object>]} [[themed, classic], or [classic] for Classic or an unlisted id]
 */
export function pieceSets(theme, classic) {
	const id = knownTheme(theme);
	if (id === DEFAULT_THEME) { return [classic]; }
	return [{ model: themeUrl(classic.model, id), atlases: classic.atlases.map((url) => themeUrl(url, id)) }, classic];
}

/**
 * @description The board images to try, the theme's first
 * @param  {[string]} theme [a theme id]
 * @param  {[string]} classicUrl [Classic's board.jpg]
 * @return {[Array<string>]} [[themed, classicUrl], or [classicUrl] for Classic or an unlisted id]
 */
export function boardImages(theme, classicUrl) {
	const url = themeUrl(classicUrl, theme);
	return url === classicUrl ? [classicUrl] : [url, classicUrl];
}

/**
 * @description Loads the first source that loads
 * @param  {[Array]} sources [tried in order]
 * @param  {[function]} load [source -> Promise]
 * @return {[Promise]} [the first that resolves; rejects with the last error when all fail]
 */
export async function loadFirst(sources, load) {
	let lastError;
	for (const source of sources) {
		try { return await load(source); } catch (error) { lastError = error; }
	}
	throw lastError;
}

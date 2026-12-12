/*
 *  prefs.js  --  chess frontend
 *	The CRT Monitor's Settings
 *	Which colour theme the terminal shows. Kept in localStorage under KEY (keep.js reads & writes it).
 *	No DOM & no three.js here, so the tests load it in Node (client/test/monitor/terminal-state.test.js)
 *
 */

import { THEME_IDS, DEFAULT_THEME } from "./themes.js";
import { kept } from "./keep.js";

const KEY = "MONITOR";

/* ---------------------------------------------------------------- */
// Settings
/* ---------------------------------------------------------------- */

/**
 * @description The settings a new player starts with
 * @return {object} version 2 settings on the default theme
 */
export function defaults() {
	return { version: 2, theme: DEFAULT_THEME };
}

/**
 * @description Make any stored value into valid settings
 * @param {*} raw whatever was parsed from storage
 * @return {object} settings; anything that is not a version 2 object with a known theme gives the defaults (so old version 1 settings are dropped)
 */
export function clean(raw) {
	if (!raw || typeof raw !== "object" || raw.version !== 2 || !THEME_IDS.includes(raw.theme)) { return defaults(); }
	return { version: 2, theme: raw.theme };
}

/* ---------------------------------------------------------------- */
// Storage
/* ---------------------------------------------------------------- */

// loadPrefs(storage): the settings, the defaults when storage is blocked, empty or broken. savePrefs(prefs, storage): whether they were saved
export const { load: loadPrefs, save: savePrefs } = kept(KEY, clean, defaults);

export { KEY };

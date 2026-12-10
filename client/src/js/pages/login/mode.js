/*
 *  mode.js  --  chess frontend
 *	One door for /login & /signup: the mode (signin, signup, forgot) picks the form, the title, the selected tab & the URL.
 *	Flipping modes happens in place, so the page never reloads between Sign in & Create account
 *
 */

const PATHS = { signin: "/login", signup: "/signup" };
const TITLES = { signin: "Sign In", signup: "Create Account", forgot: "Reset Password" }; // ENGLISH KEYS, CALLERS PASS THEM THROUGH t()

/**
 * @description The mode a path opens in
 * @param  {[string]} pathname [location.pathname]
 * @return {[string]} mode ["signup" for /signup (any case, trailing slash or not), else "signin"]
 */
function modeFromPath(pathname) {
	return pathname.replace(/\/+$/, "").toLowerCase() == "/signup" ? "signup" : "signin"; // EXPRESS ROUTES /Signup HERE TOO
}

/**
 * @description The URL for a mode, keeping the query string (returnTo survives the flip)
 * @param  {[string]} mode ["signin" | "signup"]
 * @param  {[string]} search [location.search: "" or starting with "?"]
 * @return {[string]} path
 */
function pathFor(mode, search) {
	return PATHS[mode] + search;
}

/**
 * @description Shows one mode: only its form, its title, the lead & switch (not in forgot) and the selected tab
 * @param  {[string]} mode ["signin" | "signup" | "forgot"]
 * @param  {[object]} els [{ forms: { signin, signup, forgot }, title, lead, switcher, tabs: { signin, signup } }]
 * @param  {[function]} t [i18n translate]
 */
function showMode(mode, els, t) {
	for (const [name, form] of Object.entries(els.forms)) { form.hidden = name != mode; }
	els.title.textContent = t(TITLES[mode]);
	els.lead.hidden = els.switcher.hidden = mode == "forgot"; // RESET PASSWORD IS A SIDE ROOM, NOT A THIRD TAB
	for (const [name, tab] of Object.entries(els.tabs)) { tab.setAttribute("aria-selected", String(name == mode)); }
}

module.exports = { PATHS, TITLES, modeFromPath, pathFor, showMode };

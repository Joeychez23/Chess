/*
 *  index.js  --  chess frontend
 *	Translations
 *	The English text is the key: t("Waiting for {name}", { name }) gives the Spanish sentence from es/*.json, or the English one when there is no entry
 *
 */

const home = require("./es/home.json");
const pages = require("./es/pages.json");
const game = require("./es/game.json");
const monitor = require("./es/monitor.json");
const cardsUi = require("./es/cardsUi.json");
const server = require("./es/server.json");

const LANGUAGES = ["en", "es"];
const SPANISH_ENABLED = globalThis.CHESS_SPANISH === true; // SPANISH IS OFF UNTIL IT IS FINISHED (#612); TESTS TURN IT ON WITH globalThis.CHESS_SPANISH
const LANG_KEY = "chess_lang";
const NAMES = { en: "English", es: "Español" }; // EACH LANGUAGE IN ITS OWN WORDS, FOR THE MENU'S PICKER
const LABELS = ["aria-label", "title", "placeholder", "alt"];

/**
 * @description Fill {name} slots from vars in one pass, so a value is put in as typed and never read as a slot or a replacement pattern
 * @param  {[string]} text [with {name} slots]
 * @param  {[object]} vars [slot name -> value, left out = none]
 * @return {[string]} text [a slot with no var is kept as it is]
 */
function fill(text, vars) {
	if (!vars || typeof text !== "string") { return text; }
	return text.replace(/\{(\w+)\}/g, (slot, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : slot));
}

/**
 * @description The language a page uses: the saved choice, else the browser's first listed language, else English
 * @param  {[any]} stored [the saved choice, from localStorage]
 * @param  {[any]} browserLanguages [navigator.languages]
 * @return {[string]} code ["en" or "es"]
 */
function pickLanguage(stored, browserLanguages) {
	if (LANGUAGES.includes(stored)) { return stored; }
	if (Array.isArray(browserLanguages)) {
		for (const tag of browserLanguages) {
			const code = typeof tag === "string" ? tag.split(/[-_]/)[0].toLowerCase() : "";
			if (LANGUAGES.includes(code)) { return code; }
		}
	}
	return "en";
}

/**
 * @description The translate functions for one language and one dictionary (pure, so tests can make their own)
 * @param  {[object]} options [lang, words { english: spanish | { one, other } }, patterns [[regexSource, spanish with {1} {2}], ...]]
 * @return {[object]} i18n [{ t, tn, tm, lang }]
 */
function makeI18n({ lang, words = {}, patterns = [] }) {
	const english = lang === "en";
	const plural = new Intl.PluralRules(lang);
	const matchers = [];
	for (const [source, spanish] of patterns) {
		try { matchers.push([new RegExp(source), spanish]); } catch (e) { /* A BAD PATTERN IS LEFT OUT, NOT A PAGE THAT FAILS TO LOAD */ }
	}
	const entry = (key) => (Object.prototype.hasOwnProperty.call(words, key) ? words[key] : undefined);

	function t(text, vars, context) {
		if (typeof text !== "string") { return text; }
		let found = english ? undefined : (context && entry(`${text}|${context}`)) || entry(text);
		if (typeof found !== "string") { found = text; }
		return fill(found, vars);
	}

	function tn(one, other, count, vars) {
		const form = plural.select(count);
		const found = english ? undefined : entry(other);
		let chosen;
		if (typeof found === "string") { chosen = found; }
		else if (found && typeof found === "object") { chosen = typeof found[form] === "string" ? found[form] : found.other; }
		if (typeof chosen !== "string") { chosen = form === "one" ? one : other; }
		return fill(chosen, { ...vars, count });
	}

	function tm(message) {
		if (typeof message !== "string" || english) { return message; }
		const found = entry(message);
		if (typeof found === "string") { return found; }
		for (const [regex, spanish] of matchers) {
			const match = regex.exec(message);
			if (match) { return spanish.replace(/\{(\d+)\}/g, (slot, n) => (match[n] === undefined ? slot : match[n])); }
		}
		return message;
	}

	return { t, tn, tm, lang: () => lang };
}

/**
 * @description The saved choice, or null where there is none or storage is blocked
 * @return {[string|null]} code
 */
function readChoice() {
	try { return localStorage.getItem(LANG_KEY); } catch (e) { return null; }
}

/**
 * @description The browser's languages, or none outside a browser (Node has a navigator of its own, which must not pick the language)
 * @return {[array]} tags
 */
function browserLanguages() {
	try { return typeof window === "undefined" ? [] : navigator.languages; } catch (e) { return []; }
}

const current = makeI18n({
	lang: SPANISH_ENABLED ? pickLanguage(readChoice(), browserLanguages()) : "en",
	words: Object.assign({}, home, pages, game, monitor, cardsUi, server.messages),
	patterns: server.patterns,
});
const { t, tn, tm, lang } = current;

/**
 * @description Swap a page's static text and labels for their translations in one walk, and show the block of a two-language page that matches
 * @param  {[object]} root [document, or any node with childNodes]
 * @param  {[object]} i18n [{ t, lang }, left out = the page's]
 * @return {[void]}
 */
function applyPage(root, i18n = current) {
	const code = i18n.lang();
	if (typeof root.querySelectorAll === "function") {
		for (const block of root.querySelectorAll("[data-lang]")) { block.hidden = block.dataset.lang !== code; }
	}
	if (code === "en") { return; }
	const swap = (value, context) => {
		const key = value.replace(/\s+/g, " ").trim();
		if (!/\p{L}/u.test(key)) { return value; }
		const done = i18n.t(key, undefined, context);
		if (done === key) { return value; }
		return value.match(/^\s*/)[0] + done + value.match(/\s*$/)[0]; // THE NODE KEEPS ITS OWN LEADING & TRAILING SPACE
	};
	const walk = (node, context) => {
		if (node.nodeType === 3) {
			const done = swap(node.nodeValue, context);
			if (done !== node.nodeValue) { node.nodeValue = done; }
			return;
		}
		if (node.nodeType === 1) {
			const tag = String(node.tagName).toUpperCase();
			if (tag === "SCRIPT" || tag === "STYLE" || node.getAttribute("translate") === "no" || node.hasAttribute("data-lang")) { return; } // data-lang BLOCKS ARE WRITTEN IN THEIR OWN LANGUAGE
			if (node.hasAttribute("data-i18n-context")) { context = node.getAttribute("data-i18n-context"); }
			const labels = tag === "META" ? (node.getAttribute("name") === "description" ? ["content"] : []) : LABELS;
			for (const name of labels) {
				if (!node.hasAttribute(name)) { continue; }
				const value = node.getAttribute(name);
				const done = swap(value, context);
				if (done !== value) { node.setAttribute(name, done); }
			}
		} else if (node.nodeType !== 9 && node.nodeType !== 11) {
			return;
		}
		for (const child of Array.from(node.childNodes || [])) { walk(child, context); }
	};
	walk(root, undefined);
}

/**
 * @description Save a language choice and reload the page in it (an unlisted code does nothing)
 * @param  {[string]} code ["en" or "es"]
 * @return {[void]}
 */
function setLanguage(code) {
	if (!LANGUAGES.includes(code)) { return; }
	try { localStorage.setItem(LANG_KEY, code); } catch (e) { /* BLOCKED STORAGE: THE RELOAD STILL HAPPENS, IN THE BROWSER'S LANGUAGE */ }
	try { location.reload(); } catch (e) { /* NOT IN A BROWSER */ }
}

/**
 * @description Start a page in its language: <html lang>, the static text, and the menu's #langBtn, which reads the other language's name & switches to it
 * @return {[void]}
 */
function startLanguage() {
	const code = lang();
	document.documentElement.setAttribute("lang", code);
	applyPage(document);
	const btn = document.getElementById("langBtn");
	if (!btn) { return; }
	if (!SPANISH_ENABLED) { (btn.closest ? btn.closest("li") || btn : btn).hidden = true; return; } // NO PICKER WHILE THERE IS ONE LANGUAGE
	const other = code === "es" ? "en" : "es"; // shortcut: assumes two languages, a third needs a list in the menu
	btn.textContent = NAMES[other];
	btn.setAttribute("lang", other);
	btn.addEventListener("click", () => setLanguage(other));
}

/**
 * @description The account sync for a device (pure, so tests can stand in for storage & reload)
 * @param  {[object]} options [stored: the saved choice or null, current: the page's language, store(code): save a choice & return true when it was kept, reload()]
 * @return {[function]} syncLanguage [(accountLanguage, save) -> Promise]
 */
function makeSync({ stored, current: page, store, reload }) {
	return async function sync(accountLanguage, save) {
		const saved = LANGUAGES.includes(stored) ? stored : null;
		const account = LANGUAGES.includes(accountLanguage) ? accountLanguage : null;
		try {
			if (saved) {
				if (saved !== account) { await save(saved); } // THIS DEVICE'S CHOICE GOES TO THE ACCOUNT
			} else if (account) {
				if (account !== page && store(account) === true) { reload(); } // A NEW DEVICE TAKES THE ACCOUNT'S LANGUAGE; ONE THAT CANNOT KEEP IT WOULD RELOAD FOREVER
			} else {
				await save(page); // AN ACCOUNT WITH NONE GETS THE PAGE'S
			}
		} catch (e) { /* THE ACCOUNT KEEPS WHAT IT HAD; THE PAGE CARRIES ON */ }
	};
}

/**
 * @description Line the account's language (for emails & push) up with this device's, on Home & Settings
 * @param  {[string|null]} accountLanguage [the account's language setting]
 * @param  {[function]} save [(code) -> Promise, saves the account's language]
 * @return {[Promise]} done
 */
function syncLanguage(accountLanguage, save) {
	return makeSync({
		stored: SPANISH_ENABLED ? readChoice() : "en", // OFF: THE ACCOUNT (EMAILS & PUSH) GOES BACK TO ENGLISH
		current: lang(),
		store: (code) => { try { localStorage.setItem(LANG_KEY, code); } catch (e) { /* BLOCKED STORAGE */ } return readChoice() === code; },
		reload: () => location.reload(),
	})(accountLanguage, save);
}

module.exports = { LANGUAGES, LANG_KEY, pickLanguage, makeI18n, t, tn, tm, lang, applyPage, startLanguage, setLanguage, syncLanguage, makeSync };

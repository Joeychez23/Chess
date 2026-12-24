/*
 *  settingsPage.js  --  chess frontend tests
 *	Settings Page Rig (pages/settings/index.js): the page needs its DOM as it loads, so its functions' source is run on stubs.
 *	run() runs one function's body inside a scope object (with), so the page's globals are stubbed by name & its let state is kept across calls.
 *	savingRig() runs startSaving() on stub controls with saveOnChange (autosave.js) recorded, so a test reads each setting's options
 *
 */

const { t, tm } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const { readSrc, functionBody, runFunctions } = require("./source.js");

const read = (file) => readSrc(`js/pages/${file}`);
const source = read("settings/index.js");
const html = read("settings/settings.html");
const sitePage = read("utils/sitePage.js"); // THE SIGNED-IN START startSettings CALLS (signedIn, playerIdOf)
const api = readSrc("js/gameplay/validate/index.js"); // THE SETTING SAVES THE PAGE CALLS (saveUserSetting, saveLanguage, saveTheme)

/** One function's body from the page's source (its closing brace at the line's start) */
const body = (name) => functionBody(source, name);

/**
 * @description Runs a page function on stubs
 * @param  {[string]} name [the function's name]
 * @param  {[object]} scope [the page's globals it reads & writes, by name]
 * @param  {[object]} args [its parameters, by name]
 * @return {[any]} result [what it returns; a Promise for an async function]
 */
function run(name, scope, args = {}) {
	const async = new RegExp(`async function ${name}\\(`).test(source);
	const code = async ? `return (async () => {${body(name)}\n})();` : body(name);
	// with CAN'T BE STRICT, SO THE BODY RUNS IN A STRICT FUNCTION INSIDE IT: A WRITE TO A NAME THE SCOPE LACKS THROWS, WHERE A SLOPPY BODY WOULD MAKE A GLOBAL OF IT
	return new Function("scope", ...Object.keys(args), `with (scope) { return (() => { "use strict"; ${code}\n})(); }`)(scope, ...Object.values(args));
}

/**
 * @description A stub element: records its listeners, fire() calls them
 * @param  {[object]} extra [its own fields, e.g. { value: "1300" }]
 * @return {[object]} element
 */
function el(extra = {}) {
	const listeners = {};
	const classes = new Set(); // FOR THE REAL autosave.js: ITS NOTES TAKE isSaved & isError
	return {
		value: "", textContent: "", innerText: "", hidden: false, disabled: false, checked: false, open: true, dataset: {}, children: [],
		addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
		fire(type, event = {}) { (listeners[type] || []).forEach((fn) => fn(event)); },
		listens: (type) => (listeners[type] || []).length,
		append(...kids) { this.children.push(...kids); },
		replaceChildren(...kids) { this.children = kids; },
		setAttribute(name, value) { this[`@${name}`] = value; },
		getAttribute(name) { return this[`@${name}`] ?? null; },
		querySelectorAll() { return this.children.map((child) => child.button).filter(Boolean); },
		focus() { this.focused = true; },
		classList: { add: (...names) => names.forEach((name) => classes.add(name)), remove: (...names) => names.forEach((name) => classes.delete(name)), contains: (name) => classes.has(name) },
		...extra
	};
}

/**
 * @description A radio group: one stub radio per value, the first one checked unless another is named
 * @param  {[array]} values [the radios' values]
 * @param  {[string]} checked [the checked one]
 * @return {[array]} radios
 */
function radios(values, checked = values[0]) {
	return values.map((value) => ({ value, checked: value === checked }));
}

const COLOURS = ["alternate", "random", "w", "b"];
const NOTIFY_FIELDS = ["email_turn", "push_turn", "email_invite", "push_invite", "email_deadline", "push_deadline"];
const notifyLabel = (field) => new RegExp(`data-field="${field}" aria-label="([^"]+)"`).exec(html)?.[1] ?? null; // THE SWITCH'S aria-label IN settings.html

/**
 * @description The page's scope with stub controls & the real radio helpers (checkedValue, setRadio, chatValue)
 * @param  {[object]} over [globals to put in or replace]
 * @return {[object]} scope [with calls: { requests, stored, applied, drawn, shown }]
 */
function pageScope(over = {}) {
	const calls = { requests: [], stored: [], applied: [], drawn: [], shown: 0 };
	const groups = {
		theme: radios(["classic", "test-set"]), status_display: radios(["effects", "badges"]), ai_color: radios(COLOURS), friend_color: radios(COLOURS), chat: radios(["on", "quick", "off"])
	};
	const scope = {
		calls, groups, t, tm,
		USER_URL: "/api/user", NOTIFY_URL: "/api/user/settings/notify", CHESS_URL: "/api/chess",
		THEMES: [{ id: "classic", label: "Classic" }, { id: "test-set", label: "Test set" }],
		document: { getElementsByName: (name) => groups[name] || [], createElement: (tag) => el({ tag }) },
		response: { status: 200 }, // WHAT request() ANSWERS
		request: async (url, options) => { calls.requests.push({ url, method: options.method, body: JSON.parse(options.body) }); return scope.response; },
		saveSettings: (userUrl, settings) => scope.request(`${userUrl}/settings`, { method: "PUT", body: JSON.stringify(settings) }), // AS validate/index.js DOES
		storeTheme: (id) => { calls.stored.push(id); return scope.kept; },
		kept: true,
		applySiteTheme: () => calls.applied.push(scope.checkedValue("theme")),
		drawTable: (id) => calls.drawn.push(id),
		showState: () => calls.shown++,
		readTheme: () => "classic",
		themeTiles: el(), themeNote: el(), statusField: el(), uxNote: el(),
		aiLevelSelect: el({ value: "1300" }), aiLevelNote: el(), aiColorField: el(), aiColorNote: el(), friendColorField: el(), friendColorNote: el(),
		chatField: el(), chatSettingNote: el(), notifySettingNote: el(),
		notifyBoxes: NOTIFY_FIELDS.map((field) => el({ dataset: { field }, checked: field.startsWith("push_"), "@aria-label": notifyLabel(field) })),
		themeKept: true, startNote: null, SAVES: [],
		...over
	};
	scope.startNote ??= scope.aiLevelNote;
	scope.checkedValue = (name) => run("checkedValue", scope, { name });
	scope.setRadio = (name, value) => run("setRadio", scope, { name, value });
	scope.chatValue = (chat) => run("chatValue", scope, { chat });
	Object.assign(scope, runFunctions(api, ["saveUserSetting", "saveLanguage", "saveTheme"], { request: (...args) => scope.request(...args) })); // THE REAL ONES, ON THE SCOPE'S request
	scope.sendTheme = (theme) => run("sendTheme", scope, { theme });
	scope.signedIn ??= (...args) => runFunctions(sitePage, ["signedIn"], { fillSiteBar: scope.fillSiteBar }).signedIn(...args); // THE REAL ONE, ON THE SCOPE'S fillSiteBar
	scope.playerIdOf ??= (...args) => runFunctions(sitePage, ["playerIdOf"], {}).playerIdOf(...args);
	return scope;
}

/**
 * @description startSaving() on a pageScope with saveOnChange recorded
 * @param  {[object]} over [pageScope() overrides]
 * @return {[object]} rig [{ scope, saves (startSaving()'s), options: { theme, status, start, chat, [notify field] }, changed (the options of each changed() call, in order), send(name) }]
 */
function savingRig(over = {}) {
	const made = [], changed = [];
	const scope = pageScope({
		saveOnChange: (options) => { made.push(options); return { changed: () => changed.push(options), setSaved: (value) => options.savedValue = value, saved: () => options.savedValue }; },
		...over
	});
	const saves = run("startSaving", scope);
	const [theme, status, start, chat, ...notify] = made;
	const options = { theme, status, start, chat };
	notify.forEach((o, i) => options[scope.notifyBoxes[i].dataset.field] = o);
	/** sends what the setting reads now, as autosave would, & answers with response */
	const send = async (name, response = { status: 200 }) => {
		scope.response = response;
		return options[name].send(options[name].read());
	};
	return { scope, saves, options, changed, send };
}

module.exports = { source, html, body, run, el, pageScope, savingRig, t };

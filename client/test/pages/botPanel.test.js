/*
 *  botPanel.test.js  --  chess frontend tests
 *	The bot & the game's actions in the side panel (board on the left): showBot fills #botAbout & names the top row, hideBot hides it,
 *	sayLine also writes #botSaid (gameplay/bots/say.js); #panelHint & #panelTakeback mirror the menu's Hint & Takeback items
 *	(gameplay/menu/index.js mirrorPanelActs). The functions are cut from their files & run on stand-ins, like panelPlacement.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

/** One function's text from a file */
function cut(file, name) {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay", file), "utf8");
	const start = source.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
	assert.notEqual(start, -1, `${name} is in ${file}`);
	return source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
}

const text = () => ({ textContent: "", innerText: "", hidden: false, src: "", removeAttribute() { } });

/** say.js's showBot, hideBot, sayLine & clearLine on stand-ins */
function loadSay() {
	const scope = {
		game: { bot: null }, getLevels: async () => null, botFor: () => null, pickLine: () => "Nice move.",
		botDisplay: text(), botAvatar: text(), botInitial: text(), botName: text(), botLine: text(),
		botAbout: { ...text(), hidden: true }, botAboutTitle: text(), botBio: text(), botSaid: text(),
		levelsRequest: null, lineTimer: null, saying: null, LINE_TIME: 4000, setTimeout: () => 1, clearTimeout() { },
		shownPlayers: [], showPlayers: (who) => scope.shownPlayers.push(who),
		require: () => ({ setGameTitle() { } }), process: { env: { CHESS_ASSETS_URL: "https://assets" } },
	};
	const fns = new Function(...Object.keys(scope), `${cut("bots/say.js", "showBot")} ${cut("bots/say.js", "hideBot")} ${cut("bots/say.js", "sayLine")} ${cut("bots/say.js", "clearLine")}
		return { showBot, hideBot, sayLine };`)(...Object.values(scope));
	return { ...fns, scope };
}

const ADA = { level: 1300, name: "Ada", avatar: "bots/ada.png", bio: "Plays the Italian, every time." };

test("showBot fills #botAbout with the bot's name and bio and names the top row with its name and avatar", async () => {
	const say = loadSay();
	await say.showBot("/api/chess", { ai: true }, ADA);
	assert.equal(say.scope.botAboutTitle.textContent, "Ada");
	assert.equal(say.scope.botBio.textContent, "Plays the Italian, every time.");
	assert.equal(say.scope.shownPlayers.length, 1);
	assert.equal(say.scope.shownPlayers[0].bot.name, "Ada");
	assert.equal(say.scope.shownPlayers[0].bot.avatar, "bots/ada.png");
});

test("a bot without a bio leaves the bio empty", async () => {
	const say = loadSay();
	await say.showBot("/api/chess", { ai: true }, { name: "Card Guy" });
	assert.equal(say.scope.botBio.textContent, "");
});

test("hideBot hides #botAbout and empties it", async () => {
	const say = loadSay();
	await say.showBot("/api/chess", { ai: true }, ADA);
	say.hideBot();
	assert.equal(say.scope.botAbout.hidden, true);
	assert.equal(say.scope.botAboutTitle.textContent, "");
	assert.equal(say.scope.botBio.textContent, "");
});

test("sayLine writes #botSaid too, and the line's end clears both", async () => {
	const say = loadSay();
	await say.showBot("/api/chess", { ai: true }, ADA);
	say.sayLine("capture");
	assert.equal(say.scope.botLine.textContent, "Nice move.");
	assert.equal(say.scope.botSaid.textContent, "Nice move.");
	say.hideBot();
	assert.equal(say.scope.botSaid.textContent, "");
});

/** menu/index.js's mirrorPanelActs on stand-ins: the menu's two items, the panel's two buttons & one observer. missing: ids not on the page */
function loadActs(missing = []) {
	const attributes = (node) => Object.assign(node, { attrs: {}, getAttribute(name) { return name in node.attrs ? node.attrs[name] : null; }, setAttribute(name, value) { node.attrs[name] = String(value); }, removeAttribute(name) { delete node.attrs[name]; } });
	const item = (id) => { const button = attributes({ id, clicks: 0, click() { button.clicks++; } }); button.parentElement = { hidden: true }; return button; };
	const panelButton = () => { const button = attributes({ hidden: true, listeners: {} }); button.addEventListener = (type, fn) => { button.listeners[type] = fn; }; return button; };
	const els = { optHint: item("optHint"), optTakeback: item("optTakeback"), panelHint: panelButton(), panelTakeback: panelButton() };
	for (const id of missing) { delete els[id]; }
	const acts = { hidden: true };
	const observers = [];
	class MutationObserver { constructor(fn) { this.fn = fn; this.watched = []; observers.push(this); } observe(target, options) { this.watched.push({ target, options }); } }
	const document = { getElementById: (id) => els[id] || null, querySelector: (selector) => (selector.includes(".playerActs") ? acts : null) };
	new Function("document", "MutationObserver", `${cut("menu/index.js", "mirrorPanelActs")} mirrorPanelActs();`)(document, MutationObserver);
	const fire = () => observers.forEach((observer) => observer.fn([]));
	return { els, acts, observers, fire };
}

test("Hint and Takeback in the panel show exactly when their menu items do", () => {
	const { els, acts, observers, fire } = loadActs();
	assert.equal(observers.length, 1, "one observer");
	assert.deepEqual(observers[0].watched.map((w) => w.target), [els.optHint.parentElement, els.optTakeback.parentElement]);
	assert.deepEqual(observers[0].watched[0].options.attributeFilter, ["hidden", "aria-disabled"]);
	assert.equal(observers[0].watched[0].options.subtree, true, "the item's aria-disabled too");
	assert.equal(els.panelHint.hidden, true);
	assert.equal(acts.hidden, true, "no actions: the group is hidden");
	for (const [hint, takeback] of [[false, true], [false, false], [true, false], [true, true]]) {
		els.optHint.parentElement.hidden = hint;
		els.optTakeback.parentElement.hidden = takeback;
		fire();
		assert.equal(els.panelHint.hidden, hint);
		assert.equal(els.panelTakeback.hidden, takeback);
		assert.equal(acts.hidden, hint && takeback);
	}
});

test("a click on either panel button presses its menu button once", () => {
	const { els } = loadActs();
	els.panelHint.listeners.click();
	assert.equal(els.optHint.clicks, 1);
	assert.equal(els.optTakeback.clicks, 0);
	els.panelTakeback.listeners.click();
	assert.equal(els.optTakeback.clicks, 1);
});

test("a menu item that can't act right now (aria-disabled) shows so on its panel button", () => {
	const { els, fire } = loadActs();
	els.optTakeback.parentElement.hidden = false;
	els.optTakeback.setAttribute("aria-disabled", "true");
	fire();
	assert.equal(els.panelTakeback.getAttribute("aria-disabled"), "true");
	els.optTakeback.removeAttribute("aria-disabled");
	fire();
	assert.equal(els.panelTakeback.getAttribute("aria-disabled"), null);
});

test("a page without one of the menu items still mirrors the other", () => {
	let loaded;
	assert.doesNotThrow(() => { loaded = loadActs(["optHint"]); });
	loaded.els.optTakeback.parentElement.hidden = false;
	loaded.fire();
	assert.equal(loaded.els.panelTakeback.hidden, false);
	assert.equal(loaded.acts.hidden, false);
});

test("hideBot after a bot showed takes it off the rows; a friend game never names a bot", async () => {
	const say = loadSay();
	say.hideBot();
	assert.equal(say.scope.shownPlayers.length, 0, "no bot was showing: the rows are left alone");
	await say.showBot("/api/chess", { ai: true }, ADA);
	say.hideBot();
	assert.deepEqual(say.scope.shownPlayers.at(-1), { bot: null });
});

test("the bot's tag is not docked when the page loads: only a shown bot docks it (movelist/players.js)", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/bots/say.js"), "utf8");
	assert.doesNotMatch(source, /addDock|setDock/);
});

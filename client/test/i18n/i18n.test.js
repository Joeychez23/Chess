/*
 *  i18n.test.js  --  chess frontend
 *	Translation core
 *	t, tn, tm, the page's language, the static page walk and the account sync, with no browser
 *
 */

globalThis.CHESS_SPANISH = true; // SPANISH IS OFF IN THE APP UNTIL IT IS FINISHED; THESE TESTS KEEP IT WORKING
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const MODULE = path.join(__dirname, "../../src/js/i18n/index.js");
const { makeI18n, pickLanguage, applyPage, makeSync } = require(MODULE);

const W = {
	"Saved": "Guardado",
	"Draw": "Ofrecer tablas",
	"Draw|result": "Tablas",
	"Waiting for {name}": "Esperando a {name}",
	"{count} suggestions": { one: "{count} sugerencia", other: "{count} sugerencias" },
	"Invalid game id": "Partida no válida",
};
const P = [["^Too many joins. Try again in (\\d+) seconds$", "Demasiados intentos. Vuelve a intentarlo en {1} segundos"]];
const es = makeI18n({ lang: "es", words: W, patterns: P });
const en = makeI18n({ lang: "en", words: W, patterns: P });

test("a text with an entry reads in Spanish and one without reads in English", () => {
	assert.equal(es.t("Saved"), "Guardado");
	assert.equal(es.t("Nope"), "Nope");
	assert.equal(es.t("Nope", {}, "result"), "Nope");
	assert.equal(es.t(""), "");
});

test("a context picks its own entry and falls back to the plain one", () => {
	assert.equal(es.t("Draw", {}, "result"), "Tablas");
	assert.equal(es.t("Draw"), "Ofrecer tablas");
	assert.equal(es.t("Saved", {}, "result"), "Guardado");
});

test("names are put in as typed", () => {
	assert.equal(es.t("Waiting for {name}", { name: "Draw" }), "Esperando a Draw");
	assert.equal(es.t("Waiting for {name}", { name: "$&" }), "Esperando a $&");
	assert.equal(es.t("Waiting for {name}", { name: "{name}" }), "Esperando a {name}");
	assert.equal(es.t("Waiting for {name}"), "Esperando a {name}");
});

test("counts pick the right form", () => {
	assert.equal(es.tn("{count} suggestion", "{count} suggestions", 1), "1 sugerencia");
	assert.equal(es.tn("{count} suggestion", "{count} suggestions", 2), "2 sugerencias");
	assert.equal(es.tn("{count} suggestion", "{count} suggestions", 0), "0 sugerencias");
	const plain = makeI18n({ lang: "en", words: {}, patterns: [] });
	assert.equal(plain.tn("{count} suggestion", "{count} suggestions", 1), "1 suggestion");
	assert.equal(plain.tn("{count} suggestion", "{count} suggestions", 2), "2 suggestions");
});

test("a text that is not a string comes back unchanged", () => {
	for (const i18n of [es, en]) {
		assert.equal(i18n.t(42, {}), 42);
		assert.equal(i18n.t(undefined), undefined);
		assert.equal(i18n.t(null), null);
		assert.equal(i18n.t(null, { name: "x" }, "result"), null);
		assert.equal(i18n.tn(undefined, undefined, 1), undefined);
		assert.equal(i18n.tn(41, 42, 2, {}), 42);
	}
});

test("a key on Object.prototype is not a translation", () => {
	for (const key of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
		assert.equal(es.t(key), key);
		assert.equal(es.tm(key), key);
	}
});

test("English returns the text it was given", () => {
	assert.equal(en.t("Saved"), "Saved");
	assert.equal(en.tm("Invalid game id"), "Invalid game id");
});

test("a server message is looked up, matched by pattern, or shown as it came", () => {
	assert.equal(es.tm("Invalid game id"), "Partida no válida");
	assert.equal(es.tm("Too many joins. Try again in 12 seconds"), "Demasiados intentos. Vuelve a intentarlo en 12 segundos");
	assert.equal(es.tm("Something new"), "Something new");
	assert.equal(es.tm(undefined), undefined);
	assert.equal(es.tm(42), 42);
});

test("the page's language comes from the saved choice, then the browser, then English", () => {
	assert.equal(pickLanguage("es", ["en-US"]), "es");
	assert.equal(pickLanguage(null, ["es-419", "en"]), "es");
	assert.equal(pickLanguage(undefined, ["pt-BR", "es-MX"]), "es");
	assert.equal(pickLanguage("fr", ["en-GB"]), "en");
	assert.equal(pickLanguage(null, []), "en");
	assert.equal(pickLanguage(null, undefined), "en");
	assert.equal(pickLanguage({}, "es"), "en");
	assert.equal(pickLanguage(null, ["es_ES"]), "es");
});

test("the module loads with no browser and reads English", () => {
	delete require.cache[require.resolve(MODULE)];
	const fresh = require(MODULE);
	assert.equal(fresh.t("Saved"), "Saved");
	assert.equal(fresh.lang(), "en");
});

// A TINY DOM STAND-IN: ENOUGH FOR applyPage, WHICH WALKS childNodes ITSELF
function text(value) { return { nodeType: 3, nodeValue: value, childNodes: [] }; }
function el(tagName, attrs, children) {
	const a = { ...attrs };
	return {
		nodeType: 1, tagName, childNodes: children, attrs: a,
		getAttribute: (name) => (name in a ? a[name] : null),
		setAttribute: (name, value) => { a[name] = String(value); },
		hasAttribute: (name) => name in a,
	};
}

test("a page's static text and labels are swapped once", () => {
	const button = el("BUTTON", { "aria-label": "Saved" }, [text("  Saved\n")]);
	const span = el("SPAN", { translate: "no" }, [text("Saved")]);
	const p = el("P", { "data-i18n-context": "result" }, [text("Draw")]);
	const script = el("SCRIPT", {}, [text("Saved")]);
	const description = el("META", { name: "description", content: "Saved" }, []);
	const viewport = el("META", { name: "viewport", content: "Saved" }, []);
	const root = el("DIV", {}, [description, viewport, button, span, p, script]);
	applyPage(root, es);
	assert.equal(description.attrs.content, "Guardado");
	assert.equal(viewport.attrs.content, "Saved");
	assert.equal(button.childNodes[0].nodeValue, "  Guardado\n");
	assert.equal(button.attrs["aria-label"], "Guardado");
	assert.equal(span.childNodes[0].nodeValue, "Saved");
	assert.equal(script.childNodes[0].nodeValue, "Saved");
	assert.equal(p.childNodes[0].nodeValue, "Tablas");
});

test("a page with two language blocks shows one", () => {
	const make = () => {
		const blocks = ["en", "es"].map((code) => Object.assign(el("DIV", { "data-lang": code }, [text("Saved")]), { dataset: { lang: code }, hidden: code !== "en" }));
		const plain = el("P", {}, [text("Saved")]);
		return { blocks, plain, root: { nodeType: 9, childNodes: [...blocks, plain], querySelectorAll: (sel) => (sel === "[data-lang]" ? blocks : []) } };
	};
	const a = make();
	applyPage(a.root, es);
	assert.equal(a.blocks[0].hidden, true);
	assert.equal(a.blocks[1].hidden, false);
	assert.equal(a.blocks[0].childNodes[0].nodeValue, "Saved"); // A BLOCK IS WRITTEN IN ITS OWN LANGUAGE, NEVER WALKED
	assert.equal(a.blocks[1].childNodes[0].nodeValue, "Saved");
	assert.equal(a.plain.childNodes[0].nodeValue, "Guardado");
	const b = make();
	applyPage(b.root, en);
	assert.equal(b.blocks[0].hidden, false);
	assert.equal(b.blocks[1].hidden, true);
});

function spies() {
	const calls = { save: [], store: [], reload: 0 };
	return {
		calls,
		store: (code) => { calls.store.push(code); return true; },
		reload: () => { calls.reload++; },
		save: async (code) => { calls.save.push(code); },
	};
}

test("a device with a saved choice tells the account, and one without takes the account's", async () => {
	let s = spies();
	await makeSync({ stored: "es", current: "es", store: s.store, reload: s.reload })("en", s.save);
	assert.deepEqual(s.calls, { save: ["es"], store: [], reload: 0 });

	s = spies();
	await makeSync({ stored: null, current: "en", store: s.store, reload: s.reload })("es", s.save);
	assert.deepEqual(s.calls, { save: [], store: ["es"], reload: 1 });

	s = spies();
	await makeSync({ stored: null, current: "es", store: s.store, reload: s.reload })(null, s.save);
	assert.deepEqual(s.calls, { save: ["es"], store: [], reload: 0 });

	s = spies();
	await makeSync({ stored: "es", current: "es", store: s.store, reload: s.reload })("es", s.save);
	assert.deepEqual(s.calls, { save: [], store: [], reload: 0 });

	s = spies();
	const failing = (code) => { s.calls.store.push(code); return false; }; // BLOCKED STORAGE: NOTHING WAS KEPT
	await makeSync({ stored: null, current: "en", store: failing, reload: s.reload })("es", s.save);
	assert.deepEqual(s.calls, { save: [], store: ["es"], reload: 0 });

	s = spies();
	await assert.doesNotReject(makeSync({ stored: "es", current: "es", store: s.store, reload: s.reload })("en", () => Promise.reject(new Error("offline"))));
});

test("reading or saving the choice survives blocked storage", () => {
	const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
	const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", { value: blocked, configurable: true, writable: true });
	try {
		delete require.cache[require.resolve(MODULE)];
		const fresh = require(MODULE);
		assert.equal(fresh.lang(), "en");
		assert.doesNotThrow(() => fresh.setLanguage("es"));
	} finally {
		if (before) { Object.defineProperty(globalThis, "localStorage", before); } else { delete globalThis.localStorage; }
		delete require.cache[require.resolve(MODULE)];
	}
});

// LOAD THE MODULE FRESH WITH STAND-INS FOR THE BROWSER'S GLOBALS, AND PUT THE REAL ONES BACK AFTER
function withBrowser(globals, run) {
	const before = Object.fromEntries(Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
	for (const [name, value] of Object.entries(globals)) { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); }
	delete require.cache[require.resolve(MODULE)];
	const restore = () => {
		for (const [name, d] of Object.entries(before)) { if (d) { Object.defineProperty(globalThis, name, d); } else { delete globalThis[name]; } }
		delete require.cache[require.resolve(MODULE)];
	};
	let out;
	try { out = run(require(MODULE)); } catch (e) { restore(); throw e; }
	return Promise.resolve(out).finally(restore);
}

test("a device that cannot keep the account's language does not reload", async () => {
	const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
	const silent = { getItem() { return null; }, setItem() {} }; // SOME BROWSERS DROP THE WRITE WITHOUT THROWING
	for (const storage of [blocked, silent]) {
		let reloads = 0;
		const saves = [];
		await withBrowser({ localStorage: storage, location: { reload: () => { reloads++; } } }, (fresh) => fresh.syncLanguage("es", async (code) => { saves.push(code); }));
		assert.equal(reloads, 0);
		assert.deepEqual(saves, []);
	}
});

test("a page starts in its language with a picker for the other one", async () => {
	for (const [stored, label, other] of [[null, "Español", "es"], ["es", "English", "en"]]) {
		const kept = {};
		let reloads = 0;
		const storage = { getItem: (k) => (k in kept ? kept[k] : stored), setItem: (k, v) => { kept[k] = v; } };
		const html = el("HTML", {}, []);
		const btn = Object.assign(el("BUTTON", {}, []), { textContent: "", listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } });
		const title = el("TITLE", {}, [text("Saved")]);
		const document = { nodeType: 9, childNodes: [title], documentElement: html, getElementById: (id) => (id === "langBtn" ? btn : null), querySelectorAll: () => [] };
		await withBrowser({ localStorage: storage, location: { reload: () => { reloads++; } }, document }, (fresh) => {
			fresh.startLanguage();
			assert.equal(html.attrs.lang, stored || "en");
			assert.equal(btn.textContent, label);
			assert.equal(btn.attrs.lang, other);
			btn.listeners.click();
		});
		assert.equal(kept.chess_lang, other);
		assert.equal(reloads, 1);
	}
});

test("with Spanish off, a page is English whatever is saved, its picker is hidden & the account goes back to English", async () => {
	const storage = { getItem: () => "es", setItem() {} };
	const li = { hidden: false };
	const btn = Object.assign(el("BUTTON", {}, []), { textContent: "", closest: () => li, addEventListener() { throw new Error("no picker"); } });
	const document = { nodeType: 9, childNodes: [], documentElement: el("HTML", {}, []), getElementById: () => btn, querySelectorAll: () => [] };
	const saves = [];
	await withBrowser({ CHESS_SPANISH: false, localStorage: storage, navigator: { languages: ["es-MX"] }, location: { reload() {} }, document }, (fresh) => {
		assert.equal(fresh.lang(), "en");
		fresh.startLanguage();
		assert.equal(li.hidden, true);
		return fresh.syncLanguage("es", async (code) => { saves.push(code); });
	});
	assert.deepEqual(saves, ["en"]);
});

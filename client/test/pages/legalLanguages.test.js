// THE PRIVACY & TERMS PAGES (pages/legal/): EACH HOLDS ITS BODY IN ENGLISH & IN SPANISH, ONE data-lang BLOCK EACH, & startLanguage() SHOWS THE PAGE'S ONE
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages/legal", file), "utf8");
const count = (html, re) => (html.match(re) || []).length;
const hrefs = (html) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);

function blocks(html) {
	const open = [...html.matchAll(/<div ([^>]*)data-lang="(en|es)"([^>]*)>/g)];
	const start = (lang) => open.find((m) => m[2] === lang);
	const en = start("en"), es = start("es");
	return {
		open,
		en: { tag: en[0], body: html.slice(en.index + en[0].length, es.index) },
		es: { tag: es[0], body: html.slice(es.index + es[0].length, html.indexOf("</main>")) },
	};
}

for (const file of ["privacy.html", "terms.html", "licenses.html"]) {
	test(`${file} holds its text in English and in Spanish`, () => {
		const html = read(file);
		const { open, en, es } = blocks(html);
		assert.equal(open.filter((m) => m[2] === "en").length, 1, "one English block");
		assert.equal(open.filter((m) => m[2] === "es").length, 1, "one Spanish block");
		assert.match(en.tag, /translate="no"/);
		assert.doesNotMatch(en.tag, /\bhidden\b/, "English shows before any script runs");
		assert.match(es.tag, /lang="es"/);
		assert.match(es.tag, /translate="no"/);
		assert.match(es.tag, /\bhidden\b/, "Spanish is hidden before any script runs");
		const first = /<p[^>]*>([\s\S]*?)<\/p>/.exec(es.body);
		assert.equal(first[1], "Esta traducción se ofrece para tu comodidad. Si hay alguna diferencia, prevalece la versión en inglés.", "the Spanish block first says the English version governs");
		const translated = es.body.slice(first.index + first[0].length); // THE NOTICE IS THE ONE PARAGRAPH ONLY THE SPANISH HAS
		for (const [name, re] of [["headings", /<h[1-6][\s>]/g], ["paragraphs", /<p[\s>]/g], ["list items", /<li[\s>]/g]]) {
			assert.equal(count(translated, re), count(en.body, re), `same number of ${name}`);
		}
		assert.ok(count(en.body, /<p[\s>]/g) > 3, "the English body is inside its block");
		assert.deepEqual(hrefs(es.body), hrefs(en.body), "the same links");
		assert.match(html, /<div id="menuButtonList"><\/div>/, "the menu is drawn by renderSiteNav");
	});
}

test("the legal pages' menu has the language button", () => {
	// renderSiteNav({ signedIn: false }) on a bare stand-in DOM, then every element drawn into the menu
	const node = (tag) => ({ tagName: tag.toUpperCase(), attrs: {}, dataset: {}, children: [], append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; }, setAttribute(k, v) { this.attrs[k] = String(v); } });
	const list = node("div");
	const walk = (n) => (n.children || []).flatMap((c) => [c, ...walk(c)]);
	const document = { createElement: node, getElementById: () => list, querySelector: () => ({}), body: { append() {} } };
	const modules = { "../../i18n/index.js": { t: (text) => text }, "../../gameplay/validate/index.js": {} };
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/utils/siteNav.js"), "utf8").replace(/^export /gm, "");
	new Function("require", "document", `${source}\nrenderSiteNav({ signedIn: false });`)((name) => modules[name], document);
	const lang = walk(list).find((n) => n.id == "langBtn");
	assert.ok(lang, "the menu has the language button");
	assert.equal(lang.tagName, "BUTTON");
	assert.equal(lang.type, "button");
	assert.equal(lang.attrs.translate, "no");
	assert.match(read("index.js"), /^renderSiteNav\(\{ signedIn: false \}\);[^\n]*\nstartLanguage\(\);/m, "drawn before startLanguage fills or hides it");
});

const LANGUAGE_EN = "The site's language is the one you choose in the menu or, until you choose one, your browser's language; your choice is saved in your browser. When you are signed in, the language is also saved on your account: your choice, or your browser's language if the account has none yet. A device with no saved choice takes your account's language and saves it in the browser. Your emails and notifications are written in your account's language.";
const LANGUAGE_ES = "El idioma del sitio es el que eliges en el menú o, mientras no elijas ninguno, el de tu navegador; tu elección se guarda en tu navegador. Cuando has iniciado sesión, el idioma también se guarda en tu cuenta: tu elección, o el idioma de tu navegador si la cuenta aún no tiene ninguno. Un dispositivo sin una elección guardada toma el idioma de tu cuenta y lo guarda en el navegador. Tus correos electrónicos y notificaciones se redactan en el idioma de tu cuenta.";

test("the privacy policy says how the language is picked, where it is saved and what uses it, in both languages", () => {
	const { en, es } = blocks(read("privacy.html"));
	assert.ok(en.body.includes(`<p class="boxText">${LANGUAGE_EN}</p>`), "the English language sentence");
	assert.ok(es.body.includes(`<p class="boxText">${LANGUAGE_ES}</p>`), "the Spanish language sentence");
	assert.ok(en.body.includes("your choices for sound, the evaluation bar, the move list, the theme and the site's language,"), "Cookies & storage names the language choice");
	assert.ok(es.body.includes("tus preferencias de sonido, de la barra de evaluación, de la lista de jugadas, del tema y del idioma del sitio,"), "Cookies y almacenamiento names the language choice");
});

test("the privacy policy names the theme, on the account and in the browser, in both languages", () => {
	const { en, es } = blocks(read("privacy.html"));
	assert.ok(en.body.includes("default start settings and theme,"), "Your play names the theme");
	assert.ok(es.body.includes("para empezar una partida y tu tema,"), "Tu juego names the theme");
});

test("the licenses page links the engine's license, its sources and the libraries' licenses", () => {
	const { en, es } = blocks(read("licenses.html"));
	const links = hrefs(en.body);
	for (const href of ["/engine/Copying.txt", "https://github.com/nmrugg/stockfish.js/tree/v19.0.1", "https://github.com/official-stockfish/Stockfish/tree/sf_19"]) {
		assert.ok(links.includes(href), href);
	}
	for (const name of ["stockfish-19-single.js", "stockfish-19-single.wasm", "Copying.txt", "chess.js", "three.js", "socket.io-client"]) {
		assert.ok(en.body.includes(name), name);
	}
	for (const name of ["stockfish-19.js", "stockfish-19.wasm"]) { // THE THREADED BUILD, SERVED TOO (#146)
		assert.ok(en.body.includes(`<code>${name}</code>`), name);
		assert.ok(es.body.includes(`<code>${name}</code>`), `${name} in Spanish`);
	}
	const nav = fs.readFileSync(path.join(__dirname, "../../src/js/pages/utils/siteNav.js"), "utf8"); // THE LEGAL LINKS EVERY PAGE'S MENU HAS
	assert.match(nav, /\["\/licenses", "Licenses"\]/);
	for (const file of ["privacy.html", "terms.html"]) { assert.match(read(file), /<div id="menuButtonList"><\/div>/, file); }
	assert.match(read("index.js"), /renderSiteNav\(\{ signedIn: false \}\)/);
});

test("the legal pages start their language first", () => {
	const source = read("index.js");
	assert.match(source, /startLanguage\(\);/);
	assert.ok(source.indexOf("startLanguage();") < source.indexOf("startNav();"), "before the menu is wired");
});

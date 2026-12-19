/*
 *  element.js  --  chess frontend tests
 *	A stand-in DOM element for a page's draw functions, run with no DOM: the test reads back what they wrote
 *
 */

/** A stand-in element: text, children, attributes, classes & style. Its text is its own, then its children's, as the DOM reads it */
function element(tag = "div") {
	return {
		tag, className: "", hidden: false, style: {}, attributes: {}, children: [], _text: "",
		get textContent() { return this._text + this.children.map((child) => (typeof child == "string" ? child : child.textContent)).join(""); },
		set textContent(value) { this._text = String(value); this.children = []; },
		get innerText() { return this.textContent; }, set innerText(value) { this.textContent = value; },
		append(...items) { this.children.push(...items); },
		replaceChildren(...items) { this._text = ""; this.children = items; },
		setAttribute(name, value) { this.attributes[name] = String(value); },
		getAttribute(name) { return this.attributes[name]; },
		classList: {
			set: new Set(),
			toggle(name) { if (this.set.has(name)) { this.set.delete(name); return false; } this.set.add(name); return true; },
			remove(name) { this.set.delete(name); },
			contains(name) { return this.set.has(name); },
		},
	};
}

module.exports = { element };

/*
 *  fakeTree.js  --  chess frontend tests
 *	Plain stand-in nodes for gameplay/layout/dock.js, no DOM: parents that keep their children in order, elements with an inline
 *	style, nodes with attributes, & the dock loaded fresh on a stand-in document
 *
 */

/** A parent that keeps its children in order, like the DOM: adding a node takes it out of its old parent */
function parent(name) {
	const node = { name, children: [] };
	const take = (el) => {
		if (el.parentNode) {
			const old = el.parentNode.children;
			old.splice(old.indexOf(el), 1);
			el.parentNode.relink();
		}
	};
	node.relink = () => node.children.forEach((child, i) => { child.parentNode = node; child.nextSibling = node.children[i + 1] || null; });
	node.append = (el) => { take(el); node.children.push(el); node.relink(); };
	node.insertBefore = (el, ref) => {
		take(el);
		const at = ref ? node.children.indexOf(ref) : -1;
		node.children.splice(at === -1 ? node.children.length : at, 0, el);
		node.relink();
	};
	return node;
}

/** An element with an inline style */
const element = (name) => ({ name, parentNode: null, nextSibling: null, style: { left: "", right: "", top: "", bottom: "" } });

/** A shown node with get/set/removeAttribute over attrs, & extra's own fields */
const attrNode = (attrs = {}, extra = {}) => ({
	attrs: { ...attrs }, hidden: false,
	getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; },
	setAttribute(name, value) { this.attrs[name] = String(value); },
	removeAttribute(name) { delete this.attrs[name]; },
	...extra,
});

/**
 * @description dock.js required fresh on a stand-in globalThis.document
 * @param  {[object]} slots [selector: parent, what querySelector finds]
 * @param  {[object]} byId [id: element, what getElementById finds]
 * @return {[object]} { dock: the module, classes: the body's classes as a Set }
 */
function freshDock({ slots, byId = {} }) {
	delete require.cache[require.resolve("../../src/js/gameplay/layout/dock.js")];
	const classes = new Set();
	globalThis.document = {
		querySelector: (selector) => slots[selector] || null,
		getElementById: (id) => byId[id] || null,
		body: { classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name), remove: (name) => classes.delete(name) } },
	};
	return { dock: require("../../src/js/gameplay/layout/dock.js"), classes };
}

module.exports = { parent, element, attrNode, freshDock };

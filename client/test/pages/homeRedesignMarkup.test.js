// HOME'S MARKUP AFTER THE REDESIGN: THE BOX ORDER (= THE PHONE ORDER), THE QUIET LINE BESIDE EACH HEADING, THE IDS THE SCRIPTS LOOK UP, THE WAITING LINE TO /friends
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const template = require("lodash/template");
const { siteBar, siteMenuFoot } = require("../../src/js/pages/utils/siteBar.js");
const SRC = path.join(__dirname, "../../src/js/pages/home");
// THE PAGE AS WEBPACK BUILDS IT (THE SITE BAR IS GENERATED: siteBar.js)
const html = template(fs.readFileSync(path.join(SRC, "home.html"), "utf8"))({ process, siteBar, siteMenuFoot, signedIn: true, current: "home" });

// A SMALL TREE FROM THE PAGE'S OWN WELL-FORMED MARKUP: COMMENTS, <style> & <head> DROPPED, VOID TAGS CLOSE THEMSELVES
const VOID = new Set(["meta", "link", "input", "br", "img", "hr", "rect", "path", "circle"]);
function parse(source) {
	let text = source;
	let previous;
	do { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!-- (CodeQL js/incomplete-multi-character-sanitization)
		previous = text;
		text = text.replace(/<!--[\s\S]*?-->/g, "");
	} while (text !== previous);
	text = text.replace(/<head>[\s\S]*?<\/head>/, "");
	const root = { tag: "#root", attrs: {}, children: [], parent: null, text: "" };
	let node = root;
	let last = 0;
	for (const match of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const [whole, close, tag, rest] = match;
		node.text += text.slice(last, match.index);
		last = match.index + whole.length;
		const name = tag.toLowerCase();
		if (close) {
			while (node !== root && node.tag !== name) { node = node.parent; }
			if (node !== root) { node = node.parent; }
			continue;
		}
		const attrs = {};
		for (const [, key, , value] of rest.matchAll(/([\w:-]+)(="([^"]*)")?/g)) { attrs[key] = value ?? ""; }
		const el = { tag: name, attrs, children: [], parent: node, text: "" };
		node.children.push(el);
		if (!VOID.has(name) && !rest.trim().endsWith("/")) { node = el; }
	}
	return root;
}
const all = (node, out = []) => { for (const c of node.children) { out.push(c); all(c, out); } return out; };
const textOf = (el) => el.text + el.children.map(textOf).join("");
const classes = (el) => (el.attrs.class || "").split(/\s+/);
const tree = parse(html);
const els = all(tree);
const byId = (id) => els.filter((el) => el.attrs.id === id);
const one = (id) => { const found = byId(id); assert.equal(found.length, 1, id); return found[0]; };
const inside = (el, ancestor) => { for (let p = el.parent; p; p = p.parent) { if (p === ancestor) { return true; } } return false; };
const main = els.find((el) => el.tag === "main");

const BOXES = { games: null, waitingLink: null, soloBox: null, onlineBox: "Paired near your rating", finished: "Kept 25 days after the last move", puzzlesBox: "A gauntlet keeps its card" };

test("the hero picture is gone", () => {
	assert.equal(byId("heroBoard").length, 0);
	assert.ok(!els.some((el) => classes(el).includes("heroImage")));
});

test("the boxes come in the wide order: open games and the waiting line at the top of the rail, the ways to play, recent games, then puzzles", () => {
	const order = els.filter((el) => classes(el).includes("box")).map((el) => el.attrs.id);
	assert.deepEqual(order, Object.keys(BOXES));
});

test("a quiet line sits beside each heading that has one, and no box carries a number", () => {
	for (const [id, line] of Object.entries(BOXES).filter(([, line]) => line)) { // OPEN GAMES' HEAD HOLDS A LIVE COUNT INSTEAD
		const spec = all(one(id)).find((el) => el.tag === "span" && classes(el).includes("spec") && el.parent && classes(el.parent).includes("boxHead"));
		assert.equal(textOf(spec).trim(), line, id);
	}
	const head = all(one("soloBox")).find((el) => classes(el).includes("boxHead"));
	assert.deepEqual(head.children.map((el) => el.tag), ["h2"], "Play the AI's heading stands alone");
	assert.doesNotMatch(textOf(main), /No\. 0/);
});

test("Home's boxes open on their controls: no Play the AI paragraph and no drawn marks but the waiting line's", () => {
	assert.ok(!all(one("soloBox")).some((el) => classes(el).includes("boxText")));
	for (const name of ["markIntro", "puzzleIntro", "puzzleMark"]) { assert.ok(!els.some((el) => classes(el).includes(name)), name); }
	assert.deepEqual(els.filter((el) => classes(el).includes("boxMark")).map((el) => el.parent.attrs.id), ["waitingLink"]);
});

test("the grid holds the rail's top, the main column and the rail's bottom, in that order", () => {
	const grid = els.find((el) => classes(el).includes("homeGrid"));
	assert.ok(grid && inside(grid, main));
	assert.deepEqual(grid.children.map((el) => classes(el)[0]), ["homeRailTop", "homeMain", "homeRailBottom"]);
	const [top, middle, bottom] = grid.children;
	for (const id of ["games", "waitingLink"]) { assert.ok(inside(one(id), top), id); }
	for (const id of ["soloBox", "onlineBox", "finished"]) { assert.ok(inside(one(id), middle), id); }
	assert.ok(inside(one("puzzlesBox"), bottom));
	const playRow = els.find((el) => el.tag === "section" && classes(el).includes("playRow"));
	for (const id of ["soloBox", "onlineBox"]) { assert.ok(inside(one(id), playRow), id); }
	assert.deepEqual(middle.children.map((el) => el.attrs.id || classes(el)[0]), ["playRow", "finished"]);
	for (const id of ["invites", "friendBox", "friends"]) { assert.equal(byId(id).length, 0, id); } // ON /friends NOW
});

test("the rail's top is Open games then the waiting line, which links to /friends and starts hidden", () => {
	const link = one("waitingLink");
	const top = els.find((el) => classes(el).includes("homeRailTop"));
	assert.deepEqual(top.children, [one("games"), link]);
	assert.equal(link.tag, "a");
	assert.equal(link.attrs.href, "/friends");
	assert.ok("hidden" in link.attrs);
	assert.ok(["box", "boxWalnut", "waitingLink"].every((c) => classes(link).includes(c)));
	assert.ok(inside(one("waitingTitle"), link) && classes(one("waitingTitle")).includes("label"));
	assert.ok(inside(one("waitingDetail"), link) && classes(one("waitingDetail")).includes("spec"));
	const svg = all(link).find((el) => el.tag === "svg");
	assert.equal(svg.attrs["aria-hidden"], "true");
});

test("the head holds the welcome and the facts, with no picture", () => {
	const head = els.find((el) => el.tag === "div" && classes(el).includes("homeHead"));
	assert.ok(!els.some((el) => el.tag === "header" && inside(el, main)), "the site bar is the only header");
	assert.ok(head && inside(head, main));
	const facts = all(head).find((el) => classes(el).includes("homeFacts"));
	assert.ok(inside(one("welcome"), head));
	for (const id of ["playerRating", "signedInAs"]) { assert.ok(inside(one(id), facts), id); }
	assert.ok(!all(head).some((el) => el.tag === "img" || el.tag === "figure"));
});

test("every id the Home scripts look up is on the page exactly once", () => {
	const files = ["index.js", "online.js", "notifyPrompt.js", "waiting.js"];
	const ids = new Set(files.flatMap((file) => [...fs.readFileSync(path.join(SRC, file), "utf8").matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1])));
	ids.delete("heroBoard"); // THE HERO PICTURE GOES; index.js STOPS LOOKING IT UP
	assert.ok(ids.size > 25);
	for (const id of ids) { assert.equal(byId(id).length, 1, id); }
	const pageIds = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(pageIds.filter((id, i) => pageIds.indexOf(id) !== i), [], "no id twice");
});

test("Play the AI puts its board beside its settings, the board hidden until there is a game", () => {
	const body = all(one("soloBox")).find((el) => classes(el).includes("aiBody"));
	assert.deepEqual(body.children.map((el) => el.tag + "." + classes(el)[0]), ["figure.boardPicture", "div.aiSettings"]);
	const [figure, settings] = body.children;
	assert.ok("hidden" in figure.attrs);
	assert.ok(figure.children.some((el) => el.tag === "canvas") && figure.children.some((el) => el.tag === "figcaption"));
	for (const id of ["aiLevel", "aiColor", "aiFen", "optNewSolo"]) { assert.ok(inside(one(id), settings), id); }
	assert.ok(all(settings).some((el) => classes(el).includes("continueGame")));
});

test("Play online's five clocks keep their data-time in order, inside the clock grid, with the search after it", () => {
	const grid = all(one("onlineBox")).find((el) => classes(el).includes("clockGrid"));
	const buttons = els.filter((el) => classes(el).includes("onlineTime"));
	assert.deepEqual(buttons.map((el) => el.attrs["data-time"]), ["60+0", "180+2", "300+0", "600+0", "900+10"]);
	for (const button of buttons) { assert.equal(button.parent, grid); }
	assert.deepEqual(buttons.map((el) => el.text.trim() + "|" + textOf(el.children[0])), ["1+0|Bullet", "3+2|Blitz", "5+0|Blitz", "10+0|Rapid", "15+10|Rapid"]);
	const kids = one("onlineBox").children;
	assert.ok(kids.indexOf(one("onlineSearching")) > kids.indexOf(grid));
});

test("Recent games ends with a hidden foot: the count and All recent games", () => {
	const foot = one("recentFoot");
	assert.ok(classes(foot).includes("boxFoot") && "hidden" in foot.attrs && inside(foot, one("finished")));
	const kids = one("finished").children;
	assert.ok(kids.indexOf(foot) > kids.indexOf(one("finishedList")));
	assert.equal(one("recentCount").tag, "span");
	const toggle = one("recentToggle");
	assert.ok(toggle.tag === "button" && toggle.attrs.type === "button" && classes(toggle).includes("btnLine"));
	assert.equal(textOf(toggle).trim(), "All recent games");
});

test("Open games' head holds a hidden live count instead of a number", () => {
	const count = one("gamesCount");
	assert.ok(inside(count, one("games")) && classes(count.parent).includes("boxHead"));
	assert.ok(classes(count).includes("spec") && classes(count).includes("gamesCount"));
	assert.ok("hidden" in count.attrs);
	assert.equal(textOf(count).trim(), "");
});

test("the headings are titles: Open Games and Recent Games", () => {
	const heading = (id) => textOf(all(one(id)).find((el) => el.tag === "h2")).trim();
	assert.equal(heading("games"), "Open Games");
	assert.equal(heading("finished"), "Recent Games");
});

test("Puzzles has its quiet line and a stacked form: Difficulty and Length side by side, Theme, Start gauntlet, Unlimited", () => {
	const box = one("puzzlesBox");
	assert.ok(!all(box).some((el) => el.tag === "svg"));
	assert.doesNotMatch(textOf(box), /rating|rated/i);
	for (const id of ["puzzlesRating", "playerPuzzleRating"]) { assert.equal(byId(id).length, 0, id); }
	const form = one("puzzleStart");
	assert.ok(form.tag === "form" && ["field", "fieldStack", "boxBottom"].every((c) => classes(form).includes(c)));
	const pair = all(form).find((el) => classes(el).includes("puzzlePair"));
	for (const id of ["puzzleRange", "puzzleLength"]) { assert.ok(inside(one(id), pair) && one(id).tag === "select", id); }
	const theme = one("puzzleTheme");
	assert.ok(inside(theme, form) && !inside(theme, pair));
	const label = (id) => one(id).attrs["aria-label"];
	assert.deepEqual(["puzzleRange", "puzzleLength", "puzzleTheme"].map(label), ["Difficulty", "Length", "Theme"]);
	assert.deepEqual(all(form).filter((el) => classes(el).includes("puzzlePickName")).map((el) => textOf(el).trim()), ["Difficulty", "Length", "Theme"]);
	const options = theme.children.filter((el) => el.tag === "option");
	assert.equal(options.length, 1);
	assert.ok(options[0].attrs.value === "" && textOf(options[0]).trim() === "Any theme");
	const start = all(form).find((el) => el.tag === "button");
	assert.ok(start.attrs.type === "submit" && textOf(start).trim() === "Start gauntlet");
	const unlimited = one("puzzleUnlimited");
	assert.ok(unlimited.tag === "a" && inside(unlimited, form) && classes(unlimited).includes("btnLine") && textOf(unlimited).trim() === "Unlimited");
	assert.ok(unlimited.attrs.href.startsWith("/puzzles?mode=unlimited"));
	const order = all(form).map((el) => el.attrs.id).filter((id) => ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"].includes(id));
	assert.deepEqual(order, ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"]);
	assert.ok(all(form).indexOf(start) < all(form).indexOf(unlimited));
	assert.ok(inside(one("puzzleNote"), box));
});

test("every status note is still a role=status", () => {
	for (const id of ["soloNote", "onlineNote", "puzzleNote"]) { assert.equal(one(id).attrs.role, "status", id); }
});

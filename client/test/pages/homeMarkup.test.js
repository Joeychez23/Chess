// HOME'S MARKUP: THE IDS OTHER CODE LOOKS UP, THE ONLINE CLOCKS' data-time, aria-controls TARGETS, FIELD NAMES & ONE h1; & THE LAYOUT AFTER THE
// REDESIGN: THE BOX ORDER (= THE PHONE ORDER), THE QUIET LINE BESIDE EACH HEADING, THE IDS THE SCRIPTS LOOK UP, THE WAITING LINE TO /friends
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, strictFunction } = require("../helpers/source.js");
const { renderPage, parseTreeWithText, allNodes, textOf, classes, inside, idLookups } = require("../helpers/html.js");

// THE PAGE AS WEBPACK BUILDS IT (THE SITE BAR IS GENERATED: siteBar.js)
const html = renderPage("js/pages/home/home.html", "home");
// ONE TREE FOR BOTH PARTS: ON home.html parseTree (THE IDS PART'S OLD PARSER) BUILDS THE SAME NODES, parseTreeWithText ALSO KEEPS THE TEXT
const tree = parseTreeWithText(html);
const els = allNodes(tree);
const { byId, one } = idLookups(els);
const main = els.find((el) => el.tag === "main");

const KEEP = ["optBtn", "menuContainer", "menuButtonList", "resultDisplay",
	"aiLevel", "aiColor", "aiFen", "optNewSolo", "soloNote",
	"onlineSearching", "onlineStatus", "onlineCancel", "onlineNote",
	"waitingLink", "waitingTitle", "waitingDetail",
	"gameList", "finishedList", "notifyPrompt"];
// THE FRIEND BOXES MOVED TO /friends (friends.html)
const GONE = ["invites", "friendBox", "friends", "muliplayerForm", "enterMultiEmail", "playerResults", "playerSearchNote", "friendColor", "friendTime", "multiNote",
	"noInvites", "inviteList", "sentInvite", "challengeLink", "inviteNote", "friendRequests", "sentRequests", "friendList", "addFriendForm", "friendNote"];

test("every id other code looks up is on the page exactly once", () => {
	for (const id of KEEP) { assert.equal(byId(id).length, 1, id); }
	for (const id of GONE) { assert.equal(byId(id).length, 0, id); }
	const ids = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "no id twice");
});

test("the five online clock buttons keep their data-time", () => {
	const times = els.filter((el) => classes(el).includes("onlineTime")).map((el) => el.attrs["data-time"]);
	assert.deepEqual(times, ["60+0", "180+2", "300+0", "600+0", "900+10"]);
});

test("every aria-controls names an id on the page", () => {
	for (const el of els.filter((e) => e.attrs["aria-controls"])) { assert.equal(byId(el.attrs["aria-controls"]).length, 1, el.attrs["aria-controls"]); }
});

test("every field has a name a screen reader can read", () => {
	for (const el of els.filter((e) => ["input", "select", "textarea"].includes(e.tag))) {
		assert.ok(el.attrs["aria-label"] || els.some((l) => l.tag === "label" && l.attrs.for === el.attrs.id), `${el.attrs.id} has an aria-label or a label`);
	}
});

test("the page has one h1, the welcome", () => {
	assert.equal(els.filter((el) => el.tag === "h1").length, 1);
	assert.equal(byId("welcome")[0].tag, "h1");
});

test("an old challenge link goes to /friends", () => {
	const source = readSrc("js/pages/home/index.js");
	const redirect = /^if \(new URLSearchParams\(location\.search\)\.has\("challenge"\)\).*$/m.exec(source);
	assert.ok(redirect, "index.js has the redirect");
	assert.ok(redirect.index < source.indexOf("startLanguage();"), "before anything draws");
	const run = (search) => { const location = { search, replaced: null, replace(url) { this.replaced = url; } }; strictFunction("location", redirect[0])(location); return location.replaced; };
	assert.equal(run("?challenge=bob"), "/friends?challenge=bob");
	assert.equal(run("?online=180%2B2"), null); // PLAY ONLINE'S CLOCK STAYS ON HOME
	assert.equal(run(""), null);
});

/* ---------------------------------------------------------------- */
// The layout after the redesign
/* ---------------------------------------------------------------- */

const BOXES = { soloBox: null, onlineBox: "Paired near your rating", puzzlesBox: "A gauntlet keeps its card", games: null, waitingLink: null, finished: "Kept 25 days after the last move" };

test("the hero picture is gone", () => {
	assert.equal(byId("heroBoard").length, 0);
	assert.ok(!els.some((el) => classes(el).includes("heroImage")));
});

test("the boxes come in the wide order: the ways to play, puzzles, open games and the waiting line, then recent games", () => {
	const order = els.filter((el) => classes(el).includes("box")).map((el) => el.attrs.id);
	assert.deepEqual(order, Object.keys(BOXES));
});

test("a quiet line sits beside each heading that has one, and no box carries a number", () => {
	for (const [id, line] of Object.entries(BOXES).filter(([, line]) => line)) { // OPEN GAMES' HEAD HOLDS A LIVE COUNT INSTEAD
		const spec = allNodes(one(id)).find((el) => el.tag === "span" && classes(el).includes("spec") && el.parent && classes(el.parent).includes("boxHead"));
		assert.equal(textOf(spec).trim(), line, id);
	}
	const head = allNodes(one("soloBox")).find((el) => classes(el).includes("boxHead"));
	assert.deepEqual(head.children.map((el) => el.tag), ["h2"], "Play the AI's heading stands alone");
	assert.doesNotMatch(textOf(main), /No\. 0/);
});

test("Home's boxes open on their controls: no Play the AI paragraph and no drawn marks but the waiting line's", () => {
	assert.ok(!allNodes(one("soloBox")).some((el) => classes(el).includes("boxText")));
	for (const name of ["markIntro", "puzzleIntro", "puzzleMark"]) { assert.ok(!els.some((el) => classes(el).includes(name)), name); }
	assert.deepEqual(els.filter((el) => classes(el).includes("boxMark")).map((el) => el.parent.attrs.id), ["waitingLink"]);
});

test("the grid holds the play row, Puzzles, Open games' wrapper and Recent games, in that order, each its own grid item", () => {
	const grid = els.find((el) => classes(el).includes("homeGrid"));
	assert.ok(grid && inside(grid, main));
	assert.ok(classes(grid).includes("homeBand"), "the signed-in rows (homeLayout.css)");
	assert.deepEqual(grid.children.map((el) => el.attrs.id || classes(el)[0]), ["playRow", "puzzlesBox", "homeGames", "finished"]);
	const [playRow, , games] = grid.children;
	assert.equal(playRow.tag, "section");
	assert.deepEqual(playRow.children.map((el) => el.attrs.id), ["soloBox", "onlineBox"]);
	for (const id of ["games", "waitingLink"]) { assert.ok(inside(one(id), games), id); }
	for (const name of ["homeMain", "homeRailTop", "homeRailBottom"]) { assert.ok(!els.some((el) => classes(el).includes(name)), `${name} is the guest's`); }
	for (const id of ["invites", "friendBox", "friends"]) { assert.equal(byId(id).length, 0, id); } // ON /friends NOW
});

test("Open games is the one cream box: Recent games is walnut", () => {
	assert.ok(classes(one("games")).includes("boxMaple"));
	assert.ok(classes(one("finished")).includes("boxWalnut") && !classes(one("finished")).includes("boxMaple"));
	const cream = els.filter((el) => inside(el, main) && classes(el).includes("boxMaple"));
	assert.deepEqual(cream, [one("games")]);
});

test("Open games' wrapper is Open games then the waiting line, which links to /friends and starts hidden", () => {
	const link = one("waitingLink");
	const top = els.find((el) => classes(el).includes("homeGames"));
	assert.deepEqual(top.children, [one("games"), link]);
	assert.equal(link.tag, "a");
	assert.equal(link.attrs.href, "/friends");
	assert.ok("hidden" in link.attrs);
	assert.ok(["box", "boxWalnut", "waitingLink"].every((c) => classes(link).includes(c)));
	assert.ok(inside(one("waitingTitle"), link) && classes(one("waitingTitle")).includes("label"));
	assert.ok(inside(one("waitingDetail"), link) && classes(one("waitingDetail")).includes("spec"));
	const svg = allNodes(link).find((el) => el.tag === "svg");
	assert.equal(svg.attrs["aria-hidden"], "true");
});

test("the head holds the welcome and the facts, with no picture", () => {
	const head = els.find((el) => el.tag === "div" && classes(el).includes("homeHead"));
	assert.ok(!els.some((el) => el.tag === "header" && inside(el, main)), "the site bar is the only header");
	assert.ok(head && inside(head, main));
	const facts = allNodes(head).find((el) => classes(el).includes("homeFacts"));
	assert.ok(inside(one("welcome"), head));
	for (const id of ["playerRating", "signedInAs"]) { assert.ok(inside(one(id), facts), id); }
	assert.ok(!allNodes(head).some((el) => el.tag === "img" || el.tag === "figure"));
});

test("every id the Home scripts look up is on the page exactly once", () => {
	const files = ["index.js", "online.js", "notifyPrompt.js", "waiting.js"];
	const ids = new Set(files.flatMap((file) => [...readSrc(`js/pages/home/${file}`).matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1])));
	ids.delete("heroBoard"); // THE HERO PICTURE GOES; index.js STOPS LOOKING IT UP
	assert.ok(ids.size > 25);
	for (const id of ids) { assert.equal(byId(id).length, 1, id); }
	const pageIds = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(pageIds.filter((id, i) => pageIds.indexOf(id) !== i), [], "no id twice");
});

test("Play the AI puts its board beside its settings, the board hidden until there is a game", () => {
	const body = allNodes(one("soloBox")).find((el) => classes(el).includes("aiBody"));
	assert.deepEqual(body.children.map((el) => el.tag + "." + classes(el)[0]), ["figure.boardPicture", "div.aiSettings"]);
	const [figure, settings] = body.children;
	assert.ok("hidden" in figure.attrs);
	assert.ok(figure.children.some((el) => el.tag === "canvas") && figure.children.some((el) => el.tag === "figcaption"));
	for (const id of ["aiLevel", "aiColor", "aiFen", "optNewSolo"]) { assert.ok(inside(one(id), settings), id); }
	assert.ok(allNodes(settings).some((el) => classes(el).includes("continueGame")));
});

test("Play online's five clocks keep their data-time in order, inside the clock grid, with the search after it", () => {
	const grid = allNodes(one("onlineBox")).find((el) => classes(el).includes("clockGrid"));
	const buttons = els.filter((el) => classes(el).includes("onlineTime"));
	assert.deepEqual(buttons.map((el) => el.attrs["data-time"]), ["60+0", "180+2", "300+0", "600+0", "900+10"]);
	for (const button of buttons) { assert.equal(button.parent, grid); }
	assert.deepEqual(buttons.map((el) => el.text.trim() + "|" + textOf(el.children[0])), ["1+0|Bullet", "3+2|Blitz", "5+0|Blitz", "10+0|Rapid", "15+10|Rapid"]);
	const kids = one("onlineBox").children;
	assert.ok(kids.indexOf(one("onlineSearching")) > kids.indexOf(grid));
});

test("Recent games ends with a hidden foot: the count and All recent games, held at the box's bottom", () => {
	const foot = one("recentFoot");
	assert.ok(classes(foot).includes("boxFoot") && "hidden" in foot.attrs && inside(foot, one("finished")));
	assert.ok(classes(foot).includes("boxBottom"), "a stretched Recent Games keeps its foot on the bottom line");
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
	const heading = (id) => textOf(allNodes(one(id)).find((el) => el.tag === "h2")).trim();
	assert.equal(heading("games"), "Open Games");
	assert.equal(heading("finished"), "Recent Games");
});

test("Puzzles has its quiet line and a stacked form: Difficulty and Length side by side, Theme, Start gauntlet, Unlimited", () => {
	const box = one("puzzlesBox");
	assert.ok(!allNodes(box).some((el) => el.tag === "svg"));
	assert.doesNotMatch(textOf(box), /rating|rated/i);
	for (const id of ["puzzlesRating", "playerPuzzleRating"]) { assert.equal(byId(id).length, 0, id); }
	const form = one("puzzleStart");
	assert.ok(form.tag === "form" && ["field", "fieldStack", "boxBottom"].every((c) => classes(form).includes(c)));
	const pair = allNodes(form).find((el) => classes(el).includes("puzzlePair"));
	for (const id of ["puzzleRange", "puzzleLength"]) { assert.ok(inside(one(id), pair) && one(id).tag === "select", id); }
	const theme = one("puzzleTheme");
	assert.ok(inside(theme, form) && !inside(theme, pair));
	const label = (id) => one(id).attrs["aria-label"];
	assert.deepEqual(["puzzleRange", "puzzleLength", "puzzleTheme"].map(label), ["Difficulty", "Length", "Theme"]);
	assert.deepEqual(allNodes(form).filter((el) => classes(el).includes("puzzlePickName")).map((el) => textOf(el).trim()), ["Difficulty", "Length", "Theme"]);
	const options = theme.children.filter((el) => el.tag === "option");
	assert.equal(options.length, 1);
	assert.ok(options[0].attrs.value === "" && textOf(options[0]).trim() === "Any theme");
	const start = allNodes(form).find((el) => el.tag === "button");
	assert.ok(start.attrs.type === "submit" && textOf(start).trim() === "Start gauntlet");
	const unlimited = one("puzzleUnlimited");
	assert.ok(unlimited.tag === "a" && inside(unlimited, form) && classes(unlimited).includes("btnLine") && textOf(unlimited).trim() === "Unlimited");
	assert.ok(unlimited.attrs.href.startsWith("/puzzles?mode=unlimited"));
	const order = allNodes(form).map((el) => el.attrs.id).filter((id) => ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"].includes(id));
	assert.deepEqual(order, ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"]);
	assert.ok(allNodes(form).indexOf(start) < allNodes(form).indexOf(unlimited));
	assert.ok(inside(one("puzzleNote"), box));
});

test("every status note is still a role=status", () => {
	for (const id of ["soloNote", "onlineNote", "puzzleNote"]) { assert.equal(one(id).attrs.role, "status", id); }
});

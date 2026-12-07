// HOME'S WAITING LINE (waiting.js): "3 WAITING ON YOU" & "2 GAME INVITES // 1 FRIEND REQUEST", A LINK TO /friends, HIDDEN WHILE NOTHING WAITS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { waitingCounts, renderWaiting } = require("../../src/js/pages/home/waiting.js");

const line = () => ({ link: { hidden: true }, title: { textContent: "" }, detail: { textContent: "" } });
const gameData = (invites) => ({ received_invites: Array.from({ length: invites }, (_, i) => ({ game_id: `${i}` })) });
const friendData = (requests, status = 200) => ({ status, received: Array.from({ length: requests }, (_, i) => `friend${i}`) });

test("nothing waiting hides the line", () => {
	const el = line();
	el.link.hidden = false;
	renderWaiting(el, waitingCounts(gameData(0), friendData(0)));
	assert.equal(el.link.hidden, true);
	renderWaiting(el, waitingCounts(null, null)); // NEITHER READ CAME BACK
	assert.equal(el.link.hidden, true);
});

test("invites and requests are counted apart", () => {
	const counts = waitingCounts(gameData(2), friendData(1));
	assert.deepEqual(counts, { invites: 2, requests: 1 });
	const el = line();
	renderWaiting(el, counts);
	assert.equal(el.link.hidden, false);
	assert.equal(el.title.textContent, "3 waiting on you");
	assert.equal(el.detail.textContent, "2 game invites // 1 friend request");
});

test("a failed friends read counts no requests", () => {
	assert.deepEqual(waitingCounts(gameData(1), friendData(3, 500)), { invites: 1, requests: 0 });
	const el = line();
	renderWaiting(el, waitingCounts(gameData(0), friendData(3, 500)));
	assert.equal(el.link.hidden, true);
});

test("one invite reads in the singular", () => {
	const el = line();
	renderWaiting(el, waitingCounts(gameData(1), friendData(0)));
	assert.equal(el.title.textContent, "1 waiting on you");
	assert.equal(el.detail.textContent, "1 game invite");
	renderWaiting(el, waitingCounts(gameData(0), friendData(2)));
	assert.equal(el.detail.textContent, "2 friend requests");
});

test("Home draws the waiting line on every redraw", () => {
	const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
	const drawHome = source.slice(source.indexOf("async function drawHome"), source.indexOf("\n}\n", source.indexOf("async function drawHome")));
	assert.match(drawHome, /renderWaiting\(\{ link: waitingLink, title: waitingTitle, detail: waitingDetail \}, waitingCounts\(gameData, friendData\)\)/);
	assert.match(drawHome, /getFriends\(USER_URL\)/, "the friend requests still come in for the count");
});

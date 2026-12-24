// SIGNING OUT REMOVES THIS DEVICE'S PUSH SUBSCRIPTION FIRST (pages/utils/index.js handleLogout & pages/settings/index.js handleDeleteData):
// THE PAGES NEED THEIR DOM AS THEY LOAD, SO EACH HANDLER'S SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { SRC, readSrc, functionBody, strictFunction } = require("../helpers/source.js");
const { source: settings } = require("../helpers/settingsPage.js");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const read = (file) => readSrc(`js/pages/${file}`);
const logoutBody = functionBody(read("utils/index.js"), "handleLogout");
const deleteBody = functionBody(settings, "handleDeleteData");

/** removeThisDevice & auth.logout, each recorded in order */
function stubs(remove = async () => {}) {
	const calls = [];
	return {
		calls,
		removeThisDevice: async () => { calls.push("remove"); await remove(); calls.push("removed"); },
		auth: { logout: async () => { calls.push("logout"); } }
	};
}
const click = { preventDefault() {}, stopPropagation() {} };

async function logout(remove) {
	const s = stubs(remove);
	const button = { disabled: false, closest: () => null };
	const run = strictFunction("e", "button", "auth", "removeThisDevice", "confirmPress", "setFill", `return (async () => {${logoutBody}\n})();`);
	await run(click, button, s.auth, s.removeThisDevice, () => true, () => {});
	return s.calls;
}

async function deleteAccount(status, remove) {
	const s = stubs(remove);
	const deleteDataBtn = { disabled: false, innerText: "" }, deleteNote = { innerText: "" };
	const run = strictFunction("e", "confirmDelete", "deleteDataBtn", "deleteNote", "deleteUserData", "USER_URL", "auth", "removeThisDevice", "t",
		`return (async () => {${deleteBody}\n})();`);
	await run(click, true, deleteDataBtn, deleteNote, async () => { s.calls.push("delete"); return { status }; }, "/api/user", s.auth, s.removeThisDevice, t);
	return s.calls;
}

test("Logout and Sign out remove this device's subscription before the logout request", async () => {
	assert.deepEqual(await logout(), ["remove", "removed", "logout"]);
});

test("Delete my account removes this device's subscription after the delete and before the logout request", async () => {
	assert.deepEqual(await deleteAccount(200), ["delete", "remove", "removed", "logout"]);
});

test("a failed Delete my account keeps the subscription and stays signed in", async () => {
	assert.deepEqual(await deleteAccount(500), ["delete"]);
});

test("every sign-out in the client removes this device's subscription first", () => {
	const fs = require("node:fs"), path = require("node:path");
	const root = path.join(SRC, "js");
	const files = fs.readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".js") && !name.startsWith("auth")).map((name) => path.join(root, name));
	let found = 0;
	for (const file of files) {
		const lines = fs.readFileSync(file, "utf8").split("\n");
		lines.forEach((line, at) => {
			if (!/\.logout\(\)/.test(line) || /^\s*(\/\/|\*)/.test(line)) { return; }
			found++;
			assert.ok(lines.slice(Math.max(0, at - 3), at).some((before) => /await removeThisDevice\(\)/.test(before)), `${file}:${at + 1}`);
		});
	}
	assert.ok(found >= 3);
});

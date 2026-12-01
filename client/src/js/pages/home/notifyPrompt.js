/*
 *  notifyPrompt.js  --  chess frontend
 *	Home's push prompt: "Notify me when it's my turn" & "Not now" while push is off on this device, the Add to Home Screen
 *	line & "Not now" on iOS outside a home-screen app, nothing once push is on, denied, unsupported or dismissed
 *
 */
import { pushState, turnOnPush } from "../../notify/push.js";
import { t } from "../../i18n/index.js";

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const DISMISSED = "notify-prompt-dismissed";


/* ---------------------------------------------------------------- */
// Prompt
/* ---------------------------------------------------------------- */
/**
 * @description Not now was pressed on this browser before (a storage that throws counts as not)
 */
function dismissed() {
	try { return localStorage.getItem(DISMISSED) === "1"; } catch { return false; }
}

/**
 * @description An element of this tag & class with this text
 */
function make(tag, className, text) {
	const node = document.createElement(tag);
	node.className = className;
	node.textContent = text;
	return node;
}

/**
 * @description Fills the container with the prompt for this device's push state, or empties & hides it
 * @param  {[object]} container [Home's prompt element]
 */
export async function startNotifyPrompt(container) {
	const state = dismissed() ? "dismissed" : await pushState();
	const show = (...children) => { container.replaceChildren(...children); container.hidden = !children.length; };
	if (state !== "off" && state !== "ios-install") { return show(); }

	const notNow = make("button", "btn btnLine", t("Not now"));
	notNow.type = "button";
	notNow.addEventListener("click", () => {
		try { localStorage.setItem(DISMISSED, "1"); } catch {}
		show();
	});
	if (state === "ios-install") { return show(make("p", "spec note", t("Add this site to your Home Screen to get notifications: Share, then Add to Home Screen.")), notNow); }

	const turnOn = make("button", "btn btnLine", t("Notify me when it's my turn"));
	const note = make("p", "spec note", "");
	turnOn.type = "button";
	note.setAttribute?.("role", "status");
	turnOn.addEventListener("click", async () => {
		turnOn.disabled = true;
		note.textContent = "";
		const result = await turnOnPush(); // ASKS PERMISSION, SO ONLY FROM THIS CLICK
		if (result !== "off") { return show(); } // ON, DENIED OR UNSUPPORTED
		turnOn.disabled = false;
		if (Notification.permission === "granted") { note.textContent = t("Couldn't turn on notifications. Try again."); } // ELSE THE BROWSER'S PROMPT WAS CLOSED
	});
	show(turnOn, notNow, note);
}

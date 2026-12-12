/*
 *  index.js  --  chess frontend
 *	Login & Signup Page (/login & /signup, signed out: one page, login.html, its form picked from the path & flipped in place by the switch)
 *	Email & password through POST /api/auth/login, or a new account through POST /api/auth/signup, then on to the returnTo the server answers. Forgot password? posts an email to POST /api/auth/forgot & Auth0 emails the link
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME & SETTINGS
import "../../../css/login.css"; // THE ONE COLUMN, THE SWITCH & THE FIELDS (AFTER home.css, SO IT WINS)
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { t, tm, startLanguage } = require("../../i18n/index.js");
const { preloadImages } = require("../../gameplay/images/index.js");
const { startBoxNav, showPageWhenDrawn, startLoading, goToPage, stopLoading } = require("../utils/index.js");
const { TITLES, modeFromPath, pathFor, showMode } = require("./mode.js");
const { USERNAME_HINT, usernameProblem } = require("../utils/username.js");

const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("loginEmail");
const passwordInput = document.getElementById("loginPassword");
const loginBtn = document.getElementById("loginBtn");
const loginNote = document.getElementById("loginNote"); // WHY SIGNING IN DIDN'T WORK
const signupForm = document.getElementById("signupForm");
const signupBtn = document.getElementById("signupBtn");
const signupNote = document.getElementById("signupNote"); // WHY THE ACCOUNT WASN'T MADE

const forgotForm = document.getElementById("forgotForm");
const forgotEmail = document.getElementById("forgotEmail");
const forgotBtn = document.getElementById("forgotBtn");
const forgotNote = document.getElementById("forgotNote"); // THE SAME ANSWER WITH OR WITHOUT AN ACCOUNT, OR WHY IT DIDN'T GO THROUGH

const signupEmail = document.getElementById("signupEmail");
const screennameInput = document.getElementById("signupScreenname");
const usernameMsg = document.getElementById("usernameMsg"); // THE RULE, OR WHAT'S WRONG WITH THE NAME TYPED
const nameTagInitial = document.getElementById("nameTagInitial");
const nameTagName = document.getElementById("nameTagName");
const modeEls = {
	forms: { signin: loginForm, signup: signupForm, forgot: forgotForm },
	title: document.getElementById("authTitle"),
	lead: document.getElementById("authLead"),
	switcher: document.getElementById("authSwitch"),
	tabs: { signin: document.getElementById("tabSignin"), signup: document.getElementById("tabSignup") },
};

const auth = new InternalAuth;

startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
setMode(modeFromPath(window.location.pathname)); // /signup OPENS ON CREATE ACCOUNT, BEFORE THE PAGE SHOWS
startBoxNav();
preloadImages(); // THE LOADING FILL & goToPage() WAIT ON THESE (THEY'RE ALSO HOME'S & THE GAME'S, SO THE NEXT PAGE OPENS FROM THE BROWSER CACHE)
showPageWhenDrawn([checkSession()]);
loginForm.addEventListener("submit", handleLogin); // SIGN IN & ENTER IN A FIELD
signupForm.addEventListener("submit", handleSignup);
forgotForm.addEventListener("submit", handleForgot);
document.querySelectorAll(".showPassword").forEach(function (button) { button.addEventListener("click", handleShowPassword); });
modeEls.switcher.addEventListener("click", handleSwitch);
document.getElementById("forgotLink").addEventListener("click", openForgot);
document.getElementById("forgotBack").addEventListener("click", closeForgot);
screennameInput.addEventListener("input", checkScreenname);
if (screennameInput.value) { checkScreenname(); } // A RELOAD CAN PUT THE TYPED NAME BACK: ITS MESSAGE & PREVIEW FOLLOW
window.addEventListener("pageshow", function (e) { if (e.persisted) { window.location.reload(); } }); // BACK SHOWS THE PAGE AS IT WAS LEFT: THE BUTTON OFF & THE PASSWORD IN IT

/* ---------------------------------------------------------------- */
// Check Session
/* ---------------------------------------------------------------- */
/**
 * @description The server only sees the access token here (the refresh token is only sent to /api/auth), so an expired one gets here too.
 * getUser() re-ups it, then the reload lets the server send them on & check returnTo
 */
async function checkSession() {
	if (await auth.getUser()) { window.location.replace(window.location.href); }
}

/* ---------------------------------------------------------------- */
// Switch
/* ---------------------------------------------------------------- */
/**
 * @description Shows one form & names the page after it
 * @param  {[string]} mode ["signin" | "signup" | "forgot"]
 */
function setMode(mode) {
	showMode(mode, modeEls, t);
	document.title = t(`${TITLES[mode]} // Chess`);
}

/**
 * @description Sign in <-> Create account in place. The URL follows (replaced, so Back leaves the page) & keeps returnTo, the email typed comes along
 */
function handleSwitch(e) {
	const tab = e.target.closest("[data-mode]");
	if (!tab || tab.getAttribute("aria-selected") == "true") { return; }
	const mode = tab.dataset.mode;
	const [from, to] = mode == "signup" ? [emailInput, signupEmail] : [signupEmail, emailInput];
	if (from.value && !to.value) { to.value = from.value; }
	setMode(mode);
	window.history.replaceState(null, "", pathFor(mode, window.location.search));
	if (e.detail == 0) { modeEls.forms[mode].querySelector("input").focus(); } // KEYS (Enter / Space) GO STRAIGHT TO THE FORM; A TAP DOESN'T POP THE PHONE'S KEYBOARD OVER IT
}

/**
 * @description Forgot password? opens the reset form with the email already typed
 */
function openForgot(e) {
	e.preventDefault();
	forgotEmail.value = emailInput.value;
	forgotNote.innerText = "";
	setMode("forgot");
	forgotEmail.focus();
}

/**
 * @description Back to sign in, with the email typed in the reset form
 */
function closeForgot() {
	if (forgotEmail.value) { emailInput.value = forgotEmail.value; }
	setMode("signin");
	emailInput.focus();
}

/* ---------------------------------------------------------------- */
// Username
/* ---------------------------------------------------------------- */
/**
 * @description Says what's wrong with the username while it's typed (the server still checks it's free), & shows it as friends will see it
 */
function checkScreenname() {
	const name = screennameInput.value;
	const problem = usernameProblem(name);
	usernameMsg.innerText = t(problem || USERNAME_HINT);
	if (problem) { usernameMsg.dataset.state = "bad"; } else { delete usernameMsg.dataset.state; }
	nameTagName.innerText = name || t("your name");
	nameTagName.classList.toggle("empty", !name);
	nameTagInitial.innerText = name ? name[0].toUpperCase() : "?";
}

/* ---------------------------------------------------------------- */
// Show Password
/* ---------------------------------------------------------------- */
function handleShowPassword(e) {
	const button = e.currentTarget;
	const input = document.getElementById(button.getAttribute("aria-controls"));
	const show = input.type == "password";
	input.type = show ? "text" : "password";
	button.innerText = show ? t("Hide") : t("Show");
	button.setAttribute("aria-label", show ? t("Hide password") : t("Show password"));
}

/* ---------------------------------------------------------------- */
// Login
/* ---------------------------------------------------------------- */
/**
 * @description Signs in, then goes to the returnTo the server checked. A wrong password, a limit or a block says why (400, 401, 429), anything else is on our side
 */
async function handleLogin(e) {
	e.preventDefault();
	e.stopPropagation();
	startLoading(loginBtn); // "Loading" & THE FILL, ONE LOGIN PER PRESS
	loginNote.innerText = "";
	const returnTo = new URLSearchParams(window.location.search).get("returnTo");
	const response = await auth.passwordLogin(emailInput.value, passwordInput.value, returnTo);
	if (response?.status == 200) { return goToPage(response.returnTo, true); }
	stopLoading();
	loginNote.innerText = [400, 401, 429].includes(response?.status) ? tm(response.message) : t("Sign in isn't working right now. Try again in a moment.");
}

/* ---------------------------------------------------------------- */
// Forgot Password
/* ---------------------------------------------------------------- */
/**
 * @description Asks for a reset link. The server's answer (200) doesn't say whether the email has an account, a refused email or a limit says why (400, 429), anything else is on our side
 */
async function handleForgot(e) {
	e.preventDefault();
	e.stopPropagation();
	startLoading(forgotBtn); // "Loading" & THE FILL, ONE EMAIL PER PRESS
	forgotNote.innerText = "";
	const response = await auth.forgotPassword(forgotEmail.value);
	stopLoading();
	forgotNote.innerText = [200, 400, 429].includes(response?.status) ? tm(response.message) : t("Password reset isn't working right now. Try again in a moment.");
}

/* ---------------------------------------------------------------- */
// Create Account
/* ---------------------------------------------------------------- */
/**
 * @description Makes the account & signs in, then goes to the returnTo the server checked. A refused field or a limit says why (400, 429), so does an account made
 * but not signed in (202: pressing again would only say the email is taken), anything else is on our side
 */
async function handleSignup(e) {
	e.preventDefault();
	e.stopPropagation();
	startLoading(signupBtn); // "Loading" & THE FILL, ONE ACCOUNT PER PRESS
	signupNote.innerText = "";
	const returnTo = new URLSearchParams(window.location.search).get("returnTo");
	const response = await auth.signup({ ...Object.fromEntries(new FormData(signupForm)), returnTo });
	if (response?.status == 200) { return goToPage(response.returnTo, true); }
	stopLoading();
	signupNote.innerText = [202, 400, 429].includes(response?.status) ? tm(response.message) : t("Creating an account isn't working right now. Try again in a moment.");
}

/*
 *  siteBar.js  --  chess frontend
 *	Site Bar
 *	The one source of the site bar & the menu's foot. webpack.config.js requires it (Node) & every regular page template prints
 *	the result raw with <%= %>. Inputs are fixed literals from the config, so nothing here is escaped.
 *	The first line has no indent & every later line starts with one tab, so a template line "\t<%= siteBar %>" lines up with <body>.
 *
 */

const CURRENTS = ["home", "live", "leaderboard", "profile", "settings", "login"];

function siteBar({ signedIn, current }) {
	if (!CURRENTS.includes(current)) current = null;
	const at = (page) => (current === page ? ' aria-current="page"' : "");
	const lines = [
		'<a class="skipLink" href="#content">Skip to content</a>',
		'<header class="siteBar">',
		'\t<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>',
		`\t<a class="siteMark" href="/"${at("home")}>Chess</a>`,
		'\t<nav class="siteLinks" aria-label="Site">',
		`\t\t<a class="siteHome" href="/"${at("home")}>Home</a>`,
		'\t\t<a href="/puzzles">Puzzles</a>',
		'\t\t<a href="/analysis">Analysis</a>',
	];
	if (signedIn) lines.push(
		`\t\t<a href="/live"${at("live")}>Live</a>`,
		`\t\t<a href="/leaderboard"${at("leaderboard")}><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>`,
	);
	lines.push('\t</nav>', '\t<div class="siteAccount">');
	lines.push(signedIn
		? `\t\t<a id="menuProfile" href="/settings"${at("profile")}>Profile</a><a href="/settings"${at("settings")}>Settings</a>`
		: `\t\t<a href="/login"${at("login")}>Sign in</a>`);
	lines.push('\t</div>', '</header>');
	return lines.join("\n\t");
}

function siteMenuFoot({ signedIn }) {
	const keys = "Shortcuts: G then H Home, P Puzzles, A Analysis" + (signedIn ? ", L Live, R Leaderboard, S Settings" : "");
	const more = signedIn ? '<ul role="group" aria-label="More"><li><a class="menuButton" href="/experimental">Experimental</a></li></ul>' : ""; // CHESS CARDS NEEDS AN ACCOUNT (#491)
	return more + '<ul role="group" aria-label="Help" class="menuHelp"><li><a class="menuButton" href="https://en.wikipedia.org/wiki/Rules_of_chess">Rules of chess</a></li></ul>'
		+ `<p class="siteKeys">${keys}</p>`;
}

const SITE_BAR_STRINGS = [
	"Skip to content", "Menu", "Chess", "Site", "Home", "Puzzles", "Analysis", "Live", "Leaderboard", "Ranks", "Profile", "Settings", "Sign in",
	"More", "Experimental", "Help", "Rules of chess",
	"Shortcuts: G then H Home, P Puzzles, A Analysis",
	"Shortcuts: G then H Home, P Puzzles, A Analysis, L Live, R Leaderboard, S Settings",
];

module.exports = { siteBar, siteMenuFoot, SITE_BAR_STRINGS };

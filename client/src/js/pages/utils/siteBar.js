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
		'\t<a class="siteMark" href="/">Chess</a>', // NEVER MARKED: THE HOME LINK CARRIES THE CURRENT PAGE
		'\t<nav class="siteLinks" aria-label="Site">',
		`\t\t<a class="siteHome" href="/"${at("home")}>Home</a>`,
	];
	// tabWide: in the bar from 800px only, the sidebar's More group has them below (menuNarrow)
	lines.push(...(signedIn ? [
		'\t\t<a href="/#games">Games</a>',
		'\t\t<a href="/puzzles">Puzzles</a>',
		'\t\t<a class="tabWide" href="/analysis">Analysis</a>',
		'\t\t<a href="/#friends">Friends</a>',
		`\t\t<a class="tabWide" href="/leaderboard"${at("leaderboard")}><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>`,
		`\t\t<a href="/live"${at("live")}>Watch</a>`,
	] : [
		'\t\t<a href="/puzzles">Puzzles</a>',
		'\t\t<a href="/analysis">Analysis</a>',
	]));
	lines.push('\t</nav>', '\t<div class="siteAccount">');
	lines.push(signedIn
		? `\t\t<a id="menuProfile" href="/settings"${at("profile")}>Profile</a><a href="/settings"${at("settings")}>Settings</a>`
		: `\t\t<a href="/login"${at("login")}>Sign in</a>`);
	lines.push('\t</div>', '</header>');
	return lines.join("\n\t");
}

function siteMenuFoot({ signedIn }) {
	const keys = "Shortcuts: G then H Home, P Puzzles, A Analysis" + (signedIn ? ", W Watch, R Leaderboard, S Settings" : "");
	const more = signedIn ? '<ul role="group" aria-label="More">' // CHESS CARDS NEEDS AN ACCOUNT (#491)
		+ '<li class="menuNarrow"><a class="menuButton" href="/analysis">Analysis</a></li>' // BELOW 800PX ONLY (nav.css)
		+ '<li class="menuNarrow"><a class="menuButton" href="/leaderboard">Leaderboard</a></li>'
		+ '<li><a class="menuButton" href="/experimental">Experimental</a></li></ul>' : "";
	return more + '<ul role="group" aria-label="Help" class="menuHelp"><li><a class="menuButton" href="https://en.wikipedia.org/wiki/Rules_of_chess">Rules of chess</a></li></ul>'
		+ `<p class="siteKeys">${keys}</p>`;
}

// The board pages' tab bar: no site bar there, so below 800px the open menu ends with the phone tab bar (nav.css). gameplay/index.js
// shows it below 800px, picks the member or guest links (hidden) & sends each through handleLeave
function boardTabs(current) {
	const at = (page) => (current === page ? ' aria-current="page"' : "");
	return [
		'<nav id="boardTabs" class="siteLinks" aria-label="Site" hidden>',
		'\t<a href="/">Home</a>',
		'\t<a href="/#games" data-member hidden>Games</a>',
		`\t<a href="/puzzles"${at("puzzles")}>Puzzles</a>`,
		`\t<a href="/analysis" data-guest${at("analysis")}>Analysis</a>`,
		'\t<a href="/#friends" data-member hidden>Friends</a>',
		'\t<a href="/live" data-member hidden>Watch</a>',
		'</nav>',
	].join("\n\t\t");
}

const SITE_BAR_STRINGS = [
	"Skip to content", "Menu", "Chess", "Site", "Home", "Games", "Puzzles", "Analysis", "Friends", "Leaderboard", "Ranks", "Watch", "Profile", "Settings", "Sign in",
	"More", "Experimental", "Help", "Rules of chess",
	"Shortcuts: G then H Home, P Puzzles, A Analysis",
	"Shortcuts: G then H Home, P Puzzles, A Analysis, W Watch, R Leaderboard, S Settings",
];

module.exports = { siteBar, siteMenuFoot, boardTabs, SITE_BAR_STRINGS };

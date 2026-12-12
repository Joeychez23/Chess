/*
 *  siteBar.js  --  chess frontend
 *	Site Bar
 *	The one source of the site bar, the board pages' bar & the menu's foot. webpack.config.js requires it (Node) & every page
 *	template prints the result raw with <%= %>. Inputs are fixed literals from the config, so nothing here is escaped.
 *	The first line has no indent & every later line starts with one tab, so a template line "\t<%= siteBar %>" (or
 *	"\t<%= boardBar(current) %>" in play.html) lines up with <body>.
 *
 */

// The installed app's Back: hidden until backButton.js finds the site running standalone. A drawn arrow, no glyph to read out
const BACK = '\t<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>';

const CURRENTS = ["home", "friends", "live", "leaderboard", "profile", "settings", "login"];

// The bar's links after Home, for both bars. member: signed in only. tabWide: in the bar from 800px only, the sidebar's More group has them
// below (menuNarrow); a guest's shorter bar has room for all of them. A link's current page is its href's name ("/live" -> "live")
const LINKS = [
	{ href: "/puzzles", label: "Puzzles" },
	{ href: "/analysis", label: "Analysis", tabWide: true },
	{ href: "/friends", label: "Friends", member: true },
	{ href: "/leaderboard", label: '<span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span>', tabWide: true, member: true },
	{ href: "/live", label: "Watch", member: true },
];

// One link line, attrs after its href
const linkLine = ({ href, label, tabWide }, attrs) => `\t\t<a${tabWide ? ' class="tabWide"' : ""} href="${href}"${attrs}>${label}</a>`;

function siteBar({ signedIn, current }) {
	if (!CURRENTS.includes(current)) current = null;
	const at = (page) => (current === page ? ' aria-current="page"' : "");
	const lines = [
		'<a class="skipLink" href="#content">Skip to content</a>',
		'<header class="siteBar">',
		'\t<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>',
		BACK,
		'\t<a class="siteMark" href="/">Chess</a>', // NEVER MARKED: THE HOME LINK CARRIES THE CURRENT PAGE
		'\t<nav class="siteLinks" aria-label="Site">',
		`\t\t<a class="siteHome" href="/"${at("home")}>Home</a>`,
	];
	lines.push(...(signedIn ? LINKS.map((link) => linkLine(link, at(link.href.slice(1))))
		: LINKS.filter((link) => !link.member).map((link) => linkLine({ ...link, tabWide: false }, at(link.href.slice(1))))));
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

// The board pages' bar (play.html): Home's bar with the class boardBar, never siteBar, since CSS & JS tell a site page by .siteBar.
// Printed for member & guest alike: the game un-hides data-member items for a signed-in player & hides the data-guest ones.
// In 3D only #optBtn shows (nav.css). current: "puzzles" marks Puzzles, "analysis" both Analysis links, anything else none
function boardBar(current) {
	const at = (page) => (current === page ? ' aria-current="page"' : "");
	return [
		'<header class="boardBar">',
		'\t<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>',
		BACK,
		'\t<a class="siteMark" href="/">Chess</a>',
		'\t<nav id="boardTabs" class="siteLinks" aria-label="Site">',
		'\t\t<a class="siteHome" href="/">Home</a>',
		// A member-only link is hidden until the game shows it; a tabWide link both can have prints twice, the guest's without tabWide
		...LINKS.flatMap((link) => {
			const mark = at(link.href.slice(1));
			if (link.member) { return [linkLine(link, " data-member hidden")]; }
			return link.tabWide ? [linkLine(link, ` data-member hidden${mark}`), linkLine({ ...link, tabWide: false }, ` data-guest${mark}`)] : [linkLine(link, mark)];
		}),
		'\t</nav>',
		'\t<div class="siteAccount">',
		'\t\t<a id="barProfile" href="/settings" data-member hidden>Profile</a><a href="/settings" data-member hidden>Settings</a>',
		'\t\t<a href="/login" data-guest>Sign in</a>',
		'\t</div>',
		'</header>',
	].join("\n\t");
}

const SITE_BAR_STRINGS = [
	"Skip to content", "Menu", "Back", "Chess", "Site", "Home", "Puzzles", "Analysis", "Friends", "Leaderboard", "Ranks", "Watch", "Profile", "Settings", "Sign in",
	"More", "Experimental", "Help", "Rules of chess",
	"Shortcuts: G then H Home, P Puzzles, A Analysis",
	"Shortcuts: G then H Home, P Puzzles, A Analysis, W Watch, R Leaderboard, S Settings",
];

module.exports = { siteBar, siteMenuFoot, boardBar, SITE_BAR_STRINGS };

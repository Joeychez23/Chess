/*
 *  index.js  --  chess frontend
 *	Privacy, Terms & Licenses Pages (/privacy, /terms & /licenses, anyone)
 *	Text only: the menu, then the page shows once it's drawn
 *
 */

import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { startNav, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav } = require("../utils/siteNav.js");
const { startLanguage } = require("../../i18n");

renderSiteNav({ signedIn: false }); // ONCE, BEFORE startLanguage & THE MENU WIRING
startLanguage(); // BEFORE THE MENU: IT SWAPS THE STATIC TEXT & SHOWS THIS LANGUAGE'S data-lang BLOCK
startNav();
showPageWhenDrawn([]);

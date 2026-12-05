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
const { startNav, startLogoutButtons, showPageWhenDrawn } = require("../utils/index.js");
const { InternalAuth } = require("../../auth/index.js");
const { startLanguage } = require("../../i18n");

startLanguage(); // BEFORE THE MENU: IT SWAPS THE STATIC TEXT & SHOWS THIS LANGUAGE'S data-lang BLOCK
startNav();
if (document.querySelector(".logoutBtn")) { startLogoutButtons(new InternalAuth); } // THE SIGNED-IN BUILD ONLY: SIGNED OUT MAKES NO AUTH CALL. SIGN OUT IS A POST (#332)
showPageWhenDrawn([]);

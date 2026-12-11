/*
 *  shared.js  --  chess frontend
 *	Menu: the elements menu/index.js, offers.js & endGame.js all use. It loads nothing, so each of the three reads them here,
 *	not from another one of the three while that one is still loading
 *
 */

export const optBtn = document.getElementById("optBtn"); // MENU BUTTON (3 LINES, TOP RIGHT), OPENS THE MENU
export const optResumeBtn = document.getElementById("optResume"); // MENU: RESUME
export const optRestartBtn = document.getElementById("optRestart"); // MENU: FORFEIT, THEN RESTART (AI GAMES) OR REMATCH (FRIEND GAMES)
export const optHomepageBtn = document.getElementById("optHome"); // MENU: HOMEPAGE
export const optExitBtn = document.getElementById("optExit"); // MENU: LOGOUT (SIGNED IN) / LOGIN/SIGNUP (GUESTS)
export const optHintBtn = document.getElementById("optHint"); // MENU: HINT, AI GAMES WHILE THEY'RE GOING (gameplay/analysis)
export const optEvalBarBtn = document.getElementById("optEvalBar"); // MENU: THE EVAL BAR ON / OFF (gameplay/analysis)
export const optTypeMoveBtn = document.getElementById("optTypeMove"); // MENU: TYPE A MOVE (gameplay/movebox)
export const optTakebackBtn = document.getElementById("optTakeback"); // MENU: TAKEBACK, WHILE THE GAME IS GOING
export const optDrawBtn = document.getElementById("optDraw"); // MENU: OFFER DRAW, WHILE THE GAME IS GOING
export const resultDisplay = document.getElementById("resultDisplay"); // MENU TITLE (WHO IS PLAYING, "Chess" OR THE RESULT)
export const resultReason = document.getElementById("resultReason"); // THE LINE UNDER THE RESULT, HOW THE GAME ENDED
export const resultAnnouncement = document.getElementById("resultAnnouncement"); // SCREEN READERS ARE TOLD THE RESULT HERE
export const optReviewBtn = document.getElementById("optReview"); // MENU: REVIEW, BESIDE REPLAY (#91)
export const optReplayBtn = document.getElementById("optReplay"); // MENU: REPLAY, ONCE A SIGNED IN PLAYER'S GAME IS OVER

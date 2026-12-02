/*
 *  config.js  --  chess server
 *	Config
 *	Reads server/.env (see server/.env.example) into one settings object. A missing or bad required setting stops the server
 *	with a message instead of starting half set up
 *
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const { readPublicKey, keyRing } = require("./utils/sessionKeys.js");

// A SETTING THE SERVER CAN'T START WITHOUT, MISSING = EXIT WITH A MESSAGE
function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable ${name}. See server/.env.example.`);
    process.exit(1);
  }
  return value;
}

// A SIGNING SECRET MUST BE LONG ENOUGH THAT IT CAN'T BE GUESSED (THE COMMAND IN .env.example MAKES 96 CHARACTERS)
function longSecret(name) {
  const value = required(name);
  if (value.length < 32) {
    console.error(`${name} is too short (at least 32 characters). See server/.env.example.`);
    process.exit(1);
  }
  return value;
}

// A SESSION KEY MUST BE A P-256 PUBLIC KEY IN PEM (data-service/README.md -> Making the session keys). THE PRIVATE KEY NEVER GOES ON THIS SERVER
function publicKey(name, value) {
  if (!value) { return null; }
  const key = readPublicKey(value);
  if (!key) {
    console.error(`${name} isn't a P-256 public key in PEM. See data-service/README.md -> Making the session keys.`);
    process.exit(1);
  }
  return key;
}

// API_PORT wins so a PORT meant for the React dev server isn't picked up here.
const port = Number(process.env.API_PORT || process.env.PORT) || 8080;

const config = {
  port: port,
  isProduction: process.env.NODE_ENV === "production",

  // CHAT (#80): "true" TURNS IN-GAME CHAT ON, ANYTHING ELSE IS OFF. ADMIN_PLAYER_IDS (PLAYER IDS WITHOUT "auth0|", COMMA SEPARATED) CAN OPEN /reports
  chatEnabled: process.env.CHAT_ENABLED === "true",

  // THE ANALYSIS BOARD'S THREADED ENGINE (#146): "true" SENDS COEP require-corp ON /analysis & /engine/*, ANYTHING ELSE IS OFF.
  // ONLY ONCE THE ASSETS CDN SENDS Cross-Origin-Resource-Policy (terraform/modules/cloudfront), OR ITS IMAGES ARE BLOCKED THERE & THE ANALYSIS BOARD DOESN'T LOAD AT ALL
  analysisIsolated: process.env.ANALYSIS_ISOLATED === "true",
  lichessToken: process.env.LICHESS_TOKEN || "", // A LICHESS PERSONAL TOKEN WITH NO SCOPES: THE OPENING EXPLORER (utils/explorer.js) IS OFF WITHOUT IT
  adminPlayerIds: (process.env.ADMIN_PLAYER_IDS || "").split(",").map((id) => id.trim()).filter(Boolean),

  // NOTIFICATIONS (#84). EMAIL (SES) IS OFF UNTIL EMAIL_FROM & NOTIFY_SECRET ARE SET, PUSH UNTIL THE THREE VAPID VALUES ARE (npx web-push generate-vapid-keys).
  // NOTIFY_SECRET SIGNS THE EMAILS' UNSUBSCRIBE LINKS, CHANGING IT BREAKS THE LINKS ALREADY SENT
  emailFrom: process.env.EMAIL_FROM || "",
  sesRegion: process.env.SES_REGION || "us-east-1",
  notifySecret: process.env.NOTIFY_SECRET ? longSecret("NOTIFY_SECRET") : "",
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || "",
  vapidSubject: process.env.VAPID_SUBJECT || "", // "mailto:<an address>" OR THE SITE'S https:// URL, THE PUSH SERVICES' CONTACT

  // AUTH0 (LOGIN + MANAGEMENT API USER LOOKUP)
  auth0Domain: required("AUTH0_ISSUER_BASE_URL_ORIGIN"),
  auth0Connection: process.env.AUTH0_CONNECTION || "auth0-default-connection",
  auth0ClientId: required("AUTH0_CLIENT_ID"),
  auth0ClientSecret: required("AUTH0_CLIENT_SECRET"),
  clientUrl: process.env.CLIENT_URL || `http://localhost:${port}/`, // WHERE THE GAME IS SERVED, THE ONLY ORIGIN API WRITES & SOCKETS ACCEPT

  // SESSION KEYS (#252): THE DATA SERVICE SIGNS EVERY SESSION & GUEST TOKEN, THE SERVER ONLY CHECKS THEM, SO IT CAN'T MAKE ONE.
  // SESSION_PUBLIC_KEY_NEXT IS ALSO ACCEPTED WHILE THE KEY IS BEING CHANGED (data-service/README.md -> Changing the session key)
  sessionPublicKeys: keyRing([
    publicKey("SESSION_PUBLIC_KEY", required("SESSION_PUBLIC_KEY")),
    publicKey("SESSION_PUBLIC_KEY_NEXT", process.env.SESSION_PUBLIC_KEY_NEXT)
  ]),

  // WHERE THE CLIENT LOADS ITS SPRITES, SOUNDS & FAVICONS (THE SAME CHESS_ASSETS_URL AS client/.env), ALLOWED BY THE CSP (middleware/securityHeaders.js)
  assetsUrl: process.env.CHESS_ASSETS_URL || "https://assets.chess.aws-prac-route53.com",

  // STOCKFISH ENGINE API (chess-engine-api), THE SERVER ASKS IT FOR THE AI'S MOVES
  engineUrl: process.env.ENGINE_URL || "https://engine.aws-prac-route53.com/v1",

  // DATA SERVICE (data-service/), EVERY READ & WRITE OF THE GAMES & PLAYERS GOES THROUGH IT (dataClient.js)
  dataServiceUrl: process.env.DATA_SERVICE_URL || "http://127.0.0.1:8090", // ON AWS: THE DATA SERVICE'S PRIVATE IP
  dataServiceSecret: longSecret("DATA_SERVICE_SECRET"), // SIGNS EVERY CALL, THE SAME VALUE AS data-service/.env
};

config.emailEnabled = !!(config.emailFrom && config.notifySecret);
config.pushEnabled = !!(config.vapidPublicKey && config.vapidPrivateKey && config.vapidSubject);

module.exports = config;

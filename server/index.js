/*
 *  index.js  --  chess server
 *	Chess Server
 *	Starts the express app (app.js) & Socket.IO on one port: serves the client bundles (client/dist), the pages (routes/pageRoutes.js)
 *	& the api (routes/api). Every read & write of a game or player goes to the data service (dataClient.js)
 *
 */

const path = require("path");
const http = require("http");
const config = require("./config");
const { createApp, staticBuild } = require("./app.js");
const { initSocket } = require("./controllers/socketController.js");
const { startDeadlineWarnings } = require("./utils/notify/deadlines.js");

const app = createApp(staticBuild(path.join(`${__dirname}/../client/dist/`))); // THE WHOLE MIDDLEWARE STACK (app.js)

const server = http.createServer(app); // SOCKET.IO SHARES THE PORT WITH EXPRESS
const io = initSocket(server);

    server.listen(config.port, () => {
        console.log(`Listening on http://localhost:${config.port}`);
        if (config.emailEnabled || config.pushEnabled) { startDeadlineWarnings(); } // EVERY 10 MINUTES: WARN THE PLAYERS WHOSE MOVE DEADLINE IS NEAR (utils/notify/deadlines.js). WITH BOTH OFF A CLAIM WOULD USE UP WARNINGS IT CAN'T SEND
    });

process.on("SIGTERM", () => io.close(() => process.exit(0))); // A RESTART ENDS THE SOCKETS (CLIENTS RECONNECT), TAKES NO NEW REQUESTS & LETS THE RUNNING ONES FINISH (#358)

module.exports = app;

/*
 *  webpack.config.js  --  chess frontend
 *	Webpack
 *	Builds one bundle & one .html page per page into client/dist, which the chess server serves
 *
 */

const HtmlWebpackPlugin = require('html-webpack-plugin');
const WebpackPwaManifest = require('webpack-pwa-manifest');
const path = require('path');
const { DefinePlugin } = require('webpack');
const Dotenv = require('dotenv-webpack');
const fs = require('fs');
const { siteBar, siteMenuFoot, boardBar } = require('./src/js/pages/utils/siteBar.js');

// A REGULAR PAGE: THE TEMPLATE PRINTS THE SITE BAR & THE MENU'S FOOT FOR THESE VALUES (AN OBJECT IS MERGED WITH htmlWebpackPlugin & THE OTHER DEFAULTS)
const sitePage = (template, filename, chunk, signedIn, current = null) => new HtmlWebpackPlugin({
	template, filename, chunks: [chunk], templateParameters: { siteBar, siteMenuFoot, signedIn, current },
});

// A BOARD PAGE (play.html): ITS OWN BAR (boardBar: HOME'S LOOK, NEVER THE CLASS siteBar; HIDDEN IN 3D), current MARKS ITS LINK
const boardPage = (filename, chunk, current = null) => new HtmlWebpackPlugin({
	template: './src/js/pages/play/play.html', filename, chunks: [chunk], templateParameters: { boardBar, current },
});

// CHESS_ASSESTS_URL WAS RENAMED: AN OLD client/.env WOULD BUILD EVERY ASSET URL AS "undefined/images/..."
const envFile = fs.existsSync('./.env') ? fs.readFileSync('./.env', 'utf8') : '';
if (/^CHESS_ASSESTS_URL=/m.test(envFile) && !/^CHESS_ASSETS_URL=/m.test(envFile)) {
	throw new Error('client/.env: rename CHESS_ASSESTS_URL to CHESS_ASSETS_URL');
}


module.exports = (env, argv) => {
	const mode = argv.mode || 'production'; // npm run dev PASSES --mode development, EVERY OTHER BUILD IS MINIFIED & TREE-SHAKEN
	const dev = mode === 'development';
	return {
		mode,
		devtool: dev ? 'source-map' : false, // NEVER AN eval DEVTOOL: THE CSP HAS NO 'unsafe-eval' IN ANY ENVIRONMENT (server/middleware/securityHeaders.js), PRODUCTION SHIPS NO READABLE SOURCE
		entry: { // ONE BUNDLE PER PAGE, THE SERVER PICKS THE PAGE (server/routes/pageRoutes.js)
			home: './src/js/pages/home/index.js',    // /              SIGNED IN
			guest: './src/js/pages/guest/index.js',  // /              GUEST
			play: './src/js/pages/play/index.js',    // /play          GUEST GAME, /play/:gameId SIGNED IN GAME
			join: './src/js/pages/join/index.js',    // /play/:gameId  A CHALLENGE LINK, SIGNED IN
			settings: './src/js/pages/settings/index.js', // /settings  SIGNED IN
			profile: './src/js/pages/profile/index.js', // /u/:username SIGNED IN
			leaderboard: './src/js/pages/leaderboard/index.js', // /leaderboard SIGNED IN
			friends: './src/js/pages/friends/index.js', // /friends SIGNED IN
			live: './src/js/pages/live/index.js',    // /live          SIGNED IN
			experimental: './src/js/pages/experimental/index.js', // /experimental SIGNED IN (CHESS CARDS)
			reports: './src/js/pages/reports/index.js', // /reports    ADMINS (THE SERVER SENDS ANYONE ELSE HOME)
			login: './src/js/pages/login/index.js',  // /login, /signup SIGNED OUT
			analysis: './src/js/pages/analysis/index.js', // /analysis ANYONE, /analysis/:gameId SIGNED IN
			puzzles: './src/js/pages/puzzles/index.js', // /puzzles ANYONE
			legal: './src/js/pages/legal/index.js',  // /privacy, /terms, /licenses ANYONE
			unsubscribe: './src/js/pages/unsubscribe/index.js', // /unsubscribe AN EMAIL'S LINK, ANYONE
			sw: './src/sw.js'                        // /sw.js         THE SERVICE WORKER (PUSH ONLY, #122), IN NO PAGE
		},
		output: {
			filename: (pathData) => pathData.chunk.name == 'sw' ? 'sw.js' // ALWAYS /sw.js: A WORKER'S SCOPE IS ITS FOLDER & THE BROWSER RE-FETCHES THAT ONE URL FOR UPDATES
				: dev ? '[name].bundle.js' : '[name].[contenthash].bundle.js', // THE HASH CHANGES WITH THE CONTENT, SO BUNDLES CAN BE CACHED LONG-TERM
			clean: !dev && { keep: (asset) => !/\.js$|\.LICENSE\.txt$|^engine\//.test(asset) }, // OLD HASHED BUNDLES & OLD ENGINE FILES DON'T PILE UP IN client/dist (LOCAL images/ & audio/ STAY)
			path: path.resolve(__dirname, 'dist'),
			publicPath: '/', // BUNDLES LOAD FROM THE ROOT, SO /play/:gameId DOESN'T ASK FOR /play/play.bundle.js
		},
		plugins: [
			sitePage('./src/js/pages/home/home.html', 'home.html', 'home', true, 'home'),
			sitePage('./src/js/pages/guest/guest.html', 'guest.html', 'guest', false, 'home'),
			boardPage('play.html', 'play'),
			sitePage('./src/js/pages/join/join.html', 'join.html', 'join', true),
			sitePage('./src/js/pages/settings/settings.html', 'settings.html', 'settings', true, 'settings'),
			sitePage('./src/js/pages/profile/profile.html', 'profile.html', 'profile', true),
			sitePage('./src/js/pages/leaderboard/leaderboard.html', 'leaderboard.html', 'leaderboard', true, 'leaderboard'),
			sitePage('./src/js/pages/friends/friends.html', 'friends.html', 'friends', true, 'friends'),
			sitePage('./src/js/pages/live/live.html', 'live.html', 'live', true, 'live'),
			sitePage('./src/js/pages/experimental/experimental.html', 'experimental.html', 'experimental', true),
			sitePage('./src/js/pages/reports/reports.html', 'reports.html', 'reports', true),
			sitePage('./src/js/pages/login/login.html', 'login.html', 'login', false, 'login'),
			sitePage('./src/js/pages/login/signup.html', 'signup.html', 'login', false),
			...['privacy', 'terms', 'licenses'].flatMap((name) => [ // A SIGNED IN COPY OF EACH, THE SERVER SENDS THE ONE THAT MATCHES THE SESSION (pageController.js)
				sitePage(`./src/js/pages/legal/${name}.html`, `${name}.html`, 'legal', false),
				sitePage(`./src/js/pages/legal/${name}.html`, `${name}-signed-in.html`, 'legal', true),
			]),
			boardPage('analysis.html', 'analysis', 'analysis'),
			boardPage('puzzles.html', 'puzzles', 'puzzles'),
			sitePage('./src/js/pages/unsubscribe/unsubscribe.html', 'unsubscribe.html', 'unsubscribe', false), // SIGNED OUT ONLY: THE PAGE MAKES NO SIGNED IN CALLS

			new WebpackPwaManifest({ // manifest.json FOR "ADD TO HOME SCREEN" (THE ICONS ARE LINKED IN EACH .html)
				filename: 'manifest.json',
				inject: false,
				fingerprints: false,
				publicPath: '/',
				start_url: '/',
				name: 'Chess',
				short_name: 'Chess',
				orientation: 'any', // THE PLUGIN'S DEFAULT IS portrait, WHICH WOULD LOCK THE HOME SCREEN APP UPRIGHT
				display: 'standalone', // iOS ONLY ALLOWS PUSH FOR A SITE ADDED TO THE HOME SCREEN AS AN APP (#123)
				background_color: '#0c2a1f',
				theme_color: '#0c2a1f'
			}),

			new Dotenv({ // client/.env -> process.env.* IN THE BUNDLES & PAGES (CHESS_ASSETS_URL, ...)
				path: `./.env`
			}),

			{ // STOCKFISH SHIPS BYTE FOR BYTE (#147): MARKED minimized SO TERSER (WHICH MINIFIES EVERY EMITTED .js) LEAVES engine/ ALONE
				apply: (compiler) => compiler.hooks.thisCompilation.tap('EngineAsIs', (compilation) => {
					const stage = compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE - 1; // JUST BEFORE TERSER
					compilation.hooks.processAssets.tap({ name: 'EngineAsIs', stage }, (assets) => {
						for (const name of Object.keys(assets)) { if (name.startsWith('engine/')) { compilation.updateAsset(name, (source) => source, { minimized: true }); } }
					});
				}),
			},
		],
		module: {
			rules: [
				{ // STOCKFISH (#146): EMITTED UNCHANGED TO /engine/ & LOADED BY URL WITH new Worker(), NEVER BUNDLED AS CODE. BEFORE THE BABEL RULE
					test: /[\\/]node_modules[\\/]stockfish[\\/](bin[\\/]stockfish-19(-single)?\.(js|wasm)|Copying\.txt)$/, // THE SINGLE-THREADED & THE THREADED FULL BUILDS
					type: 'asset/resource',
					generator: { filename: 'engine/[name][ext]' },
				},
				{
					test: /\.css$/i,
					use: ['style-loader', 'css-loader'],
				},
				{
					test: /\.m?js$/,
					exclude: /node_modules/,
					use: {
						loader: 'babel-loader',
						options: {
							presets: ['@babel/preset-env'],
						},
					},
				},
			],
		},
		optimization: {
			splitChunks: {
				cacheGroups: { default: false, defaultVendors: false }, // NO VENDOR SPLIT: THREE.JS STAYS IN THE LAZY "three" CHUNK WITH gameplay/three/, SO TURNING 3D ON IS ONE DOWNLOAD
			},
		},
		resolve: {
			fallback: { crypto: false },
			alias: { 'chess.js$': path.resolve(__dirname, '../node_modules/chess.js') }, // ONE chess.js: THE REPLAY BUNDLES server/utils/validate.js, WHICH WOULD PULL IN server/node_modules' COPY

		},
		devServer: {
			devMiddleware: {
				writeToDisk: (filePath) => filePath.endsWith('.html'), // THE SERVER SENDS THE PAGES FROM client/dist, THE BUNDLES STAY IN MEMORY
			},
			proxy: [
				{ context: ['/api'], target: 'http://localhost:3001' }, // npm run dev: AUTH ROUTES LIVE ON THE EXPRESS SERVER (API_PORT)
				{ context: ['/images', '/audio'], target: 'http://localhost:3001' }, // CHESS_ASSETS_URL=".": LOCAL ASSETS FROM client/dist, WHICH THE EXPRESS SERVER SERVES
				{ context: ['/socket.io'], target: 'http://localhost:3001', ws: true }, // FRIEND GAME SOCKET (server/socket.js)
				{ context: (pathname) => pathname == '/' || pathname == '/play' || pathname.startsWith('/play/') || pathname.startsWith('/replay/') || pathname.startsWith('/watch/') || pathname.startsWith('/u/') || pathname == '/leaderboard' || pathname == '/friends' || pathname == '/live' || pathname == '/experimental' || pathname == '/reports' || pathname == '/settings' || pathname == '/login' || pathname == '/signup' || pathname == '/analysis' || pathname.startsWith('/analysis/') || pathname == '/puzzles' || pathname == '/privacy' || pathname == '/terms' || pathname == '/licenses' || pathname == '/unsubscribe', target: 'http://localhost:3001' }, // PAGES: THE SERVER PICKS WHICH ONE TO SEND
			],
		}
	};
};
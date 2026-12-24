/*
 *  webpack.config.js  --  chess frontend
 *	Webpack
 *	Builds one bundle & one .html page per page into client/dist, which the chess server serves
 *
 */

const HtmlWebpackPlugin = require('html-webpack-plugin');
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

// EVERY PAGE ONCE, IN BUILD ORDER: ITS BUNDLE (chunk: ./src/js/pages/<chunk>/index.js), ITS .html (A REGULAR PAGE'S TEMPLATE IS <chunk>/<chunk>.html,
// board: play.html; legal: ONE TEMPLATE PER NAME, EACH BUILT SIGNED OUT & SIGNED IN) & THE PATHS npm run dev SENDS TO THE SERVER, WHICH PICKS THE PAGE
// (server/routes/pageRoutes.js; A PATH ENDING IN * IS EVERYTHING STARTING WITH WHAT'S BEFORE IT)
const PAGES = [
	{ chunk: 'home', signedIn: true, current: 'home', paths: ['/'] }, // /              SIGNED IN
	{ chunk: 'guest', signedIn: false, current: 'home' }, // /              GUEST
	{ chunk: 'play', board: true, paths: ['/play', '/play/*', '/replay/*', '/watch/*'] }, // /play GUEST GAME, /play/:gameId SIGNED IN GAME
	{ chunk: 'join', signedIn: true }, // /play/:gameId  A CHALLENGE LINK, SIGNED IN
	{ chunk: 'settings', signedIn: true, current: 'settings', paths: ['/settings'] }, // /settings  SIGNED IN
	{ chunk: 'profile', signedIn: true, paths: ['/u/*'] }, // /u/:username SIGNED IN
	{ chunk: 'leaderboard', signedIn: true, current: 'leaderboard', paths: ['/leaderboard'] }, // /leaderboard SIGNED IN
	{ chunk: 'friends', signedIn: true, current: 'friends', paths: ['/friends'] }, // /friends SIGNED IN
	{ chunk: 'live', signedIn: true, current: 'live', paths: ['/live'] }, // /live          SIGNED IN
	{ chunk: 'experimental', signedIn: true, paths: ['/experimental'] }, // /experimental SIGNED IN (CHESS CARDS)
	{ chunk: 'reports', signedIn: true, paths: ['/reports'] }, // /reports    ADMINS (THE SERVER SENDS ANYONE ELSE HOME)
	{ chunk: 'login', signedIn: false, current: 'login', paths: ['/login', '/signup'] }, // /login, /signup SIGNED OUT
	{ chunk: 'analysis', board: true, current: 'analysis', paths: ['/analysis', '/analysis/*'] }, // /analysis ANYONE, /analysis/:gameId SIGNED IN
	{ chunk: 'puzzles', board: true, current: 'puzzles', paths: ['/puzzles'] }, // /puzzles ANYONE
	{ chunk: 'legal', legal: ['privacy', 'terms', 'licenses'], paths: ['/privacy', '/terms', '/licenses'] }, // ANYONE; THE SERVER SENDS THE COPY THAT MATCHES THE SESSION (pageController.js)
	{ chunk: 'unsubscribe', signedIn: false, paths: ['/unsubscribe'] }, // /unsubscribe AN EMAIL'S LINK, ANYONE; SIGNED OUT ONLY: THE PAGE MAKES NO SIGNED IN CALLS
];

// A PAGE'S .html PAGES
const pageHtml = ({ chunk, signedIn, current, board, legal }) => board ? [boardPage(`${chunk}.html`, chunk, current)]
	: legal ? legal.flatMap((name) => [
		sitePage(`./src/js/pages/legal/${name}.html`, `${name}.html`, chunk, false),
		sitePage(`./src/js/pages/legal/${name}.html`, `${name}-signed-in.html`, chunk, true),
	])
	: [sitePage(`./src/js/pages/${chunk}/${chunk}.html`, `${chunk}.html`, chunk, signedIn, current)];

// npm run dev: WHETHER A PATH IS ONE OF THE PAGES' PATHS
const PAGE_PATHS = PAGES.flatMap((page) => page.paths || []);
const isPagePath = (pathname) => PAGE_PATHS.some((page) => page.endsWith('*') ? pathname.startsWith(page.slice(0, -1)) : pathname == page);

// CHESS_ASSESTS_URL WAS RENAMED: AN OLD client/.env WOULD BUILD EVERY ASSET URL AS "undefined/images/..."
const envFile = fs.existsSync('./.env') ? fs.readFileSync('./.env', 'utf8') : '';
if (/^CHESS_ASSESTS_URL=/m.test(envFile) && !/^CHESS_ASSETS_URL=/m.test(envFile)) {
	throw new Error('client/.env: rename CHESS_ASSESTS_URL to CHESS_ASSETS_URL');
}
const ASSETS_URL = envFile.match(/^CHESS_ASSETS_URL=["']?([^"'\s#]*)/m)?.[1] ?? process.env.CHESS_ASSETS_URL ?? '.'; // THE SAME VALUE Dotenv PUTS IN THE PAGES

// manifest.json FOR "ADD TO HOME SCREEN" & CHROME'S INSTALL, WHICH WANTS A 192 & A 512 ICON (#542). WRITTEN BY HAND: THE ICONS LIVE ON THE ASSETS DOMAIN
const MANIFEST = {
	name: 'Chess',
	short_name: 'Chess',
	start_url: '/',
	display: 'standalone', // iOS ONLY ALLOWS PUSH FOR A SITE ADDED TO THE HOME SCREEN AS AN APP (#123)
	orientation: 'any', // NEVER LOCKED UPRIGHT
	background_color: '#0c2a1f',
	theme_color: '#0c2a1f',
	icons: [192, 512].map((size) => ({ src: `${ASSETS_URL}/images/icon/bishop-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' })),
};


module.exports = (env, argv) => {
	const mode = argv.mode || 'production'; // npm run dev PASSES --mode development, EVERY OTHER BUILD IS MINIFIED & TREE-SHAKEN
	const dev = mode === 'development';
	return {
		mode,
		devtool: dev ? 'source-map' : false, // NEVER AN eval DEVTOOL: THE CSP HAS NO 'unsafe-eval' IN ANY ENVIRONMENT (server/middleware/securityHeaders.js), PRODUCTION SHIPS NO READABLE SOURCE
		entry: { // ONE BUNDLE PER PAGE, THE SERVER PICKS THE PAGE (server/routes/pageRoutes.js)
			...Object.fromEntries(PAGES.map(({ chunk }) => [chunk, `./src/js/pages/${chunk}/index.js`])),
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
			...PAGES.flatMap(pageHtml),

			{ // /manifest.json, LINKED BY EVERY PAGE
				apply: (compiler) => compiler.hooks.thisCompilation.tap('Manifest', (compilation) => {
					compilation.hooks.processAssets.tap({ name: 'Manifest', stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL }, () => {
						compilation.emitAsset('manifest.json', new compiler.webpack.sources.RawSource(JSON.stringify(MANIFEST, null, 2)));
					});
				}),
			},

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
					test: /[\\/]node_modules[\\/]stockfish[\\/](bin[\\/]stockfish-19(-single|-lite-single)?\.(js|wasm)|Copying\.txt)$/, // THE SINGLE-THREADED & THE THREADED FULL BUILDS, & THE 2 MB ONE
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
				{ context: isPagePath, target: 'http://localhost:3001' }, // PAGES: THE SERVER PICKS WHICH ONE TO SEND
			],
		}
	};
};
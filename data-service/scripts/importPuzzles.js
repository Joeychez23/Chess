/*
 *  importPuzzles.js  --  data service
 *	Puzzle Import (#134)
 *  Fills puzzle_db with the most popular 2,500 puzzles of every 50 point rating band from Lichess's puzzle database (CC0, database.lichess.org).
 *  Download https://database.lichess.org/lichess_db_puzzle.csv.zst, unpack it with zstd -d lichess_db_puzzle.csv.zst, then run once with an
 *  admin's AWS credentials after the Terraform apply that makes puzzle_db: node scripts/importPuzzles.js <path to lichess_db_puzzle.csv> [--dry-run] [--rate 500]
 *  (DYNAMODB_REGION, us-west-2 by default). --dry-run prints the counts and band sizes and writes nothing. Running it again writes the same items
 *  (a puzzle's pick key comes from its id), so a run that failed part way can just be run again. It also deletes the pick items of the 8 hex keys of before #607
 *
 */

const fs = require("node:fs");
const readline = require("node:readline");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const { bandOf, parseRow, keepBest, finish, puzzleItems, nextSendAt, pickHash } = require("../utils/puzzleData.js");

const PUZZLE_TABLE = "puzzle_db";
const BATCH_WRITE_ITEMS = 25; // DynamoDB's batch write limit
const RETRY_DELAY = 200; // ms, doubled each resend
const MAX_RETRY_DELAY = 5000;
const PROGRESS_EVERY = 10000;
const MAX_RESENDS = 10; // of one batch in a row with nothing written, then the run stops
const THROTTLED = ["ProvisionedThroughputExceededException", "ThrottlingException", "RequestLimitExceeded"]; // resent like unprocessed items
const USAGE = "Usage: node scripts/importPuzzles.js <path to lichess_db_puzzle.csv> [--dry-run] [--rate 500]";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const keptCount = (kept) => [...kept.values()].reduce((sum, puzzles) => sum + puzzles.length, 0);

/**
 * @description Reads the CSV a line at a time and keeps each band's best
 * @param  {[string]} path [lichess_db_puzzle.csv]
 * @return {[object]} result [{ read, kept: Map band -> puzzles }]
 */
async function readPuzzles(path) {
	const kept = new Map();
	let read = 0;
	for await (const line of readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity })) {
		read++;
		const puzzle = parseRow(line);
		if (puzzle) { keepBest(kept, puzzle); }
		if (read % PROGRESS_EVERY == 0) { console.log(`${read} rows read, ${keptCount(kept)} kept`); }
	}
	return { read, kept };
}

/**
 * @description Every puzzle's items as write requests. Each new pick item is followed by a delete of the pick item of its old key (8 hex, no id, #607),
 *  so no band holds a puzzle twice for long. A key two puzzles shared is deleted once, as one batch may not name a key twice.
 *  shortcut: the deletes only matter to the first import after #607 and cost a write each, drop them once that import has run, with db.gauntlets.js nextPage's Set
 * @param  {[array]} puzzles [from finish]
 * @return {[array]} requests [{ PutRequest } | { DeleteRequest }]
 */
function writeRequests(puzzles) {
	const deleted = new Set();
	return puzzles.flatMap(puzzleItems).flatMap((Item) => {
		const put = { PutRequest: { Item } };
		if (!Item.id) { return [put]; } // THE PUZZLE ITEM: ONLY PICK ITEMS CARRY id
		const old = { pk: Item.pk, sk: { S: pickHash(Item.id.S) } };
		if (deleted.has(`${old.pk.S} ${old.sk.S}`)) { return [put]; }
		deleted.add(`${old.pk.S} ${old.sk.S}`);
		return [put, { DeleteRequest: { Key: old } }];
	});
}

/**
 * @description Sends write requests 25 a call (fewer when rate is under 25), resending what DynamoDB left unprocessed or throttled, never over rate items in any second.
 *  Stops after MAX_RESENDS resends of one batch in a row that wrote nothing, or on any other write error
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[array]} items [puzzle_db write requests, from writeRequests]
 * @param  {[number]} rate [items a second]
 */
async function writeItems(connection, items, rate) {
	const batchSize = Math.min(BATCH_WRITE_ITEMS, rate);
	let recent = []; // sends of the last second, for nextSendAt
	let written = 0;
	const stop = (why) => new Error(`Stopped: ${why}. ${written} of ${items.length} items were written; the import is safe to run again`);
	for (let i = 0; i < items.length; i += batchSize) {
		let requests = items.slice(i, i + batchSize);
		let idle = 0; // calls in a row that wrote nothing
		let told = false;
		for (let delay = 0; requests.length > 0; delay = Math.min(Math.max(delay * 2, RETRY_DELAY), MAX_RETRY_DELAY)) {
			if (delay == MAX_RETRY_DELAY && !told) {
				told = true;
				console.log(`DynamoDB is slow to take items, resending every ${MAX_RETRY_DELAY / 1000} s (${written} of ${items.length} items written)`);
			}
			if (delay) { await wait(delay); } // ONLY A RESEND WAITS: 200 MS, DOUBLED EACH TIME UP TO 5 S
			const at = nextSendAt(recent, requests.length, rate, Date.now()); // A RESEND COUNTS AGAINST THE RATE TOO
			await wait(at - Date.now());
			recent = [...recent, { at, count: requests.length }].filter((send) => send.at > at - 1000);
			let unprocessed = requests;
			try {
				const response = await connection.batchWriteItem({ RequestItems: { [PUZZLE_TABLE]: requests } });
				unprocessed = response.UnprocessedItems?.[PUZZLE_TABLE] || [];
			} catch (err) {
				if (!THROTTLED.includes(err.name)) { throw stop(`${err.name}: ${err.message}`); }
			}
			written += requests.length - unprocessed.length;
			idle = unprocessed.length < requests.length ? 0 : idle + 1;
			if (idle > MAX_RESENDS) { throw stop(`DynamoDB took none of one batch in ${MAX_RESENDS} resends`); }
			requests = unprocessed;
		}
		if (Math.floor(written / PROGRESS_EVERY) > Math.floor(i / PROGRESS_EVERY) || written == items.length) { console.log(`${written} of ${items.length} items written`); }
	}
}

/**
 * @description The command line, strictly: a typo in a flag must never become a live write
 * @param  {[array]} args [command line arguments after the script]
 * @return {[object]} options [{ path, dryRun, rate }, or null when the arguments are wrong]
 */
function readArgs(args) {
	const options = { path: null, dryRun: false, rate: 500 };
	for (let i = 0; i < args.length; i++) {
		if (args[i] == "--dry-run") { options.dryRun = true; }
		else if (args[i] == "--rate" && /^\d+$/.test(args[i + 1]) && Number(args[i + 1]) > 0) { options.rate = Number(args[++i]); }
		else if (args[i].startsWith("-") || options.path) { return null; }
		else { options.path = args[i]; }
	}
	return options.path ? options : null;
}

/**
 * @description Reads the file, prints what it kept, and writes it unless this is a dry run
 * @param  {[array]} args [command line arguments after the script]
 */
async function importPuzzles(args) {
	const options = readArgs(args);
	if (!options) {
		console.error(USAGE);
		process.exitCode = 1;
		return;
	}

	const { read, kept } = await readPuzzles(options.path);
	const puzzles = finish(kept);
	console.log(`${read} rows read, ${puzzles.length} kept`);
	for (const band of [...kept.keys()].sort((a, b) => a - b)) { console.log(`band ${band}: ${puzzles.filter((puzzle) => bandOf(puzzle.rating) == band).length}`); }
	if (options.dryRun) { return; }
	await writeItems(new DynamoDB({ region: process.env.DYNAMODB_REGION || "us-west-2" }), writeRequests(puzzles), options.rate);
}

module.exports = { writeRequests };

if (require.main === module) {
	importPuzzles(process.argv.slice(2)).catch((err) => {
		console.error(err);
		process.exitCode = 1;
	});
}

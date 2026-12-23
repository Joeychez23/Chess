/*
 *  fakeDynamo.js  --  data service tests
 *	In-memory DynamoDB
 *  Replaces the DynamoDB client's calls (getItem, putItem, updateItem, deleteItem, batchGetItem, query, scan, transactWriteItems) with tables held in memory,
 *  so data-service/db/ runs unchanged with no AWS account. It understands the update and condition expressions
 *  db/ uses: SET / REMOVE / ADD, =, <>, <, <=, >, >=, AND, OR, parentheses, attribute_exists and attribute_not_exists.
 *  Reads are up to date (strongly consistent) unless a test turns on staleReads(), see below.
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { DynamoDB } = require("@aws-sdk/client-dynamodb");

const tables = new Map(); // TABLE NAME -> Map(KEY -> ITEM)
const previous = new Map(); // TABLE NAME -> Map(KEY -> THE ITEM BEFORE ITS LAST WRITE, null = IT DIDN'T EXIST)
let lagging = false; // staleReads()
let throttledReads = 0; // throttleBatchReads()
let failingReads = false; // failBatchReads()
let scanPage = Infinity; // scanPageSize(): ITEMS PER Scan PAGE (DYNAMODB CUTS A PAGE AT 1 MB)
const failingWrites = new Map(); // KEY -> TRANSACTIONS LEFT TO CANCEL, failTransactionWrite()
const batchGets = new Map(); // TABLE NAME -> BATCH GETS SINCE reset(), batchGetCount()
const KEYS = { chess_db: "game_id", user_db: "user_id", report_db: "report_id", puzzle_db: "pk" }; // HASH KEYS, MATCH terraform/modules/dynamodb
const RANGES = { puzzle_db: "sk" }; // RANGE KEYS (S), MATCH terraform/modules/dynamodb. SUCH A TABLE'S ITEMS ARE STORED (& peek'd) AS "<hash>/<range>"
const INDEXES = { // MATCH terraform/modules/dynamodb
	"username-search": { table: "user_db", hash: "search_group", range: "search_name" },
	"rating-board": { table: "user_db", hash: "board", range: "rating", number: true }, // number: THE RANGE KEY IS N, SORTED AS A NUMBER
	"live-games": { table: "chess_db", hash: "live", range: "live_at", number: true },
	"due-games": { table: "chess_db", hash: "due", range: "warn_at", number: true }
};

/* ---------------------------------------------------------------- */
// Install
/* ---------------------------------------------------------------- */
// A client on the in-memory tables only (never AWS, with or without install()), for a test that writes or reads past peek & poke.
// A test's mock of DynamoDB.prototype doesn't reach it
const client = {
	getItem: async (params) => getItem(params),
	putItem: async (params) => putItem(params),
	updateItem: async (params) => updateItem(params),
	deleteItem: async (params) => deleteItem(params),
	batchGetItem: async (params) => batchGetItem(params),
	query: async (params) => query(params),
	scan: async (params) => scan(params),
	transactWriteItems: async (params) => transactWriteItems(params)
};

/**
 * @description Points every DynamoDB client at the in-memory tables. The client in db/ looks its methods up
 * on the prototype when it calls them, so this works even after db/ is loaded
 */
function install() {
	Object.assign(DynamoDB.prototype, client);
}

/**
 * @description Empties every table (between tests)
 */
function reset() {
	tables.clear();
	previous.clear();
	lagging = false;
	throttledReads = 0;
	failingReads = false;
	scanPage = Infinity;
	failingWrites.clear();
	batchGets.clear();
}

/**
 * @description Makes reads behave like DynamoDB's default eventually consistent reads at their worst: a read without
 * ConsistentRead returns each item as it was before its last write (a new item isn't found yet). ConsistentRead: true still sees every write
 * @param  {[boolean]} on [true until reset()]
 */
function staleReads(on) {
	lagging = on;
}

/**
 * @description Makes the next batch gets act throttled, like DynamoDB under load: each table's last key isn't read,
 * it comes back in UnprocessedKeys
 * @param  {[number]} calls [how many batch gets, Infinity = every one until reset()]
 */
function throttleBatchReads(calls) {
	throttledReads = calls;
}

/**
 * @description Makes every batch get throw, like DynamoDB when it can't answer
 * @param  {[boolean]} on [true until reset()]
 */
function failBatchReads(on) {
	failingReads = on;
}

/**
 * @description Makes every transaction that writes this item cancel, like DynamoDB when another request holds it, until reset() or times are used up
 * @param  {[string]} key [game_id or user_id]
 * @param  {[number]} times [how many transactions cancel, every one when left out]
 */
function failTransactionWrite(key, times = Infinity) {
	failingWrites.set(key, times);
}

/**
 * @description An item as stored, for checking what a route saved
 * @param  {[string]} tableName ["chess_db" or "user_db"]
 * @param  {[string]} key [game_id or user_id]
 * @return {[object]} item [a copy, undefined when it doesn't exist]
 */
function peek(tableName, key) {
	const item = table(tableName).get(key);
	return item ? structuredClone(item) : undefined;
}

/**
 * @description How many batch gets asked a table for items since reset(), for a check that a read is one batch
 * @param  {[string]} tableName [table]
 * @return {[number]} count
 */
function batchGetCount(tableName) {
	return batchGets.get(tableName) || 0;
}

/**
 * @description Changes a stored item directly, for a state only time can reach (a move deadline that passed)
 * @param  {[string]} tableName [table]
 * @param  {[string]} key [the same key as peek]
 * @param  {[object]} changes [attributes as DynamoDB stores them]
 */
function poke(tableName, key, changes) {
	Object.assign(table(tableName).get(key), structuredClone(changes));
}

/**
 * @description Signs a player in like a login does (startSession in db/): their row with empty game lists if they have none,
 * & the session id their test access tokens carry (helpers/keys.js, "test-sid"). A row that already has a session id keeps it
 * @param  {[string]} userId [user_id without "auth0|"]
 * @param  {[string]} sid [the session id, default "test-sid"]
 */
function signIn(userId, sid = "test-sid") {
	const row = table("user_db").get(userId);
	if (row?.sid) { return; }
	const lists = { open_games: { S: "[]" }, requested_games: { S: "[]" }, closed_games: { S: "[]" } };
	writeItem("user_db", userId, { ...(row || { user_id: { S: userId }, ...lists }), sid: { S: sid } });
}

/**
 * @description An error shaped like the ones the DynamoDB client throws, for a test that makes a call fail
 * @param  {[string]} name [e.g. "ConditionalCheckFailedException"]
 * @param  {[string]} message [the error's message]
 * @return {[Error]} error
 */
const dynamoError = (name, message) => Object.assign(new Error(message), { name });

/* ---------------------------------------------------------------- */
// Calls
/* ---------------------------------------------------------------- */

function table(name) {
	if (!tables.has(name)) { tables.set(name, new Map()); }
	return tables.get(name);
}

function keyOf(tableName, key) {
	return RANGES[tableName] ? `${key[KEYS[tableName]].S}/${key[RANGES[tableName]].S}` : key[KEYS[tableName]].S;
}

/**
 * @description The item a read gets: the stored one, or with staleReads() on & no ConsistentRead, the one from before its last write
 */
function readItem(tableName, key, consistent) {
	const before = previous.get(tableName);
	if (lagging && !consistent && before?.has(key)) { return before.get(key) || undefined; }
	return table(tableName).get(key);
}

/**
 * @description Saves an item (undefined deletes it) & keeps the one it replaces for staleReads()
 */
function writeItem(tableName, key, item) {
	if (!previous.has(tableName)) { previous.set(tableName, new Map()); }
	previous.get(tableName).set(key, table(tableName).get(key) || null);
	if (item) { table(tableName).set(key, item); }
	else { table(tableName).delete(key); }
}

async function getItem({ TableName, Key, ConsistentRead }) {
	const item = readItem(TableName, keyOf(TableName, Key), ConsistentRead);
	return item ? { Item: structuredClone(item) } : {};
}

async function putItem({ TableName, Item, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues }) {
	const key = keyOf(TableName, Item);
	check(table(TableName).get(key), ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues);
	writeItem(TableName, key, structuredClone(Item));
	return {};
}

async function updateItem({ TableName, Key, UpdateExpression, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues, ReturnValues }) {
	const key = keyOf(TableName, Key);
	const existing = table(TableName).get(key);
	check(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues);

	const item = existing ? structuredClone(existing) : structuredClone(Key); // LIKE DYNAMODB, AN UPDATE MAKES THE ITEM IF IT ISN'T THERE
	const [, setPart = "", removePart = "", addPart = ""] = UpdateExpression.match(/^\s*(?:SET\s+(.*?))?\s*(?:REMOVE\s+(.*?))?\s*(?:ADD\s+(.*))?\s*$/s);
	const removed = removePart.split(",").map((part) => part.trim()).filter(Boolean);
	const usedValues = `${UpdateExpression} ${ConditionExpression || ""}`.match(/:\w+/g) || [];
	if (Object.keys(ExpressionAttributeValues || {}).some((value) => !usedValues.includes(value))) { throw dynamoError("ValidationException", "Value provided in ExpressionAttributeValues unused in expressions"); }
	for (const assignment of setPart.split(",").map((part) => part.trim()).filter(Boolean)) {
		const [name, value] = assignment.split("=").map((part) => part.trim());
		if (removed.includes(name)) { throw dynamoError("ValidationException", "Two document paths overlap with each other"); } // LIKE DYNAMODB
		item[attributeName(name, ExpressionAttributeNames)] = structuredClone(ExpressionAttributeValues[value]);
	}
	for (const name of removed) {
		delete item[attributeName(name, ExpressionAttributeNames)];
	}
	for (const addition of addPart.split(",").map((part) => part.trim()).filter(Boolean)) { // ADD #name :n: A MISSING NUMBER STARTS AT 0, LIKE DYNAMODB
		const [name, value] = addition.split(/\s+/);
		const field = attributeName(name, ExpressionAttributeNames);
		item[field] = { N: `${(Number(item[field]?.N) || 0) + Number(ExpressionAttributeValues[value].N)}` };
	}
	writeItem(TableName, key, item);
	return ReturnValues == "ALL_NEW" ? { Attributes: structuredClone(item) } : {};
}

async function deleteItem({ TableName, Key, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues }) {
	const key = keyOf(TableName, Key);
	check(table(TableName).get(key), ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues);
	writeItem(TableName, key, undefined);
	return {};
}

async function batchGetItem({ RequestItems }) {
	if (failingReads) { throw dynamoError("ProvisionedThroughputExceededException", "Throughput exceeds the current capacity of your table"); }
	const throttled = throttledReads > 0;
	if (throttled) { throttledReads--; }
	const Responses = {};
	const UnprocessedKeys = {};
	for (const [TableName, request] of Object.entries(RequestItems)) {
		batchGets.set(TableName, (batchGets.get(TableName) || 0) + 1);
		if (new Set(request.Keys.map((key) => keyOf(TableName, key))).size < request.Keys.length) { throw dynamoError("ValidationException", "Provided list of item keys contains duplicates"); }
		const keys = throttled ? request.Keys.slice(0, -1) : request.Keys;
		if (throttled) { UnprocessedKeys[TableName] = { ...request, Keys: request.Keys.slice(-1) }; }
		Responses[TableName] = keys.map((key) => readItem(TableName, keyOf(TableName, key), request.ConsistentRead)).filter(Boolean).map((item) => project(item, request));
	}
	return { Responses, UnprocessedKeys };
}

// A COPY OF THE ITEM WITH ONLY THE FIELDS ITS ProjectionExpression NAMES (#name ALIASES READ FROM ExpressionAttributeNames), LIKE DYNAMODB. NO PROJECTION: THE WHOLE ITEM
function project(item, { ProjectionExpression, ExpressionAttributeNames = {} }) {
	if (!ProjectionExpression) { return structuredClone(item); }
	const fields = ProjectionExpression.split(",").map((part) => ExpressionAttributeNames[part.trim()] || part.trim());
	return Object.fromEntries(fields.filter((field) => item[field]).map((field) => [field, structuredClone(item[field])]));
}

/**
 * @description One page of a query's or a scan's items, in the order given: from ExclusiveStartKey on, at most Limit of them, each cut to the ProjectionExpression.
 * LastEvaluatedKey (the last item's table keys, & on an index its index keys) while items are left
 */
function pageOf(TableName, items, { ProjectionExpression, ExpressionAttributeNames, Limit = Infinity, ExclusiveStartKey }, index = {}) {
	const start = ExclusiveStartKey ? items.findIndex((item) => keyOf(TableName, item) == keyOf(TableName, ExclusiveStartKey)) + 1 : 0;
	const page = items.slice(start, start + Limit);
	const Items = page.map((item) => project(item, { ProjectionExpression, ExpressionAttributeNames }));
	if (!page.length || start + page.length >= items.length) { return { Items, Count: Items.length }; }
	const keyNames = [...new Set([KEYS[TableName], RANGES[TableName], index.hash, index.range].filter(Boolean))];
	return { Items, Count: Items.length, LastEvaluatedKey: Object.fromEntries(keyNames.map((name) => [name, structuredClone(page.at(-1)[name])])) };
}

/**
 * @description A query on an index, or with no IndexName on a table with a range key, with a key condition of "hash = :value",
 * optionally "AND begins_with(range, :prefix)", "AND range <= :value" or "AND range >= :value" (either key may be a #name). Items without both keys aren't in the index (sparse),
 * results come sorted by the range key (as a number for a number index), highest first with ScanIndexForward: false, a page at a time (pageOf)
 */
async function query(params) {
	const { TableName, IndexName, KeyConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues, ScanIndexForward = true } = params;
	const index = IndexName ? INDEXES[IndexName] : RANGES[TableName] && { table: TableName, hash: KEYS[TableName], range: RANGES[TableName] };
	const condition = KeyConditionExpression.match(/^(#?\w+) = (:\w+)(?: AND (?:begins_with\((#?\w+), (:\w+)\)|(#?\w+) (<=|>=) (:\w+)))?$/);
	const [hash, prefixRange, comparedRange] = [condition?.[1], condition?.[3], condition?.[5]].map((name) => name && attributeName(name, ExpressionAttributeNames));
	if (index?.table != TableName || hash != index.hash || (prefixRange && prefixRange != index.range) || (comparedRange && comparedRange != index.range)) { throw dynamoError("ValidationException", "Query doesn't match an index"); }
	const rangeOf = (item) => (index.number ? Number(item[index.range].N) : item[index.range].S);
	const matches = [...table(TableName).values()]
		.filter((item) => item[index.hash]?.S == ExpressionAttributeValues[condition[2]].S && item[index.range] && (!prefixRange || item[index.range].S?.startsWith(ExpressionAttributeValues[condition[4]].S)))
		.filter((item) => !comparedRange || compare(item[index.range], condition[6], ExpressionAttributeValues[condition[7]]))
		.sort((a, b) => (rangeOf(a) < rangeOf(b) ? -1 : 1) * (ScanIndexForward ? 1 : -1));
	return pageOf(TableName, matches, params, index);
}

/**
 * @description Makes a Scan answer in pages of this many items, as DynamoDB does past 1 MB, so a caller's LastEvaluatedKey loop runs
 * @param  {[number]} size [items per page until reset()]
 */
function scanPageSize(size) {
	scanPage = size;
}

/**
 * @description A table's items, a page at a time (pageOf): at most Limit & scanPageSize() of them a page. One page by default
 */
async function scan(params) {
	return pageOf(params.TableName, [...table(params.TableName).values()], { ...params, Limit: Math.min(params.Limit ?? Infinity, scanPage) });
}

/**
 * @description All or nothing, like DynamoDB: every condition is checked first, & if any is false nothing is written & it throws
 * TransactionCanceledException with a CancellationReasons code for each item, in order ("None", "ConditionalCheckFailed" or "TransactionConflict")
 */
async function transactWriteItems({ TransactItems }) {
	const writes = TransactItems.map((transactItem) => {
		const [type, params] = Object.entries(transactItem)[0]; // Put, Update OR Delete
		const key = keyOf(params.TableName, type == "Put" ? params.Item : params.Key);
		return { type, params, key };
	});
	if (new Set(writes.map((write) => `${write.params.TableName}/${write.key}`)).size != writes.length) { // DYNAMODB REFUSES TWO WRITES TO ONE ITEM
		const err = new Error("Transaction request cannot include multiple operations on one item");
		err.name = "ValidationException";
		throw err;
	}

	const reasons = writes.map(({ params, key }) => {
		if (failingWrites.has(key)) { return { Code: "TransactionConflict", Message: "Transaction is ongoing for the item" }; }
		try {
			check(table(params.TableName).get(key), params.ConditionExpression, params.ExpressionAttributeNames, params.ExpressionAttributeValues);
			return { Code: "None" };
		} catch {
			return { Code: "ConditionalCheckFailed", Message: "The conditional request failed" };
		}
	});
	if (reasons.some((reason) => reason.Code != "None")) {
		for (const { key } of writes.filter(({ key }) => failingWrites.has(key))) { // ONE OF ITS times USED UP
			const left = failingWrites.get(key) - 1;
			if (left > 0) { failingWrites.set(key, left); } else { failingWrites.delete(key); }
		}
		const err = new Error(`Transaction cancelled, please refer cancellation reasons for specific reasons [${reasons.map((reason) => reason.Code).join(", ")}]`);
		err.name = "TransactionCanceledException";
		err.CancellationReasons = reasons;
		throw err;
	}

	for (const { type, params } of writes) { // EVERY CONDITION HOLDS, SO EACH WRITE GOES THROUGH. NO AWAIT: THEY ALL LAND BEFORE ANOTHER REQUEST RUNS
		if (type == "Put") { putItem(params); }
		if (type == "Update") { updateItem(params); }
		if (type == "Delete") { deleteItem(params); }
	}
	return {};
}

/* ---------------------------------------------------------------- */
// Condition Expressions
/* ---------------------------------------------------------------- */
/**
 * @description Throws DynamoDB's ConditionalCheckFailedException when the condition is false for the stored item
 */
function check(item, expression, names, values) {
	if (!expression) { return; }
	const tokens = expression.match(/\(|\)|<>|<=|>=|=|<|>|,|[#:]?[A-Za-z_][A-Za-z0-9_]*/g);
	let position = 0;
	const peekToken = () => tokens[position];
	const next = () => tokens[position++];

	function operand(token) {
		if (token.startsWith(":")) { return values[token]; }
		return item?.[attributeName(token, names)]; // A MISSING ATTRIBUTE IS undefined
	}

	function factor() {
		const token = next();
		if (token == "(") { const result = orExpression(); next(); return result; }
		if (token == "NOT") { return !factor(); }
		if (token == "attribute_exists" || token == "attribute_not_exists") {
			next(); // (
			const exists = item?.[attributeName(next(), names)] !== undefined;
			next(); // )
			return token == "attribute_exists" ? exists : !exists;
		}
		const left = operand(token);
		const operator = next();
		const right = operand(next());
		return compare(left, operator, right);
	}

	function andExpression() {
		let result = factor();
		while (peekToken() == "AND") { next(); result = factor() && result; }
		return result;
	}

	function orExpression() {
		let result = andExpression();
		while (peekToken() == "OR") { next(); result = andExpression() || result; }
		return result;
	}

	if (!orExpression()) {
		const err = new Error("The conditional request failed");
		err.name = "ConditionalCheckFailedException";
		throw err;
	}
}

/**
 * @description Compares two attribute values. Like DynamoDB, any comparison with a missing attribute is false
 */
function compare(left, operator, right) {
	if (left === undefined || right === undefined) { return false; }
	const a = left.N !== undefined ? Number(left.N) : left.S;
	const b = right.N !== undefined ? Number(right.N) : right.S;
	switch (operator) {
		case "=": return a === b;
		case "<>": return a !== b;
		case "<": return a < b;
		case "<=": return a <= b;
		case ">": return a > b;
		case ">=": return a >= b;
		default: throw new Error(`fakeDynamo: unknown operator ${operator}`);
	}
}

function attributeName(name, names) {
	return name.startsWith("#") ? names[name] : name;
}


module.exports = { install, reset, staleReads, throttleBatchReads, failBatchReads, scanPageSize, failTransactionWrite, peek, poke, signIn, batchGetCount, dynamoError, client };

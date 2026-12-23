/*
 *  dynamo.js  --  data service
 *	DynamoDB Loops
 *  The read loops db/ and the backfill script share, each taking the DynamoDB client to use, & the write groups a long delete runs in (inGroups).
 *  Config-free (the scripts run without .env)
 *
 */

const BATCH_GET_KEYS = 100; // The most keys one DynamoDB batch get takes
const WRITE_GROUP = 10; // Writes sent at once by inGroups: a long delete finishes in a tenth of the time without a burst on the table

/**
 * @description Reads items by key, BATCH_GET_KEYS per batch get, one batch after another. Keys DynamoDB didn't read (UnprocessedKeys, when it's
 * throttled) are asked for again with backoff, up to tries batch gets per batch. It stops at the first batch that still has keys unread
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[string]} table [the table name]
 * @param  {[array]} keys [DynamoDB keys, no duplicates (a batch get fails on them)]
 * @param  {[object]} read [{ ProjectionExpression, ExpressionAttributeNames? } for every batch get]
 * @param  {[number]} tries [batch gets per batch at most]
 * @param  {[number]} delay [milliseconds before the first retry, doubled each try]
 * @return {[object]} read [{ items (the items found, in any order), unread (keys still unread, 0 when every key was read) }]
 */
async function batchGetAll(connection, table, keys, read, tries, delay) {
	const items = [];
	for (let start = 0; start < keys.length; start += BATCH_GET_KEYS) {
		let unread = keys.slice(start, start + BATCH_GET_KEYS);
		for (let i = 0; i < tries && unread.length; i++) {
			if (i > 0) { await new Promise((resolve) => setTimeout(resolve, delay * 2 ** (i - 1))); }
			const response = await connection.batchGetItem({ RequestItems: { [table]: { Keys: unread, ...read } } });
			items.push(...(response.Responses?.[table] || []));
			unread = response.UnprocessedKeys?.[table]?.Keys || [];
		}
		if (unread.length) { return { items, unread: unread.length }; }
	}
	return { items, unread: 0 };
}

/**
 * @description Every page of a query or a scan, read one after another (ExclusiveStartKey from the page before)
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[string]} method ["query" or "scan"]
 * @param  {[object]} params [its params, without ExclusiveStartKey]
 * @return {[object]} pages [an async iterator of DynamoDB's answers]
 */
async function* pages(connection, method, params) {
	let ExclusiveStartKey;
	do {
		const page = await connection[method]({ ...params, ...(ExclusiveStartKey ? { ExclusiveStartKey } : {}) });
		yield page;
		ExclusiveStartKey = page.LastEvaluatedKey;
	} while (ExclusiveStartKey);
}

/**
 * @description Every item of a scan, page after page (pages): a page is read only once the items before it are used
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[object]} params [the scan's params, without ExclusiveStartKey]
 * @return {[object]} items [an async iterator of the items]
 */
async function* scanItems(connection, params) {
	for await (const page of pages(connection, "scan", params)) { yield* page.Items || []; }
}

/**
 * @description Every item of a query, page after page (pages): a page is read only once the items before it are used, so a caller that stops early reads no further
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[object]} params [the query's params, without ExclusiveStartKey]
 * @return {[object]} items [an async iterator of the items]
 */
async function* queryItems(connection, params) {
	for await (const page of pages(connection, "query", params)) { yield* page.Items || []; }
}

/**
 * @description Runs run on every item, WRITE_GROUP at once, one group after another
 * @param  {[array]} items [what to run it on]
 * @param  {[function]} run [async (item) => ...]
 * @throws the first error of a group, after the items before that group are done
 */
async function inGroups(items, run) {
	for (let start = 0; start < items.length; start += WRITE_GROUP) {
		await Promise.all(items.slice(start, start + WRITE_GROUP).map(run));
	}
}

module.exports = { BATCH_GET_KEYS, WRITE_GROUP, batchGetAll, inGroups, pages, scanItems, queryItems };

/*
 *  dynamo.js  --  data service
 *	DynamoDB Reads
 *  The read loops db/ and the backfill script share. Config-free (the scripts run without .env): each takes the DynamoDB client to use
 *
 */

const BATCH_GET_KEYS = 100; // The most keys one DynamoDB batch get takes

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

module.exports = { BATCH_GET_KEYS, batchGetAll, pages, scanItems };

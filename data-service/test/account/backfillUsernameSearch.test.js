/*
 *  backfillUsernameSearch.test.js  --  data service tests
 *	Username Search Backfill (scripts/backfillUsernameSearch.js, #120)
 *  Names claimed before the username-search index get their search fields, a name freed since is skipped.
 *  Runs against a stub connection: never a real DynamoDB client (the local credentials reach the live tables)
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { dynamoError } = require("../helpers/fakeDynamo.js");

test("the backfill makes names claimed before the index findable, and skips a name freed since", async () => {
	const { backfill } = require("../../scripts/backfillUsernameSearch.js");
	const updates = [];
	const connection = {
		scan: async ({ ExclusiveStartKey }) => (ExclusiveStartKey
			? { Items: [{ user_id: { S: "username#gone" }, username: { S: "Gone" } }] }
			: { Items: [{ user_id: { S: "username#bobby" }, username: { S: "Bobby" } }], LastEvaluatedKey: { user_id: { S: "username#bobby" } } }),
		updateItem: async (params) => {
			if (params.Key.user_id.S == "username#gone") { throw dynamoError("ConditionalCheckFailedException", "failed"); }
			updates.push(params);
		}
	};
	assert.deepEqual(await backfill(connection), { updated: 1, skipped: 1 });
	assert.equal(updates[0].ExpressionAttributeValues[":search_name"].S, "bobby");
	assert.equal(updates[0].ConditionExpression, "attribute_exists(owner_id)");
});

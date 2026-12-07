// The clock select's value as the server takes it, shared by the Friends page's Challenge form & Home's Play online

/**
 * @description The clock select's value as the server takes it
 * @param  {[string]} value [#friendTime: "180+2" (seconds each + seconds added per move), "" = no clock]
 * @return {[object]} timeControl [{ initial: 180, increment: 2 }, undefined for no clock]
 */
function readTimeSelect(value) {
	if (!value) { return undefined; }
	const [initial, increment] = value.split("+").map(Number);
	return { initial, increment };
}

module.exports = { readTimeSelect };

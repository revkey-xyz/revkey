// A second opinion on a scan: collects every approval event of one address and asks each contract on its own.
// It shares no code with the scanner on purpose. Its list should match the page after a full search.
//   node scripts/compare.mjs <address> [--blocks=<from>-<to>]
// Reads the public node, about half an hour or more for the whole chain. RPC_URL picks another node that keeps old events.
const RPC = process.env.RPC_URL ?? "https://rpc.mainnet.chain.robinhood.com";
const owner = (process.argv[2] ?? "").toLowerCase();
if (!/^0x[0-9a-f]{40}$/.test(owner)) {
  console.error("Usage: node scripts/compare.mjs <address> [--blocks=<from>-<to>]");
  process.exit(1);
}
const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const ERC20_OR_NFT = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
const COLLECTION = "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";
const P2_APPROVAL = "0xda9fa7c1b00402c17d0161b249b1ab8bbec047c5a52207b9c112deffd817036b";
const P2_PERMIT = "0xc6a377bfc4eb120024a8ac08eef205be16b817020812c73223e81d1bdb9708ec";
const P2_LOCKDOWN = "0x89b1add15eff56b3dfe299ad94e01f2b52fbcb80ae1a3baea6ae8c04cb2b98a4";
const SPAN = 30_000;
const hex = (n) => `0x${n.toString(16)}`;
const word = (v) => BigInt(v).toString(16).padStart(64, "0");
const address = (w) => `0x${w.slice(-40).toLowerCase()}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Refusals by the node are waited out; an answer that says "error" is thrown, never taken for an empty one. */
async function rpc(method, params) {
  for (let tries = 0; ; tries++) {
    let body;
    try {
      const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(40_000) });
      body = await res.json();
    } catch (e) {
      if (tries >= 8) throw e;
      await sleep(1_500);
      continue;
    }
    if (body.error?.code === 429 && tries < 80) {
      await sleep(700 + Math.random() * 900);
      continue;
    }
    if (body.error) throw Object.assign(new Error(body.error.message), { answered: true });
    return body.result;
  }
}
async function events(from, to) {
  try {
    return await rpc("eth_getLogs", [{ fromBlock: hex(from), toBlock: hex(to), topics: [[ERC20_OR_NFT, COLLECTION, P2_APPROVAL, P2_PERMIT, P2_LOCKDOWN], `0x${word(owner)}`] }]);
  } catch (e) {
    if (!e.answered || from === to) throw e;
    const middle = (from + to) >> 1;
    return [...(await events(from, middle)), ...(await events(middle + 1, to))];
  }
}
/** One question to one contract. Null when the contract gives no answer. */
async function ask(to, data) {
  try {
    const out = await rpc("eth_call", [{ to, data }, "latest"]);
    return out.length >= 66 ? out : null;
  } catch (e) {
    if (e.answered) return null;
    throw e;
  }
}

const head = Number(await rpc("eth_blockNumber", []));
const [first, last] = (process.argv.find((a) => a.startsWith("--blocks="))?.slice(9).split("-") ?? [0, head]).map(Number);
const windows = [];
for (let to = last; to >= first; to -= SPAN) windows.push([Math.max(first, to - SPAN + 1), to]);
console.error(`${windows.length} ranges, blocks ${first} to ${last}`);
const places = new Map();
const unread = [];
let done = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let w; (w = windows.shift()); ) {
    try {
      for (const l of await events(...w)) {
        const c = l.address.toLowerCase();
        const [t0, , t2, t3] = l.topics;
        let place = null;
        if (t0 === ERC20_OR_NFT && l.topics.length === 3) place = ["token", c, address(t2)];
        if (t0 === ERC20_OR_NFT && l.topics.length === 4) place = ["nft", c, BigInt(t3).toString()];
        if (t0 === COLLECTION) place = ["collection", c, address(t2)];
        if (c === PERMIT2 && (t0 === P2_APPROVAL || t0 === P2_PERMIT)) place = ["permit2", address(t2), address(t3)];
        if (c === PERMIT2 && t0 === P2_LOCKDOWN) place = ["permit2", address(l.data.slice(2, 66)), address(l.data.slice(66, 130))];
        if (place) places.set(place.join(" "), place);
      }
    } catch (e) {
      unread.push(`${w[0]}-${w[1]}: ${e.message}`);
    }
    if (++done % 200 === 0) console.error(`${done} ranges read`);
  }
}));
const now = Number((await rpc("eth_getBlockByNumber", ["latest", false])).timestamp);
const count = { open: 0, closed: 0, unanswered: 0 };
for (const [kind, c, x] of places.values()) {
  let value = null;
  if (kind === "token") value = await ask(c, `0xdd62ed3e${word(owner)}${word(x)}`);
  if (kind === "collection") value = await ask(c, `0xe985e9c5${word(owner)}${word(x)}`);
  if (kind === "permit2") {
    value = await ask(PERMIT2, `0x927da105${word(owner)}${word(c)}${word(x)}`);
    if (value && Number(`0x${value.slice(66, 130)}`) < now) value = `0x${word(0)}`;
  }
  if (kind === "nft") {
    const holder = await ask(c, `0x6352211e${word(x)}`);
    value = holder && address(holder.slice(0, 66)) !== owner ? `0x${word(0)}` : holder && (await ask(c, `0x081812fc${word(x)}`));
  }
  const amount = value === null ? null : BigInt(value.slice(0, 66));
  const state = amount === null ? "unanswered" : amount > 0n ? "open" : "closed";
  count[state]++;
  if (state !== "closed") console.log(state.padEnd(11), kind.padEnd(11), c, x, kind === "nft" && amount ? address(value) : (amount ?? ""));
}
console.log(`${count.open} open, ${count.closed} closed, ${count.unanswered} without an answer, from ${places.size} places in the events`);
if (unread.length) {
  console.log(`INCOMPLETE: ${unread.length} ranges could not be read\n${unread.join("\n")}`);
  process.exit(2);
}

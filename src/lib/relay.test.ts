import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData } from "viem";
import { EVENT, USDG } from "@/config/chain";
import { READER, READER_CODE, READER_OVERRIDE } from "@/config/static-reader";
import { REVOKE_ABI } from "./scan/revoke";
import { check } from "./relay";

const ME = `0x${"1".repeat(40)}`;
const topic = `0x${"0".repeat(24)}${ME.slice(2)}`;
const ok = (method: string, params: unknown[]) => "units" in check({ method, params });
const logs = (f: object) => ok("eth_getLogs", [f]);

test("event reads must name one wallet, one of our events and a range the node accepts", () => {
  const f = { topics: [[EVENT.approval, EVENT.approvalForAll], topic], fromBlock: "0x1", toBlock: "0x7530" };
  assert.equal(logs(f), true);
  assert.equal(logs({ ...f, toBlock: "0x7531" }), false);
  assert.equal(logs({ ...f, address: USDG, toBlock: "0x989680" }), true);
  assert.equal(logs({ ...f, address: USDG, toBlock: "0x989681" }), false);
  assert.equal(logs({ ...f, topics: [[EVENT.approval]] }), false);
  assert.equal(logs({ ...f, topics: [EVENT.approval, null, null] }), false);
  assert.equal(logs({ ...f, topics: [`0x${"9".repeat(64)}`, topic] }), false);
  assert.equal(logs({ ...f, topics: [null, topic] }), false);
  assert.equal(logs({ ...f, address: USDG, topics: [null, topic] }), true);
  assert.equal(logs({ ...f, address: [USDG, ME] }), false);
  assert.equal(logs({ ...f, blockHash: "0x1" }), false);
  assert.equal(logs({ ...f, fromBlock: "0x9", toBlock: "0x1" }), false);
});

test("calls: grouped reads and revoke estimates only", () => {
  assert.equal(ok("eth_call", [{ to: READER, data: "0x82ad56cb" }, "latest", READER_OVERRIDE]), true);
  assert.equal(ok("eth_call", [{ to: READER, data: "0x82ad56cb" }, "latest"]), false);
  assert.equal(ok("eth_call", [{ to: USDG, data: "0x82ad56cb" }, "latest", READER_OVERRIDE]), false);
  assert.equal(ok("eth_call", [{ to: READER, TO: USDG, data: "0x82ad56cb" }, "latest", READER_OVERRIDE]), false);
  for (const o of [{}, null, { [READER]: {} }, { [READER]: { code: "0x00" } }, { [READER]: { code: READER_CODE, balance: "0x1" } }, { ...READER_OVERRIDE, [USDG]: { code: "0x" } }])
    assert.equal(ok("eth_call", [{ to: READER, data: "0x82ad56cb" }, "latest", o]), false);
  const data = encodeFunctionData({ abi: REVOKE_ABI, functionName: "approve", args: [ME as `0x${string}`, 0n] });
  assert.equal(ok("eth_estimateGas", [{ from: ME, to: USDG, data }]), true);
  assert.equal(ok("eth_estimateGas", [{ from: ME, to: USDG, data: "0xa9059cbb" }]), false);
  assert.equal(ok("eth_estimateGas", [{ from: ME, to: USDG, data, value: "0x1" }]), false);
  assert.ok(encodeFunctionData({ abi: REVOKE_ABI, functionName: "lockdown", args: [[]] }).startsWith("0xcc53287f"));
});

test("nothing that sends, and no lists of calls", () => {
  for (const m of ["eth_sendRawTransaction", "eth_sendTransaction", "personal_sign", "debug_traceTransaction", "toString"]) assert.equal(ok(m, []), false);
  assert.ok("error" in check([] as never));
  assert.ok("error" in check(null as never));
});

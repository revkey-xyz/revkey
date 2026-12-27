import assert from "node:assert/strict";
import { test } from "node:test";

test("one /24 or one /48 cannot rotate addresses past the limit of a public endpoint", async () => {
  process.env.TRUST_PROXY_HEADERS = "1";
  const { allowPublic } = await import("./guard");
  const from = (ip: string) => new Request("http://x/", { headers: { "x-forwarded-for": ip } });
  let v4 = 0;
  for (let i = 1; i <= 200; i++) if (await allowPublic(null, from(`10.1.1.${i}`), "g4", 2, 60)) v4++;
  assert.equal(v4, 32); // 16 times the limit of one address
  let v6 = 0;
  for (let i = 1; i <= 200; i++) if (await allowPublic(null, from(`2001:db8:1:${i.toString(16)}::1`), "g6", 2, 60)) v6++;
  assert.equal(v6, 32);
  assert.equal(await allowPublic(null, from("10.1.2.1"), "g4", 2, 60), true, "the network next door is not affected");
});

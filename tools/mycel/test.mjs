// node tools/mycel/test.mjs [URL]   (starts local.mjs itself without a URL)
import { spawn } from "node:child_process"; import assert from "node:assert";
const O = "https://de-pattern.github.io"; const c = spawn("node", [new URL("local.mjs", import.meta.url).pathname, "8798"], { stdio: ["ignore", "pipe", "ignore"] }); await new Promise(r => c.stdout.once("data", r));
const B = "http://localhost:8798/v1/patches", K = "a".repeat(64), K2 = "b".repeat(64); let ip = "1.1.1.1";
const go = async (m, p = "", body, key = K, o = O) => { const r = await fetch(B + p, { method: m, headers: { origin: o, "x-key": key, "cf-connecting-ip": ip }, body: body && JSON.stringify({ fw: "rift", ...body }) }); return [r.status, await r.json()]; };
const mk = (type, x) => { const d = new Uint8Array(364); d.set([0, 0, 0, 3, 0, 0xBE, 0xEF, 0xBA, 0xCE]); d.set([0xBA, 0xCE, 0xF0, 0x0C], 360); d[249] = type; d[100] = x; return Buffer.from(d).toString("base64"); };
try {
  let [s, r] = await go("POST", "", { name: " Rust\u202e <b>x</b> ", player: "Ana", note: "n", data: mk(18, 1) }); assert.equal(s, 200); assert.equal(r.name, "Rust <b>x</b>"); const id = r.id;
  assert.equal((await go("POST", "", { name: "x", player: "ana", data: mk(18, 2) }, K2))[0], 409, "a taken name");
  assert.equal((await go("POST", "", { name: "x", player: "Bo", data: mk(18, 1) }, K2))[0], 409, "the same patch twice");
  assert.equal((await go("POST", "", { name: "x", player: "Bo", data: mk(9, 1) }, K2))[0], 400, "a sample machine");
  assert.equal((await go("POST", "", { name: "x", player: "Bo", data: "AAAA" }, K2))[0], 400); assert.equal((await go("POST", "", { name: "x", player: "Bo", data: 5 }, K2))[0], 400); assert.equal((await go("POST", "", null, K2))[0], 400);
  assert.equal((await go("POST", "", { name: "x", player: "Bo", data: mk(18, 3) }, "zz"))[0], 400); assert.equal((await go("POST", "", { name: "x", player: "Bo", data: mk(18, 3) }, K2, "https://evil.example"))[0], 403);
  const L = (await go("GET"))[1].patches; assert.equal(L.length, 1); assert(!("data" in L[0]) && !("owner" in L[0]));
  assert.equal((await go("GET", "/" + id))[1].data, mk(18, 1)); await go("POST", `/${id}/loaded`); await go("POST", `/${id}/loaded`); assert.equal((await go("GET"))[1].patches[0].loads, 1);
  assert.equal((await go("DELETE", "/" + id, null, K2))[0], 403); assert.equal((await go("DELETE", "/" + id))[0], 200); assert.equal((await go("GET", "/" + id))[0], 404);
  ip = "2.2.2.2"; assert.equal((await go("POST", "", { name: "x", player: "Ana", fw: "mk2", data: mk(29, 9) }))[0], 400, "STRATA from DN2 mk2"); assert.equal((await go("POST", "", { name: "x", player: "Ana", fw: "zz", data: mk(3, 9) }))[0], 400); let n = 0; for (let i = 0; i < 14; i++) if ((await go("POST", "", { name: "p" + i, player: "Ana", data: mk(3, i + 20) }))[0] === 200) n++; assert.equal(n, 12, "the hourly limit");
  console.log("mycel store: all checks pass");
} finally { c.kill(); }

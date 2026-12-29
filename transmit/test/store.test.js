const test = require("node:test"), assert = require("node:assert"), DN2 = require("../src/core.js"), { Link, Drive, Cancelled } = require("../src/link.js"), { Store, BANKS } = require("../src/store.js"), Sim = require("../src/sim.js");
Link.PAUSE = 5; Link.HELLO_MS = 20; const once = Store.prototype.once; Store.prototype.once = function (c, p, t) { return once.call(this, c, p, Math.min(t || 25, 25)); };
async function rig(o = {}) { const sim = new Sim(o).fillStore(), link = new Link(sim), d = new Drive(link), s = new Store(link); await d.hello(); return { sim, link, d, s }; }
test("the lists: projects, banks, empty ones, slots kept", async () => {
  const { s } = await rig(); const p = await s.items("projects"); assert.deepEqual(p.map(i => [i.slot, i.name]), [[1, "FIRST LIGHT"], [2, "TAPE ROOM"], [17, "LIVE SET"]]);
  assert.equal((await s.items("presets", "A")).length, 24); assert.equal((await s.items("presets", "H")).length, 0); assert.equal((await s.items("kits", "A"))[0].name, "KIT A1"); assert.equal(await s.os(), "1.11");
  assert.deepEqual((await s.list("/soundbanks")).map(x => x.name), BANKS);
});
test("every object comes back bit for bit, the sample link used between", async () => {
  const { s, sim, d } = await rig(); for (const [k, b, p] of [["projects", "", "/projects"], ["presets", "B", "/soundbanks/B"], ["kits", "C", "/kits/C"]]) for (const i of await s.items(k, b)) { const g = await s.pull(i); assert.deepEqual(g.bytes, sim.st[p].get(i.slot)[1]); assert.equal(g.sure, "end"); await d.hello(); }
  assert.equal(sim.job, null, "every read closed"); assert.ok(!sim.wrote, "nothing but reads was sent");
});
test("lost answers: started over, still right", async () => {
  const { s, sim } = await rig(); const i = (await s.items("projects"))[0]; let q = 0; const f = sim.send; sim.send = function (x) { if (x[4] === 0x10 && ++q === 6) return; return f.call(this, x); }; assert.deepEqual((await s.pull(i)).bytes, sim.st["/projects"].get(1)[1]);
});
test("no end marker: read twice, kept only when both agree", async () => {
  const { s, sim } = await rig(); const i = (await s.items("presets", "A"))[0]; sim.noend = true; assert.equal((await s.pull(i)).sure, "twice"); sim.flip = true; await assert.rejects(s.pull(i), /differently twice/);
});
test("a list cut short is refused, not taken for a small one", async () => { const { s, sim } = await rig(); sim.cut = true; await assert.rejects(s.items("presets", "A"), /cut short|damaged/); });
test("a refusal says why; a cancel closes the read", async () => {
  const { s, sim } = await rig(); await assert.rejects(s.pull({ kind: "kits", bank: "A", slot: 99 }), /could not resolve/i); const cancel = { now: false }; await assert.rejects(s.pull((await s.items("projects"))[0], { cancel, progress: () => { cancel.now = true; } }), Cancelled); assert.equal(sim.job, null);
});
test("the file: a ZIP with a manifest and the object, unchanged", async () => {
  const { s } = await rig(); const i = (await s.items("projects"))[2], g = await s.pull(i), z = DN2.zipRead(Store.pack(i, g.bytes, "1.11", { family: "rift", version: "0.62-t18" })); const m = JSON.parse(new TextDecoder().decode(z.get("manifest.json")));
  assert.equal(m.FileType, "Project"); assert.deepEqual(m.ProductType, ["43"]); assert.equal(m.Transmit.firmware.version, "0.62-t18"); assert.deepEqual(new Uint8Array(z.get(m.Payload)), g.bytes); assert.equal(Store.fileName(i), "017 LIVE SET.dn2prj");
});
test("parts count from 1, as on the instrument: 0 is an empty answer with junk", async () => {
  const { s, sim } = await rig(), i = (await s.items("projects"))[0], o = await s.ask(0x54, [...Buffer.from("/projects/1\0"), 0, 0, 0x20, 0, 1]), job = o.slice(6, 10), n = b => (b[23] << 24 | b[24] << 16 | b[25] << 8 | b[26]) >>> 0, seq = b => (b[10] << 24 | b[11] << 16 | b[12] << 8 | b[13]) >>> 0;
  const z = await s.ask(0x55, [...job, 0, 0, 0, 0]); assert.equal(n(z), 0); assert.notEqual(seq(z), 0); const a = await s.ask(0x55, [...job, 0, 0, 0, 1]); assert.equal(seq(a), 1); assert.equal(n(a), 8192);
  await assert.rejects(s.ask(0x55, [...job, 0, 0, 0, 5]), /sequence/); assert.deepEqual((await s.pull(i)).bytes, sim.st["/projects"].get(1)[1], "a read left open does not stop the next one");
});

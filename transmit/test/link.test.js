const test = require("node:test"), assert = require("node:assert"), DN2 = require("../src/core.js"), { Link, Drive, Cancelled } = require("../src/link.js"), Sim = require("../src/sim.js");
Link.PAUSE = 5; Link.HELLO_MS = 20;
const noise = n => Uint8Array.from({ length: n }, (_, i) => (i * 7919 + (i >> 5) * 31) & 255);
async function rig(o = {}) { const sim = new Sim(o); const f = sim.folder(-1, "DRUMS"), g = sim.folder(f, "KICKS"); sim.add(f, "SNARE 1", noise(3000)); sim.add(g, "A KICK WITH A LONG NAME THAT GOES ON", noise(70000), 0.91875); sim.add(1, "REC001", noise(900));
  const link = new Link(sim), d = new Drive(link); await d.hello(); await d.read(); return { sim, link, d, f, g }; }
/* a fast clock: lost answers time out at once */
const fast = Link.prototype.once; Link.prototype.once = function (c, p, t) { return fast.call(this, c, p, Math.min(t, 25)); };

test("reads the library: folders, parents, whole names, room", async () => {
  const { d, f, g } = await rig(); assert.equal(d.path(g), "DRUMS/KICKS"); assert.equal(d.rows.size, 3);
  assert.equal(d.inside(g)[0].name, "A KICK WITH A LONG NAME THAT GOES ON".slice(0, 36)); assert.deepEqual(d.kids(f), [g]); assert.ok(d.free > 1e9);
});
test("exports bit for bit, its rate kept", async () => {
  const { d, sim, g } = await rig(); const e = await d.entry(d.inside(g)[0].k), b = await d.pull(e, { at: 0, body: new Uint8Array(e.bytes) });
  assert.deepEqual(b, sim.e.get(e.k).data); assert.equal(e.rate, 44100); const w = DN2.readWav(Drive.wav(e, b).buffer); assert.equal(w.frames.length, 35000);
});
test("a silent instrument: waits, and goes on from the same byte after a replug", async () => {
  const { d, sim, g, link } = await rig(); const quiet = []; link.on.quiet = q => { quiet.push(q); if (q) setTimeout(() => sim.replug(), 60); };
  sim.n = 0; sim.stall = 200; const e = await d.entry(d.inside(g)[0].k), at = []; const b = await d.pull(e, { at: 0, body: new Uint8Array(e.bytes) }, { progress: a => at.push(a) });
  assert.deepEqual(b, sim.e.get(e.k).data); assert.ok(link.stops >= 2); assert.ok(at.every((x, i) => !i || x > at[i - 1])); assert.equal(quiet.at(-1), false);
});
test("a send survives lost answers and stops", async () => {
  const { d, sim, f, link } = await rig(); link.on.quiet = q => { if (q) setTimeout(() => sim.replug(), 40); }; sim.n = 0; sim.stall = 60; sim.lose = 9; const data = noise(60000);
  const k = await d.push({ data, frames: 30000, rate: 48000, fmt: 1, name: "new one", folder: f }); assert.deepEqual(sim.e.get(k).data, data); assert.equal(d.rows.get(k).name, "NEW ONE"); assert.equal([...sim.e.values()].filter(e => e.name === "NEW ONE").length, 1);
});
test("a cancelled send leaves nothing behind and exports work after it", async () => {
  const { d, sim, f } = await rig(); const cancel = { now: false }, n = sim.e.size;
  await assert.rejects(d.push({ data: noise(40000), frames: 20000, rate: 48000, fmt: 1, name: "x", folder: f }, { cancel, progress: o => { if (o > 9000) cancel.now = true; } }), Cancelled);
  assert.equal(sim.e.size, n); assert.equal(sim.w, null); const e = await d.entry(0); await d.pull(e, { at: 0, body: new Uint8Array(e.bytes) });
});
test("cancel while it is silent", async () => { const { d, sim } = await rig(); sim.dead = true; const cancel = { now: false }; setTimeout(() => { cancel.now = true; }, 60); await assert.rejects(d.entry(0, cancel), Cancelled); });
test("folders: make, rename with everything in them, move, delete whole", async () => {
  const { d, sim, f, g } = await rig(); const n = await d.renameFolder(f, "perc"); assert.equal(d.path(g), "PERC/KICKS"); assert.equal(sim.fold[n], "PERC"); assert.equal(sim.par[g], n); assert.equal(sim.fold[f], "");
  await assert.rejects(d.renameFolder(g, "").then(() => {}), /needs a name/); const h = await d.makeFolder(-1, "other"); await d.moveFolder(g, h); assert.equal(d.path(g), "OTHER/KICKS");
  await d.removeFolder(h); assert.equal(sim.fold.filter(Boolean).length, 3); assert.equal(sim.e.size, 2); const fresh = new Drive(d.link); await fresh.hello(); await fresh.read(); assert.deepEqual(fresh.folders, d.folders); assert.deepEqual([...fresh.rows.keys()], [...d.rows.keys()]);
});
test("a name already there is refused before anything moves", async () => { const { d, sim, f } = await rig(); await d.makeFolder(-1, "PERC"); const was = JSON.stringify(sim.fold); await assert.rejects(d.renameFolder(f, "perc"), /already there/); assert.equal(JSON.stringify(sim.fold), was); });
test("a damaged export is refused", async () => { const { d, sim } = await rig(); sim.e.get(0).sum ^= 1; const e = await d.entry(0); await assert.rejects(d.pull(e, { at: 0, body: new Uint8Array(e.bytes) }), /did not match/); });
test("stereo: asked of the firmware once, sent and read back whole; refused by a mono one with nothing left behind", async () => {
  const { d, sim, f } = await rig(), n = sim.e.size; assert.equal(await d.stereo(), false); assert.equal(sim.w, null); assert.equal(sim.e.size, n);
  await assert.rejects(d.push({ data: noise(8000), frames: 2000, rate: 48000, fmt: 2, name: "st", folder: f }), /does not take/); assert.equal(sim.w, null); assert.equal(sim.e.size, n);
  sim.stereo = true; d.st = null; assert.equal(await d.stereo(), true); assert.equal(sim.w, null); assert.equal(sim.e.size, n); const data = noise(8000), k = await d.push({ data, frames: 2000, rate: 48000, fmt: 2, name: "st", folder: f });
  const e = await d.entry(k), b = await d.pull(e, { at: 0, body: new Uint8Array(e.bytes) }); assert.equal(e.bytes, 8000); assert.deepEqual(b, data); const w = DN2.readWav(Drive.wav(e, b).buffer); assert.equal(w.frames.length, 2000); assert.ok(w.L && w.R);
});
test("which firmware, and what it can do, by firmware and number", async () => {
  const { d } = await rig(); d.proto = 14; assert.equal(d.canRename, false, "off until it has run on a unit"); Drive.RENAME = true; for (const [n, fw, out, ren] of [[9, "", false, false], [11, "mk2", false, false], [12, "rift", true, false], [14, "rift", true, true], [99, "rift", true, true], [100, "mk2", true, false]]) { d.proto = n; assert.deepEqual([d.fw, d.canExport, d.canRename], [fw, out, ren], String(n)); } Drive.RENAME = false;
});
test("RENAME in place: a sample and a folder, nothing copied, refusals told plainly", async () => {
  const { d, sim, f } = await rig(); Drive.RENAME = true; sim.proto = d.proto = 14; const k = [...d.rows.keys()][0], n = sim.e.size, data = sim.e.get(k).data;
  await d.renameSample(k, "new kick"); assert.equal(sim.e.get(k).name, "NEW KICK"); assert.equal(d.rows.get(k).name, "NEW KICK"); assert.equal(sim.e.size, n); assert.equal(sim.e.get(k).data, data);
  assert.equal(await d.renameFolder(f, "perc"), f); assert.equal(sim.fold[f], "PERC"); assert.equal(d.folders[f], "PERC"); assert.equal(sim.renames, 2);
  await assert.rejects(d.renameSample(k, "  "), /needs a name/); await assert.rejects(d.renameSample(999, "X"), /no longer/); assert.equal(sim.renames, 2); Drive.RENAME = false;
});
test("folders counted before a send: needed, left, what fits, and the instrument agrees", async () => {
  const { d, sim, f, g } = await rig(); while (sim.fold.filter(x => !x).length > 3) sim.folder(-1, `FILL ${sim.fold.filter(x => !x).length}`); await d.read();
  assert.deepEqual(d.plan([{ at: -1, into: ["drums", "Kicks"] }, { at: g, into: [] }]), { need: 0, left: 3, fits: [true, true] });
  const w = [["PACK", "A"], ["pack", "a"], ["PACK", "B"], ["PACK", "C"], ["PACK"]].map(into => ({ at: f, into })); assert.deepEqual(d.plan(w), { need: 4, left: 3, fits: [true, true, true, false, true] });
  const p = await d.makeFolder(f, "PACK"); await d.makeFolder(p, "A"); await d.makeFolder(p, "B"); await assert.rejects(d.makeFolder(p, "C"), /128 at most/); assert.deepEqual(d.plan(w).fits, [true, true, true, false, true]);
});
test("a library of 250 folders: all of them read, filled, counted; the last one works", async () => {
  const { d, sim } = await rig(); sim.nf = 250; while (sim.fold.length < 250) { sim.fold.push(""); sim.par.push(-1); } await d.read();
  assert.equal(d.nf, 250); assert.equal(d.folders.length, 250); assert.equal(d.parents.length, 250); const free = sim.fold.filter(x => !x).length;
  assert.equal(d.plan([]).left, free); for (let i = 0; i < free - 1; i++) await d.makeFolder(-1, `F ${i}`);
  assert.equal(d.plan([{ at: -1, into: ["TOP", "UNDER"] }]).fits[0], false); const top = await d.makeFolder(-1, "TOP"); assert.equal(top, 249);
  await assert.rejects(d.makeFolder(top, "UNDER"), /250 at most/); await d.read(); assert.equal(d.folders[249], "TOP"); assert.equal(d.plan([]).left, 0);
});

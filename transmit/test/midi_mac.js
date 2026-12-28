/* A pretend Digitone on the Mac's own MIDI (virtual ports), with src/sim.js behind it, and the real window (no --demo) beside it.
 * node test/midi_mac.js <program> : each case starts the program and waits for its state line. Needs: npm i --no-save @julusian/midi playwright-core */
const { spawn } = require("node:child_process"), midi = require("@julusian/midi"), { chromium } = require("playwright-core"), Sim = require("../src/sim.js");
const sleep = ms => new Promise(r => setTimeout(r, ms)), app = process.argv.slice(2);
/* [what, the name of the port the app sends to, the name it hears from] */
const CASES = [["one name", "Elektron Digitone II", "Elektron Digitone II"], ["two names", "Digitone II MIDI IN", "Digitone II MIDI OUT"], ["another program's port first", "Elektron Digitone II", "Elektron Digitone II", "Digitone II Overbridge"]];
(async () => {
  let bad = 0, port = 9500;
  for (const [what, to, from, dead] of CASES) {
    const open = [], sim = new Sim({}); sim.add(sim.folder(-1, "DRUMS"), "SNARE", new Uint8Array(3000));
    if (dead) { const a = new midi.Input(), b = new midi.Output(); a.openVirtualPort(dead); b.openVirtualPort(dead); open.push(a, b); }
    const i = new midi.Input(), o = new midi.Output(); i.ignoreTypes(false, true, true); let n = 0;
    i.on("message", (t, m) => { if (m[0] === 0xF0) { n++; if (m.length > 7 && m[4] === 0x7D) sim.send(Uint8Array.from(m)); } }); sim.onmessage = d => o.sendMessage(Array.from(d));
    i.openVirtualPort(to); o.openVirtualPort(from); open.push(i, o); await sleep(500);
    const p = spawn(app[0], [...app.slice(1), `--remote-debugging-port=${++port}`], { stdio: "ignore" }); let s = "", log = "";
    try {
      let b; for (let k = 0; k < 80 && !b; k++) { try { b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (e) { await sleep(500); } }
      const g = b.contexts()[0].pages()[0]; await g.waitForSelector("body[data-ready]", { timeout: 60000 });
      for (let k = 0; k < 40; k++) { s = (await g.innerText("#state")).trim(); if (/connected/i.test(s) && !/not connected/i.test(s)) break; await sleep(500); }
      log = await g.evaluate(() => document.querySelector("#log").textContent); const seen = await g.evaluate(() => [...document.querySelectorAll("#port option")].map(x => x.textContent));
      console.log(`${/connected/i.test(s) && !/not connected/i.test(s) ? "PASS" : (bad++, "FAIL")} ${what}: "${s}" | ports listed ${JSON.stringify(seen)} | questions heard ${n}\n${log}`);
    } catch (e) { bad++; console.log(`FAIL ${what}: ${e.message}`); }
    p.kill("SIGKILL"); await sleep(1500); open.forEach(x => x.closePort()); await sleep(500);
  }
  process.exit(bad ? 1 : 0);
})();

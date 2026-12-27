"use strict";
/* Linux only: the app's MIDI road (Web MIDI over ALSA) to an ALSA client
 * named Digitone II that sends every SysEx back (midi_echo.py, running). They must come back whole. Run: xvfb-run electron --no-sandbox test/midi_linux.js */
const { app, BrowserWindow, session } = require("electron");
const page = `(async () => {
  const m = await navigator.requestMIDIAccess({ sysex: true }), ins = [...m.inputs.values()], outs = [...m.outputs.values()];
  const say = { ins: ins.map(p => p.name), outs: outs.map(p => p.name) }; const o = outs.find(p => /digitone/i.test(p.name));
  if (!o || !ins.some(p => /digitone/i.test(p.name))) return { ok: false, why: "no ports", ...say };
  const got = {}; for (const i of ins) { await i.open(); i.onmidimessage = e => { (got[i.name] = got[i.name] || []).push(...e.data); }; } await o.open();
  let good = 0; for (const n of [8, 300, 4096]) { for (const k in got) delete got[k]; const b = [0xf0, 0x7d, ...Array.from({ length: n }, (_, i) => (i * 37) & 127), 0xf7]; o.send(b);
    for (let t = 0; t < 100 && !Object.values(got).some(g => g.length >= b.length); t++) await new Promise(r => setTimeout(r, 50));
    if (Object.values(got).some(g => g.length === b.length && g.every((x, i) => x === b[i]))) good++; else say["short " + n] = Object.values(got).map(g => g.length); }
  return { ok: good === 3, good, out: o.name, ...say }; })()`;
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((w, p, done) => done(true)); session.defaultSession.setPermissionCheckHandler(() => true);
  const w = new BrowserWindow({ show: false }); await w.loadFile(require("path").join(__dirname, "../src/art/../index.html"), { query: { demo: "1" } }).catch(() => {});
  const r = await w.webContents.executeJavaScript(page, true).catch(e => ({ ok: false, why: String(e) })); console.log((r.ok ? "PASS" : "FAIL") + " MIDI " + JSON.stringify(r)); app.exit(r.ok ? 0 : 1);
});

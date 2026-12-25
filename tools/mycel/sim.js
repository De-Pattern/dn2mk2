/* A simulated Digitone II for the page's tests: preset messages and HELLO as the instrument answers them. window.SIM = {fw, tracks, notes, log}. */
(() => {
  const mk = (type, name, x) => { const d = new Uint8Array(364); d.set([0, 0, 0, 3, 0, 0xBE, 0xEF, 0xBA, 0xCE]); d.set([0xBA, 0xCE, 0xF0, 0x0C], 360); d.set([...name].map(c => c.charCodeAt(0)), 17); d[249] = type; d[120] = x; return d; };
  const S = window.SIM = { proto: 13, notes: [], log: [], tracks: Array.from({ length: 16 }, (_, i) => mk([18, 9, 20, 3][i % 4], "SOUND " + (i + 1), Math.floor(Math.random() * 256))), mk };
  const pack = d => { const o = []; for (let i = 0; i < d.length; i += 7) { const g = [...d.slice(i, i + 7)]; let h = 0; g.forEach((b, k) => { if (b & 128) h |= 1 << (6 - k); }); o.push(h, ...g.map(b => b & 127)); } return o; };
  const unpack = d => { const o = []; for (let i = 0; i < d.length; i += 8) for (let k = 1; k < 8 && i + k < d.length; k++) o.push(d[i + k] | ((d[i] << k) & 128)); return o; };
  const inp = { id: "i", name: "Elektron Digitone II", state: "connected" }, out = { id: "o", name: "Elektron Digitone II", state: "connected", send(m) {
    m = [...m]; if (m[0] !== 0xF0) { S.notes.push(m.join()); return; } const rep = b => setTimeout(() => inp.onmidimessage && inp.onmidimessage({ data: Uint8Array.from(b) }), 15);
    if (m[4] === 0x7D) { const q = unpack(m.slice(6, -1)); if (S.proto) rep([...m.slice(0, 6), ...pack([q[0], q[1], q[2] | 0x80, 0, S.proto >> 8, S.proto & 255, ...new Array(20).fill(0)]), 0xF7]); return; }
    const p = m.slice(10, -5), sum = p.reduce((a, b) => a + b, 0) & 0x3FFF; if (m[7] !== 1 || m[8] !== 1 || ((m[m.length - 5] << 7) | m[m.length - 4]) !== sum) { S.log.push("bad"); return; }
    S.log.push(m[6].toString(16) + ":" + m[9]);
    if (m[6] === 0x6B) { if (S.dump) return; const k = pack(S.tracks[m[9]]), s = k.reduce((a, b) => a + b, 0) & 0x3FFF, n = k.length + 5; rep([0xF0, 0, 0x20, 0x3C, 0x15, 0, 0x5B, 1, 1, m[9], ...k, s >> 7, s & 127, n >> 7, n & 127, 0xF7]); }
    else if (m[6] === 0x5B) S.tracks[m[9]] = Uint8Array.from(unpack(p));
    else throw new Error("the page sent " + m[6].toString(16));
  } };
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => ({ inputs: new Map([["i", inp]]), outputs: new Map([["o", out]]), sysexEnabled: true }) });
})();

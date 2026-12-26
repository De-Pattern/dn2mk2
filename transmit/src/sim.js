/* A simulated Digitone: the +Drive library's side of the sample link, written from csrc/sampler/lib.c (link 12).
 * For the tests and the demo window. stall: goes silent after that many questions, until replug(). lose: drops one answer in n. */
(function (root, make) { if (typeof module !== "undefined" && module.exports) module.exports = make(require("./core.js")); else root.SIM = make(DN2); })(this, (DN2) => {
  const CAP = 16384, NAME = 36, FB = 32;
  return class Sim {
    constructor({ stereo = false, proto = 12, stall = 0, lose = 0, delay = 0, sectors = 0x2000000 } = {}) {
      Object.assign(this, { stereo, proto, stall, lose, delay, sectors, n: 0, dead: false, onmessage: null, reopens: 0 });
      this.nf = 128; this.fold = Array(this.nf).fill(""); this.par = Array(this.nf).fill(-1); this.fold[0] = "INCOMING"; this.fold[1] = "RECORDED";
      this.e = new Map(); this.w = null; this.next = 4096;
    }
    folder(parent, name) { let f = this.fold.findIndex((x, g) => x === name && this.par[g] === parent); if (f < 0) { f = this.fold.findIndex(x => !x); if (f < 0) return -1; this.fold[f] = name; this.par[f] = parent; } return f; }
    add(folder, name, data, ratio = 1, fmt = 1) { let k = 0; while (this.e.has(k)) k++; const frames = data.length / (fmt === 2 ? 4 : 2); this.e.set(k, { frames, folder, name, data, ratio, fmt, sum: DN2.adler(data), sector: this.next }); this.next += Math.ceil(data.length / 512); return k; }
    depth(f) { let d = 0; for (let g = f; g >= 0; g = this.par[g]) d++; return d; }
    replug() { this.dead = false; this.n = 0; }
    async reopen() { this.reopens++; return true; }
    send(sx) {
      const u = DN2.unpack7(Array.from(sx).slice(6, -1)), cmd = u[2];
      if (this.stall && ++this.n > this.stall) this.dead = true;
      if (this.dead) return;
      const [st, pay] = this.answer(cmd, u.slice(3));
      if (this.lose && Math.floor(Math.random() * this.lose) === 0) return;
      const out = Uint8Array.from([...DN2.C.HEADER, ...DN2.pack7([u[0], u[1], cmd | 0x80, st, ...pay]), 0xF7]);
      const go = () => this.onmessage && this.onmessage(out); this.delay ? setTimeout(go, this.delay) : queueMicrotask(go);
    }
    answer(cmd, a) {
      const le = DN2.le32, u32 = o => (a[o] | a[o + 1] << 8 | a[o + 2] << 16 | a[o + 3] << 24) >>> 0, k16 = () => a[0] | a[1] << 8;
      const txt = (s, from, n) => Array.from({ length: n }, (_, i) => s.charCodeAt(from + i) || 0);
      const s = b => { const z = b.indexOf(0); return String.fromCharCode(...(z < 0 ? b : b.slice(0, z))); };
      switch (cmd) {
        case 1: return [0, [0, this.proto, ...Array(20).fill(0)]];
        case 16: return [0, [...le(2), ...le(CAP), ...le(this.e.size), ...le(this.sectors), ...le(4096), ...le(this.nf)]];
        case 23: return [0, [0, 1, 2, 3].flatMap(j => txt(this.fold[a[0] + j] || "", 0, 24))];
        case 35: return [0, [0, 1, 2, 3].flatMap(j => txt(this.fold[a[0] + j] || "", 24, 7))];
        case 31: return [0, [6, ...Array.from({ length: 64 }, (_, i) => { const f = (a[0] || 0) + i; return f < this.nf && this.par[f] >= 0 ? this.par[f] : 255; })]];
        case 21: return [0, [...le(this.e.size), ...[0, 1, 2, 3].flatMap(j => { const k = k16() + j, e = this.e.get(k); return [k & 255, k >> 8, ...le(e ? e.frames : 0), e ? e.folder : 255, ...txt(e ? e.name : "", 0, 24)]; })]];
        case 34: return [0, [...le(this.e.size), ...[0, 1, 2, 3].flatMap(j => { const k = k16() + j, e = this.e.get(k); return [k & 255, k >> 8, ...txt(e ? e.name : "", 24, 12)]; })]];
        case 30: {
          const p = a[0] === 255 ? -1 : a[0], nm = s(a.slice(1, FB));
          if (!nm || (p >= 0 && !this.fold[p])) return [1, [255, 0]];
          if (p >= 0 && this.depth(p) >= 6) return [0, [p, 2]];
          const had = this.fold.some((x, g) => x === nm && this.par[g] === p), f = this.folder(p, nm); return f < 0 ? [1, [255, 0]] : [0, [f, had ? 0 : 1]];
        }
        case 18: {
          const frames = u32(0), fmt = a[4], folder = a[5]; if (!frames || !this.fold[folder]) return [2, []];
          const d = new DataView(Uint8Array.from(a.slice(6, 10)).buffer);
          let k = 0; while (this.e.has(k)) k++;
          this.w = { k, frames, fmt, folder, ratio: d.getFloat32(0, true), name: s(a.slice(10)).slice(0, NAME - 1), at: 0, data: new Uint8Array(frames * (fmt === 2 && this.stereo ? 4 : 2)) }; return [0, [...le(k), ...le(this.next)]];
        }
        case 19: {
          const at = u32(0), d = a.slice(4), w = this.w;
          if (!w || at !== w.at || d.length > w.data.length - w.at) return [1, le(w ? w.at : 0)];
          w.data.set(d, at); w.at += d.length; return [0, le(w.at)];
        }
        case 20: { const w = this.w; this.w = null; if (!w || a.length < 4 || w.at !== w.data.length || u32(0) !== DN2.adler(w.data)) return [1, []]; const k = this.add(w.folder, w.name, w.data, w.ratio, w.fmt); return [0, le(k)]; }
        case 22: return this.e.delete(k16()) ? [0, []] : [1, []];
        case 26: { const f = a[0]; if (f < 2 || !this.fold[f] || [...this.e.values()].some(e => e.folder === f) || this.par.includes(f)) return [1, []]; this.fold[f] = ""; this.par[f] = -1; return [0, []]; }
        case 32: { const e = this.e.get(k16()); if (!e || !this.fold[a[2]]) return [1, []]; e.folder = a[2]; return [0, []]; }
        case 33: {
          const f = a[0], p = a[1] === 255 ? -1 : a[1]; if (f < 2 || !this.fold[f]) return [1, []]; if (this.par[f] === p) return [0, []];
          for (let g = p; g >= 0; g = this.par[g]) if (g === f) return [1, []];
          if (this.fold.some((x, g) => x === this.fold[f] && this.par[g] === p) || (p >= 0 && this.fold[f].length > 30)) return [1, []];
          this.par[f] = p; return [0, []];
        }
        case 41: case 42: {
          if (this.proto < 14 || this.proto > 99) return [2, []];
          const dir = cmd === 42, f = a[0], e = dir ? null : this.e.get(k16()), b = a.slice(dir ? 1 : 2), nm = String.fromCharCode(...b); if (dir ? !this.fold[f] : !e) return [1, []];
          if (dir && f < 2) return [5, []];
          if (!b.length || b.length > (dir ? (this.par[f] < 0 ? 31 : 30) : 35) || b[0] === 32 || b.some(c => c < 32 || c > 126 || (dir && c === 47))) return [6, []];
          if (dir ? this.fold.some((x, g) => g !== f && x === nm && this.par[g] === this.par[f]) : [...this.e.values()].some(x => x !== e && x.folder === e.folder && x.name === nm)) return [4, []];
          this.renames = (this.renames || 0) + 1; if (dir) this.fold[f] = nm; else e.name = nm; return [0, []];
        }
        case 39: {
          const e = this.e.get(k16()); if (!e || this.proto < 12) return [this.proto < 12 ? 2 : 1, []];
          const b = new Uint8Array(64), d = new DataView(b.buffer); d.setUint32(0, e.sector, true); d.setUint32(4, e.frames, true); d.setFloat32(8, e.ratio, true); b[12] = e.fmt; b[13] = e.folder; d.setUint32(16, e.sum, true); d.setUint32(20, Math.ceil(e.data.length / 512), true);
          txt(e.name, 0, 35).forEach((c, i) => { b[24 + i] = c; }); return [0, [...b]];
        }
        case 38: { const e = this.e.get(k16()), o = u32(2); if (!e || this.w || o >= e.data.length) return [1, []]; return [0, [...e.data.subarray(o, Math.min(o + Math.min(128, 512 - o % 512), e.data.length))]]; }
        default: return [2, []];
      }
    }
  };
});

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
    /* the instrument's own store, as Elektron Transfer sees it. cut: an answer to a list loses its end; flip: one read in two differs */
    fillStore() {
      const obj = (n, seed) => { const b = new Uint8Array(31 + n + 12), v = new DataView(b.buffer); v.setUint32(0, 0xAC11D303); b[4] = 2; v.setUint32(25, n); b[29] = 1; b[30] = 12; for (let i = 0; i < n; i++) b[31 + i] = (i * seed + (i >> 6)) & 255; v.setUint32(31 + n, DN2.crc32(b.subarray(31, 31 + n))); v.setUint32(35 + n, 12); v.setUint32(39 + n, 0xAAA1DAAA); return b; };
      this.st = { "/projects": new Map([[1, ["FIRST LIGHT", obj(90000, 7)]], [2, ["TAPE ROOM", obj(41000, 11)]], [17, ["LIVE SET", obj(8161, 13)]]]) };
      for (const [r, per, n] of [["/soundbanks", 24, 330], ["/kits", 3, 10752]]) for (const [x, b] of [..."ABCDEFGH"].entries()) this.st[`${r}/${b}`] = new Map(Array.from({ length: x > 2 ? 0 : per - 5 * x > 0 ? per - 5 * x : 0 }, (_, i) => [i + 1 + (i > 3 ? 2 : 0), [`${r[1] === "s" ? "PATCH" : "KIT"} ${b}${i + 1}`, obj(n + i, 5 + i)]]));
      this.job = null; this.jobs = 0; return this;
    }
    stock(u) {
      const b32 = v => [v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255], rd = o => (u[o] << 24 | u[o + 1] << 16 | u[o + 2] << 8 | u[o + 3]) >>> 0, z = s => [...s].map(c => c.charCodeAt(0)).concat(0), path = () => { let s = "", o = 5; for (; u[o]; o++) s += String.fromCharCode(u[o]); return [s, o + 1]; };
      const no = t => [0, ...z(t)];
      switch (u[4]) {
        case 0x02: return [1, ...z("0051").slice(0, 4), ...z("1.11")];
        case 0x53: {
          const [p] = path(), m = this.st && this.st[p]; if (p === "/soundbanks" || p === "/kits") return [1, ...Array(12).fill(0), ...[..."ABCDEFGH"].flatMap(b => [...z(b), 1, 1, ...b32(this.st[`${p}/${b}`].size)])];
          if (!m) return no("Error: Could not resolve path"); const out = [1, ...Array(12).fill(0), ...[...m].flatMap(([k, [n, d]]) => [...z(n), 0, 2, ...b32(k), ...b32(p === "/projects" ? 16777216 : 1024), 0, 0x7E, 1, 1])]; return this.cut ? out.slice(0, -5) : out;
        }
        case 0x54: { const [p, o] = path(), at = p.lastIndexOf("/"), e = this.st && this.st[p.slice(0, at)]?.get(+p.slice(at + 1)); if (!e) return no("Error: Could not resolve path"); this.job = { id: ++this.jobs, at: 0, d: e[1].slice(), form: u[o + 4] }; if (this.flip && this.jobs % 2) this.job.d[40] ^= 1; if (this.noend) this.job.d[this.job.d.length - 1] ^= 1; return [1, ...b32(this.job.id), ...b32(8192), 1]; }
        /* as OS 1.11 does it (0x401287de): parts count from 1; the number of the last part again gives that part again, and its number and share are not filled in, so they are junk; 0 on a new job is that, with nothing in it */
        case 0x55: {
          const j = this.job, n = rd(9); if (!j) return no("File transfer is not active"); if (j.at * 8192 >= j.d.length) return no("File transfer is complete"); if (rd(5) !== j.id) return no("Invalid job id"); if (n !== j.at && n !== j.at + 1) return no("Invalid sequence number");
          const again = n === j.at; j.at = n; const d = n ? j.d.subarray((n - 1) * 8192, n * 8192) : j.d.subarray(0, 0), last = n * 8192 >= j.d.length, junk = 0x40231969;
          return [1, ...b32(j.id), ...b32(again ? junk : n), ...b32(again ? junk : Math.floor(1000 * Math.min(j.d.length, n * 8192) / j.d.length)), last ? 1 : 0, ...b32(DN2.crc32(d)), ...b32(d.length), ...d];
        }
        case 0x56: { const j = this.job; if (!j) return no("No active transfer job"); this.job = null; return j.at * 8192 >= j.d.length ? [1, ...b32(j.id), ...b32(j.d.length)] : no("Reader did not complete"); }
        default: this.wrote = true; return no("not here");
      }
    }
    replug() { this.dead = false; this.n = 0; }
    async reopen() { this.reopens++; return true; }
    send(sx) {
      const u = DN2.unpack7(Array.from(sx).slice(6, -1)), cmd = u[2], own = sx[4] === 0x10;
      if (this.stall && ++this.n > this.stall) this.dead = true;
      if (this.dead) return;
      if (own) { const a = this.stock(u); if (this.lose && Math.floor(Math.random() * this.lose) === 0) return; const r = Uint8Array.from([0xF0, 0, 0x20, 0x3C, 0x10, 0, ...DN2.pack7([9, 9, u[0], u[1], u[4] | 0x80, ...a]), 0xF7]); return void queueMicrotask(() => this.onmessage && this.onmessage(r)); }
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

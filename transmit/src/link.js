/* The sample link over MIDI: one question at a time, lost answers asked again, a silent
 * instrument waited for (a replugged cable is picked up) and the work carried on from the same byte. */
(function (root, make) { if (typeof module !== "undefined" && module.exports) module.exports = make(require("./core.js")); else root.LINK = make(DN2); })(this, (DN2) => {
  const C = DN2.C, L = C.LIB;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  class Lost extends Error {}
  class Refused extends Error { constructor(cmd, status, payload) { super(`refused (command ${cmd}, status ${status})`); this.status = status; this.payload = payload; } }
  class Cancelled extends Error { constructor() { super("cancelled"); } }

  /* io: { send(Uint8Array), reopen(): Promise<bool>, onmessage: set by us } */
  class Link {
    constructor(io, on = {}) {
      this.io = io; this.on = on; this.seq = 0x300; this.waiting = null; this.chain = Promise.resolve();
      this.gentle = false; this.quiet = false; this.stops = 0;
      this.stock = null;                                     // the instrument's own answers go to store.js
      io.onmessage = data => {
        if (data[4] === 0x10) { if (this.stock) this.stock(data); return; }
        const r = DN2.parse(data), w = this.waiting;
        if (r && w && r.seq === w.seq && r.cmd === (w.cmd | 0x80)) { this.waiting = null; clearTimeout(w.timer); w.resolve(r); }
      };
    }
    once(cmd, payload, timeout) {
      return new Promise((resolve, reject) => {
        const seq = this.seq = ((this.seq + 1) & 0xFFFF) || 1;
        const timer = setTimeout(() => { this.waiting = null; reject(new Lost("no answer from the instrument")); }, timeout);
        this.waiting = { seq, cmd, timer, resolve };
        try { this.io.send(DN2.request(seq, cmd, payload)); } catch (e) { clearTimeout(timer); this.waiting = null; reject(new Lost(String(e.message || e))); }
      });
    }
    /* one at a time, whoever asks */
    turn(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }
    async raw(cmd, payload = [], timeout = 3000, tries = 2) {
      for (let t = 1; ; t++) { try { return await this.once(cmd, payload, timeout); } catch (e) { if (t >= tries) throw e; } }
    }
    /* wait until it speaks again: reopen the port each third try, for as long as it takes */
    async back(cancel) {
      this.stops++; this.gentle = true; this.quiet = true; this.on.quiet && this.on.quiet(true);
      try {
        for (let n = 1; ; n++) {
          if (cancel && cancel.now) throw new Cancelled();
          await sleep(Link.PAUSE);
          if (n % 3 === 0) { try { await this.io.reopen(); } catch (e) { /* the next round */ } }
          try { await this.once(C.CMD.HELLO, [], Link.HELLO_MS); return; } catch (e) { if (!(e instanceof Lost)) throw e; }
        }
      } finally { this.quiet = false; this.on.quiet && this.on.quiet(false); }
    }
    /* a question that may be asked twice without harm */
    ask(cmd, payload = [], { timeout = 3000, cancel = null } = {}) {
      return this.turn(async () => {
        for (;;) {
          if (cancel && cancel.now) throw new Cancelled();
          try {
            const r = await this.raw(cmd, payload, timeout);
            if (this.gentle) await sleep(2);
            if (r.status) throw new Refused(cmd, r.status, r.payload);
            return r.payload;
          } catch (e) { if (!(e instanceof Lost)) throw e; await this.back(cancel); }
        }
      });
    }
    /* a change: asked once. Lost: the caller must look before it says it was done */
    change(cmd, payload, timeout = 12000) {
      return this.turn(async () => { const r = await this.once(cmd, payload, timeout); if (r.status) throw new Refused(cmd, r.status, r.payload); return r.payload; });
    }
  }
  Link.PAUSE = 1200; Link.HELLO_MS = 1800;

  const str = (p, o, n) => { let s = ""; for (let c = 0; c < n; c++) { const b = p[o + c]; if (!b) break; s += String.fromCharCode(b); } return s; };
  const bytesOf = (s, most) => [...String(s).toUpperCase()].map(ch => ch.charCodeAt(0)).map(c => c >= 32 && c < 127 ? c : 63).slice(0, most);
  const u16 = k => [k & 255, k >> 8];

  /* the +Drive's library as the instrument holds it, kept in step here */
  class Drive {
    constructor(link) { this.link = link; this.proto = 0; this.folders = []; this.parents = []; this.rows = new Map(); this.room = null; }
    async hello() {
      const p = await this.link.turn(() => this.link.raw(C.CMD.HELLO, [], 2000, 2));
      this.proto = (p.payload[0] << 8) | p.payload[1]; return this.proto;
    }
    /* which firmware, by HELLO's number (agreed 2026-12-25): 10, 11 and 100 up are DN2 mk2, 12 to 99 RIFT; under 10 either. Commands are looked for by firmware and number. */
    get fw() { return this.proto >= 100 ? "mk2" : this.proto >= 12 ? "rift" : this.proto >= 10 ? "mk2" : ""; }
    has(rift, mk2) { return this.fw === "rift" ? this.proto >= rift : this.fw === "mk2" && this.proto >= mk2; }
    get canExport() { return this.has(12, 100); }          // READ 38, ENTRY 39
    get canRename() { return Drive.RENAME && this.has(14, Infinity); }     // RENAME 41, 42: RIFT 0.62-t15 on; DN2 mk2 has none yet
    get canMove() { return this.proto >= 8; }
    async read(progress) {
      const ask = (c, p) => this.link.ask(c, p), ip = await ask(L.INFO), iw = o => (ip[o] | ip[o + 1] << 8 | ip[o + 2] << 16 | ip[o + 3] << 24) >>> 0;
      if (iw(0) !== 2) throw new Error("the +Drive library is not ready on the instrument");
      const nf = ip.length >= 24 && iw(20) > 64 && iw(20) <= 255 ? iw(20) : 64, cap = iw(4) >= 2048 && iw(4) <= 65536 ? iw(4) : 2048, total = iw(8);
      const folders = [], rows = new Map(); let parents = [];
      for (let f = 0; f < nf; f += 4) { const p = await ask(L.FOLDERS, [f]); for (let j = 0; j < 4; j++) folders.push(str(p, 24 * j, 24)); }
      for (let k = 0; k < cap && rows.size < total; k += 4) {
        DN2.libList(await ask(L.LIST, u16(k))).rows.forEach(e => { if (e.frames) rows.set(e.k, e); });
        progress && progress(rows.size, total);
      }
      if (this.proto >= 9) {
        const seen = new Set();
        for (const e of rows.values()) {
          if (e.name.length < 24 || seen.has(e.k)) continue;
          const p = await ask(L.TAILS, u16(e.k));
          for (let j = 0; j < 4; j++) { const o = 4 + 14 * j, k = p[o] | p[o + 1] << 8, r = rows.get(k); seen.add(k); if (r && r.name.length === 24) r.name += str(p, o + 2, 12); }
        }
        for (let f = 0; f < nf; f += 4) {
          if (!folders.slice(f, f + 4).some(x => x.length >= 24)) continue;
          const p = await ask(L.FTAILS, [f]);
          for (let j = 0; j < 4; j++) if (folders[f + j].length >= 24) folders[f + j] += str(p, 7 * j, 7);
        }
      }
      for (let f = 0; f < nf && this.proto >= 7; f += 64) parents.push(...DN2.libTree(await ask(L.TREE, [f])).parents);
      while (parents.length < nf) parents.push(-1);
      folders.length = nf;   // asked for four at a time: 250 is not a multiple of four
      this.nf = nf; this.folders = folders; this.parents = parents.slice(0, nf); this.rows = rows;
      this.space = iw(12) > iw(16) ? (iw(12) - iw(16)) * 512 : null;
    }
    static RENAME = false;                                 // off until a rename has run on a real Digitone
    static size(e) { return Math.ceil(e.frames * 2 / 512) * 512; }
    get free() { if (this.space == null) return null; let u = 0; for (const e of this.rows.values()) u += Drive.size(e); return Math.max(0, this.space - u); }
    named(f) { return f >= 0 && !!this.folders[f]; }
    kids(f) { const o = []; this.folders.forEach((n, g) => { if (n && this.parents[g] === f) o.push(g); }); return o; }
    inside(f) { return [...this.rows.values()].filter(e => e.folder === f); }
    chain(f) { const c = []; for (let g = f, n = 0; g >= 0 && n < 8; g = this.parents[g], n++) c.unshift(g); return c; }
    path(f) { return f < 0 ? "+DRIVE" : this.chain(f).map(g => this.folders[g]).join("/"); }
    under(g, f) { return this.chain(g).includes(f); }
    tree(f) { return [f, ...this.kids(f).flatMap(g => this.tree(g))]; }

    /* the folders these files still need, taken in order against the free places. wants: [{ at, into }], -> { need, left, fits: [true or false] } */
    plan(wants) {
      let left = this.folders.filter((n, f) => f > 1 && !n).length, need = 0; const room = left, made = new Set(), all = new Set();
      const fits = wants.map(({ at, into }) => {
        let f = at, key = String(at), deep = at < 0 ? 0 : this.chain(at).length; const mine = [];
        for (const n of into) {
          if (++deep > 6) break;                             // the instrument refuses these: no place taken
          const nm = String.fromCharCode(...bytesOf(n.replace(/\//g, " ").trim(), deep === 1 ? 31 : 30)), g = f == null ? undefined : this.kids(f).find(x => this.folders[x] === nm);
          f = g == null ? null : g; key = f == null ? `${key}/${nm}` : String(f); if (f == null) mine.push(key);
        }
        mine.forEach(k => all.add(k)); const more = mine.filter(k => !made.has(k)); if (more.length > left) return false;
        more.forEach(k => made.add(k)); left -= more.length; return true;
      });
      need = all.size; return { need, left: room, fits };
    }
    async makeFolder(parent, name) {
      const b = bytesOf(name.replace(/\//g, " ").trim(), parent < 0 ? 31 : 30);
      if (!b.length) throw new Error("a folder needs a name");
      const nm = String.fromCharCode(...b);
      const p = await this.link.ask(L.FOLDER_IN, [parent < 0 ? 0xFF : parent, ...b], { timeout: 10000 }).catch(e => { throw e instanceof Refused ? new Error(`the instrument has no room for another folder (${this.nf} at most)`) : e; });
      if (p[1] & 2) throw new Error("folders go six levels deep at most");
      this.folders[p[0]] = nm; this.parents[p[0]] = parent; return p[0];
    }
    async moveSample(k, f) { await this.link.ask(L.MOVE, [...u16(k), f], { timeout: 10000 }); this.rows.get(k).folder = f; }
    async moveFolder(f, to) { await this.link.ask(L.MOVE_FOLDER, [f, to < 0 ? 0xFF : to], { timeout: 10000 }); this.parents[f] = to; }
    async removeSample(k) { await this.link.change(L.DELETE, u16(k)); this.rows.delete(k); }
    async dropFolder(f) { await this.link.change(L.DROP, [f]); this.folders[f] = ""; this.parents[f] = -1; }
    async removeFolder(f, step) {
      for (const g of this.tree(f).reverse()) { for (const e of this.inside(g)) { step && step(e.name); await this.removeSample(e.k); } if (g >= 2) await this.dropFolder(g); }
    }
    /* in place, one sector written: an answer lost is asked again (the name it already has: done) */
    async renamed(cmd, head, name) {
      await this.link.ask(cmd, [...head, ...bytesOf(name, 35)], { timeout: 10000 }).catch(e => { if (!(e instanceof Refused)) throw e;
        throw new Error({ 1: "it is no longer on the +Drive: press F5", 3: "the +Drive refused the change, so the old name stays", 4: `${name} is already there`, 5: "INCOMING and RECORDED keep their names", 6: "that name can't be used" }[e.status] || e.message); });
    }
    async renameSample(k, name) {
      const nm = String.fromCharCode(...bytesOf(name.trim(), 35)); if (!nm) throw new Error("a sample needs a name");
      await this.renamed(41, u16(k), nm); this.rows.get(k).name = nm;
    }
    /* before RENAME: a new folder, everything moved into it, the old one dropped */
    async renameFolder(f, name) {
      const nm = String.fromCharCode(...bytesOf(name.replace(/\//g, " ").trim(), this.parents[f] < 0 ? 31 : 30)), at = this.parents[f];
      if (nm === this.folders[f]) return f;
      if (!nm) throw new Error("a folder needs a name");
      if (this.kids(at).some(g => this.folders[g] === nm)) throw new Error(`${nm} is already there`);
      if (this.canRename) { await this.renamed(42, [f], nm); this.folders[f] = nm; return f; }
      const to = await this.makeFolder(at, nm);
      for (const g of this.kids(f)) await this.moveFolder(g, to);
      for (const e of this.inside(f)) await this.moveSample(e.k, to);
      await this.dropFolder(f); return to;
    }
    /* a sample's frames; part: { at, body } kept by the caller, so a stop costs nothing */
    async entry(k, cancel) {
      const p = await this.link.ask(L.ENTRY, u16(k), { cancel }), d = new DataView(p.buffer, p.byteOffset, p.length), frames = d.getUint32(4, true), ratio = d.getFloat32(8, true), fmt = p[12];
      return { k, sector: d.getUint32(0, true), frames, fmt, sum: d.getUint32(16, true), bytes: frames * (fmt === C.FMT_I16 ? 2 : 4), rate: Math.round((ratio > 0 && ratio < 8 ? ratio : 1) * C.DSP_RATE) };
    }
    async pull(ent, part, { progress, cancel, keep } = {}) {
      while (part.at < ent.bytes) {
        const p = await this.link.ask(L.READ, [...u16(ent.k), ...DN2.le32(part.at)], { timeout: 4000, cancel });
        if (!p.length) throw new Error("an empty answer");
        part.body.set(p.subarray(0, Math.min(p.length, ent.bytes - part.at)), part.at);
        const was = part.at; part.at = Math.min(ent.bytes, part.at + p.length);
        if (keep && (was >> 18) !== (part.at >> 18)) await keep(part);
        progress && progress(part.at, ent.bytes);
      }
      if (DN2.adler(part.body) !== ent.sum) { part.at = 0; throw new Error("its check did not match: export it again"); }
      return part.body;
    }
    static wav(ent, body) {
      if (ent.fmt) return DN2.wavBytes(body, ent.fmt === C.FMT_I16S ? 2 : 1, ent.rate);
      const f = new DataView(body.buffer, body.byteOffset, body.length), pcm = new Uint8Array(2 * ent.frames), v = new DataView(pcm.buffer);
      for (let i = 0; i < ent.frames; i++) v.setInt16(2 * i, Math.max(-32768, Math.min(32767, Math.round(f.getFloat32(4 * i, true) * 32767))), true);
      return DN2.wavBytes(pcm, 1, ent.rate);
    }
    /* does this firmware take stereo (format 2: L R a frame)? A two-frame send of it: 8 bytes on a stereo build, 4 or none
     * on the others, which refuse the write. Given up before anything is written to the +Drive; asked once a connection */
    async stereo(cancel) {
      if (this.st != null) return this.st;
      try { await this.link.ask(L.BEGIN, DN2.libBegin(2, 0, C.DSP_RATE, "STEREO?", C.FMT_I16S), { timeout: 10000, cancel }); }
      catch (e) { if (!(e instanceof Refused)) throw e; if (e.status === 2) throw new Error("no room on the +Drive, or a recording is going in"); return this.st = false; }
      let yes = false;
      try { await this.link.ask(L.WRITE, [...DN2.le32(0), ...Array(8).fill(0)], { timeout: 5000, cancel }); yes = true; }
      catch (e) { if (!(e instanceof Refused)) throw e; yes = e.payload && e.payload[0] === 8; } finally { await this.abort().catch(() => {}); }
      return this.st = yes;
    }
    /* frames onto the +Drive. A lost answer: ask where it wants the next byte and go on from there */
    async push({ data, frames, rate, fmt, name, folder }, { progress, cancel } = {}) {
      if (this.free != null && data.length > this.free) throw new Error("not enough room on the +Drive");
      for (let round = 0; ; round++) {
        const b = await this.link.ask(L.BEGIN, DN2.libBegin(frames, folder, rate, name, fmt), { timeout: 10000, cancel }).catch(e => { throw e instanceof Refused ? new Error(e.status === 2 ? "no room on the +Drive, or a recording is going in" : "the instrument refused the sample") : e; });
        const k = (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0;
        try {
          let o = 0, again = false, same = 0;
          while (o < data.length) {
            if (cancel && cancel.now) throw new Cancelled();
            const end = Math.min(o + 512, data.length);
            const r = await this.link.turn(async () => {
              try { return await this.link.once(L.WRITE, [...DN2.le32(o), ...data.subarray(o, end)], 5000); }
              catch (e) { if (!(e instanceof Lost)) throw e; }
              /* an offset it can never want: refused, and the refusal says where it is */
              for (;;) { try { return await this.link.once(L.WRITE, DN2.le32(0xFFFFFFFF), 2500); } catch (e) { if (!(e instanceof Lost)) throw e; await this.link.back(cancel); } }
            });
            if (r.status === 3) throw new Error("the +Drive refused the write");
            const at = r.payload.length >= 4 ? (r.payload[0] | r.payload[1] << 8 | r.payload[2] << 16 | r.payload[3] << 24) >>> 0 : NaN;
            if (at === o && ++same > 20) throw new Error("the instrument does not take this sample"); if (at === end) same = 0;
            if (at === end || at === o) o = at; else { again = true; break; }
            progress && progress(o, data.length);
          }
          if (again) { await this.abort(); if (round >= 2) throw new Error("the instrument lost its place"); continue; }
          let sure = true;
          try { await this.link.change(L.END, DN2.le32(DN2.adler(data)), 20000); }
          catch (e) { if (e instanceof Refused) throw new Error("its check did not match: send it again"); if (!(e instanceof Lost)) throw e; sure = false; }
          if (!sure) { await this.link.turn(() => this.link.back(cancel)); const there = DN2.libList(await this.link.ask(L.LIST, u16(k))).rows.find(e => e.k === k); if (!there || there.frames !== frames) { if (round >= 2) throw new Error("the last answer was lost and the sample is not there"); continue; } }
          this.rows.set(k, { k, frames, folder, name: String.fromCharCode(...bytesOf(name, C.LONG_MAX)) });
          return k;
        } catch (e) { await this.abort().catch(() => {}); throw e; }
      }
    }
    /* a send given up: END with a check that cannot match ends it (else READ and recording stay refused) */
    async abort() { await this.link.turn(() => this.link.raw(L.END, [], 3000, 1)); }
  }
  return { Link, Drive, Lost, Refused, Cancelled, sleep, bytesOf };
});

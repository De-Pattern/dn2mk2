/* The Digitone's own store: projects, preset banks and kits, read with the commands its own firmware answers for
 * Elektron Transfer (docs/midi-rpc.md in the firmware repository; the layout as documented by the elektroid project).
 * Reads only: nothing here can change the instrument. */
(function (root, make) { if (typeof module !== "undefined" && module.exports) module.exports = make(require("./core.js"), require("./link.js")); else root.STORE = make(DN2, LINK); })(this, (DN2, LINK) => {
  const HEAD = [0xF0, 0x00, 0x20, 0x3C, 0x10, 0x00], { Lost, Cancelled } = LINK, BANKS = [..."ABCDEFGH"], BLOCK = 0x2000;
  const OP = { PING: 0x01, VERSION: 0x02, LIST: 0x53, OPEN: 0x54, READ: 0x55, CLOSE: 0x56 };
  /* ext and type as Elektron Transfer's own files have them; it has none for a kit */
  const KINDS = {
    projects: { one: "project", many: "projects", title: "Projects", path: "/projects", ext: "dn2prj", type: "Project" },
    presets: { one: "preset", many: "presets", title: "Presets", path: "/soundbanks", ext: "dn2pst", type: "Sound", banks: true },
    kits: { one: "kit", many: "kits", title: "Kits", path: "/kits", ext: "dn2kit", type: "Kit", banks: true },
  };
  const be32 = v => [v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255], rd = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
  const cstr = s => [...s].map(c => c.charCodeAt(0) & 255).concat(0), text = (b, o) => { let s = ""; for (; o < b.length && b[o]; o++) s += String.fromCharCode(b[o]); return s; };
  class No extends Error {}

  class Store {
    constructor(link) { this.link = link; this.seq = 0x40; this.waiting = null; link.stock = d => this.heard(d); this.lists = new Map(); }
    heard(d) {
      const w = this.waiting; if (!w || d.length < 9 || d[d.length - 1] !== 0xF7) return; const b = DN2.unpack7(d.slice(6, -1));
      if ((b[2] << 8 | b[3]) !== w.seq || b[4] !== (w.op | 0x80)) return; this.waiting = null; clearTimeout(w.timer); w.resolve(b);
    }
    once(op, payload = [], timeout = 4000) {
      return new Promise((resolve, reject) => {
        const seq = this.seq = (this.seq + 1) & 0x7FFF || 1, timer = setTimeout(() => { this.waiting = null; reject(new Lost("no answer from the instrument")); }, timeout); this.waiting = { seq, op, timer, resolve };
        try { this.link.io.send(Uint8Array.from([...HEAD, ...DN2.pack7([seq >> 8, seq & 255, 0, 0, op, ...payload]), 0xF7])); } catch (e) { clearTimeout(timer); this.waiting = null; reject(new Lost(String(e.message || e))); }
      });
    }
    /* one question, in turn with the sample link's; status 0 is a refusal with its reason */
    async ask(op, payload, timeout) { const b = await this.link.turn(() => this.once(op, payload, timeout)); if (!b[5]) throw new No(text(b, 6) || "the Digitone refused"); return b; }
    /* work that starts over when an answer is lost, after the instrument speaks again */
    async whole(f, cancel, tries = 4) {
      for (let n = 1; ; n++) { try { return await f(); } catch (e) { if (!(e instanceof Lost) || n >= tries) throw e; await this.link.turn(() => this.link.back(cancel)); } }
    }
    /* Elektron's own version number of the OS under the mod */
    async os() { const b = await this.link.turn(() => this.once(OP.VERSION)); return text(b, 10); }
    async list(path, cancel) {
      return this.whole(async () => {
        const b = await this.ask(OP.LIST, [...cstr(path), ...be32(0), ...be32(0), 1], 8000), out = []; let o = 18;
        while (o < b.length) {
          const name = text(b, o); o += name.length + 1; const kids = b[o], type = b[o + 1]; o += 2;
          if (type === 1) { if (o + 4 > b.length) break; out.push({ name, dir: true, children: rd(b, o) }); o += 4; }
          else if (type === 2) { if (o + 12 > b.length) throw new Error("the list came through cut short: close any other program that uses the Digitone, then try again"); out.push({ name, dir: !!kids, slot: rd(b, o), size: rd(b, o + 4), locked: !(b[o + 9] & 4), valid: !!b[o + 10] }); o += 12; }
          else if (!name && !kids && !type) continue;        // the padding of the last group
          else throw new Error("the list came through damaged: close any other program that uses the Digitone, then try again");
        }
        return out;
      }, cancel);
    }
    path(kind, bank) { const k = KINDS[kind]; return k.banks ? `${k.path}/${bank}` : k.path; }
    async items(kind, bank, cancel) { return (await this.list(this.path(kind, bank), cancel)).filter(e => !e.dir && e.size).map(e => ({ kind, bank: KINDS[kind].banks ? bank : "", slot: e.slot, name: e.name, size: e.size })); }

    /* one object, whole. Its end marker says it is whole; without one it is read twice and both must agree */
    async pull(i, { cancel = null, progress = null } = {}) {
      const a = await this.whole(() => this.read(i, cancel, progress), cancel); if (Store.ended(a)) return { bytes: a, sure: "end" };
      const b = await this.whole(() => this.read(i, cancel, null), cancel); if (a.length !== b.length || a.some((x, n) => x !== b[n])) throw new Error("it read differently twice, so it was not kept"); return { bytes: a, sure: "twice" };
    }
    async read(i, cancel, progress) {
      const o = await this.ask(OP.OPEN, [...cstr(`${this.path(i.kind, i.bank)}/${i.slot}`), ...be32(BLOCK), 1], 10000), job = be32(rd(o, 6)), parts = []; let size = 0;
      const close = () => this.ask(OP.CLOSE, job, 4000);
      try {
        for (let n = 1; ; n++) {        // the instrument counts its parts from 1: 0 asks for the last one again, and on a new job that is an empty answer with junk in it (OS 1.11, 0x401287de)
          if (cancel && cancel.now) throw new Cancelled(); if (n > 9000) throw new Error("it did not end");
          const b = await this.ask(OP.READ, [...job, ...be32(n)], 10000), len = rd(b, 23); if (rd(b, 10) !== n) throw new Error(`a part came out of order (${n} asked, ${rd(b, 10)} came)`); if (27 + len > b.length) throw new Error("a part came through cut short: close any other program that uses the Digitone, then try again");
          if (len) { parts.push(Uint8Array.from(b.slice(27, 27 + len))); size += len; } progress && progress(Math.min(1, (len ? rd(b, 14) : 0) / 1000)); if (b[18]) break;
        }
      } catch (e) { if (!(e instanceof Lost)) await close().catch(() => {}); throw e; }
      await close(); const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } if (!size) throw new Error("it came back empty"); return all;
    }
    static ended(b) { const n = b.length; return n > 43 && rd(b, 0) === 0xAC11D303 && b[30] === 12 && rd(b, n - 4) === 0xAAA1DAAA; }
    static fileName(i) { return `${String(i.slot).padStart(3, "0")} ${i.name.trim() || "UNNAMED"}.${KINDS[i.kind].ext}`; }
    /* the package Elektron Transfer reads: a ZIP with a manifest. firmware: what the backup was made on, for us */
    static pack(i, bytes, os, firmware) {
      const name = i.name.trim() || "UNNAMED", m = { FormatVersion: "1.0", ProductType: ["43"], Payload: name, FileType: KINDS[i.kind].type, FirmwareVersion: os || "", Transmit: { slot: i.slot, bank: i.bank, firmware } };
      return DN2.zipStore([{ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(m, null, 2)) }, { name, data: bytes }]);
    }
  }
  return { Store, KINDS, BANKS, No };
});

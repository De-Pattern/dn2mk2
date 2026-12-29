"use strict";
(async () => {
  const { Store, KINDS, BANKS } = STORE;
  const { Link, Drive, Lost, Refused, Cancelled, sleep, bytesOf } = LINK, C = DN2.C, $ = s => document.querySelector(s);
  const DEMO = new URLSearchParams(location.search).has("demo");
  /* a Mac: Command picks several, Control + click is the right click, the Delete key is Backspace */
  const MAC = /Mac/.test(navigator.platform), several = e => MAC ? !!e.metaKey : !!(e.ctrlKey || e.metaKey), right = e => e.button === 2 || (MAC && e.ctrlKey);
  if (MAC) { document.documentElement.classList.add("mac"); document.querySelector(".tag").textContent = "MAC / DIGITONE II"; }
  const size = b => b >= 1 << 30 ? (b / 2 ** 30).toFixed(2) + " GB" : b >= 1 << 20 ? (b / 2 ** 20).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
  const some = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`, by = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  const log = t => { const l = $("#log"); l.append(`${new Date().toTimeString().slice(0, 8)}  ${t}\n`); l.scrollTop = l.scrollHeight; };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const cfg = await pc.config(); let changing = false, info = null;

  /* ---- a question ---- */
  function ask({ title, text = "", value = null, max = 60, buttons = [["Cancel", null], ["OK", "ok"]] }) {
    const d = $("#ask"), inp = d.querySelector("input"); d.querySelector("h3").textContent = title; d.querySelector("p").textContent = text; d.querySelector("p").hidden = !text; inp.hidden = value == null; inp.maxLength = max; inp.value = value || "";
    return new Promise(done => {
      let out = null; const box = d.querySelector(".btns"); box.replaceChildren(...buttons.map(([t, v], i) => { const b = el("button", i === buttons.length - 1 ? "go" : "", t); b.type = i === buttons.length - 1 ? "submit" : "button"; b.onclick = e => { e.preventDefault(); out = v; d.close(); }; return b; }));
      d.onclose = () => { if (!d.open) done(out == null ? null : value == null || out === "?" ? out : inp.value.trim() || null); };   /* open: the box before this one, told late */ d.showModal(); if (value != null) { inp.focus(); const dot = /\.\w{2,4}$/.exec(inp.value); inp.setSelectionRange(0, dot ? dot.index : inp.value.length); } else box.lastChild.focus();
    });
  }
  const tell = (title, text) => ask({ title, text, buttons: [["OK", "ok"]] });
  const guard = f => async (...a) => { try { return await f(...a); } catch (e) { if (e instanceof Cancelled) return; log(String(e.message || e)); await tell("That did not work", String(e.message || e)); } };

  /* ---- the Digitone ---- */
  let midi = null, io = null, link = null, drive = null, store = null, os = "", on = false, sim = null, joining = false;
  const mine = p => /digitone/i.test(p.name || "");
  const plugged = m => [...m.values()].filter(p => p.state === "connected");
  /* one way out, and every way in that may be the Digitone's: a Mac can name the two differently, and other programs add ports of their own */
  class Ports {
    constructor(p) { this.id = p.id; this.name = p.name; this.onmessage = null; this.in = []; }
    find() {
      const outs = plugged(midi.outputs), ins = plugged(midi.inputs), o = outs.find(p => p.id === this.id) || outs.find(p => p.name === this.name), like = ins.filter(p => p.name === this.name || (mine(this) && mine(p)));
      return [like.length ? like : ins, o];
    }
    async reopen() { try { await Promise.all(this.in.map(i => i.close())); if (this.out) await this.out.close(); } catch (e) { /* gone with the cable */ } return this.open(); }
    async open() { await Ports.closing; const [ins, o] = this.find(); if (!ins.length || !o) return false; this.in = ins; this.out = o; for (const i of ins) { i.onmidimessage = e => { if (e.data[0] === 0xF0 && this.onmessage) this.onmessage(e.data); }; await i.open(); } await o.open(); return true; }
    send(b) { if (!this.out || this.out.state !== "connected") throw new Error("the Digitone is not plugged in"); this.out.send(b); }
    /* closing takes a moment, and one that ends after the next open shuts the same port again: open() waits for it */
    drop() { this.onmessage = null; this.in.forEach(i => { i.onmidimessage = null; }); Ports.closing = Promise.allSettled([Ports.closing, ...this.in.map(i => i.close()), this.out && this.out.close()]); }
  }
  function state(cls, t) { const s = $("#state"); s.className = "state " + cls; s.lastElementChild.textContent = t; }
  function ports() {
    if (!midi) return; const outs = plugged(midi.outputs), ins = plugged(midi.inputs), sel = $("#port"), said = [...outs.map(p => `out: ${p.name}`), ...ins.map(p => `in: ${p.name}`)].join(", ") || "none"; if (said !== ports.said) { ports.said = said; log(`MIDI ports: ${said}`); }
    const had = sel.value; sel.replaceChildren(...(ins.length ? outs : []).map(p => { const o = el("option", "", p.name); o.value = p.id; return o; })); sel.hidden = on || !sel.options.length;
    const d = ins.length && outs.find(mine); if (outs.some(p => p.id === had)) sel.value = had; else if (d) sel.value = d.id; $("#connect").disabled = !sel.options.length && !DEMO; return d;
  }
  async function join() {
    if (on || joining) return; joining = true; $("#connect").disabled = true; state("wait", "connecting");
    try {
      const quiet = { quiet: q => { state(q ? "wait" : "on", q ? "waiting for the Digitone" : name()); $("#hush").hidden = !q; if (q) { $("#hush").textContent = "The Digitone went quiet. Unplug its USB cable and plug it back in: the transfer goes on from the same place by itself. If it does not, switch USB CONFIG on the Digitone to another setting and back."; log("the Digitone went quiet"); } else log("the Digitone answers again"); paint(); } };
      /* the port picked, then every other one of the Digitone's: the first that answers */
      const outs = DEMO ? [null] : plugged(midi.outputs), first = DEMO ? null : outs.find(p => p.id === $("#port").value), tries = DEMO ? [null] : [first, ...outs.filter(p => p !== first && first && mine(first) && mine(p))].filter(Boolean); if (!tries.length) throw new Error("the Digitone's MIDI port is not there");
      for (const [n, p] of tries.entries()) {
        try {
          if (DEMO) io = sim; else { io = new Ports(p); if (!await io.open()) throw new Lost("the Digitone's MIDI port is not there"); log(`asking on ${p.name}`); }
          link = new Link(io, quiet); drive = new Drive(link); store = new Store(link); await drive.hello(); break;
        } catch (e) { if (io && io.drop) io.drop(); if (n < tries.length - 1) continue; throw e instanceof Lost ? new Error("no answer: is RIFT or the DN2 mod on it, and USB CONFIG on USB MIDI or Overbridge?") : e; }
      }
      if (drive.proto < 8) throw new Error(`this firmware's sample link is version ${drive.proto}; Transmit needs 8 or later`);
      await drive.read((n, t) => state("wait", `reading the +Drive ${n}/${t}`)); on = true; os = ""; R.at = -1; R.lists.clear(); try { os = await store.os(); } catch (e) { log("the Digitone did not say its OS version"); } state("on", name()); log(`connected: ${FW()}, sample link ${drive.proto}, OS ${os || "?"}, ${some(drive.rows.size, "sample")}`);
    } catch (e) { state("bad", String(e.message || e)); log(String(e.message || e)); if (io && io.drop) io.drop(); drive = null; }
    joining = false; ports(); buttons(); await R.show();
  }
  const FW = () => ({ rift: "RIFT", mk2: "DN2 mk2" })[drive.fw] || "RIFT or DN2 mk2";
  const name = () => DEMO ? "demo Digitone" : "Digitone connected";
  function leave(why) { if (io && io.drop) io.drop(); on = false; drive = null; state("", why || "not connected"); ports(); buttons(); R.show(); }
  function seen() { if (DEMO) return; const d = ports(); if (on && !working && !(io.find()[0].length && io.find()[1])) leave("unplugged"); if (!on && d && !joining) setTimeout(join, 700); }

  /* ---- the two lists ---- */
  const ICON = { dir: '<svg viewBox="0 0 14 14"><path d="M1 3h4l1.5 2H13v6.5H1z"/></svg>', file: '<svg viewBox="0 0 14 14"><path d="M1 7h2l1.5-4 2 8 2-6 1.500 3.500L11.500 7H13"/></svg>' };
  let active = null, drag = null;
  class Pane {
    constructor(id) {
      this.el = $(id); this.box = this.el.querySelector(".rows"); this.items = []; this.sel = new Set(); this.cur = -1; this.q = "";
      const f = c => this.el.querySelector(c); f(".up").onclick = () => this.up(); f(".find").oninput = e => { this.q = e.target.value.toLowerCase(); this.sel.clear(); this.draw(); };
      f(".new").onclick = guard(() => this.create()); f(".ren").onclick = guard(() => this.rename()); f(".del").onclick = guard(() => this.remove()); f(".again").onclick = guard(() => this.again());
      this.el.addEventListener("focusin", () => this.wake()); this.el.addEventListener("mousedown", () => this.wake());
      this.box.addEventListener("mousedown", e => { if (e.target === this.box) { this.sel.clear(); this.mark(); } }); this.box.oncontextmenu = e => { e.preventDefault(); this.menu(e.clientX, e.clientY); };
      this.dropOn(this.box, () => this.here());
      this.el.addEventListener("keydown", e => this.key(e));
    }
    wake() { if (active !== this) { active && active.el.classList.remove("act"); active = this; this.el.classList.add("act"); } }
    get picked() { return this.items.filter(i => this.sel.has(i.id)); }
    draw() {
      const all = this.q ? this.items.filter(i => i.name.toLowerCase().includes(this.q)) : this.items; this.view = all; this.cur = Math.min(this.cur, all.length - 1);
      if (!all.length) { const v = el("div", "void"), m = this.empty(); v.append(el("b", "", this.q ? "Nothing by that name here" : m[0]), this.q ? "" : m[1]); this.box.replaceChildren(v); }
      else this.box.replaceChildren(...all.map((it, n) => {
        const r = el("div", "row" + (it.dir ? " dir" : "")); r.innerHTML = it.dir ? ICON.dir : ICON.file; r.append(el("b", "", it.name), el("small", "", it.note || "")); r.title = it.name; r.draggable = true; r.role = "option";
        r.onmousedown = e => { if (right(e)) { if (!this.sel.has(it.id)) this.pick(n, {}); return; } if (several(e) || e.shiftKey || !this.sel.has(it.id)) this.pick(n, e); else r.late = true; };
        r.onclick = e => { if (r.late && !several(e) && !e.shiftKey) this.pick(n, {}); r.late = false; }; r.ondblclick = guard(() => this.open(it));
        r.ondragstart = e => { r.late = false; drag = { from: this, items: this.picked }; e.dataTransfer.setData("text/plain", drag.items.map(i => i.name).join("\n")); e.dataTransfer.effectAllowed = "copyMove"; }; r.ondragend = () => { drag = null; };
        if (it.dir) this.dropOn(r, () => it.id); else if (this.hear) r.append(this.hear(it)); return r;
      }));
      this.mark();
    }
    pick(n, e) { const id = this.view[n].id; if (e.shiftKey && this.cur >= 0) { const [a, b] = [Math.min(this.cur, n), Math.max(this.cur, n)]; if (!several(e)) this.sel.clear(); for (let i = a; i <= b; i++) this.sel.add(this.view[i].id); } else { if (several(e)) this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); else { this.sel.clear(); this.sel.add(id); } this.cur = n; } this.mark(); }
    mark() { [...this.box.children].forEach((r, n) => { const it = this.view[n]; if (!it) return; const s = this.sel.has(it.id); r.classList.toggle("sel", s); r.classList.toggle("cur", n === this.cur); r.ariaSelected = String(s); }); const p = this.picked, f = p.filter(i => !i.dir); this.el.querySelector(".sum").textContent = p.length ? `${p.length} selected${f.length && !f[0].stored ? " · " + size(f.reduce((a, i) => a + i.size, 0)) : ""}` : this.total(); buttons(); }
    total() { const d = this.items.filter(i => i.dir).length, f = this.items.length - d; return [d ? some(d, "folder") : "", f ? some(f, "sample") : ""].filter(Boolean).join(" · "); }
    crumbs(parts) { const c = this.el.querySelector(".crumbs"); c.replaceChildren(...parts.flatMap(([n, id], i) => { const b = el("button", "", n); b.onclick = guard(() => this.go(id)); b.title = n; this.dropOn(b, () => id); return i ? [el("span", "", "/"), b] : [b]; })); }
    dropOn(e, to) {
      const okay = ev => drag ? this.takes(drag, to()) : ev.dataTransfer.types.includes("Files") && this.takes({ from: null }, to());
      e.addEventListener("dragover", ev => { if (!okay(ev)) return; ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = drag && drag.from === this ? "move" : "copy"; e.classList.add("over"); });
      e.addEventListener("dragleave", () => e.classList.remove("over"));
      e.addEventListener("drop", guard(async ev => { e.classList.remove("over"); if (!okay(ev)) return; ev.preventDefault(); ev.stopPropagation(); const d = drag || { from: null, paths: [...ev.dataTransfer.files].map(pc.pathOf).filter(Boolean) }; drag = null; await this.take(d, to()); }));
    }
    key(e) {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") { if (e.key === "Escape") { e.target.value = ""; this.q = ""; this.draw(); } return; }
      const go = f => { e.preventDefault(); guard(f)(); };
      if (e.key === "F2") go(() => this.rename()); else if (e.key === "Delete" || (MAC && e.metaKey && e.key === "Backspace")) go(() => this.remove()); else if (e.key === "Backspace") go(() => this.up()); else if (e.key === "F5") go(() => this.again());
      else if (e.key === "Enter" && e.target.tagName !== "BUTTON") go(async () => { const p = this.picked; if (p.length === 1) await this.open(p[0]); }); else if (e.key === " " && e.target.tagName !== "BUTTON") go(async () => { const p = this.picked[0]; if (p && !p.dir) await this.open(p); });
      else if (several(e) && e.key === "a") { e.preventDefault(); this.view.forEach(i => this.sel.add(i.id)); this.mark(); }
      else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && this.view.length) { e.preventDefault(); const n = Math.max(0, Math.min(this.view.length - 1, this.cur + (e.key === "ArrowDown" ? 1 : -1))); if (e.shiftKey) { this.sel.add(this.view[n].id); this.cur = n; this.mark(); } else this.pick(n, {}); this.box.children[n].scrollIntoView({ block: "nearest" }); }
    }
    menu(x, y) {
      const m = $("#menu"), p = this.picked, add = (t, f, off) => { const b = el("button", "", t); b.disabled = !!off; b.role = "menuitem"; b.onclick = () => { m.hidden = true; guard(f)(); }; return b; };
      m.replaceChildren(...this.actions(p).map(a => add(...a))); m.hidden = false; m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + "px"; m.firstChild.focus();
    }
  }
  addEventListener("mousedown", e => { if (!$("#menu").contains(e.target)) $("#menu").hidden = true; }); addEventListener("keydown", e => { if (e.key === "Escape") $("#menu").hidden = true; });
  addEventListener("dragover", e => e.preventDefault()); addEventListener("drop", e => e.preventDefault());

  class Computer extends Pane {
    here() { return this.dir; }
    empty() { return ["No audio files here", "Folders and WAV, AIFF, FLAC, MP3, OGG and M4A files show up in this list."]; }
    async go(dir) { const r = await pc.list(dir); if (dir !== this.dir) { this.sel.clear(); this.cur = -1; this.q = this.el.querySelector(".find").value = ""; this.box.scrollTop = 0; } this.dir = r.dir; this.parent = r.up; this.items = r.entries.map(e => ({ ...e, id: e.path, note: e.dir ? "" : size(e.size) })).sort((a, b) => b.dir - a.dir || by(a, b)); this.crumbs(r.parts.map(p => [p.name, p.path])); const pl = this.el.querySelector(".places"); pl.value = r.dir; if (pl.selectedIndex < 0) pl.selectedIndex = 0; this.draw(); pc.config({ dir: r.dir }); }
    async again() { await this.go(this.dir); } async up() { if (this.parent) await this.go(this.parent); }
    async open(i) { if (i.dir) await this.go(i.path); else if (i.saved) await tell(i.name, i.name.endsWith(".dn2kit") ? "A backed up kit. Transmit can't put kits back yet." : "A backup from the Digitone. Transmit can't put it back yet. It is made in the format Elektron Transfer uses."); else await play(i); }
    hear(i) { if (i.saved) return ""; const b = el("button", "hear"); b.dataset.id = i.id; b.tabIndex = -1; hearing(b); b.onmousedown = b.ondblclick = e => e.stopPropagation(); b.onclick = guard(async e => { e.stopPropagation(); await play(i); }); return b; }
    async create() { const n = await ask({ title: "New folder", value: "", buttons: [["Cancel", null], ["Make it", "ok"]] }); if (n) { await pc.mkdir(this.dir, n); await this.again(); } }
    async rename() { const i = this.picked[0]; if (!i || this.sel.size > 1) return; const n = await ask({ title: `Rename ${i.name}`, value: i.name, max: 120, buttons: [["Cancel", null], ["Rename", "ok"]] }); if (n && n !== i.name) { const p = await pc.rename(i.path, n); this.sel = new Set([p]); await this.again(); } }
    async remove() { const p = this.picked; if (!p.length) return; if (await ask({ title: `Delete ${p.length === 1 ? p[0].name : some(p.length, "item")}?`, text: `It goes to the ${MAC || /Linux/.test(navigator.platform) ? "Trash" : "Recycle Bin"}.`, buttons: [["Cancel", null], ["Delete", "ok"]] })) { try { await pc.trash(p.map(i => i.path)); } finally { this.sel.clear(); await this.again(); } } }
    takes(d, to) { return d.from === this ? !d.items.some(i => i.path === to) : d.from === R ? on && (R.store || drive.canExport) : true; }
    async take(d, to) { if (d.from === this) { await pc.move(d.items.map(i => i.path), to); this.sel.clear(); await this.again(); } else if (d.from === R) await exportTo(d.items, to); else if (d.paths.length) { await pc.copy(d.paths, to); await this.again(); } }
    actions(p) { return [["Send to the Digitone", () => sendTo(p.map(i => i.path), R.at), !on || !p.length], [p[0] && p[0].dir ? "Open" : p[0] && p[0].saved ? "What is this?" : "Play", () => this.open(p[0]), p.length !== 1], ["Rename", () => this.rename(), p.length !== 1], ["Delete", () => this.remove(), !p.length], ["New folder", () => this.create()], ["Show in Explorer", () => pc.show((p[0] || { path: this.dir }).path)]]; }
  }
  class Plus extends Pane {
    constructor(id) {
      super(id); this.at = -1; this.what = "samples"; this.bank = "A"; this.lists = new Map(); $("#what").onchange = guard(e => this.turn(e.target.value));
      $("#banks").replaceChildren(...BANKS.map(b => { const x = el("button", "", b); x.onclick = guard(() => this.turn(this.what, b)); return x; }));
    }
    get store() { return this.what !== "samples"; }
    /* the Digitone's own projects, presets and kits: read when first looked at, then kept until Refresh */
    async turn(what, bank = this.bank) { this.what = $("#what").value = what; this.bank = bank; this.sel.clear(); this.cur = -1; this.q = this.el.querySelector(".find").value = ""; this.box.scrollTop = 0; await this.show(); }
    async stored() {
      const k = KINDS[this.what], what = this.what, bank = k.banks ? this.bank : "", key = what + bank; this.crumbs([]); this.el.querySelector(".room").textContent = "";
      if (on && !this.lists.has(key)) { this.reading = true; this.items = []; this.draw(); try { this.lists.set(key, await store.items(what, bank)); } catch (e) { log(`${k.title} ${bank}: ${e.message || e}`); this.reading = false; if (this.what === what) { this.wrong = String(e.message || e); this.draw(); this.wrong = null; } return; } this.reading = false; }
      if (this.what !== what || (k.banks && this.bank !== bank)) return this.show();
      this.items = on ? this.lists.get(key).map(e => ({ ...e, id: `s${key}${e.slot}`, dir: false, size: 0, stored: true, title: e.name, name: e.name, note: String(e.slot).padStart(3, "0") })) : []; this.draw();
    }
    here() { return this.at; }
    total() { return this.store ? on && !this.reading ? some(this.items.length, KINDS[this.what].one) : "" : super.total(); }
    empty() { if (on && this.store) return this.reading ? ["Reading...", ""] : this.wrong ? ["That did not come through", this.wrong] : [`No ${KINDS[this.what].many} here`, "Only what is saved on the +Drive shows up."]; return !on ? ["No Digitone yet", "Plug it in over USB, with RIFT or the DN2 mod on it and USB CONFIG on USB MIDI or Overbridge. It connects by itself."] : ["This folder is empty", "Drag samples or folders here from the left."]; }
    async show() {
      const st = this.store; $("#banks").hidden = !st || !KINDS[this.what].banks; [...$("#banks").children].forEach(b => { b.classList.toggle("on", b.textContent === this.bank); b.ariaPressed = String(b.textContent === this.bank); }); this.el.classList.toggle("stored", st); if (st) return this.stored();
      if (on && this.at >= 0 && !drive.named(this.at)) this.at = -1; this.items = [];
      if (on) { const total = f => drive.tree(f).reduce((a, g) => a + drive.inside(g).length, 0); this.items = [...drive.kids(this.at).map(f => ({ id: "f" + f, f, dir: true, name: drive.folders[f], note: some(total(f), "sample"), size: 0 })).sort(by), ...(this.at >= 0 ? drive.inside(this.at) : []).map(e => ({ id: "k" + e.k, k: e.k, dir: false, name: e.name, size: 2 * e.frames, note: size(2 * e.frames) })).sort(by)]; }
      this.crumbs(on ? [["+DRIVE", -1], ...(this.at >= 0 ? drive.chain(this.at).map(f => [drive.folders[f], f]) : [])] : []); this.el.querySelector(".room").textContent = on && drive.free != null ? size(drive.free) + " free" : ""; this.draw();
    }
    async go(f) { f = typeof f === "string" ? +f.slice(1) : f; this.at = f; this.sel.clear(); this.cur = -1; this.q = this.el.querySelector(".find").value = ""; this.box.scrollTop = 0; await this.show(); }
    async up() { if (on && !this.store && this.at >= 0) await this.go(drive.parents[this.at]); }
    async again() { if (!on) return join(); if (this.store) { if (working || changing) throw new Error("wait for the transfers to finish, or stop them first"); this.lists.clear(); return this.show(); } await alone(async () => { await drive.read((n, t) => state("wait", `reading the +Drive ${n}/${t}`)); state("on", name()); }); }
    async open(i) { if (i.dir) await this.go(i.f); }
    async create() { if (this.store) return; const n = await ask({ title: `New folder in ${drive.path(this.at)}`, value: "", max: this.at < 0 ? 31 : 30, buttons: [["Cancel", null], ["Make it", "ok"]] }); if (n) await alone(async () => { const f = await drive.makeFolder(this.at, n); this.sel = new Set(["f" + f]); }); }
    async rename() {
      const i = this.picked[0]; if (this.store || !i || this.sel.size > 1) return; if (i.dir && i.f < 2) return tell(`${i.name} keeps its name`, "The Digitone puts new samples and recordings there.");
      if (!i.dir && !drive.canExport) return tell("Not on this firmware", "Renaming a sample needs RIFT v0.59 or later.");
      const n = await ask({ title: `Rename ${i.name}`, value: i.name, max: i.dir ? (this.at < 0 ? 31 : 30) : 35, text: i.dir || drive.canRename ? "" : `This firmware cannot rename a sample in place yet. Transmit copies it off, puts it back under the new name, checks it, and only then deletes the old one (${size(i.size)} each way). Projects keep the copies they have loaded.`, buttons: [["Cancel", null], ["Rename", "ok"]] });
      if (!n || String.fromCharCode(...bytesOf(n, 35)) === i.name) return;
      if (i.dir) return alone(async () => { const f = await drive.renameFolder(i.f, n); this.sel = new Set(["f" + f]); });
      if (drive.canRename) return alone(() => drive.renameSample(i.k, n));
      queue([{ way: "both", name: i.name, to: n.toUpperCase(), total: 2 * i.size, run: async j => { const e = await drive.entry(i.k, j.cancel); j.total = 2 * e.bytes; const body = await fetchAll(e, i.name, j, 0); const f = drive.rows.get(i.k).folder; await drive.push({ data: body, frames: e.frames, rate: e.rate, fmt: e.fmt || 1, name: n, folder: f }, { cancel: j.cancel, progress: a => step(j, e.bytes + a) }); await drive.removeSample(i.k); await done(e, i.name); await this.show(); } }]);
    }
    async remove() {
      if (this.store) return; const p = this.picked.filter(i => !i.dir || i.f >= 2); if (!p.length) return this.sel.size ? tell("INCOMING and RECORDED stay", "Delete the samples inside them instead.") : null; const inn = p.reduce((a, i) => a + (i.dir ? drive.tree(i.f).reduce((s, g) => s + drive.inside(g).length, 0) : 1), 0);
      if (!await ask({ title: `Delete ${p.length === 1 ? p[0].name : some(p.length, "item")} from the +Drive?`, text: `${p.some(i => i.dir) ? `${some(inn, "sample")} in all. ` : ""}This cannot be undone. Projects keep the copies they have loaded.`, buttons: [["Cancel", null], ["Delete", "ok"]] })) return;
      await alone(async () => { let n = 0; const s = x => state("wait", `deleting ${++n}/${inn}`); for (const i of p) { if (i.dir) await drive.removeFolder(i.f, s); else { s(); await drive.removeSample(i.k); } } this.sel.clear(); log(`deleted ${some(inn, "sample")} from the +Drive`); state("on", name()); });
    }
    takes(d, to) { if (!on || this.store) return false; to = typeof to === "string" ? +to.slice(1) : to; if (d.from !== this) return true; return !d.items.some(i => i.dir ? i.f === to || i.f < 2 || drive.under(to, i.f) : to < 0); }
    async take(d, to) {
      to = typeof to === "string" ? +to.slice(1) : to; if (d.from === L) return sendTo(d.items.map(i => i.path), to); if (!d.from) return d.paths.length ? sendTo(d.paths, to) : null;
      await alone(async () => { const bad = []; for (const i of d.items) { try { i.dir ? await drive.moveFolder(i.f, to) : await drive.moveSample(i.k, to); } catch (e) { if (!(e instanceof Refused)) throw e; bad.push(i.name); } } this.sel.clear(); if (bad.length) throw new Error(`Not moved: ${bad.join(", ")}.\nA folder of that name may be there already, or it would sit more than six levels deep.`); });
    }
    actions(p) { if (this.store) return [["Back up to this computer", () => exportTo(p, L.dir), !on || !p.length], ["Back up everything", () => backup(), !on || working]]; return [["Export to this computer", () => exportTo(p, L.dir), !on || !p.length || !drive.canExport], ["Open", () => this.open(p[0]), p.length !== 1 || !p[0].dir], ["Rename", () => this.rename(), p.length !== 1], ["Delete", () => this.remove(), !p.length], ["New folder", () => this.create(), !on]]; }
  }
  const L = new Computer("#left"), R = new Plus("#right");
  function buttons() { tellMy(); const off = (p, c, v) => { p.el.querySelector(c).disabled = v; }; for (const p of [L, R]) { const no = p === R && (!on || changing || working || R.store); off(p, ".new", no); off(p, ".ren", no || p.sel.size !== 1); off(p, ".del", no || !p.sel.size); off(p, ".again", p === R && (joining || changing || working)); off(p, ".up", p === L ? !L.parent : !on || R.store || R.at < 0); } $("#backup").disabled = !on || working || changing; $("#toDn").disabled = !on || R.store || !L.picked.some(i => !i.saved); $("#toPc").disabled = !on || !(R.store || drive.canExport) || !R.sel.size; $("#toPc").title = R.store ? "Back up the selection to this computer" : on && !drive.canExport ? "Exporting from the +Drive needs RIFT v0.59 or later" : "Export the selection to this computer"; $("#connect").hidden = on; }
  /* a change to the +Drive, by itself; a lost answer: read the library again, since it may have been done */
  async function alone(f) { if (changing || working) throw new Error("wait for the transfers to finish, or stop them first"); changing = true; buttons(); try { await f(); } catch (e) { if (e instanceof Lost) { log("an answer was lost: reading the +Drive again"); await link.turn(() => link.back()); await drive.read(); throw new Error("An answer was lost on the way. The +Drive was read again: look whether it was done."); } throw e; } finally { changing = false; if (on) state("on", name()); await R.show(); } }

  /* ---- hearing a file ---- */
  let ctx = null, voice = null;
  async function decode(buf) { const h = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(12, buf.byteLength))); if (h.startsWith("RIFF") && h.slice(8) === "WAVE") return DN2.readWav(buf); if (h.startsWith("FORM") && /AIF[FC]/.test(h.slice(8))) return DN2.readAiff(buf); let ab; try { ab = await new OfflineAudioContext(1, 1, C.DSP_RATE).decodeAudioData(buf); } catch (e) { throw new Error("this file cannot be decoded"); } const n = ab.length, out = new Float32Array(n), two = ab.numberOfChannels === 2; for (let c = 0; c < ab.numberOfChannels; c++) { const x = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += x[i] / ab.numberOfChannels; } return { frames: out, rate: ab.sampleRate, ...(two ? { L: ab.getChannelData(0), R: ab.getChannelData(1) } : {}) }; }
  const load = async p => { const b = await pc.read(p); return decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  /* a file, before it is sent: both sides with "keep stereo" ticked, else the mono mix that would go. Again stops it */
  let asked = 0;
  const hearing = b => { const on = !!voice && voice.id === b.dataset.id; b.textContent = on ? "\u25A0" : "\u25B6"; b.title = on ? "Stop" : "Listen before you send it"; b.ariaLabel = b.title; b.classList.toggle("on", on); };
  const heard = v => { voice = v; document.querySelectorAll(".hear").forEach(hearing); };
  async function play(i) {
    const n = ++asked; if (voice) { const same = voice.id === i.id; voice.src.stop(); heard(null); if (same) return; }
    const w = await load(i.path); if (n !== asked) return;
    const sides = $("#stereo").checked && w.L && w.R ? [w.L, w.R] : [w.frames]; ctx ||= new AudioContext();
    const b = ctx.createBuffer(sides.length, w.frames.length, w.rate); sides.forEach((x, c) => b.copyToChannel(x, c));
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(); const v = { src, id: i.id }; heard(v); src.onended = () => { if (voice === v) heard(null); };
  }

  /* ---- transfers ---- */
  const jobs = [], jsel = new Set(); let working = false, jcur = null;
  const step = (j, a) => { j.at = a; if (!j.t0) { j.t0 = performance.now(); j.a0 = a; } const now = performance.now(); if (now - (j.seen || 0) > 120) { j.seen = now; show1(j); } };
  function text(j) { if (j.st !== "run") return j.say || { wait: "waiting", ok: "done", bad: "failed" }[j.st]; if (link && link.quiet) return "on hold"; const s = (performance.now() - (j.t0 || 0)) / 1000, v = (j.at - (j.a0 || 0)) / s; return `${Math.floor(100 * j.at / Math.max(1, j.total))} %` + (j.t0 && s > 2 && v > 0 ? ` · ${left((j.total - j.at) / v)}` : ""); }
  const left = s => s >= 90 ? `${Math.round(s / 60)} min left` : `${Math.ceil(s)} s left`;
  function show1(j) { if (!j.row) return; j.row.className = "job " + j.st + (jsel.has(j) ? " sel" : ""); j.row.querySelector(".st").textContent = text(j); j.row.querySelector(".pb i").style.width = `${j.st === "ok" ? 100 : 100 * j.at / Math.max(1, j.total)}%`; j.row.querySelector("button").hidden = j.st !== "wait" && j.st !== "run"; pc.bar(jobs.length ? jobs.reduce((a, x) => a + (x.st === "ok" ? 1 : x.at / Math.max(1, x.total)), 0) / jobs.length : -1); }
  function paint() {
    for (const j of [...jsel]) if (!jobs.includes(j)) jsel.delete(j); if (!jobs.includes(jcur)) jcur = null;
    $("#jlist").replaceChildren(...(jobs.length ? jobs.map(j => { const r = j.row = el("div", "job"); const b = el("button", "", "Cancel"); b.title = "Cancel this one"; b.onmousedown = e => e.stopPropagation(); b.onclick = () => cancel([j]); r.role = "option"; r.onmousedown = e => { if (e.button !== 2 || !jsel.has(j)) pickJob(j, e.button === 2 ? {} : e); }; const pb = el("div", "pb"); pb.append(el("i")); r.append(el("span", "", { up: "→", down: "←", both: "⇄" }[j.way]), el("span", "", j.name), el("span", "to", j.to), pb, el("span", "st"), b); show1(j); r.title = `${j.name}\n${j.say || ""}`; return r; }) : [el("div", "void", "Drag samples or folders from one side to the other.")]));
    const n = s => jobs.filter(j => j.st === s).length; $("#jsum").textContent = jobs.length ? [`${n("ok")} of ${jobs.length} done`, n("bad") ? `${n("bad")} not done` : ""].filter(Boolean).join(" · ") : ""; $("#jstop").disabled = !n("wait") && !n("run"); $("#jclear").disabled = !n("ok") && !n("bad"); markJobs(); buttons();
  }
  const live = j => j.st === "wait" || j.st === "run";
  /* the waiting ones first, so that none of them starts when the running one ends */
  function cancel(js) { js = js.filter(live); for (const j of js) if (j.st === "wait") { j.st = "bad"; j.say = "cancelled"; } for (const j of js) if (j.st === "run") j.cancel.now = true; paint(); }
  function markJobs() { for (const j of jobs) if (j.row) { j.row.classList.toggle("sel", jsel.has(j)); j.row.ariaSelected = String(jsel.has(j)); } const n = [...jsel].filter(live).length, b = $("#jcancel"); b.disabled = !n; b.textContent = n > 1 ? `Cancel ${n} selected` : "Cancel selected"; }
  function pickJob(j, e) {
    const many = several(e);
    if (e.shiftKey && jcur) { const [a, b] = [jobs.indexOf(jcur), jobs.indexOf(j)].sort((x, y) => x - y); if (!many) jsel.clear(); for (let i = a; i <= b; i++) jsel.add(jobs[i]); }
    else { if (many) jsel.has(j) ? jsel.delete(j) : jsel.add(j); else { jsel.clear(); jsel.add(j); } jcur = j; }
    markJobs();
  }
  function jobMenu(e) {
    e.preventDefault(); if (!jobs.length) return; const m = $("#menu"), n = [...jsel].filter(live).length, add = (t, f, off) => { const b = el("button", "", t); b.disabled = off; b.role = "menuitem"; b.onclick = () => { m.hidden = true; f(); }; return b; };
    m.replaceChildren(add(n > 1 ? `Cancel ${n} transfers` : "Cancel", () => cancel([...jsel]), !n), add("Select all", () => { jobs.forEach(j => jsel.add(j)); markJobs(); }, false), add("Cancel all", () => cancel(jobs), !jobs.some(live)), add("Clear finished", () => $("#jclear").click(), jobs.every(live)));
    m.hidden = false; m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + "px"; m.querySelector("button:not(:disabled)")?.focus();
  }
  function queue(js) { js.forEach(j => jobs.push(Object.assign(j, { st: "wait", at: 0, cancel: { now: false } }))); paint(); run(); }
  async function run() {
    if (working) return; working = true; tellMy(); await pc.working(true);
    for (let j; (j = jobs.find(x => x.st === "wait"));) {
      j.st = "run"; paint(); if (!jsel.size && !$("#jlist").matches(":hover")) j.row.scrollIntoView({ block: "nearest" });
      try { while (changing) await sleep(100); if (!on) throw new Error("the Digitone is not connected"); await j.run(j); j.st = "ok"; j.at = j.total; log(`${j.name} → ${j.to}: done`); }
      catch (e) { j.st = "bad"; j.say = e instanceof Cancelled ? "cancelled" : String(e.message || e); log(`${j.name}: ${j.say}`); }
      paint();
    }
    working = false; await pc.working(false); buttons(); if (!DEMO && on) seen();
  }
  const keyOf = (e, n) => [n, e.sector, e.bytes, e.sum].join("|");
  async function fetchAll(e, nm, j, base) { const key = keyOf(e, nm), had = await pc.kept(key), part = { at: 0, body: new Uint8Array(e.bytes) }; if (had && had.at <= e.bytes) { part.body.set(had.bytes); part.at = had.at; log(`${nm}: going on from ${size(had.at)}`); } const keep = p => pc.keep(key, p.at, p.body); try { return await drive.pull(e, part, { cancel: j.cancel, keep, progress: a => step(j, base + a) }); } catch (x) { if (part.at) await keep(part).catch(() => {}); else await pc.forget(key); throw x; } }
  const done = (e, n) => pc.forget(keyOf(e, n));
  /* saved things: one transfer a bank, one file each. What could not be read is named, the rest is kept */
  function storeJob(kind, bank, list, dir, into, firmware, man) {
    const k = KINDS[kind], label = list && list.length === 1 ? `${String(list[0].slot).padStart(3, "0")} ${list[0].name}` : `${k.title}${bank ? " " + bank : ""}`;
    return { way: "down", name: label, to: [dir.split(/[\\/]/).filter(Boolean).pop() || dir, ...into].join("/"), total: 1, run: async j => {
      list = list || await store.items(kind, bank, j.cancel); j.total = Math.max(1, list.length); const not = [];
      for (const [n, i] of list.entries()) {
        const what = `${bank}${String(i.slot).padStart(3, "0")} ${i.name}`;
        try {
          const g = await store.pull(i, { cancel: j.cancel, progress: x => step(j, n + x) }), f = await pc.save(dir, into, Store.fileName(i), Store.pack(i, g.bytes, os, firmware));
          if (man) man.items.push({ kind, bank, slot: i.slot, name: i.name, file: [...into.slice(man.depth), f.name].join("/"), bytes: g.bytes.length, sha256: f.sha256, checked: g.sure });
        } catch (e) { if (e instanceof Cancelled || e instanceof Lost || /disk is full|does not allow|permission/.test(e.message)) throw e; not.push(what); log(`${what}: ${e.message || e}`); if (man) man.missing.push({ kind, bank, slot: i.slot, name: i.name, why: String(e.message || e) }); }
        step(j, n + 1);
      }
      j.say = not.length ? "" : `done, ${some(list.length, k.one)}`; if (dir === L.dir) await L.again(); if (not.length) throw new Error(`${not.length} of ${list.length} not read: ${not.slice(0, 6).join(", ")}${not.length > 6 ? "..." : ""}`);
    } };
  }
  /* the version is asked for: the firmware itself only tells its family and the number of its sample link */
  async function version() {
    const key = `ver-${drive.fw}-${drive.proto}`, c = await pc.config();
    const v = await ask({ title: `Which version of ${FW()} is on the Digitone?`, text: `It goes into the backup, so you know later what it was made on. ${drive.fw === "rift" ? "RIFT SETTINGS shows it" : "The sample browser shows it"}, for example ${drive.fw === "rift" ? "0.62-t18" : "1.16"}.`, value: c[key] || "", max: 24, buttons: [["Cancel", null], ["Not sure", "?"], ["Next", "ok"]] });
    if (!v) return null; if (v !== "?") await pc.config({ [key]: v.replace(/^v(?=\d)/i, "") }); return { family: drive.fw || "unknown", name: FW(), version: v === "?" ? null : v.replace(/^v(?=\d)/i, ""), sampleLink: drive.proto, os: os || null };
  }
  async function backup() {
    if (!on || working || changing) return; const fw = await version(); if (!fw) return;
    const all = [...drive.rows.values()], big = all.reduce((a, e) => a + 2 * e.frames, 0), can = drive.canExport && all.length;
    const a = await ask({ title: "Back up everything", text: `Projects, presets and kits${can ? `, and ${some(all.length, "sample")} (${size(big)})` : ""}, into a new folder in ${L.dir}. Only what is saved on the Digitone is in it, so save your project first. Leave the Digitone alone until it is done.${all.length && !drive.canExport ? " This firmware can't send its samples to a computer, so they are not included." : ""}${can ? " The samples take the longest." : ""}`, buttons: can ? [["Cancel", null], ["Without samples", "no"], ["Back up everything", "all"]] : [["Cancel", null], ["Back up", "no"]] }); if (!a) return;
    const d = new Date(), two = n => String(n).padStart(2, "0"), stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`;
    const dir = await pc.mkdir(L.dir, `Digitone backup ${stamp} ${fw.name}${fw.version ? " " + fw.version : ""}`), man = { format: "transmit-backup", version: 1, made: d.toISOString(), transmit: info.version, firmware: fw, complete: false, items: [], missing: [], samples: null };
    Object.defineProperty(man, "depth", { value: 0, enumerable: false }); const js = [], was = drive;
    js.push(storeJob("projects", "", null, dir, ["Projects"], fw, man)); for (const kind of ["presets", "kits"]) for (const b of BANKS) js.push(storeJob(kind, b, null, dir, [KINDS[kind].title, b], fw, man));
    const smp = a === "all" ? sampleJobs([...drive.kids(-1).map(f => ({ dir: true, f }))], dir, ["Samples"]) : []; js.push(...smp);
    js.push({ way: "down", name: "backup.json", to: "what is in the backup", total: 1, run: async () => {
      const mine = js.slice(0, -1), bad = mine.filter(j => j.st !== "ok"); man.samples = a === "all" ? { files: smp.filter(j => j.st === "ok").length, of: smp.length } : null; man.complete = !bad.length && drive === was; man.failed = bad.map(j => ({ name: j.name, why: j.say }));
      await pc.save(dir, [], "backup.json", new TextEncoder().encode(JSON.stringify(man, null, 2))); await L.again();
      const n = k => man.items.filter(i => i.kind === k).length, got = `${some(n("projects"), "project")}, ${some(n("presets"), "preset")}, ${some(n("kits"), "kit")}${man.samples ? ` and ${some(man.samples.files, "sample")}` : ""}`; log(`backup: ${got}${bad.length ? `, ${some(bad.length, "transfer")} not whole` : ""}`);
      await pc.save(dir, [], "log.txt", new TextEncoder().encode($("#log").textContent.replace(/\n/g, "\r\n"))).catch(() => {});
      setTimeout(() => tell(bad.length ? "The backup is not complete" : "Backed up", `${got}, in ${dir}.${bad.length ? ` Not whole: ${bad.map(j => j.name).slice(0, 8).join(", ")}. log.txt in that folder says why.` : ""}`), 50);
    } });
    queue(js);
  }
  async function exportTo(items, dir) {
    if (R.store) { if (!items.length) return; const fw = await version(); if (!fw) return; const k = items[0].kind; return queue([storeJob(k, items[0].bank, items, dir, [], fw, null)]); }
    if (!drive.canExport) throw new Error("Exporting from the +Drive needs RIFT v0.59 or later."); const js = sampleJobs(items, dir, []);
    if (!js.length) return tell("Nothing to export", "There are no samples in there."); queue(js);
  }
  function sampleJobs(items, dir, top) {
    const js = [], add = (e, into) => js.push({ way: "down", name: e.name, to: [dir.split(/[\\/]/).filter(Boolean).pop() || dir, ...into].join("/"), total: 2 * e.frames, run: async j => { const x = await drive.entry(e.k, j.cancel); j.total = x.bytes; const b = await fetchAll(x, e.name, j, 0); j.file = await pc.write(dir, into, e.name, Drive.wav(x, b)); await done(x, e.name); if (dir === L.dir) await L.again(); } });
    for (const i of items) if (i.dir) { const go = (f, into) => { const p = [...into, drive.folders[f]]; drive.inside(f).sort(by).forEach(e => add(e, p)); drive.kids(f).forEach(g => go(g, p)); }; go(i.f, top); } else add(drive.rows.get(i.k), top);
    return js;
  }
  async function sendTo(paths, at) {
    let files = await pc.walk(paths); if (!files.length) return tell("No audio files in there", "WAV, AIFF, FLAC, MP3, OGG and M4A can be sent.");
    const nice = f => String.fromCharCode(...bytesOf(f.name.replace(/\.\w+$/, ""), 35)), find = into => { let f = at; for (const n of into) { f = drive.kids(f).find(g => drive.folders[g] === String.fromCharCode(...bytesOf(n, f < 0 ? 31 : 30))); if (f == null) return null; } return f; };
    const twin = f => { const g = find(f.into); return g == null ? null : (g < 0 ? drive.inside(0) : drive.inside(g)).find(e => e.name === nice(f)); };
    const had = files.filter(twin); let swap = false;
    if (had.length) { const a = await ask({ title: `${had.length === 1 ? nice(had[0]) + " is" : some(had.length, "sample") + " are"} already there`, text: "Replace deletes the old one once the new one is in and checked.", buttons: [["Cancel", null], ["Keep both", "both"], ["Replace", "swap"], ["Skip", "skip"]] }); if (!a) return; if (a === "skip") files = files.filter(f => !had.includes(f)); swap = a === "swap"; }
    /* the folders counted before anything is sent, with those that waiting transfers still need */
    const before = jobs.filter(j => j.want && live(j)).map(j => j.want), plan = drive.plan([...before, ...files.map(f => ({ at, into: f.into }))]), fits = plan.fits.slice(before.length);
    if (fits.includes(false)) {
      const out = fits.filter(x => !x).length, all = out === files.length;
      const a = await ask({ title: "Not enough folders left on the +Drive", text: `This needs ${some(plan.need, "new folder")}${before.length ? ", counting the transfers still waiting" : ""}, and there is room for ${plan.left}. The +Drive holds ${drive.nf} folders, and every subfolder counts. ${all ? "None of these samples can be sent" : `${some(out, "sample")} would be left out`}. To make room, delete or merge folders on the +Drive.`, buttons: all ? [["OK", null]] : [["Cancel", null], ["Send what fits", "fit"]] });
      if (!a) return; files = files.filter((f, i) => fits[i]);
    }
    queue(files.map(f => ({ way: "up", want: { at, into: f.into }, name: f.name, to: [drive.path(at), ...f.into].join("/") + (at < 0 && !f.into.length ? "/INCOMING" : ""), total: f.size, run: async j => {
      const w = await load(f.path), old = swap ? twin(f) : null, want = $("#stereo").checked && !!(w.L && w.R), st = want && await drive.stereo(j.cancel), data = DN2.libSample(st ? { frames: w.frames, L: w.L, R: w.R } : { frames: w.frames }); j.total = data.length; if (want && !st) { j.say = "done, in mono"; log(`${f.name}: sent in mono, this firmware does not play stereo samples`); } let to = at; for (const n of f.into) { const nm = String.fromCharCode(...bytesOf(n.replace(/\//g, " ").trim(), to < 0 ? 31 : 30)), g = drive.kids(to).find(x => drive.folders[x] === nm); to = g != null ? g : await drive.makeFolder(to, nm); } if (to < 0) to = 0;
      await drive.push({ data, frames: w.frames.length, rate: w.rate, fmt: st ? C.FMT_I16S : C.FMT_I16, name: nice(f), folder: to }, { cancel: j.cancel, progress: a => step(j, a) }); if (old && drive.rows.has(old.k)) await drive.removeSample(old.k); await R.show(); } })));
  }
  $("#toDn").onclick = guard(() => sendTo(L.picked.map(i => i.path), R.at)); $("#toPc").onclick = guard(() => exportTo(R.picked, L.dir));
  $("#backup").onclick = guard(backup);
  $("#jstop").onclick = () => cancel(jobs); $("#jcancel").onclick = () => cancel([...jsel]); $("#jlist").oncontextmenu = jobMenu;
  $("#jlist").addEventListener("mousedown", e => { if (e.target === $("#jlist") && e.button === 0) { jsel.clear(); markJobs(); } });
  $("#jlist").addEventListener("keydown", e => { if (e.target.tagName === "BUTTON") return; if (e.key === "Delete" || (MAC && e.key === "Backspace")) { e.preventDefault(); cancel([...jsel]); } else if (e.key === "Escape") { jsel.clear(); markJobs(); } else if (several(e) && e.key === "a") { e.preventDefault(); jobs.forEach(j => jsel.add(j)); markJobs(); } });
  $("#jclear").onclick = () => { for (let i = jobs.length; i--;) if (jobs[i].st === "ok" || jobs[i].st === "bad") jobs.splice(i, 1); paint(); };
  $("#jlog").onclick = () => { $("#logbox").hidden = !$("#logbox").hidden; }; $("#copylog").onclick = () => { const r = document.createRange(); r.selectNodeContents($("#log")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("copy"); s.removeAllRanges(); $("#copylog").textContent = "Copied"; setTimeout(() => { $("#copylog").textContent = "Copy log"; }, 1200); };
  /* Mycel: the site's own page in a frame, so it is always the current one. Told when samples are moving, so the two never talk at once. */
  const MY = "https://de-pattern.github.io"; var my = null, myOk = false, myT = 0;   // var: buttons() asks before this line has run
  function mycel() {
    if (my) my.remove(); myOk = false; const w = $("#mywait"); w.hidden = false; w.replaceChildren(el("b", "", "Opening Mycel...")); my = el("iframe"); my.title = "Mycel, the shared patch map"; my.allow = `midi ${MY}`; my.style.visibility = "hidden"; my.src = MY + "/dn2mk2/mycel.html?embed"; $("#mybox").append(my); clearTimeout(myT);
    myT = setTimeout(() => { if (myOk) return; const b = el("button", "", "Try again"); b.onclick = mycel; w.replaceChildren(el("b", "", "Mycel didn't open"), "It needs the internet. Your samples work without it.", el("br"), b); }, 15000);
  }
  function tellMy() { if (myOk) my.contentWindow.postMessage(working || changing ? "mycel-busy" : "mycel-free", MY); }
  addEventListener("message", e => { if (my && e.source === my.contentWindow && e.origin === MY && e.data === "mycel-ready") { myOk = true; $("#mywait").hidden = true; my.style.visibility = ""; tellMy(); } });
  $("#toMycel").onclick = () => { if (!myOk) mycel(); $("#mycel").scrollIntoView({ behavior: "smooth" }); }; $("#toTop").onclick = () => $("#page").scrollTo({ top: 0, behavior: "smooth" });
  addEventListener("online", () => { if (!myOk) mycel(); }); setTimeout(mycel, 1500);
  $("#connect").onclick = join; pc.onClosing(async () => { if (await ask({ title: "Transfers are still running", text: "Exports go on from where they were next time. A sample being sent starts over.", buttons: [["Keep going", null], ["Stop and close", "ok"]] })) { cancel(jobs); for (let i = 0; i < 30 && working; i++) await sleep(100); await pc.quit(); } });

  /* ---- start ---- */
  info = await pc.about(); log(`Transmit ${info.version}`); state("", "not connected"); const roots = await pc.roots(), pl = L.el.querySelector(".places");
  pl.replaceChildren(el("option", "", "Places"), ...roots.map(r => { const o = el("option", "", r.name); o.value = r.path; return o; })); pl.firstChild.value = ""; pl.onchange = guard(() => pl.value && L.go(pl.value));
  try { await L.go(cfg.dir || (roots.find(r => r.name === "Music") || roots[0]).path); } catch (e) { await L.go(info.home); }
  $("#stereo").checked = !!cfg.stereo; $("#stereo").onchange = e => pc.config({ stereo: e.target.checked });
  L.wake(); await R.show(); paint(); addEventListener("focus", () => { if (L.dir && !drag) L.again().catch(() => {}); });
  if (DEMO) {
    sim = new SIM({ delay: 1 }); const tone = (n, f) => { const b = new Uint8Array(2 * n), v = new DataView(b.buffer); for (let i = 0; i < n; i++) v.setInt16(2 * i, 12000 * Math.sin(i * f) * Math.exp(-i / n * 5), true); return b; };
    const d = sim.folder(-1, "DRUMS"), k = sim.folder(d, "KICKS"), t = sim.folder(-1, "TAPE LOOPS"), f = sim.folder(-1, "FIELD RECORDINGS"); ["KICK ROOM 01", "KICK ROOM 02", "KICK DUST"].forEach((n, i) => sim.add(k, n, tone(14000 + 3000 * i, .02))); ["SNARE WIRE", "HAT SHORT", "CLAP HALL", "RIM 7"].forEach((n, i) => sim.add(d, n, tone(9000 + 2500 * i, .11))); ["LOOP RUST 84", "LOOP WARBLE", "LOOP LONG FADE IN D"].forEach((n, i) => sim.add(t, n, tone(180000 + 60000 * i, .03))); ["STAIRWELL", "RAIN ON TIN", "ELEVATOR HUM"].forEach((n, i) => sim.add(f, n, tone(240000, .01))); ["REC001", "REC002"].forEach(n => sim.add(1, n, tone(48000, .05)));
    sim.fillStore(); window.haul = { sim, L, R, jobs, store: () => store, join, exportTo, sendTo, link: () => link, drive: () => drive }; $("#connect").disabled = false; await join();
  } else {
    try { midi = await navigator.requestMIDIAccess({ sysex: true }); midi.onstatechange = seen; seen(); } catch (e) { state("bad", "MIDI could not be opened on this computer"); log(String(e.message || e)); }
  }
  document.body.dataset.ready = "1";
})();

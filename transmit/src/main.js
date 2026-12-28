"use strict";
const { app, BrowserWindow, Menu, ipcMain, session, shell, powerSaveBlocker } = require("electron");
const fs = require("fs"), fsp = fs.promises, path = require("path"), crypto = require("crypto"), os = require("os");
const DEMO = process.argv.includes("--demo"), SHOT = (process.argv.find(a => a.startsWith("--shot=")) || "").slice(7);
if (DEMO || SHOT) app.setPath("userData", path.join(app.getPath("temp"), "transmit-demo"));
if (!DEMO && !SHOT && !app.requestSingleInstanceLock()) app.quit();
let win = null, awake = null, busy = false;
const cfgFile = () => path.join(app.getPath("userData"), "settings.json"), partDir = () => path.join(app.getPath("userData"), "unfinished");
const MAC = process.platform === "darwin", LINUX = process.platform === "linux";
const SAVED = /\.(dn2prj|dn2pst|dn2kit)$/i;   // a backup's own files: listed, not sent as samples
const AUDIO = /\.(wav|aif|aiff|aifc|flac|mp3|ogg|m4a|aac)$/i;

/* a name Windows takes, on a Mac too: the files travel */
function safe(n) { let s = String(n).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").trim() || "SAMPLE"; if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = "_" + s; return s; }
const there = p => fsp.access(p).then(() => true, () => false);
async function free(dir, name) { const e = path.extname(name), b = name.slice(0, name.length - e.length); let p = path.join(dir, name); for (let i = 2; await there(p); i++) p = path.join(dir, `${b} (${i})${e}`); return p; }
const whole = async p => { if (typeof p !== "string" || !path.isAbsolute(p)) throw new Error("not a path"); return path.normalize(p); };

const api = {
  async roots() {
    const out = []; for (const [n, k] of [["Desktop", "desktop"], ["Documents", "documents"], ["Downloads", "downloads"], ["Music", "music"], ["Home", "home"]]) { try { const p = app.getPath(k); if (fs.existsSync(p)) out.push({ name: n, path: p }); } catch (e) { /* not on this machine */ } }
    if (process.platform === "win32") for (let c = 67; c <= 90; c++) { const p = String.fromCharCode(c) + ":\\"; if (await Promise.race([there(p), new Promise(r => setTimeout(r, 400, false))])) out.push({ name: p, path: p, drive: true }); }
    else {
      if (MAC) for (const d of await fsp.readdir("/Volumes", { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && !d.name.startsWith(".")) out.push({ name: d.name, path: path.join("/Volumes", d.name), drive: true });   // the start-up disk is a link there
      if (LINUX) for (const top of [path.join("/media", os.userInfo().username), path.join("/run/media", os.userInfo().username), "/mnt"])   // sticks and cards, where a desktop mounts them
        for (const d of await fsp.readdir(top, { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && !d.name.startsWith(".")) out.push({ name: d.name, path: path.join(top, d.name), drive: true });
      out.push({ name: "/", path: "/", drive: true });
    }
    return out;
  },
  async list(dir) {
    dir = await whole(dir); const out = [];
    for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      if (d.name.startsWith(".") || d.name.startsWith("$")) continue;
      const p = path.join(dir, d.name); let isDir = d.isDirectory(), size = 0;
      if (!isDir && !AUDIO.test(d.name) && !SAVED.test(d.name) && !d.isSymbolicLink()) continue;
      try { const s = await fsp.stat(p); isDir = s.isDirectory(); size = s.size; } catch (e) { continue; }
      if (isDir || AUDIO.test(d.name) || SAVED.test(d.name)) out.push({ name: d.name, path: p, dir: isDir, size, saved: !isDir && SAVED.test(d.name) });
    }
    return { dir, up: path.dirname(dir) === dir ? null : path.dirname(dir), parts: crumbs(dir), entries: out };
  },
  async mkdir(dir, name) { const p = await free(await whole(dir), safe(name)); await fsp.mkdir(p); return p; },
  async rename(p, name) { p = await whole(p); const to = path.join(path.dirname(p), safe(name)); if (to === p) return p; if (to.toLowerCase() !== p.toLowerCase() && await there(to)) throw new Error(`${path.basename(to)} is already there`); await fsp.rename(p, to); return to; },
  async trash(ps) { for (const p of ps) await shell.trashItem(await whole(p)); },
  async move(ps, dir) {
    dir = await whole(dir); let n = 0;
    for (let p of ps) {
      p = await whole(p); if (path.dirname(p) === dir) continue;
      if (dir === p || dir.startsWith(p + path.sep)) throw new Error(`${path.basename(p)}: not into itself`);
      const to = await free(dir, path.basename(p));
      try { await fsp.rename(p, to); } catch (e) { if (e.code !== "EXDEV") throw e; await fsp.cp(p, to, { recursive: true, errorOnExist: true, force: false }); await shell.trashItem(p); }
      n++;
    }
    return n;
  },
  async copy(ps, dir) { dir = await whole(dir); for (let p of ps) { p = await whole(p); if (dir === p || dir.startsWith(p + path.sep)) throw new Error(`${path.basename(p)}: not into itself`); await fsp.cp(p, await free(dir, path.basename(p)), { recursive: true }); } return ps.length; },
  /* the audio files under these paths, each with the folders it sits in */
  async walk(ps) {
    const out = [], go = async (p, into, depth) => {
      const s = await fsp.stat(p); if (s.isDirectory()) { if (depth > 12) return; for (const n of (await fsp.readdir(p)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) if (!n.startsWith(".")) await go(path.join(p, n), [...into, path.basename(p)], depth + 1).catch(() => {}); }
      else if (AUDIO.test(p)) out.push({ path: p, name: path.basename(p), into, size: s.size });
    };
    for (const p of ps) await go(await whole(p), [], 0); return out;
  },
  async read(p) { return fsp.readFile(await whole(p)); },
  /* written beside its place and moved in, so a half-written file never carries the name */
  async write(dir, into, name, bytes) { return api.save(dir, into, name.replace(/\.wav$/i, "") + ".wav", bytes).then(r => r.path); },
  async save(dir, into, name, bytes) {
    dir = await whole(dir); for (const q of into) dir = path.join(dir, safe(q)); await fsp.mkdir(dir, { recursive: true });
    const e = path.extname(name), to = await free(dir, safe(name.slice(0, name.length - e.length)) + e), tmp = to + ".transmit"; try { await fsp.writeFile(tmp, bytes); await fsp.rename(tmp, to); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; } return { path: to, name: path.basename(to), sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
  },
  async keep(key, at, bytes) { await fsp.mkdir(partDir(), { recursive: true }); const h = Buffer.alloc(8); h.writeUInt32LE(at, 0); h.writeUInt32LE(bytes.length, 4); const f = part(key); await fsp.writeFile(f + ".new", Buffer.concat([h, Buffer.from(bytes.subarray(0, at))])); await fsp.rename(f + ".new", f); },
  async kept(key) { try { const b = await fsp.readFile(part(key)), at = b.readUInt32LE(0); return b.length === 8 + at ? { at, bytes: b.subarray(8) } : null; } catch (e) { return null; } },
  async forget(key) { await fsp.rm(part(key), { force: true }); },
  async config(set) { let c = {}; try { c = JSON.parse(await fsp.readFile(cfgFile(), "utf8")); } catch (e) { /* the first start */ } if (set) { c = { ...c, ...set }; await fsp.mkdir(path.dirname(cfgFile()), { recursive: true }); await fsp.writeFile(cfgFile(), JSON.stringify(c)); } return c; },
  async show(p) { shell.showItemInFolder(await whole(p)); },
  async working(on) { busy = !!on; if (on && awake === null) awake = powerSaveBlocker.start("prevent-app-suspension"); if (!on && awake !== null) { powerSaveBlocker.stop(awake); awake = null; } if (win && !on) win.setProgressBar(-1); },
  async bar(x) { win && win.setProgressBar(x); },
  async about() { return { version: app.getVersion(), demo: DEMO, shot: !!SHOT, home: app.getPath("home") }; },
};
const part = key => path.join(partDir(), crypto.createHash("sha1").update(String(key)).digest("hex"));
function crumbs(dir) { const out = []; for (let p = dir; ; p = path.dirname(p)) { out.unshift({ name: path.basename(p) || p, path: p }); if (path.dirname(p) === p) return out; } }

app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => {
  const ok = p => p === "midi" || p === "midiSysex";
  session.defaultSession.setPermissionRequestHandler((w, p, done) => done(ok(p)));
  session.defaultSession.setPermissionCheckHandler((w, p) => ok(p));
  for (const [k, f] of Object.entries(api)) ipcMain.handle(k, async (e, ...a) => { try { return { ok: await f(...a) }; } catch (x) { return { error: x.code === "EACCES" || x.code === "EPERM" ? MAC ? "macOS does not allow that here. Allow Transmit in System Settings, Privacy & Security, Files and Folders" : LINUX ? "you do not have permission for that here" : "Windows does not allow that here" : x.code === "ENOSPC" ? "this disk is full" : String(x.message || x) }; } });
  const c = await api.config();
  win = new BrowserWindow({ width: 1280, height: 820, minWidth: 940, minHeight: 600, ...(SHOT ? {} : c.bounds || {}), title: "TRANSMIT", backgroundColor: "#060708", show: !SHOT, icon: path.join(__dirname, "../build/icon.png"), autoHideMenuBar: true,
    ...(MAC ? { titleBarStyle: "hidden", trafficLightPosition: { x: 18, y: 16 } } : { titleBarStyle: "hidden", titleBarOverlay: { color: "#00000000", symbolColor: "#ecebe7", height: 46 } }),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, offscreen: false } });
  if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }])); else win.setMenu(null);   // a Mac takes copy, paste and quit from the menu
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" })); win.webContents.on("will-navigate", e => e.preventDefault());
  let sure = false;
  win.on("close", e => { api.config({ bounds: win.getNormalBounds() }).catch(() => {}); if (busy && !sure) { e.preventDefault(); win.webContents.send("closing"); } });
  ipcMain.handle("quit", () => { sure = true; win.close(); });
  if (process.argv.includes("--dev")) win.webContents.openDevTools({ mode: "detach" });
  await win.loadFile(path.join(__dirname, "index.html"), DEMO ? { query: { demo: "1" } } : {});
});
app.on("window-all-closed", () => app.quit());

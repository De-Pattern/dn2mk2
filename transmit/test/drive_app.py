"""Drives the real window (--demo: the simulated Digitone) through its uses. Run under xvfb."""
import asyncio, json, os, shutil, struct, subprocess, sys, tempfile, wave, math, pathlib
from playwright.async_api import async_playwright
T = pathlib.Path(tempfile.mkdtemp()); A = T / "Samples"; (A / "Metal" / "Long").mkdir(parents=True); (A / "Voices").mkdir()
def tone(p, n, r=44100, ch=1):
    w = wave.open(str(p), "wb"); w.setnchannels(ch); w.setsampwidth(2); w.setframerate(r); w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(i * .05))) * ch for i in range(n))); w.close()
for i, n in enumerate(["gate slam 1", "gate slam 2", "pipe hit", "rail scrape"]): tone(A / "Metal" / f"{n}.wav", 9000 + 1500 * i)
tone(A / "Metal" / "Long" / "bridge drone.wav", 90000, 48000, 2); tone(A / "KICK DUST.wav", 4000); tone(A / "tin roof.wav", 60000); (A / "notes.txt").write_text("x")
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp"); prof = pathlib.Path(tempfile.gettempdir()) / "transmit-demo"; shutil.rmtree(prof, ignore_errors=True); prof.mkdir(); (prof / "settings.json").write_text(json.dumps({"dir": str(A)}))
bad = []
def check(n, ok, x=""): print(("PASS " if ok else "FAIL ") + n, x if not ok else ""); ok or bad.append(n)
DIST = pathlib.Path("node_modules/electron/dist")
# TRANSMIT_APP: the built program instead of the source
APP = [os.environ["TRANSMIT_APP"]] if os.environ.get("TRANSMIT_APP") else [str(DIST / ("electron.exe" if os.name == "nt" else "Electron.app/Contents/MacOS/Electron" if sys.platform == "darwin" else "electron")), "."]
async def main():
    p = subprocess.Popen([*APP, "--demo", "--no-sandbox", "--remote-debugging-port=9333", "--force-device-scale-factor=1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try: await drive(p)
    finally: p.terminate()
async def drive(p):
    async with async_playwright() as pw:
        for _ in range(60):
            try: b = await pw.chromium.connect_over_cdp("http://127.0.0.1:9333"); break
            except Exception: await asyncio.sleep(.5)
        g = b.contexts[0].pages[0]; errs = []; g.on("pageerror", lambda e: errs.append(str(e))); g.on("console", lambda m: m.type == "error" and errs.append(m.text))
        # Mycel from this repository, its store empty: no network in the test
        page = next((x for x in (pathlib.Path("../mycel.html"), pathlib.Path("../dn2mk2/mycel.html")) if x.exists()), None); mhtml = page.read_text(encoding="utf-8")
        await g.route("https://de-pattern.github.io/**", lambda r: r.fulfill(body=mhtml, content_type="text/html") if "mycel.html" in r.request.url else r.fulfill(status=204, body=""))
        await g.route("https://mycel.de-pattern.workers.dev/**", lambda r: r.fulfill(json={"patches": [{"id": "0123456789abcdef", "name": "TEST TONE", "player": "Ana", "note": "", "fw": "rift", "type": 20, "at": 1, "loads": 0}]}, headers={"access-control-allow-origin": "*"}))
        await g.wait_for_selector("body[data-ready]", timeout=30000)
        row = lambda side, n: g.locator(f"{side} .row", has=g.locator("b", has_text=n)).first
        names = lambda side: g.eval_on_selector_all(f"{side} .row b", "x => x.map(e => e.textContent)")
        async def idle():
            try: await g.wait_for_function("() => haul.jobs.length && haul.jobs.every(j => j.st === 'ok' || j.st === 'bad')", timeout=420000)
            except Exception: print("STUCK", await g.evaluate("() => JSON.stringify([haul.jobs.map(j => [j.name, j.st, j.say, j.at, j.total]), haul.link().quiet, haul.sim.dead, haul.sim.stall, haul.sim.n, document.querySelector('#ask').open, document.querySelector('#ask').innerText, document.querySelector('#log').innerText.slice(-600)])"), flush=True); raise
        async def answer(t, v=None):
            await g.wait_for_selector("#ask[open]");
            if v is not None: await g.fill("#ask input", v)
            await g.click(f"#ask button:text-is('{t}')")
        check("connects by itself", "connected" in await g.inner_text("#state") or "demo" in await g.inner_text("#state")); check("the PC list: folders first, no text files", await names("#left") == ["Metal", "Voices", "KICK DUST.wav", "tin roof.wav"], await names("#left"))
        check("the +Drive's folders", await names("#right") == ["DRUMS", "FIELD RECORDINGS", "INCOMING", "RECORDED", "TAPE LOOPS"], await names("#right"))
        ear = lambda n: row("#left", n).locator(".hear"); face = lambda n: ear(n).inner_text(); selected = "() => document.querySelectorAll('#left .row.sel').length"
        check("a play button on each file, none on a folder", await g.locator("#left .hear").count() == 2 and await row("#left", "Metal").locator(".hear").count() == 0 and await g.locator("#right .hear").count() == 0)
        await ear("tin roof").click(); await g.wait_for_function("() => [...document.querySelectorAll('#left .hear')].some(b => b.textContent === '\u25a0')"); check("it plays, and says so, the file not selected", await face("KICK") == "\u25b6" and await g.evaluate(selected) == 0)
        await g.screenshot(path=OUT / "listen.png"); await ear("KICK").click(); await g.wait_for_function("() => document.querySelectorAll('#left .hear.on').length === 0"); check("another file takes over, and ends by itself", await face("tin roof") == "\u25b6")
        await ear("tin roof").click(); await g.wait_for_selector("#left .hear.on"); await ear("tin roof").click(); check("again stops it", await g.locator("#left .hear.on").count() == 0)
        await row("#right", "DRUMS").dblclick(); await row("#left", "Metal").drag_to(g.locator("#right .rows")); await idle()
        await g.wait_for_function("() => [...document.querySelectorAll('#right .row b')].some(b => b.textContent === 'METAL')"); check("a folder dragged across, its folders kept", await g.evaluate("() => { const d = haul.drive(), f = d.folders.indexOf('LONG'); return d.path(f) + ':' + d.inside(f).map(e => e.name + ' ' + e.frames) }") == "DRUMS/METAL/LONG:BRIDGE DRONE 90000")
        await g.screenshot(path=str(OUT / "transmit-1.png"))
        await row("#right", "METAL").click(); await g.keyboard.press("F2"); await answer("Rename", "scrap"); await g.wait_for_function("() => haul.drive().folders.includes('SCRAP')"); check("F2 renames a folder with what is in it", await g.evaluate("() => haul.drive().path(haul.drive().folders.indexOf('LONG'))") == "DRUMS/SCRAP/LONG")
        await row("#right", "SNARE WIRE").click(); await g.keyboard.press("F2"); await answer("Rename", "snare bent"); await g.wait_for_function("() => haul.jobs.every(j => j.st !== 'wait' && j.st !== 'run') && [...haul.sim.e.values()].some(e => e.name === 'SNARE BENT')"); await asyncio.sleep(.3)
        check("a sample renamed, the old one gone", await g.evaluate("() => [...haul.sim.e.values()].filter(e => /SNARE/.test(e.name)).map(e => e.name).join()") == "SNARE BENT")
        # export with stops: the simulated instrument goes silent every 700 questions
        await g.evaluate("() => { LINK.Link.PAUSE = 60; LINK.Link.HELLO_MS = 120; const o = LINK.Link.prototype.once; LINK.Link.prototype.once = function (c, p, t) { return o.call(this, c, p, Math.min(t, 250)); }; haul.sim.n = 0; haul.sim.stall = 2500; window.auto = true; const q = haul.link().on.quiet; haul.link().on.quiet = v => { q(v); if (v && auto) setTimeout(() => haul.sim.replug(), 1200); }; document.querySelector('#jclear').click(); }")
        await g.click("#right .crumbs button"); await row("#right", "TAPE LOOPS").drag_to(row("#left", "Voices")); await g.wait_for_selector("#hush:not([hidden])", timeout=1500000); await g.screenshot(path=str(OUT / "transmit-2.png")); await idle()
        got = sorted(x.relative_to(A).as_posix() for x in (A / "Voices").rglob("*.wav")); same = await g.evaluate("() => [...haul.sim.e.values()].filter(e => /LOOP/.test(e.name)).map(e => [e.name, Array.from(e.data.slice(-64))])")
        check("a folder exported through stops, bit for bit at its end", len(got) == 3 and all((A / "Voices" / "TAPE LOOPS" / f"{n}.wav").read_bytes()[-64:] == bytes(d) for n, d in same), got); check("nothing half-written left", not list(A.rglob("*.transmit")) and not list((prof / "unfinished").glob("*")))
        # stopped part way, then again: goes on from there
        await g.evaluate("() => { auto = false; haul.sim.n = 0; haul.sim.stall = 1500; document.querySelector('#jclear').click(); }"); await row("#right", "FIELD").dblclick(); await row("#right", "RAIN").click(); await g.click("#toPc"); await g.wait_for_selector("#hush:not([hidden])", timeout=1500000); await g.click("#jstop"); await idle(); kept = list((prof / "unfinished").glob("*")); check("a stopped export is kept", len(kept) == 1 and kept[0].stat().st_size > 100000)
        await g.evaluate("() => { haul.sim.stall = 0; haul.sim.replug(); document.querySelector('#jclear').click(); }"); await row("#right", "RAIN").click(); await g.click("#toPc"); await idle(); check("and goes on from there", "going on from" in await g.evaluate("() => document.querySelector('#log').textContent") and (A / "RAIN ON TIN.wav").stat().st_size == 480044)
        # the queue: click, Shift+click, Ctrl+click, right click and Cancel
        await g.evaluate("() => { haul.sim.stall = 0; haul.sim.replug(); document.querySelector('#jclear').click(); }"); await g.evaluate("() => { LINK.Link.prototype.slow = LINK.Link.prototype.once; const o = LINK.Link.prototype.once; LINK.Link.prototype.once = async function (...a) { if (window.hold) await new Promise(r => setTimeout(r, 40)); return o.apply(this, a); }; window.hold = true; const d = haul.drive(), k = [...d.rows.values()].slice(0, 8).map(e => ({ k: e.k, dir: false })); haul.exportTo(k, haul.L.dir); }")
        await g.wait_for_function("() => haul.jobs.length === 8 && haul.jobs[0].st === 'run'"); job = lambda n: g.locator("#jlist .job").nth(n); at = lambda: g.evaluate("() => haul.jobs.map(j => j.st === 'bad' ? 'x' : j.st[0]).join('')"); lit = lambda: g.evaluate("() => [...document.querySelectorAll('#jlist .job')].map(r => +r.classList.contains('sel')).join('')")
        await job(1).locator(".to").click(); await job(3).locator(".to").click(modifiers=["Shift"]); await job(5).locator(".to").click(modifiers=["ControlOrMeta"]); check("Shift and Ctrl select transfers", await lit() == "01110100", await lit()); await job(2).locator(".to").click(modifiers=["ControlOrMeta"]); check("Ctrl+click takes one out", await lit() == "01010100", await lit())
        check("the button counts them", await g.inner_text("#jcancel") == "Cancel 3 selected"); await job(3).locator(".to").click(button="right"); await g.screenshot(path=str(OUT / "transmit-4.png")); await g.click("#menu button:text-is('Cancel 3 transfers')"); check("right click cancels just those", await at() == "rxwxwxww", await at())
        await job(7).locator("button").click(); check("one row's own Cancel", await at() == "rxwxwxwx", await at()); await job(6).locator(".to").click(); await g.click("#jcancel"); check("the Cancel button", await at() == "rxwxwxxx", await at())
        await job(0).locator(".to").click(); await g.keyboard.press("Delete"); await g.wait_for_function("() => haul.jobs[0].st === 'bad' && haul.jobs[2].st === 'run'"); check("cancelling the running one goes on to the next", True); await g.click("#jstop"); await idle(); check("Cancel all", await at() == "x" * 8, await at()); await g.evaluate("() => { window.hold = false; document.querySelector('#jclear').click(); }")
        # stereo: mono firmware gets mono, a stereo one both channels
        await g.evaluate("() => haul.R.go(-1)"); await g.click("#stereo"); await row("#left", "Metal").dblclick(); await row("#left", "Long").dblclick(); await row("#left", "bridge").click(); await g.click("#toDn"); await g.wait_for_function("() => haul.jobs.length === 1 && haul.jobs[0].st === 'ok'"); check("keep stereo on a mono firmware: sent in mono and said so", await g.inner_text("#jlist .st") == "done, in mono")
        await g.evaluate("() => { haul.sim.stereo = true; haul.drive().st = null; document.querySelector('#jclear').click(); }"); await g.click("#toDn"); await answer("Replace"); await g.wait_for_function("() => haul.jobs.length === 1 && haul.jobs[0].st === 'ok'"); await asyncio.sleep(.3); check("on a stereo one both channels", await g.evaluate("() => [...haul.sim.e.values()].filter(e => e.name === 'BRIDGE DRONE' && e.folder === 0).map(e => [e.fmt, e.frames, e.data.length]).join()") == "2,90000,360000"); await g.screenshot(path=str(OUT / "transmit-5.png")); await g.click("#stereo"); await g.click("#left .up"); await g.click("#left .up"); await g.evaluate("() => document.querySelector('#jclear').click()")
        # not enough folders: warned first, then only what fits
        await g.evaluate("() => { document.querySelector('#jclear').click(); }")
        n0 = await g.evaluate("async () => { const s = haul.sim; for (let i = 0; s.fold.filter(x => !x).length > 1; i++) s.folder(-1, 'FILL ' + i); await haul.drive().read(); await haul.R.go(-1); return s.e.size; }")
        await g.evaluate("p => { haul.sendTo([p], -1); }", str(A / "Metal")); await g.wait_for_selector("#ask[open]"); t = await g.inner_text("#ask"); check("warned before a send that needs more folders than are left", "needs 2 new folders" in t and "room for 1." in t and "1 sample would be left out" in t, t); await g.screenshot(path=str(OUT / "transmit-folders.png"))
        await answer("Cancel"); check("Cancel sends nothing", await g.evaluate("() => haul.jobs.length === 0 && haul.sim.e.size") == n0)
        await g.evaluate("p => { haul.sendTo([p], -1); }", str(A / "Metal")); await g.wait_for_selector("#ask[open]"); await g.evaluate("() => { document.querySelector('#ask').dispatchEvent(new Event('close')); }"); await answer("Send what fits"); await idle();   # (a box closed just before tells of it late)
        check("what fits is sent, nothing fails", await g.evaluate("() => haul.jobs.length === 4 && haul.jobs.every(j => j.st === 'ok') && haul.drive().folders.includes('METAL') && !haul.sim.fold.includes('')"), await g.evaluate("() => haul.jobs.map(j => j.name + ' ' + j.st + ' ' + (j.say || '')).join()"))
        await g.evaluate("async () => { const s = haul.sim; s.fold.forEach((n, i) => { if (/^FILL /.test(n)) { s.fold[i] = ''; s.par[i] = -1; } }); await haul.drive().read(); document.querySelector('#jclear').click(); }")
        # a name already there
        await g.evaluate("() => haul.R.go(haul.drive().folders.indexOf('KICKS'))"); await row("#left", "KICK DUST").click(); await g.click("#toDn"); await answer("Replace"); await asyncio.sleep(1.2); check("replace leaves one", await g.evaluate("() => [...haul.sim.e.values()].filter(e => e.name === 'KICK DUST').map(e => e.frames).join()") == "4000")
        await row("#right", "KICK ROOM 01").click(); await row("#right", "KICK ROOM 02").click(modifiers=["ControlOrMeta"]); await g.keyboard.press("Delete"); await answer("Delete"); await asyncio.sleep(.4); check("delete two", await names("#right") == ["KICK DUST"], await names("#right"))
        await row("#left", "tin roof").click(); await g.keyboard.press("F2"); await answer("Rename", "tin roof wet.wav"); await asyncio.sleep(.3); check("a PC file renamed", (A / "tin roof wet.wav").exists()); await row("#left", "tin roof wet").drag_to(row("#left", "Voices")); await asyncio.sleep(.4); check("a PC file moved by dragging", (A / "Voices" / "tin roof wet.wav").exists())
        await g.evaluate("() => haul.R.go(-1)"); await row("#right", "INCOMING").click(); await g.keyboard.press("Delete"); await answer("OK"); await row("#right", "DRUMS").click(button="right"); await g.screenshot(path=str(OUT / "transmit-3.png")); await g.keyboard.press("Escape")
        await g.keyboard.press("Escape"); await g.click("#toMycel"); await g.wait_for_selector("#mywait", state="hidden", timeout=120000); await asyncio.sleep(3); my = next(f for f in g.frames if "mycel.html" in f.url)
        check("Mycel opens under the samples, its patches read", "1 patch" in await my.inner_text("#foot"), await my.inner_text("#foot")); check("and is what the window shows", await g.evaluate("() => { const r = document.querySelector('#mycel').getBoundingClientRect(); return r.top < 120 && r.bottom <= innerHeight + 1 && r.height > 300; }"), await g.evaluate("() => JSON.stringify(document.querySelector('#mycel').getBoundingClientRect())"))
        await g.screenshot(path=str(OUT / "transmit-5.png")); await my.evaluate("() => { window.heard = []; addEventListener('message', e => heard.push(e.data)); }")
        await g.click("#toTop"); await asyncio.sleep(1); check("and back to the samples", await g.evaluate("() => document.querySelector('#page').scrollTop") == 0); await g.screenshot(path=str(OUT / "transmit-6.png"))
        await g.click("#jclear"); await g.evaluate("() => haul.R.go(0)"); await g.locator("#left .row:not(.dir)").first.click(); await g.click("#toDn"); await asyncio.sleep(.6)
        if await g.locator("#ask[open]").count(): await answer("Replace")
        await idle(); await asyncio.sleep(.3); h = await my.evaluate("() => heard"); check("Mycel waits while samples move", "mycel-busy" in h and h[-1] == "mycel-free", h)
        fits = await g.evaluate("() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight]"); check("nothing runs out of the window", all(fits)); check("no script errors", not errs, errs)
    p.terminate(); print("FAILED: " + ", ".join(bad) if bad else "all pass"); sys.exit(bool(bad))
try: asyncio.run(main())
except Exception:
    try:   # what the window showed when it stuck, where the machine can take a picture
        if sys.platform == "darwin": subprocess.run(["screencapture", "-x", str(OUT / "stuck.png")], timeout=20)
    except Exception: pass
    raise

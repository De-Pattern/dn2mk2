"""index.html (Sample Import) in the site's new look: python3 tools/import/restyle.py SRC OUT. The page's scripts are carried over byte for byte;
only its style and the markup around the tool change (owner, 2026-12-25)."""
import re, sys
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf8").read()
scripts = s[s.index('<script id="core">'):]
body = s[s.index("<main>"):s.index("</main>")]
sec = re.findall(r"  <section.*?</section>", body, re.S); assert len(sec) == 7
inner = lambda x: re.sub(r"^\s*<section[^>]*>|</section>$", "", x.strip(), flags=re.S).strip()
head = lambda x, t: re.sub(r"<h2>.*?</h2>", f"<h3>{t}</h3>" if t else "", x, count=1, flags=re.S)
css = s[s.index("<style>") + 7:s.index("</style>")]
css = re.sub(r"@media \(prefers-color-scheme: light\) \{.*?\n\}\n", "", css, count=1, flags=re.S)
NEW = """
/* ---- the look of 2026-12-25: Transmit's grained field behind, the patcher's type, each tool a panel of its own ---- */
:root { --bg: #0b0c0e; --panel: rgba(11,12,14,.9); --line: #2a2d32; --line2: #4a4e55; --text: #ecebe7; --dim: #a3a6ab; --accent: #5cc2ba; --ok: #5fe3b0; --warn: #e8c14a; --bad: #ef6a5a; --rec: #8b8f96; --yours: #3fa49d; --new: #d5627c;
  --sans: "Space Grotesk", ui-sans-serif, system-ui, "Segoe UI", sans-serif; --mono: "JetBrains Mono", ui-monospace, Consolas, monospace; color-scheme: dark; }
html { scroll-behavior: smooth; scroll-padding-top: 20px; background: #060708; }
body { background: none; font: 14.5px/1.5 var(--sans); min-height: 100vh; }
.field { position: fixed; inset: 0; z-index: -1; background: url(art/noise.png) 0 0 / 160px 160px, linear-gradient(rgba(6,7,8,.18), rgba(6,7,8,.62)), url(art/field.jpg) center / cover, #060708; }
main { max-width: 1320px; padding: 0 24px 72px; }
.nav { display: flex; align-items: center; gap: 12px 26px; flex-wrap: wrap; padding: 18px 0; }
.nav a { color: var(--text); text-decoration: none; font-weight: 500; padding: 8px 0; border-bottom: 2px solid transparent; } .nav a:hover, .nav [aria-current] { border-bottom-color: var(--text); }
.nav .brand { font: 600 14px/1 var(--mono); letter-spacing: .14em; margin-right: auto; border: 0; }
.nav .getapp { margin: 0 0 0 6px; padding: 0; border: 0; gap: 10px; } .nav .getapp img { width: 44px; height: 44px; border-radius: 10px; border-color: rgba(236,235,231,.34); } .getapp b { font-weight: 700; line-height: 1.2; }
.hero { padding: clamp(28px, 5vw, 64px) 0 clamp(22px, 3vw, 36px); display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 18px 48px; align-items: end; }
h1 { font: 700 clamp(38px, 6vw, 78px)/.98 var(--sans); letter-spacing: -.015em; margin: 0; text-wrap: balance; }
.hero p { margin: 0; font-size: 17px; line-height: 1.5; max-width: 46ch; }
.panel { position: relative; background: var(--panel); border: 1px solid rgba(236,235,231,.2); border-radius: 16px; padding: 0; margin: 0 0 22px; box-shadow: 0 24px 60px rgba(0,0,0,.5); overflow: hidden; }
.panel::before { content: ""; position: absolute; z-index: 1; left: 0; right: 0; top: 0; height: 3px; background: url(art/strip.jpg) center / 100% 60px; }
.ph { display: flex; flex-wrap: wrap; align-items: end; gap: 10px 28px; padding: 26px 26px 18px; } .ph > div { flex: 1 1 420px; min-width: 0; }
.panel h2 { font: 700 clamp(24px, 2.6vw, 34px)/1.05 var(--sans); letter-spacing: -.005em; text-transform: none; color: var(--text); margin: 0 0 6px; }
.ph p { margin: 0; color: var(--dim); max-width: 74ch; }
.soon { font: 500 13px/1 var(--sans); border: 1px solid var(--line2); border-radius: 999px; padding: 8px 13px; color: var(--text); white-space: nowrap; }
#mycel iframe { display: block; width: 100%; height: min(74vh, 720px); border: 0; border-top: 1px solid var(--line); background: rgba(6,7,8,.55); color-scheme: dark; }
.stepbox { border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; margin: 0; padding: 22px 26px 24px; }
#xfer.stepbox { border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; padding: 22px 26px 24px; }
.stepbox h3 { font: 600 17px/1.2 var(--sans); margin: 0 0 14px; }
.share { display: flex; flex-wrap: wrap; gap: 14px 28px; align-items: center; } .share > div { flex: 1 1 340px; } .share h3 { margin: 0 0 4px; } .share .note { margin: 0; }
.duo { display: grid; grid-template-columns: 1fr 1fr; } .duo .stepbox + .stepbox { border-left: 1px solid var(--line); }
select, button, input[type=text], input[type=number] { background: #121316; border-color: var(--line2); min-height: 38px; } button:hover:not(:disabled), select:hover { border-color: var(--text); }
button.primary { background: #f4f3ef; border-color: #f4f3ef; color: #0a0b0c; font-weight: 700; padding: 8px 18px; } button.primary:hover:not(:disabled) { background: #fff; }
:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
.x, tr.lfold button.tw { min-height: 0; } td input[type=text], td input[type=number], .pane-head button, .pane-foot button, .pane-head select { min-height: 32px; } input[type=checkbox] { accent-color: #f4f3ef; }
.tab { min-height: 38px; } .tab[aria-selected=true] { background: #f4f3ef; color: #0a0b0c; }
.pane, .scrollbox, .stat, .bar { background: rgba(6,7,8,.72); } .pane { border-color: var(--line2); border-radius: 10px; } .pane-head { padding: 11px 12px; }
.pane-head b { font: 600 15px/1 var(--sans); letter-spacing: 0; text-transform: none; }
.pane-body thead th, .scrollbox thead th { background: #0c0d0f; } .pane-body { height: 440px; scrollbar-color: var(--line2) transparent; scrollbar-width: thin; } .navline { background: #111316; } tr.up td { background: #0c0d0f; }
th { font-size: 13px; } .stat b, .slot, .crumb, .navline .here, #log, td input { font-family: var(--mono) !important; } .stat span, .legend, .mid .note, .pill { font-size: 13px; } #log { font-size: 12.5px; }
.mid { width: 104px; } #sendBtn { min-height: 56px; padding: 0 16px; }
progress { appearance: none; height: 8px; border: 0; border-radius: 4px; overflow: hidden; background: #1b1c20; } progress::-webkit-progress-bar { background: #1b1c20; } progress::-webkit-progress-value { background: url(art/strip.jpg) left / 1100px 60px; }
.more { border-top: 1px solid var(--line); } .more > summary { cursor: pointer; padding: 18px 26px; font-weight: 600; font-size: 16px; } .more > summary:hover { background: rgba(236,235,231,.05); }
footer { color: #c9c8c3; font-size: 13.5px; padding: 6px 2px; } footer a, .note a { color: var(--text) !important; text-underline-offset: 3px; }
@media (max-width: 900px) { .hero, .duo { grid-template-columns: minmax(0, 1fr); } .duo .stepbox + .stepbox { border-left: 0; } .mid { width: auto; } }
@media (max-width: 640px) { main { padding: 0 12px 48px; } .ph, .stepbox, .more > summary { padding-left: 16px; padding-right: 16px; } .nav { gap: 6px 18px; } .nav .brand { width: 100%; } .nav .getapp { margin: 4px 0 0; width: 100%; } #xfer.stepbox { padding-left: 16px; padding-right: 16px; } #mycel iframe { height: 72vh; } #xfer label, #xfer select { max-width: 100%; } }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
"""
hd = s[:s.index("<style>")].replace('content="#111214"', 'content="#0a0b0c"')
fonts = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">\n'
if "--preview" in sys.argv: fonts += '<meta name="robots" content="noindex">\n'
fw = inner(sec[4]); dg = inner(sec[5]); er = inner(sec[6])
xf = re.sub(r'<section id="xfer" class="lib-mode">', '<section id="xfer" class="lib-mode stepbox">', sec[1].strip())
html = hd + fonts + "<style>" + css + NEW + "</style>\n</head>\n<body>\n<div class=\"field\" aria-hidden=\"true\"></div>\n<main>\n" + f'''  <nav class="nav" aria-label="Main"><a class="brand" href="#top">DIGITONE II TOOLS</a>
    <a href="#mycel" class="online">Mycel</a><a href="#import">Sample Import</a><a href="patcher.html">Firmware Patcher</a><a href="https://discord.gg/UzgGRbHhP" target="_blank" rel="noopener">Discord</a>
    <a class="getapp" href="https://github.com/De-Pattern/dn2mk2/releases/latest" target="_blank" rel="noopener" title="Transmit for Windows: moves samples and folders between your computer and the Digitone II, both ways">
      <img src="icons/transmit.jpg?v=3" width="44" height="44" alt="" onerror="this.remove()"><span><b>Get the Transmit app</b><small>For Windows</small></span></a></nav>
  <header class="hero" id="top"><h1>Samples in.<br>Patches out.</h1>
    <p>Send your own samples to a Digitone II running DN2 mk2 or RIFT, and trade patches with everyone else who plays one. It all runs in Chrome or Edge, over USB.</p></header>

  <section class="panel online" id="mycel"><div class="ph"><div><h2>Mycel</h2><p>One shared map of everybody's patches, for RIFT and DN2 mk2. Pick a node, listen, load it straight into a track, and save it on the Digitone if you like it.</p></div></div>
    <iframe src="mycel.html?embed" title="Mycel, the shared patch map"></iframe></section>

  <section class="panel" id="import"><div class="ph"><div><h2>Sample Import</h2><p>For DN2 mk2 or RIFT, any recent version. Set USB CONFIG on the instrument to USB MIDI or Overbridge, and close Elektron Transfer first.</p></div></div>
    <div class="stepbox">{head(inner(sec[0]), "1. Connect the instrument")}</div>
    <div class="stepbox online share"><div><h3>Share a patch</h3><p class="note">Send the sound on any track to Mycel, the shared map above. Your name goes on it.</p></div><button class="primary" id="toMycel" type="button">Send a patch to Mycel</button></div>
    {head(xf, "2. Choose and send")}
    <div class="duo"><div class="stepbox">{head(inner(sec[2]), "3. Memory")}</div>
    <div class="stepbox">{head(inner(sec[3]), "4. Transfers")}</div></div>
    <details class="more"><summary>Diagnostics for bug reports</summary><div class="stepbox">{head(dg, "")}</div></details>
    <details class="more"><summary>Erase the mod's data before going back to stock</summary><div class="stepbox">{head(er, "")}</div></details>
    <details class="more"><summary>About the firmware</summary><div class="stepbox">{head(fw, "")}</div></details>
  </section>
  <footer>Unofficial: not made or supported by Elektron. Your files go straight to the instrument, not to a server. <a href="index.html" download="DN2-Sample-Import.html">Keep a copy of this page for offline use</a></footer>
</main>
<script>if (location.protocol === "file:") document.querySelectorAll(".online").forEach(e => e.remove());
else document.getElementById("toMycel").onclick = () => {{ const f = document.querySelector("#mycel iframe"); document.getElementById("mycel").scrollIntoView(); f.contentWindow.postMessage("mycel-drop", location.origin); }};</script>

''' + scripts
assert html.endswith(scripts)
ids = lambda t: sorted(re.findall(r'\bid="([^"$]+)"', t[:t.index('<script id="core">')]))
missing = set(ids(s)) - set(ids(html)); assert not missing, missing
assert len(set(ids(html))) == len(ids(html)), "an id twice"
open(out, "w", encoding="utf8").write(html); print(out, len(html), "ids", len(ids(html)))

"""patcher.html's Features section from features_data.py; --md mk2|rift prints a README's list."""
import pathlib, sys
import html,re
from features_data import *
e=html.escape
def tx(s): return re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',re.sub(r'\[([^\]]+)\]',r'<span class="key">\1</span>',e(s)))
tag='<span class="tst">TEST build</span>'
def tile(m): i,n,d=m; return f'<li><img src="icons/machines/{i}.png" width="46" height="32" alt="" loading="lazy"><div><b>{e(n)}</b><span>{tx(d)}</span></div></li>'
def li(f): return f'<li><b>{e(f[0])}</b>{" "+tag if len(f)>2 else ""}<span>{tx(f[1])}</span></li>'
def card(c,name,href,sub,M,F): return f'''      <div class="fcol {c}">
        <div class="fhead"><div><h3>{name}</h3>
        <p class="fsub">{sub}</p></div>
        <a class="btn-o" href="{href}">Build {name} <span aria-hidden="true">↓</span></a></div>
        <h4>Machines you only get here</h4>
        <ul class="mach">
          {chr(10).join("          "+tile(m) for m in M).strip()}
        </ul>
        <h4>Features you only get here</h4>
        <ul class="flist">
          {chr(10).join("          "+li(f) for f in F).strip()}
        </ul>
        <a class="btn-o" href="{href}">Build {name.replace("The ","")} <span aria-hidden="true">↓</span></a>
      </div>'''
def grp(g): return f'''        <div class="fgrp">
          <h4>{e(g[0])}</h4>
          <ul class="flist">
            {chr(10).join("            "+li(f) for f in g[1]).strip()}
          </ul>
        </div>'''
S=f'''  <!-- features: start (what each firmware adds over stock; the same list is in both firmware repositories' READMEs) -->
  <section class="readme feats" id="features" aria-labelledby="featTitle">
    <h2 id="featTitle"><svg width="20" height="20"><use href="#i-layers"/></svg>What you get that stock doesn't have</h2>
    <p>Everything the stock Digitone II does is still there: its own machines, sequencer, projects and presets, except for the few changes listed at the end. This is what each firmware adds. {tag} marks what is only in the newest test build, not the main release yet.</p>
    <div class="fcols">
{card("mk","DN2 mk2","#mod","The Machinedrum and the Monomachine inside the Digitone II.",MK2_M,MK2_F)}
{card("rf","RIFT","#rift","New engines made for this instrument.",RIFT_M,RIFT_F)}
    </div>
    <details class="fboth" open>
      <summary>In both</summary>
      <p class="fsub">Sampling, live recording and a deeper sequencer, whichever one you pick.</p>
      <div class="fgrps">
{chr(10).join(grp(g) for g in BOTH)}
      </div>
    </details>
    <script>if (innerWidth < 700) document.querySelector(".fboth").open = false;</script>
    <div class="fchg">
      <h3>What changes from stock</h3>
      <ul>
{chr(10).join("        <li>"+tx(c)+"</li>" for c in CHG_BOTH+["**DN2 mk2:** "+c for c in CHG_MK2]+["**RIFT:** "+c for c in CHG_RIFT])}
      </ul>
    </div>
  </section>
  <!-- features: end -->

'''
CSS='''/* features: what each firmware adds over stock (owner, 2026-12-25) */
.feats { margin: 0 0 30px; }
.fcols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
.fcol, .fboth, .fchg { border: 1px solid var(--line); border-radius: 8px; padding: 18px 20px; background: rgba(20,21,24,.6); min-width: 0; }
.fcol { border-top: 3px solid #3fa49d; } .fcol.rf { border-top-color: #a33f58; }
.fboth, .fchg { margin-top: 16px; }
.feats h3 { font: 700 22px/1.1 var(--sans); letter-spacing: .03em; margin: 0 0 4px; }
.feats h4 { font: 600 12px/1.3 var(--mono); letter-spacing: .1em; text-transform: uppercase; margin: 18px 0 8px; color: var(--dim); }
.feats .fsub { margin: 0; color: var(--dim); font-size: 13.5px; }
.feats ul { margin: 0; padding: 0; list-style: none; }
.mach { display: grid; gap: 1px; }
.mach li { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 14px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); }
.mach li:first-child { border-top: 0; }
.mach img { width: 92px; height: 64px; background: #050606; border: 1px solid var(--line); border-radius: 4px; image-rendering: pixelated; }
.mach b, .flist b { font-weight: 600; font-size: 14px; }
.mach span:not(.key), .flist li > span:not(.tst) { display: block; font-size: 13px; line-height: 1.5; color: #c4c5c6; margin-top: 2px; }
.flist li { margin: 0 0 11px; }
.flist .key, .mach .key, .fchg .key { white-space: nowrap; }
.tst { display: inline-block; font: 600 10.5px/1 var(--mono); letter-spacing: .06em; color: var(--warn); border: 1px solid var(--warn); border-radius: 999px; padding: 3px 7px; margin-left: 4px; vertical-align: 1px; white-space: nowrap; }
.fcol .btn-o { margin-top: 8px; }
.fhead { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px 16px; } .fhead .btn-o { flex: none; margin-top: 0; }
.fgrps { columns: 3; column-gap: 28px; margin-top: 18px; }
.fgrp { break-inside: avoid; padding-bottom: 8px; } .fgrp h4 { margin-top: 0; }
.fboth > summary { cursor: pointer; font: 700 22px/1.1 var(--sans); letter-spacing: .03em; margin: 0 0 4px; } .fboth > summary:focus-visible { outline: 2px solid var(--text); outline-offset: 4px; }
.fchg li { font-size: 13.5px; margin: 8px 0 0; padding-left: 16px; position: relative; }
.fchg li::before { content: ""; position: absolute; left: 0; top: .6em; width: 6px; height: 1.5px; background: var(--dim); }
@media (max-width: 1100px) { .fgrps { columns: 2; } }
@media (max-width: 860px) { .fcols { grid-template-columns: 1fr; } }
@media (max-width: 620px) { .fgrps { columns: 1; } .fcol, .fboth, .fchg { padding: 16px 14px; } .mach li { grid-template-columns: 69px minmax(0, 1fr); gap: 12px; } .mach img { width: 69px; height: 48px; } }

/* footer */'''
def md(which):
    """GitHub markdown: this firmware's own machines and features, then what both have"""
    M,F,chg=(MK2_M,MK2_F,CHG_MK2) if which=="mk2" else (RIFT_M,RIFT_F,CHG_RIFT)
    row=lambda f: f"- **{f[0]}**{' *(TEST build)*' if len(f)>2 else ''}: {f[1]}"
    o=["**Machines**\n","| | machine | what it is |","|---|---|---|"]+[f'| <img src="https://de-pattern.github.io/dn2mk2/icons/machines/{i}.png" width="46" height="32" alt=""> | **{n}** | {d} |' for i,n,d in M]
    o+=["","**Only in this firmware**\n"]+[row(f) for f in F]
    for g,L in BOTH: o+=["",f"**{g}**\n"]+[row(f) for f in L]
    o+=["","**What changes from stock**\n"]+["- "+c for c in [c.replace("Both are built","Built",1) for c in CHG_BOTH]+chg]
    return "\n".join(o)


if "--md" in sys.argv:
    print(md(sys.argv[-1])); sys.exit()
p=pathlib.Path(__file__).resolve().parents[2]/'patcher.html'; s=open(p).read()
s=re.sub(r'  <!-- features: start.*?<!-- features: end -->\n\n','',s,flags=re.S)
s=re.sub(r'/\* features: what each firmware.*?/\* footer \*/','/* footer */',s,flags=re.S)
assert s.count('/* footer */')==1; s=s.replace('/* footer */',CSS)
i=re.search(r'<[a-z]+ class="cards"',s).start(); i=s.rindex('\n',0,i)+1; s=s[:i]+S+s[i:]
if 'href="#features">Features' not in s:
    s=s.replace('<a href="#top" class="on">Home</a>\n','<a href="#features">Features</a>\n',1)
    s=s.replace('<ul class="feat">\n','<ul class="feat">\n      <li><a href="#features"><svg width="20" height="20"><use href="#i-doc"/></svg>What it adds</a></li>\n',1)
    s=s.replace('<b>Which firmware:</b> if you are not sure,','<b>Which firmware:</b> <a href="#features">see what each one adds</a>. If you are not sure,',1)
open(p,'w').write(s); print(s.count('id="features"'),s.count('#features'))

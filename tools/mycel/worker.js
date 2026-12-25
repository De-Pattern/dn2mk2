// Mycel's shared store: a Cloudflare Worker with one D1 database bound as DB (schema.sql).
// No accounts, email addresses or passwords: a player's key is made in their browser and only its hash is kept here.
// To take a patch out by hand: DELETE FROM patches WHERE id = '...' in the database's console.
const SITE = "https://de-pattern.github.io", BYTES = 364, SHOWN = 500, MOST = 20000, DAY = 86400e3;
// The machines that can be shared, by firmware: the two number theirs differently (18 is FASCIA in RIFT, FM+ STAT in DN2 mk2).
// No sample machines (a patch holds no audio), MIDI, LIGATURE (its wiring is the project's) or FX machines.
const TYPES = { rift: new Set([0, 1, 2, 3, 18, 19, 20, 22, 25, 26, 29]), mk2: new Set([0, 1, 2, 3, 5, 6, 7, 14, 15, 16, 18, 19, 20]) };
const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": SITE, "access-control-allow-methods": "GET, POST, DELETE", "access-control-allow-headers": "content-type, x-key", "access-control-max-age": "86400", vary: "origin", "x-content-type-options": "nosniff" } });
const no = (status, error) => say(status, { error });
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const clean = (s, n) => typeof s === "string" ? s.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim().slice(0, n) : "";
function preset(b64) {
  let d; try { d = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { return null; }
  const at = (o, v) => v.every((b, i) => d[o + i] === b);
  return d.length === BYTES && at(0, [0, 0, 0, 3, 0, 0xBE, 0xEF, 0xBA, 0xCE]) && at(BYTES - 4, [0xBA, 0xCE, 0xF0, 0x0C]) && btoa(String.fromCharCode(...d)) === b64 ? d : null;
}
async function limit(db, who, kind, hour, day) {
  const now = Date.now();
  await db.prepare("DELETE FROM recent WHERE at < ?").bind(now - DAY).run();
  const r = await db.prepare("SELECT COUNT(*) AS d, COALESCE(SUM(at > ?), 0) AS h FROM recent WHERE who = ? AND kind = ?").bind(now - 36e5, who, kind).first();
  if (r.h >= hour || r.d >= day) return false;
  await db.prepare("INSERT INTO recent VALUES (?, ?, ?)").bind(who, kind, now).run();
  return true;
}
async function handle(req, db) {
  const url = new URL(req.url), id = (url.pathname.match(/^\/v1\/patches\/([0-9a-f]{16})$/) || [])[1];
  if (req.method === "OPTIONS") return say(200, {});
  if (req.method === "GET" && url.pathname === "/v1/patches") {
    const r = await db.prepare("SELECT id, name, player, note, fw, type, at, loads FROM patches ORDER BY at DESC LIMIT ?").bind(SHOWN).all();
    return say(200, { patches: r.results });
  }
  if (req.method === "GET" && id) {
    const r = await db.prepare("SELECT id, fw, type, data FROM patches WHERE id = ?").bind(id).first();
    return r ? say(200, r) : no(404, "That patch is gone.");
  }
  if (req.method !== "POST" && req.method !== "DELETE") return no(404, "Nothing here.");
  if (req.headers.get("origin") !== SITE) return no(403, "Only the Mycel page can do that.");
  const salt = (await db.prepare("SELECT v FROM salt WHERE id = 1").first()).v, who = await hash(salt + (req.headers.get("cf-connecting-ip") || ""));
  const loaded = (url.pathname.match(/^\/v1\/patches\/([0-9a-f]{16})\/loaded$/) || [])[1];
  if (req.method === "POST" && loaded) {
    if (await limit(db, who, "l" + loaded, 1, 1)) await db.prepare("UPDATE patches SET loads = loads + 1 WHERE id = ?").bind(loaded).run();
    return say(200, {});
  }
  const key = req.headers.get("x-key") || "";
  if (!/^[0-9a-f]{64}$/.test(key)) return no(400, "This browser has no Mycel key. Reload the page.");
  const owner = await hash("mycel" + key);
  if (req.method === "DELETE" && id) {
    const r = await db.prepare("DELETE FROM patches WHERE id = ? AND owner = ?").bind(id, owner).run();
    return r.meta.changes ? say(200, {}) : no(403, "Only the browser that dropped a patch can remove it.");
  }
  if (req.method === "POST" && url.pathname === "/v1/patches") {
    const text = await req.text(); if (text.length > 4000) return no(413, "Too big.");
    let b; try { b = JSON.parse(text); } catch { return no(400, "Not readable."); }
    const name = clean(b && b.name, 24), player = clean(b && b.player, 18), note = clean(b && b.note, 90), d = preset(b && b.data);
    if (!name || !player) return no(400, "A patch needs a name, and so do you.");
    if (!d) return no(400, "That isn't a Digitone II preset.");
    const fw = b.fw; if (fw !== "rift" && fw !== "mk2") return no(400, "Which firmware is it from?");
    if (!TYPES[fw].has(d[249])) return no(400, "That machine can't be shared yet.");
    if (!await limit(db, who, "drop", 12, 40)) return no(429, "That's a lot of patches. Try again in an hour.");
    if ((await db.prepare("SELECT COUNT(*) AS n FROM patches").first()).n >= MOST) return no(507, "Mycel is full.");
    const now = Date.now(), low = player.toLowerCase();
    await db.prepare("INSERT OR IGNORE INTO players VALUES (?, ?, ?, ?)").bind(low, player, owner, now).run();
    if ((await db.prepare("SELECT owner FROM players WHERE lower = ?").bind(low).first()).owner !== owner) return no(409, "Somebody already uses that name. Pick another one.");
    const nid = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join("");
    const r = await db.prepare("INSERT OR IGNORE INTO patches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)").bind(nid, name, player, note, fw, d[249], b.data, owner, now).run();
    return r.meta.changes ? say(200, { id: nid, name, player, note, fw, type: d[249], at: now, loads: 0 }) : no(409, "That exact patch is already in Mycel.");
  }
  return no(404, "Nothing here.");
}
export default { async fetch(req, env) { try { return await handle(req, env.DB); } catch (e) { console.error(e); return no(500, "Mycel had a problem. Try again in a minute."); } } };

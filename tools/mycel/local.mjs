// The worker on this computer, for tests: node tools/mycel/local.mjs PORT ORIGIN
import { DatabaseSync } from "node:sqlite"; import http from "node:http"; import fs from "node:fs";
const dir = new URL(".", import.meta.url), port = +process.argv[2] || 8799, origin = process.argv[3];
let src = fs.readFileSync(new URL("worker.js", dir), "utf8"); if (origin) src = src.replace("https://de-pattern.github.io", origin);
const w = (await import("data:text/javascript," + encodeURIComponent(src))).default, db = new DatabaseSync(":memory:"); db.exec(fs.readFileSync(new URL("schema.sql", dir), "utf8"));
const DB = { prepare(q) { const s = db.prepare(q); let a = []; return { bind(...v) { a = v; return this; }, async first() { return s.get(...a) || null; }, async all() { return { results: s.all(...a) }; }, async run() { return { meta: { changes: Number(s.run(...a).changes) } }; } }; } };
http.createServer(async (q, r) => { let b = ""; for await (const c of q) b += c; const x = await w.fetch(new Request("http://l" + q.url, { method: q.method, headers: q.headers, body: b || undefined }), { DB }); r.writeHead(x.status, Object.fromEntries(x.headers)); r.end(await x.text()); }).listen(port, () => console.log("up", port));

// 로컬 실행용: node dev.mjs → http://localhost:8788 (Node 22 이상, 설치할 패키지 없음). 데이터는 메모리에만 있다. 배포에는 쓰지 않는다
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = new URL("./", import.meta.url);

// 관리자 화면 주소. 바꾸는 방법은 README "관리자 주소"
export const DESK = "desk-jruynvp4vj";
export function makeEnv(extra = {}, { seed = false } = {}) {
  const s = new DatabaseSync(":memory:"); s.exec(readFileSync(new URL("schema.sql", root), "utf8"));
  if (seed) s.exec(readFileSync(new URL("seed.sql", root), "utf8"));
  const stmt = (sql, args = []) => {
    const q = () => { const p = s.prepare(sql); p.setAllowUnknownNamedParameters(true); return p; };
    const named = Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]));
    return { bind: (...a) => stmt(sql, a), all: async () => ({ results: q().all(named) }), first: async () => q().get(named) ?? null,
      run: async () => ({ meta: { changes: Number(q().run(named).changes) } }) };
  };
  const files = new Map();
  return { ASSETS: { fetch: async (r) => asset(new URL(r.url).pathname) }, DB: { raw: s, prepare: (x) => stmt(x), batch: async (l) => { s.exec("BEGIN"); try { const r = []; for (const x of l) r.push(await x.run()); s.exec("COMMIT"); return r; } catch (e) { s.exec("ROLLBACK"); throw e; } } },
    IMAGES: { files, put: async (k, v) => files.set(k, v), get: async (k) => (files.has(k) ? { body: files.get(k) } : null), delete: async (l) => l.forEach((k) => files.delete(k)) }, ...extra };
}

// Pages의 정적 파일. 배포에서는 Cloudflare가 준다
async function asset(path) {
  const file = path === "/" ? "index.html" : path.includes(".") ? path.slice(1) : `${path.slice(1)}.html`;
  if (file.includes("..")) return new Response(null, { status: 404 });
  const ext = file.split(".").pop(), type = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", webmanifest: "application/manifest+json" }[ext];
  try { const b = await readFile(new URL(`public/${file}`, root)); return new Response(b, { headers: { "content-type": `${type || "application/octet-stream"}${type?.startsWith("text/") ? "; charset=utf-8" : ""}`, etag: `"${createHash("md5").update(b).digest("hex")}"` } }); }
  catch { return new Response(await readFile(new URL("public/404.html", root)), { status: 404, headers: { "content-type": "text/html; charset=utf-8" } }); }
}
export async function handle(request, env) {
  const path = new URL(request.url).pathname, ctx = { request, env, data: {}, params: {}, waitUntil: (p) => { env.WAITS?.push(p); } };
  const call = async (file) => { const m = await import(new URL(file, root)); const f = m.onRequest ?? m[`onRequest${request.method[0]}${request.method.slice(1).toLowerCase()}`]; return f ? f(ctx) : new Response(null, { status: 405 }); };
  if (path.startsWith(`/api/${DESK}/`)) {
    const sub = path.slice(DESK.length + 6); ctx.params.path = sub.split("/");
    ctx.next = () => sub === "pricing" ? call(`functions/api/${DESK}/pricing.js`) : call(`functions/api/${DESK}/[[path]].js`);
    return call(`functions/api/${DESK}/_middleware.js`);
  }
  if (path.startsWith("/img/")) { ctx.params.key = path.slice(5); return call("functions/img/[key].js"); }
  if (["/api/site", "/api/status", "/api/notices", "/api/kakao-skill", "/api/discord", "/api/pricing", "/api/deposit-hook"].includes(path)) return call(`functions${path}.js`);
  ctx.next = () => asset(path);
  return call("functions/_middleware.js");
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase()) {
  const env = makeEnv({ DEV_ADMIN: "1" }, { seed: true });
  createServer(async (q, r) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const res = await handle(new Request(`http://localhost:8788${q.url}`, { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer()));
  }).listen(8788, "127.0.0.1", () => console.log(`http://localhost:8788  관리자: /${DESK}`));
}

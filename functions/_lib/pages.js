// functions/_lib/pages.js : 손님 화면을 보낼 때 창 제목·검색 소개·카톡 미리보기·홈 화면 이름을 채운다 (#T-26)
// 카카오톡과 검색엔진은 JS를 실행하지 않으므로 서버가 채워야 한다. 값을 못 읽으면 원본 화면을 그대로 보낸다
import { copyOf, readCopy } from "../../public/js/copy.js";
import { json } from "./http.js";

export const PAGES = ["/", "/notice", "/apply", "/mvp", "/pricing", "/qna", "/reservation", "/contact", "/terms", "/privacy"];
export const MANIFEST = "/site.webmanifest", SHARE_IMAGE = "/assets/share.jpg";
// public/_headers와 같은 값이다. Functions가 만든 응답에는 _headers가 붙지 않을 수 있어 직접 넣는다(test가 두 값을 비교한다)
export const SECURITY = {
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src https://cdn.jsdelivr.net; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "Strict-Transport-Security": "max-age=31536000", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};
export const PREVIEW_HEADERS = { ...SECURITY, "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": SECURITY["Content-Security-Policy"].replace("frame-ancestors 'none'", "frame-ancestors 'self'"), "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TITLE = { "/": "home.seo" };
export function fillHead(html, path, { copy, image, origin }) {
  const t = copyOf(copy), meta = (attr, name, value) => `<meta ${attr}="${name}" content="${esc(value)}">`;
  const og = [["og:type", "website"], ["og:site_name", t("app.name")], ["og:title", t("common.share_title")], ["og:description", t("common.share_desc")], ["og:url", origin + (path === "/" ? "/" : path)], ["og:image", origin + (image ? `/img/${image}` : SHARE_IMAGE)]];
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(t(TITLE[path] ?? `${path.slice(1)}.head`))}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => meta("name", "description", t("home.seo_2")))
    .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*">/, () => meta("name", "apple-mobile-web-app-title", t("app.name")))
    .replace(/\s*<meta property="og:[^>]*>/g, "")
    .replace("</head>", () => `${og.map(([k, v]) => `  ${meta("property", k, v)}\n`).join("")}</head>`);
}
export function fillManifest(text, { copy }) { const m = JSON.parse(text), name = copyOf(copy)("app.name"); return JSON.stringify({ ...m, name, short_name: name }, null, 2); }

// 이 칸들만 담은 작은 값. 30초 동안 엣지에 두고, DB가 0.3초 안에 답하지 않으면 포기한다
export async function readMeta(ctx, wait = 300) {
  const store = globalThis.caches?.default, key = new Request(new URL("/api/_meta", ctx.request.url));
  const hit = store && await store.match(key); if (hit) return hit.json();
  let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("late")), wait); });
  try {
    const { results } = await Promise.race([ctx.env.DB.prepare("SELECT key,value FROM settings WHERE key IN('copy_meta','share_image')").all(), late]);
    const s = Object.fromEntries(results.map((r) => [r.key, r.value])), v = { copy: readCopy(s, ["copy_meta"]), image: /^[0-9a-f]{32}\.(webp|jpg|png)$/.test(s.share_image ?? "") ? s.share_image : "" };
    if (store) ctx.waitUntil(store.put(key, json(v, 200, { "cache-control": "public, max-age=30" })));
    return v;
  } finally { clearTimeout(timer); }
}
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
const bare = (tag) => tag.trim().replace(/^W\//, "");

export async function page(ctx) {
  const { request, env } = ctx, url = new URL(request.url), path = url.pathname;
  // 원본 파일이 그대로라는 이유로 304가 나오면 예전 제목이 남는다. 조건을 빼고 원본을 받아 아래에서 직접 비교한다
  const headers = new Headers(request.headers); for (const h of ["if-none-match", "if-modified-since", "range"]) headers.delete(h);
  const res = await env.ASSETS.fetch(new Request(request.url, { method: "GET", headers }));
  if (res.status !== 200) return res;
  const source = await res.text();
  let body = source, tag = "plain";
  try { const v = await readMeta(ctx); body = path === MANIFEST ? fillManifest(source, v) : fillHead(source, path, { ...v, origin: url.origin }); tag = await hash(JSON.stringify(v)); }
  catch (e) { body = source; console.error("page", path, e?.message); }
  const out = new Headers(res.headers); for (const h of ["content-length", "content-encoding", "last-modified"]) out.delete(h);
  for (const [k, v] of Object.entries(SECURITY)) out.set(k, v);
  if (!out.has("cache-control")) out.set("cache-control", "public, max-age=0, must-revalidate");
  const etag = `W/"${bare(res.headers.get("etag") ?? "").replaceAll('"', "") || await hash(source)}-${tag}"`; out.set("etag", etag);
  if ((request.headers.get("if-none-match") ?? "").split(",").some((x) => bare(x) === bare(etag))) { out.delete("content-type"); return new Response(null, { status: 304, headers: out }); }
  return new Response(request.method === "HEAD" ? null : body, { headers: out });
}

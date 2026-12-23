export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
export const settings = async (db) => Object.fromEntries((await db.prepare("SELECT key,value FROM settings").all()).results.map((r) => [r.key, r.value]));
export const fail = (message, status = 400, extra = {}) => json({ error: message, ...extra }, status);

// 공개 API를 30초 동안 엣지에 저장해 D1 무료 한도를 아낀다. 로컬에는 caches가 없으므로 그냥 실행한다
export async function cached(ctx, make) {
  const store = globalThis.caches?.default;
  const key = new Request(ctx.request.url);
  const hit = store && await store.match(key);
  if (hit) return hit;
  const res = json(await make(), 200, { "cache-control": "public, max-age=30" });
  if (store) ctx.waitUntil(store.put(key, res.clone()));
  return res;
}

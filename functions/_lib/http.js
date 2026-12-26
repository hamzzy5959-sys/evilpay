export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
export const settings = async (db) => Object.fromEntries((await db.prepare("SELECT key,value FROM settings").all()).results.map((r) => [r.key, r.value]));
export const fail = (message, status = 400, extra = {}) => json({ error: message, ...extra }, status);

// 관리자가 저장하면 가까운 엣지에 남은 공개 API 응답을 지워 바로 새 값이 나가게 한다(다른 지역은 최대 30초 뒤)
export const uncache = async (request, path) => { try { await globalThis.caches?.default?.delete(new Request(new URL(path, request.url))); } catch { /* 30초 뒤 저절로 만료된다 */ } };

// 공개 API를 30초 동안 엣지에 저장해 D1 무료 한도를 아낀다. 로컬에는 caches가 없으므로 그냥 실행한다
// backup이면 하루짜리 예비본을 따로 두고 DB가 멈췄을 때 그것을 내보낸다(예약현황에는 쓰지 않는다. 오래된 빈자리를 보여 주면 안 된다)
// key는 검사를 마친 값으로만 만든다. 요청 주소를 그대로 쓰면 ?x=1, ?x=2처럼 바꿔 가며 캐시를 피해 DB를 계속 읽게 할 수 있다
export async function cached(ctx, path, make, { backup = false } = {}) {
  const store = globalThis.caches?.default;
  const key = new Request(new URL(path, ctx.request.url));
  const hit = store && await store.match(key);
  if (hit) return hit;
  const spare = new Request(new URL(`${path}/_backup`, ctx.request.url)); let data;
  try { data = await make(); } catch (e) {
    const old = backup && store && await store.match(spare); if (!old) throw e;
    console.error("backup", path, e?.message); return json(await old.json(), 200, { "cache-control": "public, max-age=10" });
  }
  const res = json(data, 200, { "cache-control": "public, max-age=30" });
  if (store) ctx.waitUntil(store.put(key, res.clone()));
  if (store && backup) ctx.waitUntil(store.put(spare, json(data, 200, { "cache-control": "public, max-age=86400" })));
  return res;
}

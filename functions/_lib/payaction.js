// functions/_lib/payaction.js : 입금 자동 확인(페이액션) 연결 (#T-26). 비밀값 3개가 없으면 아무 일도 하지 않고, 알림 주소는 모든 요청을 거부한다
// 사장님이 '입금 자동 확인'을 고르고 업종 이용 가능 답변을 받은 뒤에 켠다
// 주의: 주소·항목 이름은 공개 문서 요약 기준이며 실제 서비스와 연결해 확인하지 못했다. 켜기 전에 시험 기간(자동 확정 끔)을 거친다
import { confirm } from "./orders.js";
import { has, mark } from "./health.js";
import { settings } from "./http.js";

export const ready = (env) => has(env, "PAYACTION_API_KEY", "PAYACTION_MALL_ID", "PAYACTION_WEBHOOK_KEY");
const call = async (env, path, body) => {
  try { const r = await fetch(`https://api.payaction.app/${path}`, { method: "POST", signal: AbortSignal.timeout(6000), headers: { "x-api-key": env.PAYACTION_API_KEY, "x-mall-id": env.PAYACTION_MALL_ID, "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null), ok = r.ok && d?.status !== "error"; await mark(env.DB, "payaction", ok, `http_${r.status}`); return ok;
  } catch { await mark(env.DB, "payaction", false, "network"); return false; }
};
// 챗봇 예약의 지금 상태에 맞춰 등록·제외한다. 손님 이름은 넘기지 않고 접수번호 끝 4자리만 입금자명으로 등록한다
export async function syncPay(env, code) {
  if (!ready(env)) return;
  const db = env.DB, o = await db.prepare("SELECT * FROM orders WHERE code=?1").bind(code).first(); if (!o || o.source !== "kakao") return;
  const { results: old } = await db.prepare("SELECT * FROM pay_requests WHERE code=?1 ORDER BY ref").bind(code).all(), want = o.status === "pending_payment" && o.quoted_price;
  for (const p of old.filter((x) => x.status === "registered" && (o.status === "canceled" || (want && x.amount !== o.quoted_price))))
    if (await call(env, "order-exclude", { order_number: p.ref })) await db.prepare("UPDATE pay_requests SET status='excluded' WHERE ref=?1").bind(p.ref).run();
  if (!want || old.some((x) => x.status === "registered" && x.amount === o.quoted_price)) return;
  const ref = old.length ? `${code}-${old.length + 1}` : code;
  const ok = await call(env, "order", { order_number: ref, order_amount: o.quoted_price, order_date: new Date().toISOString(), billing_name: code.slice(-4), orderer_name: code.slice(-4) });
  await db.prepare("INSERT OR IGNORE INTO pay_requests(ref,code,amount,status) VALUES(?1,?2,?3,?4)").bind(ref, code, o.quoted_price, ok ? "registered" : "failed").run();
}

const same = async (a, b) => { const h = async (x) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x))), [x, y] = await Promise.all([h(a), h(b)]); return x.reduce((n, v, i) => n | (v ^ y[i]), 0) === 0; };
// 결과: 401 | { result, code }. alert(결과, 예약)은 직원에게 급히 알릴 때, settled(code)는 확정 메시지를 보낼 때 부른다
export async function depositHook(req, env, { alert = () => {}, settled = () => {} } = {}) {
  if (!ready(env) || !(await same(req.headers.get("x-webhook-key") ?? "", env.PAYACTION_WEBHOOK_KEY)) || !(await same(req.headers.get("x-mall-id") ?? "", env.PAYACTION_MALL_ID))) return new Response(null, { status: 401 });
  const db = env.DB, body = await req.json().catch(() => null), ref = String(body?.order_number ?? "").slice(0, 40), ok = Response.json({ status: "success" });
  if (!ref || body.order_status !== "매칭완료") return ok;
  await mark(db, "payaction", true);
  const p = await db.prepare("SELECT * FROM pay_requests WHERE ref=?1").bind(ref).first(), code = p?.code ?? null;
  const first = await db.prepare("INSERT OR IGNORE INTO deposits(provider,ref,code,result) VALUES('payaction',?1,?2,'received') RETURNING id").bind(ref, code).first();
  if (!first) return ok;   // 같은 알림이 또 왔다
  const o = code && await db.prepare("SELECT * FROM orders WHERE code=?1").bind(code).first(), auto = (await settings(db)).auto_confirm === "1";
  let result = "received";
  if (!o) result = "not_found";
  else if (o.status === "canceled") result = "canceled";
  else if (o.status === "confirmed") result = "already";
  else if (p.amount !== o.quoted_price) result = "amount_changed";
  else if (auto) { const r = await confirm(db, code, "입금 자동 확인"); result = { confirmed: "confirmed", full: "no_seat", stale: "already" }[r]; }
  await db.prepare("UPDATE deposits SET result=?2,resolved_at=CASE WHEN ?2 IN('confirmed','already') THEN datetime('now') END WHERE id=?1").bind(first.id, result).run();
  if (result === "confirmed") settled(code); else if (result !== "already") alert(result, o, ref);
  return ok;
}

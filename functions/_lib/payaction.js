// functions/_lib/payaction.js : 입금 자동 확인(페이액션) 연결 (#T-26, #T-27). 비밀값 3개가 없으면 아무 일도 하지 않고, 알림 주소는 모든 요청을 거부한다
// 사장님이 '입금 자동 확인'을 고르고 업종 이용 가능 답변을 받은 뒤에 켠다
// 주의: 주소·항목 이름은 공개 문서 요약 기준이며 실제 서비스와 연결해 확인하지 못했다. 켜기 전에 시험 기간(자동 확정 끔)을 거친다
import { kst } from "../../public/js/rules.js";
import { flushAlerts } from "./alerts.js";
import { confirm } from "./orders.js";
import { has, mark } from "./health.js";
import { settings } from "./http.js";
import { drain } from "./notify.js";

export const MAX_REGISTER = 6;
const ACTOR = "입금 자동 확인", utc = (s) => Date.parse(`${s.replace(" ", "T")}Z`);
export const ready = (env) => has(env, "PAYACTION_API_KEY", "PAYACTION_MALL_ID", "PAYACTION_WEBHOOK_KEY");
const call = async (env, path, body) => {
  try { const r = await fetch(`https://api.payaction.app/${path}`, { method: "POST", signal: AbortSignal.timeout(6000), headers: { "x-api-key": env.PAYACTION_API_KEY, "x-mall-id": env.PAYACTION_MALL_ID, "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null), ok = r.ok && d?.status !== "error"; await mark(env.DB, "payaction", ok, `http_${r.status}`); return ok;
  } catch { await mark(env.DB, "payaction", false, "network"); return false; }
};
// 챗봇 예약의 지금 상태에 맞춰 등록·제외한다. 손님 이름은 넘기지 않고 접수번호 끝 4자리만 입금자명으로 등록한다
// 등록 전에 줄을 먼저 남긴다. 도중에 멈추거나 실패하면 cron이 같은 번호로 다시 등록한다(#T-27)
export async function syncPay(env, code, { attempts = 2, send } = {}) {
  if (!ready(env)) return;
  const db = env.DB, o = await db.prepare("SELECT * FROM orders WHERE code=?1").bind(code).first(); if (!o || o.source !== "kakao") return;
  const { results: old } = await db.prepare("SELECT * FROM pay_requests WHERE code=?1 ORDER BY ref").bind(code).all(), want = o.status === "pending_payment" && o.quoted_price;
  for (const p of old.filter((x) => x.status === "registered" && (o.status === "canceled" || (want && x.amount !== o.quoted_price))))
    await db.prepare(await call(env, "order-exclude", { order_number: p.ref }) ? "UPDATE pay_requests SET status='excluded' WHERE ref=?1" : "UPDATE pay_requests SET tries=tries+1 WHERE ref=?1").bind(p.ref).run();
  if (!want || old.some((x) => x.status === "registered" && x.amount === o.quoted_price)) return;
  const ref = old.find((x) => x.status === "failed" && x.amount === o.quoted_price)?.ref ?? (old.length ? `${code}-${old.length + 1}` : code);
  await db.prepare("INSERT OR IGNORE INTO pay_requests(ref,code,amount,status) VALUES(?1,?2,?3,'failed')").bind(ref, code, o.quoted_price).run();
  // 주문 시각이 입금보다 늦으면 매칭되지 않으므로, 다시 등록할 때도 처음 시도한 시각을 보낸다
  const { at } = await db.prepare("SELECT at FROM pay_requests WHERE ref=?1").bind(ref).first();
  const body = { order_number: ref, order_amount: o.quoted_price, order_date: `${kst(utc(at))}:${at.slice(17)}+09:00`, billing_name: code.slice(-4), orderer_name: code.slice(-4) };
  let ok = false; for (let i = 0; i < attempts && !ok; i++) ok = await call(env, "order", body);
  if (ok) await db.prepare("UPDATE pay_requests SET status='registered',tries=0 WHERE ref=?1 AND status='failed'").bind(ref).run();
  else { await db.prepare("UPDATE pay_requests SET tries=tries+1 WHERE ref=?1 AND status='failed'").bind(ref).run(); await flushAlerts(env, { code, send }); }
}
// cron: 등록하지 못한 예약과, 취소·금액 변경 뒤 빼지 못한 등록을 다시 맞춘다. 건마다 MAX_REGISTER번까지
export async function resync(env, { send } = {}) {
  if (!ready(env)) return;
  const { results } = await env.DB.prepare(`SELECT o.code FROM orders o WHERE o.source='kakao' AND o.created_at BETWEEN datetime('now','-14 days') AND datetime('now','-2 minutes') AND (
      (o.status='pending_payment' AND o.quoted_price>0 AND NOT EXISTS(SELECT 1 FROM pay_requests r WHERE r.code=o.code AND r.amount=o.quoted_price
        AND (r.status='registered' OR (r.status='failed' AND (r.tries>=?1 OR r.at>datetime('now','-2 minutes'))))))
      OR EXISTS(SELECT 1 FROM pay_requests r WHERE r.code=o.code AND r.status='registered' AND r.tries<?1 AND (o.status='canceled' OR (o.status='pending_payment' AND r.amount<>o.quoted_price))))
    ORDER BY o.id LIMIT 5`).bind(MAX_REGISTER).all();
  for (const { code } of results) await syncPay(env, code, { attempts: 1, send });
}

// 입금 1건을 끝까지 처리하고 done_at을 남긴다. 도중에 오류가 나면 done_at이 비어 있어 재전송이나 cron이 이어서 처리한다(#T-27)
async function settle(env, d) {
  const db = env.DB, p = await db.prepare("SELECT * FROM pay_requests WHERE ref=?1").bind(d.ref).first(), code = p?.code ?? null;
  const read = () => db.prepare("SELECT * FROM orders WHERE code=?1").bind(code).first();
  // 예약만 확정하고 멈췄던 건은 '이미 확정'이 아니라 자동 확정으로 마무리한다. 다른 입금으로 확정된 예약은 '이미 확정'이다
  const settled = async (o) => (o.status === "canceled" ? "canceled" : o.updated_by === ACTOR && !(await db.prepare("SELECT id FROM deposits WHERE code=?1 AND id<>?2 AND provider='payaction' AND result='confirmed'").bind(code, d.id).first()) ? "confirmed" : "already");
  const o = code && await read(); let result = "received";
  if (!o) result = "not_found";
  else if (o.status !== "pending_payment") result = await settled(o);
  else if (p.amount !== o.quoted_price) result = "amount_changed";
  else if (Date.parse(`${o.slot_date}T${o.reserve_time}+09:00`) <= utc(d.at)) result = "past";   // 처리가 늦어진 건도 입금 알림을 받은 시각으로 본다
  else if ((await settings(db)).auto_confirm === "1") { const r = await confirm(db, code, ACTOR); result = r === "confirmed" ? r : r === "full" ? "no_seat" : await settled(await read()); }
  await db.prepare(`UPDATE deposits SET code=?3,result=?2,done_at=datetime('now'),resolved_at=CASE WHEN ?2 IN('confirmed','already') THEN datetime('now') END,
    told_at=CASE WHEN ?2='already' THEN datetime('now') END WHERE id=?1 AND done_at IS NULL`).bind(d.id, result, code).run();
  return code;
}
// cron: 도중에 멈춘 입금 처리를 이어서 끝낸다
export async function resume(env) {
  const { results } = await env.DB.prepare("SELECT * FROM deposits WHERE provider='payaction' AND done_at IS NULL AND at BETWEEN datetime('now','-7 days') AND datetime('now','-1 minutes') ORDER BY id LIMIT 10").all();
  for (const d of results) try { await settle(env, d); } catch (e) { console.error("deposit", e?.message); }
}

const inflight = new Map();
const same = async (a, b) => { const h = async (x) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x))), [x, y] = await Promise.all([h(a), h(b)]); return x.reduce((n, v, i) => n | (v ^ y[i]), 0) === 0; };
// 결과: 401 | 500(다시 보내 달라는 뜻) | success. 손님 카톡과 사장님 알림은 응답 뒤에 보낸다
export async function depositHook(req, env, waitUntil = () => {}) {
  if (!ready(env) || !(await same(req.headers.get("x-webhook-key") ?? "", env.PAYACTION_WEBHOOK_KEY)) || !(await same(req.headers.get("x-mall-id") ?? "", env.PAYACTION_MALL_ID))) return new Response(null, { status: 401 });
  const db = env.DB, body = await req.json().catch(() => null), ref = String(body?.order_number ?? "").slice(0, 40), ok = Response.json({ status: "success" });
  if (!ref || body.order_status !== "매칭완료") return ok;
  if (inflight.has(ref)) {
    try { await inflight.get(ref); return ok; } catch { return Response.json({ status: "error" }, { status: 500 }); }
  }
  const job = (async () => {
    await mark(db, "payaction", true);
    await db.prepare("INSERT OR IGNORE INTO deposits(provider,ref) VALUES('payaction',?1)").bind(ref).run();
    const d = await db.prepare("SELECT * FROM deposits WHERE provider='payaction' AND ref=?1").bind(ref).first();
    if (d.done_at) return;   // 이미 끝낸 알림이 또 왔다
    const code = await settle(env, d);
    waitUntil((async () => { if (code) await drain(env, { code }).catch((e) => console.error("drain", e?.message)); await flushAlerts(env, { code }); })().catch((e) => console.error("deposit alert", e?.message)));
  })();
  inflight.set(ref, job);
  try { await job; return ok; }
  catch (e) { console.error("deposit", e?.message); return Response.json({ status: "error" }, { status: 500 }); }
  finally { inflight.delete(ref); }
}

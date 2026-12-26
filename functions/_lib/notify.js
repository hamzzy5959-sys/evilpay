// functions/_lib/notify.js : 예약이 확정되면 챗봇 손님에게 카톡 확정 메시지를 보낸다 (#T-26). 카카오 챗봇 Event API, 건당 15원(부가세 별도)
// 누가 확정하든(관리자·디스코드·입금 자동 확인) DB 트리거가 outbox에 한 줄을 넣고, 여기서 그 줄을 한 번만 보낸다
// 주의: 이 요청 형식은 실제 카카오와 연결해 확인하지 못했다. 비즈니스 인증과 월렛 충전 뒤 시험 1건으로 먼저 확인한다
import { copyOf, readCopy } from "../../public/js/copy.js";
import { label } from "../../public/js/rules.js";
import { settings } from "./http.js";
import { has, mark } from "./health.js";

export const EVENT_NAME = "reservation_confirmed", MAX_TRIES = 3;
export const ready = (env) => has(env, "KAKAO_REST_API_KEY", "KAKAO_BOT_ID", "NOTIFY_ENC_KEY");
const enc = new TextEncoder(), b64 = (u) => btoa(String.fromCharCode(...u)), raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const key = async (secret) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(secret)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(secret, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(secret), enc.encode(text))))}`; }
export async function open(secret, sealed) { const [iv, body] = sealed.split("."); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw(iv) }, await key(secret), raw(body))); }

// 접수 때 발송용 사용자 키를 암호화해 잠시 보관한다. 보내거나 취소하면 바로, 늦어도 7일 뒤 지운다
export async function remember(env, code, uid) {
  if (!ready(env)) return;
  await env.DB.prepare("INSERT OR IGNORE INTO notify_targets(code,bot_user_key_enc,expires_at) VALUES(?1,?2,datetime('now','+7 days'))").bind(code, await seal(env.NOTIFY_ENC_KEY, uid)).run();
}
export const forgetOld = (db) => db.batch([db.prepare("DELETE FROM notify_targets WHERE expires_at<=datetime('now')"),
  db.prepare("UPDATE outbox SET status='unknown',error='no_reply' WHERE status='sending' AND claimed_at<=datetime('now','-10 minutes')")]);

export const confirmText = (o, tt) => tt("confirm.copy", { 접수번호: o.code, 예약일시: label(o.slot_date, o.reserve_time, tt) });

// 결과: sent(보냄) | retry(확실히 안 갔음, 다시 시도) | unknown(갔는지 모름, 중복 과금을 막으려고 다시 보내지 않음)
async function sendEvent(env, uid, params) {
  let r; try {
    r = await fetch(`https://bot-api.kakao.com/v2/bots/${encodeURIComponent(env.KAKAO_BOT_ID)}/talk`, { method: "POST", signal: AbortSignal.timeout(8000),
      headers: { authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ event: { name: EVENT_NAME }, user: [{ type: "botUserKey", id: uid }], params }) });
  } catch { return { result: "unknown", error: "network" }; }
  const d = await r.json().catch(() => null);
  if (r.ok && d && String(d.status ?? "SUCCESS").toUpperCase() !== "FAIL") return { result: "sent", task: String(d.taskId ?? "") };
  return r.status >= 500 ? { result: "unknown", error: `http_${r.status}` } : { result: "retry", error: `http_${r.status}` };
}

// 대기 중인 줄을 하나씩 잡아서 보낸다. 잡는 UPDATE가 성공한 쪽만 보내므로 동시에 불려도 한 번만 나간다
export async function drain(env, { code, limit = 10 } = {}) {
  const db = env.DB; let sent = 0;
  const { results } = await db.prepare(`SELECT id,code FROM outbox WHERE status='queued' ${code ? "AND code=?1" : "AND ?1 IS NULL"} ORDER BY id LIMIT ${+limit}`).bind(code ?? null).all();
  if (!results.length) return 0;
  const tt = copyOf(readCopy(await settings(db), ["copy_chatbot", "copy_common"]));
  for (const row of results) {
    const o = await db.prepare("SELECT code,status,slot_date,reserve_time FROM orders WHERE code=?1").bind(row.code).first();
    const target = await db.prepare("SELECT bot_user_key_enc AS k FROM notify_targets WHERE code=?1 AND expires_at>datetime('now')").bind(row.code).first();
    const set = (status, error, task = null) => db.prepare("UPDATE outbox SET status=?2,error=?3,task_id=?4,sent_at=CASE WHEN ?2='sent' THEN datetime('now') END WHERE id=?1").bind(row.id, status, error, task).run();
    if (o?.status !== "confirmed") { await set("failed", "canceled"); continue; }
    if (!ready(env) || !target) { await set("manual", ready(env) ? "no_target" : "not_connected"); continue; }   // 직원이 안내를 복사해 보낸다
    if (!(await db.prepare("UPDATE outbox SET status='sending',tries=tries+1,claimed_at=datetime('now') WHERE id=?1 AND status='queued' RETURNING tries").bind(row.id).first())) continue;
    let uid; try { uid = await open(env.NOTIFY_ENC_KEY, target.k); } catch { await set("manual", "bad_key"); continue; }
    const r = await sendEvent(env, uid, { code: o.code, when: label(o.slot_date, o.reserve_time, tt), message: confirmText(o, tt) });
    if (r.result === "sent") { await set("sent", null, r.task); await db.prepare("DELETE FROM notify_targets WHERE code=?1").bind(row.code).run(); sent++; }
    else if (r.result === "unknown") await set("unknown", r.error);
    else { const { tries } = await db.prepare("SELECT tries FROM outbox WHERE id=?1").bind(row.id).first(); await set(tries < MAX_TRIES ? "queued" : "failed", r.error); }
    await mark(db, "kakao_event", r.result === "sent", r.error);
  }
  return sent;
}

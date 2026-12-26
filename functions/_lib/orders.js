import { mask, kst } from "../../public/js/rules.js";
// 디스코드, 챗봇, 관리자 화면이 함께 쓰는 예약 저장 함수
// 자리를 놓은 건: 설정이 켜져 있고 입금 기한이 지난 미입금 건.
// 입금 자동 확인을 쓰는데 그 연결이 끊겼으면 놓지 않는다. 이미 입금한 손님이 확인되지 않아 자리를 잃을 수 있다(#T-26)
export const RELEASED = (t) => `(${t}.status='pending_payment' AND ${t}.pay_due_at<=datetime('now')
  AND EXISTS(SELECT 1 FROM settings WHERE key='release_overdue' AND value='1')
  AND NOT(EXISTS(SELECT 1 FROM settings WHERE key='auto_confirm' AND value='1') AND EXISTS(SELECT 1 FROM integration_health WHERE name='payaction' AND last_fail_at>COALESCE(last_ok_at,''))))`;
const room = (date, time, code) => `(SELECT COUNT(*) FROM orders o WHERE o.slot_date=${date} AND substr(o.reserve_time,1,2)=substr(${time},1,2)
    AND o.status<>'canceled' AND o.code<>${code} AND NOT ${RELEASED("o")})
  < COALESCE((SELECT capacity FROM slot_overrides WHERE date=${date} AND hour=CAST(substr(${time},1,2) AS INTEGER)),
             (SELECT capacity FROM time_slots WHERE hour=CAST(substr(${time},1,2) AS INTEGER)),0)`;
const ROOM = room("?1", "?2", "?3");
const SAME = `SELECT code FROM orders WHERE name=?1 COLLATE NOCASE AND status<>'canceled' AND slot_date>=?2 ORDER BY slot_date,reserve_time`;
// 직원이 새 건을 넣을 때: 같은 이름, 또는 같은 시간의 챗봇 미입금 건 중 가린 이름이 같은 것
const CLASH = `SELECT code FROM orders WHERE status<>'canceled' AND ((name=?5 COLLATE NOCASE AND slot_date>=?14 AND source<>'kakao')
  OR (source='kakao' AND status='pending_payment' AND name=?15 AND slot_date=?1 AND substr(reserve_time,1,2)=substr(?2,1,2)))`;

// 결과: created | duplicate | same_name | limit | full. 챗봇 건은 source:'kakao', userKey, separate:true로 호출
export async function create(db, o, today) {
  const r = await db.prepare(`INSERT INTO orders(slot_date,reserve_time,code,status,name,tier,pay_type,amount,quoted_price,interaction_id,updated_by,pay_due_at,source,user_key)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11, CASE WHEN ?4='pending_payment' THEN datetime('now','+'||?12||' hours') END, ?16, ?17
    WHERE ${ROOM} AND (?13=1 OR NOT EXISTS(${CLASH}))
      AND (?17 IS NULL OR (SELECT COUNT(*) FROM orders WHERE user_key=?17)<?18)
    ON CONFLICT DO NOTHING`)
    .bind(o.date, o.time, o.code, o.status, o.name, o.tier ?? null, o.payType ?? null, o.amount, o.quoted ?? null,
      o.interactionId ?? null, o.actor, o.dueHours ?? 3, o.separate ? 1 : 0, today, mask(o.name),
      o.source ?? "discord", o.userKey ?? null, o.maxPending ?? 2).run();
  if (r.meta.changes) return { result: "created", code: o.code };
  const old = o.interactionId ? await db.prepare("SELECT * FROM orders WHERE interaction_id=?1").bind(o.interactionId).first()
    : o.userKey ? await db.prepare("SELECT * FROM orders WHERE user_key=?1 AND slot_date=?2 AND reserve_time=?3").bind(o.userKey, o.date, o.time).first() : null;
  if (old) return { result: "duplicate", code: old.code, order: old };
  if (o.userKey) {
    const { n } = await db.prepare("SELECT COUNT(*) AS n FROM orders WHERE user_key=?1").bind(o.userKey).first();
    if (n >= (o.maxPending ?? 2)) return { result: "limit" };
  }
  const same = o.separate ? [] : (await db.prepare(CLASH.replace("?14", "?3").replace("?15", "?4"))
    .bind(o.date, o.time, today, mask(o.name), o.name).all()).results;
  return same.length ? { result: "same_name", codes: same.map((x) => x.code) } : { result: "full" };
}

// 결과: confirmed | full(자리를 놓은 사이 다른 예약이 참) | stale(이미 확정·취소됨 또는 없음)
export async function confirm(db, code, actor) {
  const r = await db.prepare(`UPDATE orders SET status='confirmed',updated_by=?2 WHERE code=?1 AND status='pending_payment'
    AND (NOT ${RELEASED("orders")} OR ${room("orders.slot_date", "orders.reserve_time", "orders.code")})`).bind(code, actor).run();
  if (r.meta.changes) return "confirmed";
  const o = await db.prepare("SELECT status FROM orders WHERE code=?1").bind(code).first();
  return o?.status === "pending_payment" ? "full" : "stale";
}

// Cron Worker가 10분마다 호출. 06~12시에는 보내지 않고 12시 이후 첫 회차에 모아서 보낸다
export async function alertOverdue(db, send, now = Date.now()) {
  const h = +kst(now).slice(11, 13);
  if (h >= 6 && h < 12) return 0;
  const rows = (await unpaid(db)).filter((r) => r.overdue && !r.unpaid_alerted_at).slice(0, 15);
  if (!rows.length || !(await send(rows))) return 0;
  await db.batch(rows.map((r) => db.prepare("UPDATE orders SET unpaid_alerted_at=datetime('now') WHERE code=?1").bind(r.code)));
  return rows.length;
}

// 자동완성에서 고르면 접수번호, 직접 치면 이름이 온다. 2건 이상이면 호출한 쪽이 고르게 한다
export async function find(db, text, today) {
  if (/^EP-[0-9A-Z-]{4,20}$/.test(text)) return (await db.prepare("SELECT * FROM orders WHERE code=?1").bind(text).all()).results;
  return (await db.prepare(SAME.replace("SELECT code", "SELECT *")).bind(text, today).all()).results;
}

export async function cancel(db, code, actor) {
  const r = await db.prepare("UPDATE orders SET status='canceled',updated_by=?2 WHERE code=?1 AND status<>'canceled'").bind(code, actor).run();
  return r.meta.changes > 0; // D1의 meta.changes는 audit_log 트리거 행까지 세므로 1이 아니라 0보다 큰지로 본다
}
// before = 조회했던 행, next = 바뀐 값을 합친 행. 그 사이 다른 사람이 바꿨거나 자리가 없으면 false
export async function change(db, before, next, actor) {
  const r = await db.prepare(`UPDATE orders SET slot_date=?1,reserve_time=?2,amount=?4,tier=?5,pay_type=?6,quoted_price=?7,updated_by=?8
    WHERE code=?3 AND status=?9 AND slot_date=?10 AND reserve_time=?11 AND amount=?12
      AND ((slot_date=?1 AND substr(reserve_time,1,2)=substr(?2,1,2)) OR ${ROOM})`)
    .bind(next.slot_date, next.reserve_time, before.code, next.amount, next.tier, next.pay_type, next.quoted_price, actor,
      before.status, before.slot_date, before.reserve_time, before.amount).run();
  return r.meta.changes > 0; // D1은 트리거가 넣은 audit_log 행까지 세므로 1이 아니라 0보다 큰지로 본다
}

// /미입금, 관리자 화면 미입금 탭, 3시간 경과 알림이 같은 목록을 쓴다
export const unpaid = async (db) => (await db.prepare(`SELECT code,name,slot_date,reserve_time,tier,pay_type,amount,quoted_price,pay_due_at,source,
  unpaid_alerted_at, pay_due_at<=datetime('now') AS overdue FROM orders WHERE status='pending_payment' ORDER BY pay_due_at`).all()).results;

// 엑셀용 CSV: 한글 깨짐 방지 BOM, 수식으로 실행되는 값 차단
export function csv(rows) {
  const cell = (v) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`; };
  const head = ["접수번호", "예약자명", "예약일", "시간", "등급", "신청금액", "입금할 금액", "3시간 경과"];
  return "\uFEFF" + [head, ...rows.map((r) => [r.code, r.name, r.slot_date, r.reserve_time, r.tier, r.amount, r.quoted_price, r.overdue ? "경과" : ""])]
    .map((r) => r.map(cell).join(",")).join("\r\n");
}


// functions/_lib/orders.js 에 추가: /예약 확정·취소에 이름·금액·날짜를 직접 친 경우 대상 찾기
// 결과: one(바로 처리) | check(챗봇 건: 버튼으로 한 번 더 확인) | many(후보 표시) | none
export async function match(db, { action, name, amount, date }) {
  const { results: rows } = await db.prepare(`SELECT * FROM orders WHERE slot_date=?1 AND amount=?2
      AND (status='pending_payment' OR (?3='cancel' AND status='confirmed'))
      AND ((source<>'kakao' AND name=?4 COLLATE NOCASE) OR (source='kakao' AND name=?5))
    ORDER BY reserve_time, code`).bind(date, amount, action, name, mask(name)).all();
  if (!rows.length) return { result: "none", rows };
  if (rows.length > 1) return { result: "many", rows };
  return { result: rows[0].source === "kakao" ? "check" : "one", rows };
}

// 확정에서 none일 때: 금액·날짜가 달라도 이름이 같은 미입금 건을 먼저 보여 준다. 비어 있을 때만 바로 새로 등록
export const similar = async (db, name) => (await db.prepare(`SELECT * FROM orders WHERE status='pending_payment'
    AND ((source<>'kakao' AND name=?1 COLLATE NOCASE) OR (source='kakao' AND name=?2)) ORDER BY slot_date, reserve_time LIMIT 10`)
  .bind(name, mask(name)).all()).results;

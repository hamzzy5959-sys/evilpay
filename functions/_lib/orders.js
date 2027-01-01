// functions/_lib/orders.js : 예약 저장. 손님 예약(book.js)과 관리자 화면이 함께 쓴다
// 취소하지 않은 예약은 모두 자리를 차지한다. 진행완료(done_at)한 예약도 그 시간의 자리를 그대로 쓴다
export const room = (date, time, code) => `(SELECT COUNT(*) FROM orders o WHERE o.slot_date=${date} AND substr(o.reserve_time,1,2)=substr(${time},1,2)
    AND o.status<>'canceled' AND o.code<>${code})
  < COALESCE((SELECT capacity FROM slot_overrides WHERE date=${date} AND hour=CAST(substr(${time},1,2) AS INTEGER)),
             (SELECT capacity FROM time_slots WHERE hour=CAST(substr(${time},1,2) AS INTEGER)),0)`;

// 자리 검사와 저장이 한 문장이라 동시에 몰려도 정원을 넘지 않는다. extra는 손님 예약의 도배 방지 조건(?13부터)
export const insertOrder = (db, o, extra = "", binds = []) => db.prepare(`INSERT INTO orders(slot_date,reserve_time,code,status,name,tier,pay_type,amount,quoted_price,voucher_amount,interaction_id,updated_by,source)
    SELECT ?1,?2,?3,'confirmed',?4,?5,?6,?7,?8,?9,?10,?12,?11 WHERE ${room("?1", "?2", "?3")}${extra} ON CONFLICT DO NOTHING`)
  .bind(o.date, o.time, o.code, o.name, o.tier ?? null, o.payType ?? null, o.amount, o.quoted ?? null, o.voucher ?? null, o.interactionId ?? null, o.source, o.actor, ...binds);

// D1의 meta.changes는 audit_log 트리거 행까지 세므로 1이 아니라 0보다 큰지로 본다
const hit = (r) => r.meta.changes > 0;

// 관리자가 직접 넣는 예약. 결과: true | false(자리 없음)
export const create = async (db, o, actor) => hit(await insertOrder(db, { ...o, source: "admin", actor }).run());
export const cancel = async (db, code, actor) => hit(await db.prepare("UPDATE orders SET status='canceled',updated_by=?2 WHERE code=?1 AND status<>'canceled' AND done_at IS NULL").bind(code, actor).run());

// 진행완료와 되돌리기. 예전 방식의 미입금 예약(pending_payment)도 완료하면 확정으로 바꾼다
export async function finish(db, code, actor, on) {
  const r = await db.prepare(on ? "UPDATE orders SET done_at=datetime('now'),status='confirmed',updated_by=?2 WHERE code=?1 AND status<>'canceled' AND done_at IS NULL"
    : "UPDATE orders SET done_at=NULL,updated_by=?2 WHERE code=?1 AND status<>'canceled' AND done_at IS NOT NULL").bind(code, actor).run();
  if (!hit(r)) return false;
  await db.prepare("INSERT INTO audit_log(code,actor,after) VALUES(?1,?2,?3)").bind(code, actor, on ? "진행완료" : "진행완료 되돌림").run();
  return true;
}
// 시간 변경. before = 조회했던 행. 그 사이 다른 사람이 바꿨거나 자리가 없으면 false
export const move = async (db, before, date, time, actor) => hit(await db.prepare(`UPDATE orders SET slot_date=?1,reserve_time=?2,updated_by=?4
    WHERE code=?3 AND status<>'canceled' AND done_at IS NULL AND slot_date=?5 AND reserve_time=?6
      AND ((slot_date=?1 AND substr(reserve_time,1,2)=substr(?2,1,2)) OR ${room("?1", "?2", "?3")})`)
  .bind(date, time, before.code, actor, before.slot_date, before.reserve_time).run());

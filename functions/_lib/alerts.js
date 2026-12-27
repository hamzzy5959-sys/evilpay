// functions/_lib/alerts.js : 입금 자동 확인 결과를 사장님 디스코드에 한 번씩 알린다 (#T-27)
// ✅ 하실 일 없음 · ⚠️ 확정됐지만 손님 카톡을 직접 보내야 함 · 🚨 입금을 보고 처리해야 함
// 보냈는지는 DB의 told_at에 남긴다. 발송이 실패하면 다음 cron이 다시 보낸다
import { copyOf, readCopy } from "../../public/js/copy.js";
import { label, mask } from "../../public/js/rules.js";
import { safe, tell, won } from "./discord.js";
import { settings } from "./http.js";
import { confirmText } from "./notify.js";

const COPY_HINT = "관리자 [자동 예약·알림]에서 안내 문구를 복사해 손님께 보내 주세요.";
const TROUBLE = {
  received: ["입금이 확인됐습니다. 자동 확정이 꺼져 있습니다.", "입금 내역을 보고 예약을 확정해 주세요."],
  past: ["예약 시간이 지난 뒤 입금이 들어왔습니다. 자동으로 확정하지 않았습니다.", `은행 앱 확인 후 시간 변경 또는 환불을 안내해 주세요. ${COPY_HINT}`],
  no_seat: ["입금됐지만 그 시간 자리가 이미 찼습니다.", `은행 앱 확인 후 시간 변경 또는 환불을 안내해 주세요. ${COPY_HINT}`],
  canceled: ["취소한 예약에 입금됐습니다.", "은행 앱 확인 후 손님께 환불을 안내해 주세요."],
  amount_changed: ["예약 금액이 바뀐 뒤 예전 금액으로 입금됐습니다.", "은행 앱에서 받은 금액을 확인하고 차액이나 환불을 손님께 안내해 주세요."],
  not_found: ["예약을 찾을 수 없는 입금입니다.", "입금 확인 서비스에서 어떤 입금인지 확인해 주세요."],
  unregistered: ["입금 자동 확인 등록에 실패했습니다. 이 예약은 입금돼도 자동으로 확정되지 않을 수 있습니다.", "은행 앱에서 입금을 보고 직접 확정해 주세요. 등록은 10분마다 몇 번 더 시도합니다."],
};
const line = (o) => `${safe(o.code)} · ${safe(mask(o.name))} · ${label(o.slot_date, o.reserve_time)} · ${won(o.quoted_price)}`;
export const troubleText = (kind, o, ref) => `🚨 [입금 확인 필요] ${TROUBLE[kind][0]}\n${o ? line(o) : safe(ref)}\n할 일: ${TROUBLE[kind][1]}`;
export const doneText = (o) => `✅ [자동 확정] 입금 확인 및 예약 확정 완료 (하실 일 없음)\n${line(o)}\n손님 카톡: 발송 완료`;
export const byHandText = (o, sent, tt) => (sent === "unsure"
  ? `⚠️ [자동 확정 · 카톡 확인 필요] 예약은 확정됐지만 손님 카톡이 갔는지 확인되지 않았어요\n${line(o)}\n할 일: 카톡 채팅창을 먼저 보고, 안 갔으면 아래 문구를 복사해 보내 주세요.`
  : `⚠️ [자동 확정 · 카톡 직접 안내 필요] 예약은 확정됐지만 손님 카톡이 안 갔어요\n${line(o)}\n할 일: 아래 문구를 복사해 손님께 보내 주세요. (채널 미추가·차단 등) 관리자 [자동 예약·알림]에서도 복사할 수 있습니다.`)
  + `\n\`\`\`\n${confirmText(o, tt).replaceAll("`", "'")}\n\`\`\``;

// 한 줄을 잡은 쪽만 보낸다. 보내다 멈췄으면 5분 뒤 다시 잡을 수 있다
async function once(db, table, key, id, make, send) {
  if (!(await db.prepare(`UPDATE ${table} SET tell_at=datetime('now') WHERE ${key}=?1 AND told_at IS NULL AND (tell_at IS NULL OR tell_at<=datetime('now','-5 minutes')) RETURNING ${key}`).bind(id).first())) return;
  const text = make(), ok = text === null || await send(text);
  await db.prepare(`UPDATE ${table} SET tell_at=NULL,told_at=CASE WHEN ?2=1 THEN datetime('now') END WHERE ${key}=?1`).bind(id, ok ? 1 : 0).run();
}

// 아직 알리지 못한 것을 보낸다. 하루가 지난 일은 관리자 화면의 '지금 처리할 일'에만 남긴다
export async function flushAlerts(env, { code = null, send = (text) => tell(env, text) } = {}) {
  const db = env.DB, mine = "(?1 IS NULL OR code=?1)";
  const { results: failed } = await db.prepare(`SELECT ref,code,amount FROM pay_requests WHERE status='failed' AND tries>0 AND told_at IS NULL AND at>datetime('now','-1 day') AND ${mine} LIMIT 10`).bind(code).all();
  for (const p of failed) {
    const o = await db.prepare("SELECT * FROM orders WHERE code=?1").bind(p.code).first();
    if (o?.status === "pending_payment" && o.quoted_price === p.amount) await once(db, "pay_requests", "ref", p.ref, () => troubleText("unregistered", o), send);
  }
  const { results: deposits } = await db.prepare(`SELECT *,done_at<=datetime('now','-70 minutes') AS old FROM deposits WHERE provider='payaction' AND done_at IS NOT NULL AND told_at IS NULL AND done_at>datetime('now','-1 day') AND ${mine} ORDER BY id LIMIT 10`).bind(code).all();
  if (!deposits.length) return;
  const tt = copyOf(readCopy(await settings(db), ["copy_chatbot", "copy_common"]));
  for (const d of deposits) {
    const o = d.code && await db.prepare("SELECT * FROM orders WHERE code=?1").bind(d.code).first();
    if (d.result !== "confirmed") { await once(db, "deposits", "id", d.id, () => troubleText(d.result, o, d.ref), send); continue; }
    const talk = (await db.prepare("SELECT status FROM outbox WHERE code=?1 AND kind='confirmed'").bind(d.code).first())?.status;
    if (["queued", "sending"].includes(talk) && !d.old) continue;   // 카톡 결과가 나온 뒤 한 번에 알린다
    // 알리기 전에 직원이 취소했으면 '확정' 알림을 보내지 않는다. 환불은 관리자 할 일에 남는다
    await once(db, "deposits", "id", d.id, () => (o?.status !== "confirmed" ? null : talk === "sent" ? doneText(o) : byHandText(o, ["unknown", "sending"].includes(talk) ? "unsure" : "no", tt)), send);
  }
}

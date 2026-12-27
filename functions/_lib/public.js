import { kst, lastDate } from "../../public/js/rules.js";
import { secrets } from "./health.js";
import { RELEASED } from "./orders.js";
import { loadPricing } from "./pricing-store.js";
import { adminInt } from "./quote.js";
import { COPY_GROUPS } from "../../public/js/copy.js";

// 손님에게 내보내도 되는 설정만 적는다. 디스코드는 직원 전용이라 어떤 값도 내보내지 않는다
export const PUBLIC_KEYS = ["hours_text", "contact_text", "pay_text", "unpaid_text",
  "kakao_url", "service_text", "risk_text", "biz_text", "terms_text", "privacy_text", "mvp_text", "mvp_json", "qna_text", "qna_json", "agree_text", "guide_json", "talk_json",
  ...COPY_GROUPS.filter((g) => g !== "copy_chatbot")];
// 안내 글의 {입금기한}은 관리자에서 정한 시간으로 채워, 기한만 바꿔도 글이 어긋나지 않게 한다(#T-26)
const DUE_TEXT = ["contact_text", "pay_text", "unpaid_text", "risk_text", "agree_text", "qna_text", "qna_json", "terms_text"];
const rows = async (stmt) => (await stmt.all()).results;

// auto: 자동 확정과 카톡 발송이 모두 켜져 있을 때만 true. '입금 후 자동 확정 알림' 안내를 이때만 보여 준다(#T-27)
export async function site(db, env = {}) {
  const [pricing, settings, popups, notices] = await Promise.all([
    loadPricing(db),
    rows(db.prepare("SELECT key,value FROM settings")),
    rows(db.prepare("SELECT id,title,body,r2_key AS image FROM popups WHERE visible=1 ORDER BY id DESC LIMIT 3")),
    rows(db.prepare("SELECT id,title,pinned,created_at FROM notices WHERE published=1 ORDER BY pinned DESC,id DESC LIMIT 5")),
  ]);
  const due = `${adminInt(settings.find((s) => s.key === "pay_due_hours")?.value) ?? 3}시간`;
  const ready = secrets(env), auto = ready.kakao_skill && ready.payaction && ready.kakao_event && settings.some((s) => s.key === "auto_confirm" && s.value === "1");
  return { auto, tiers: pricing.tiers, cap: pricing.cap, popups, notices,
    settings: Object.fromEntries(settings.filter((s) => PUBLIC_KEYS.includes(s.key)).map((s) => [s.key, DUE_TEXT.includes(s.key) ? s.value.replaceAll("{입금기한}", due) : s.value])) };
}

// 달력 날짜 하나의 시간대별 잔여 (디스코드 시간 자동완성)
export const rooms = async (db, date) => (await rows(db.prepare(`SELECT t.hour, COALESCE(v.capacity,t.capacity) AS capacity,
    (SELECT COUNT(*) FROM orders o WHERE o.slot_date=?1 AND CAST(substr(o.reserve_time,1,2) AS INTEGER)=t.hour
      AND o.status<>'canceled' AND NOT ${RELEASED("o")}) AS used
  FROM time_slots t LEFT JOIN slot_overrides v ON v.date=?1 AND v.hour=t.hour ORDER BY t.hour`).bind(date)))
  .map((r) => ({ ...r, left: Math.max(0, r.capacity - r.used) }));

// 고른 달력 날짜 하루(새벽 0~5시, 낮·밤 12~23시 칸). 다음 날 새벽은 섞지 않는다(#T-10). 예약자(가린 이름 포함)·잔여 수·금액·접수번호는 내보내지 않는다(#T-04)
export async function status(db, date, now = Date.now()) {
  const nowKst = kst(now);
  const [base, over, orders] = await Promise.all([
    rows(db.prepare("SELECT hour,capacity FROM time_slots")),
    rows(db.prepare(`SELECT hour,capacity FROM slot_overrides WHERE date=?1`).bind(date)),
    rows(db.prepare(`SELECT o.reserve_time,${RELEASED("o")} AS released FROM orders o
      WHERE o.status<>'canceled' AND o.slot_date=?1`).bind(date)),
  ]);
  const slots = [0,1,2,3,4,5,12,13,14,15,16,17,18,19,20,21,22,23].map((hour) => {
    const cap = (over.find((x) => x.hour === hour) ?? base.find((x) => x.hour === hour))?.capacity ?? 0;
    const used = orders.filter((o) => +o.reserve_time.slice(0, 2) === hour && !o.released).length;
    const time = String(hour).padStart(2, "0") + ":00";
    const past = `${date}T${time}` <= nowKst;   // 이미 시작한 시간은 뺀다: 15:00 정각부터 16:00이 첫 시간(#T-24)
    return { date, time, state: past ? "past" : cap === 0 ? "closed" : used >= cap ? "full" : "open" };
  });
  return { date, first: nowKst.slice(0, 10), last: lastDate(now), slots };
}

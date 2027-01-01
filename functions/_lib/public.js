import { kst, lastDate } from "../../public/js/rules.js";
import { loadPricing } from "./pricing-store.js";
import { COPY_GROUPS } from "../../public/js/copy.js";

// 손님에게 내보내도 되는 설정만 적는다. 여기 없는 값(예전 계좌·연동 설정 포함)은 DB에 남아 있어도 나가지 않는다
export const PUBLIC_KEYS = ["kakao_id", "home_notice", "hours_text", "contact_text", "service_text", "risk_text", "biz_text", "terms_text", "privacy_text",
  "mvp_text", "mvp_json", "qna_text", "qna_json", "guide_json", "talk_json", ...COPY_GROUPS];
const rows = async (stmt) => (await stmt.all()).results;

export async function site(db) {
  const [pricing, settings, popups, notices] = await Promise.all([
    loadPricing(db),
    rows(db.prepare("SELECT key,value FROM settings")),
    rows(db.prepare("SELECT id,title,body,r2_key AS image FROM popups WHERE visible=1 ORDER BY id DESC LIMIT 3")),
    rows(db.prepare("SELECT id,title,pinned,created_at FROM notices WHERE published=1 ORDER BY pinned DESC,id DESC LIMIT 5")),
  ]);
  return { tiers: pricing.tiers, cap: pricing.cap, popups, notices, settings: Object.fromEntries(settings.filter((s) => PUBLIC_KEYS.includes(s.key)).map((s) => [s.key, s.value])) };
}

// 고른 달력 날짜 하루(새벽 0~5시, 낮·밤 12~23시 칸). 다음 날 새벽은 섞지 않는다(#T-10). 예약자(가린 이름 포함)·잔여 수·금액·접수번호는 내보내지 않는다(#T-04)
export async function status(db, date, now = Date.now()) {
  const nowKst = kst(now);
  const [base, over, orders] = await Promise.all([
    rows(db.prepare("SELECT hour,capacity FROM time_slots")),
    rows(db.prepare(`SELECT hour,capacity FROM slot_overrides WHERE date=?1`).bind(date)),
    rows(db.prepare(`SELECT o.reserve_time FROM orders o
      WHERE o.status<>'canceled' AND o.slot_date=?1`).bind(date)),
  ]);
  const slots = [0,1,2,3,4,5,12,13,14,15,16,17,18,19,20,21,22,23].map((hour) => {
    const cap = (over.find((x) => x.hour === hour) ?? base.find((x) => x.hour === hour))?.capacity ?? 0;
    const used = orders.filter((o) => +o.reserve_time.slice(0, 2) === hour).length;
    const time = String(hour).padStart(2, "0") + ":00";
    const past = `${date}T${time}` <= nowKst;   // 이미 시작한 시간은 뺀다: 15:00 정각부터 16:00이 첫 시간(#T-24)
    return { date, time, state: past ? "past" : cap === 0 ? "closed" : used >= cap ? "full" : "open" };
  });
  return { date, first: nowKst.slice(0, 10), last: lastDate(now), slots };
}

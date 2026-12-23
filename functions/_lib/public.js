import { kst, lastDate, mask } from "../../public/js/rules.js";
import { RELEASED } from "./orders.js";
import { loadPricing } from "./pricing-store.js";

// 손님에게 내보내도 되는 설정만 적는다. 디스코드는 직원 전용이라 어떤 값도 내보내지 않는다
export const PUBLIC_KEYS = ["hours_text", "contact_text", "pay_text", "unpaid_text",
  "kakao_url", "service_text", "risk_text", "biz_text", "terms_text", "privacy_text"];
const rows = async (stmt) => (await stmt.all()).results;

export async function site(db) {
  const [pricing, settings, popups, notices] = await Promise.all([
    loadPricing(db),
    rows(db.prepare("SELECT key,value FROM settings")),
    rows(db.prepare("SELECT id,title,body,r2_key AS image FROM popups WHERE visible=1 ORDER BY id DESC LIMIT 3")),
    rows(db.prepare("SELECT id,title,pinned,created_at FROM notices WHERE published=1 ORDER BY pinned DESC,id DESC LIMIT 5")),
  ]);
  return { tiers: pricing.tiers, cap: pricing.cap, popups, notices,
    settings: Object.fromEntries(settings.filter((s) => PUBLIC_KEYS.includes(s.key)).map((s) => [s.key, s.value])) };
}

export const nextDay = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
export function businessDate(now = Date.now()) { return kst(now - 6 * 3600e3).slice(0, 10); } // 새벽 6시 전은 전날 영업분

// 달력 날짜 하나의 시간대별 잔여 (디스코드 시간 자동완성)
export const rooms = async (db, date) => (await rows(db.prepare(`SELECT t.hour, COALESCE(v.capacity,t.capacity) AS capacity,
    (SELECT COUNT(*) FROM orders o WHERE o.slot_date=?1 AND CAST(substr(o.reserve_time,1,2) AS INTEGER)=t.hour
      AND o.status<>'canceled' AND NOT ${RELEASED("o")}) AS used
  FROM time_slots t LEFT JOIN slot_overrides v ON v.date=?1 AND v.hour=t.hour ORDER BY t.hour`).bind(date)))
  .map((r) => ({ ...r, left: Math.max(0, r.capacity - r.used) }));

// 영업일 하루(당일 12시 ~ 다음 날 5시 칸). 금액·접수번호·원래 이름은 내보내지 않는다
export async function status(db, date, now = Date.now()) {
  const next = nextDay(date), first = businessDate(now), last = lastDate(now);
  const range = "((%d=?1 AND %h>=12) OR (%d=?2 AND %h<6))";
  const at = (d, h) => range.replaceAll("%d", d).replaceAll("%h", h);
  const [base, over, orders] = await Promise.all([
    rows(db.prepare("SELECT hour,capacity FROM time_slots")),
    rows(db.prepare(`SELECT date,hour,capacity FROM slot_overrides WHERE ${at("date", "hour")}`).bind(date, next)),
    rows(db.prepare(`SELECT o.slot_date,o.reserve_time,o.name,o.status,${RELEASED("o")} AS released FROM orders o
      WHERE o.status<>'canceled' AND ${at("o.slot_date", "CAST(substr(o.reserve_time,1,2) AS INTEGER)")} ORDER BY o.slot_date,o.reserve_time`).bind(date, next)),
  ]);
  const nowKst = kst(now);
  const slots = [12,13,14,15,16,17,18,19,20,21,22,23,0,1,2,3,4,5].map((hour) => {
    const d = hour >= 12 ? date : next;
    const cap = (over.find((x) => x.date === d && x.hour === hour) ?? base.find((x) => x.hour === hour))?.capacity ?? 0;
    const used = orders.filter((o) => o.slot_date === d && +o.reserve_time.slice(0, 2) === hour && !o.released).length;
    const time = String(hour).padStart(2, "0") + ":00";
    const past = `${d}T${time}` < nowKst.slice(0, 13) + ":00" || d > last;
    return { date: d, time, left: past ? 0 : Math.max(0, cap - used), state: past ? "past" : cap === 0 ? "closed" : used >= cap ? "full" : "open" };
  });
  return { date, first, last, slots, orders: orders.filter((o) => !o.released)
    .map((o) => ({ date: o.slot_date, time: o.reserve_time, name: mask(o.name), status: o.status })) };
}

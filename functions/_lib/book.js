// functions/_lib/book.js : 손님 직접 예약 (#T-32). 이름·연락처·계좌는 받지도 저장하지도 않는다. 요청 내용과 IP 원문은 로그에 남기지 않는다
import { isDate, kst, lastDate } from "../../public/js/rules.js";
import { freshCode } from "./codes.js";
import { fail, json } from "./http.js";
import { insertOrder, room } from "./orders.js";
import { loadPricing } from "./pricing-store.js";
import { split } from "./quote.js";

export const LIMIT = { browser: 2, ip: 5, hour: 20 };       // 브라우저당 진행 중, IP당 하루, 전체 1시간
const MAX_BODY = 2000, COOKIE = "ep_b", ID = /^[0-9a-f]{32}$/, KEY = /^[\w-]{16,64}$/, MAX_TOTAL = 999990000;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const hash = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));

// IPv6는 한 사람이 주소를 아주 많이 쓸 수 있어 앞 64비트만 본다
export function ipKey(ip) {
  const v = String(ip ?? "").trim().toLowerCase(); if (!v.includes(":")) return v || "none";
  const v4 = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (v4) return v4[1];
  const [head, tail] = v.split("::"), a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
// 진행 중: 취소·진행완료가 아니고 아직 시작하지 않은 예약. b = 브라우저, now = 지금(한국시간 YYYY-MM-DDTHH:MM)
const ACTIVE = (b, now) => `(SELECT COUNT(*) FROM booking_limits l JOIN orders o ON o.code=l.code WHERE l.browser=${b} AND o.status<>'canceled' AND o.done_at IS NULL AND o.slot_date||'T'||o.reserve_time>${now})`;
const BY_IP = (ip, day) => `(SELECT COUNT(*) FROM booking_limits WHERE ip=${ip} AND day=${day})`;
const HOURLY = "(SELECT COUNT(*) FROM orders WHERE source='web' AND created_at>datetime('now','-1 hour'))";

// 날마다 새로 만드는 임의 값으로 IP를 바꿔 저장한다. 그 값과 함께 2일 뒤 지우므로 원래 IP를 되찾을 수 없다. cron이 없어 예약 요청 때 지운다
async function saltOf(db, day) {
  const old = new Date(Date.parse(day) - 2 * 864e5).toISOString().slice(0, 10), month = new Date(Date.parse(day) - 30 * 864e5).toISOString().slice(0, 10);
  await db.batch([db.prepare("DELETE FROM booking_salts WHERE day<=?1").bind(old), db.prepare("UPDATE booking_limits SET ip=NULL WHERE day<=?1 AND ip IS NOT NULL").bind(old),
    db.prepare("DELETE FROM booking_limits WHERE day<=?1").bind(month), db.prepare("INSERT INTO booking_salts(day,salt) VALUES(?1,?2) ON CONFLICT DO NOTHING").bind(day, random())]);
  return (await db.prepare("SELECT salt FROM booking_salts WHERE day=?1").bind(day).first()).salt;
}
const stop = (code, error, status = 409, more = {}) => fail(error, status, { code, ...more });
// 길이 머리글이 없거나 거짓이어도 정한 크기까지만 읽는다
async function readBody(request) {
  const reader = request.body?.getReader(); if (!reader) return null;
  const parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BODY) { await reader.cancel(); return undefined; } parts.push(value); }
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  try { const v = JSON.parse(new TextDecoder().decode(all)); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}

// 요청: { key, tier, total, voucher, price, date, time }. 금액은 원. price는 손님이 화면에서 본 예상 금액이고 서버가 다시 계산해 비교한다
export async function book({ request, env }, now = Date.now()) {
  const db = env.DB, url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return stop("origin", "허용되지 않은 요청입니다.", 403);
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return stop("bad", "요청 형식이 올바르지 않습니다.", 415);
  const b = await readBody(request);
  if (b === undefined) return stop("bad", "요청이 너무 큽니다.", 413);
  if (!b || !KEY.test(b.key ?? "") || typeof b.tier !== "string") return stop("bad", "요청 형식이 올바르지 않습니다.", 400);
  const at = kst(now), today = at.slice(0, 10);
  if (typeof b.date !== "string" || !isDate(b.date) || typeof b.time !== "string" || !/^([01]\d|2[0-3]):00$/.test(b.time)) return stop("bad_time", "날짜와 시간을 다시 골라 주세요.", 400);
  if (`${b.date}T${b.time}` <= at) return stop("past", "이미 시작한 시간입니다.");
  if (b.date > lastDate(now)) return stop("too_far", "아직 열리지 않은 날짜입니다.", 400);

  const { tiers, cap } = await loadPricing(db), voucher = b.voucher ?? 0;
  const q = b.total > MAX_TOTAL ? { error: "금액을 확인해 주세요.", code: "amount" } : split(tiers, cap, { tier: b.tier, total: b.total, voucher, cash: b.total - voucher });
  if (q.error) return stop(q.code === "no_price" ? "no_price" : "amount", q.error, 400);

  const cookie = (request.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{32})(?:;|$)`))?.[1], id = ID.test(cookie ?? "") ? cookie : random();
  const answer = (o) => json({ ok: true, booking: { tier: o.tier, amount: o.amount, price: o.quoted_price, date: o.slot_date, time: o.reserve_time } }, 200,
    { "set-cookie": `${COOKIE}=${id}; Path=/api/book; Max-Age=2592000; HttpOnly; SameSite=Strict${url.protocol === "https:" ? "; Secure" : ""}` });
  // 같은 요청이 다시 오면(두 번 누름, 연결이 끊겨 다시 보냄) 새로 만들지 않고 처음 결과를 돌려준다
  const again = () => db.prepare("SELECT * FROM orders WHERE interaction_id=?1").bind(`web:${b.key}`).first();
  const same = (o) => (o.status !== "canceled" && o.slot_date === b.date && o.reserve_time === b.time && o.tier === q.tier && o.amount === q.amount && o.voucher_amount === q.voucher ? answer(o) : stop("used", "이미 처리한 요청입니다. 처음부터 다시 예약해 주세요."));
  const old = await again(); if (old) return same(old);
  if (b.price !== q.total) return stop("price_changed", "금액이 바뀌었습니다.", 409, { price: q.total });

  const browser = await hash(`b:${id}`), ip = await hash(`${await saltOf(db, today)}:${ipKey(request.headers.get("cf-connecting-ip"))}`), code = await freshCode(db, b.date);
  const order = { date: b.date, time: b.time, code, name: "웹 예약", tier: q.tier, payType: q.voucher ? "voucher" : "normal", amount: q.amount, quoted: q.total, voucher: q.voucher, interactionId: `web:${b.key}`, source: "web", actor: "web" };
  // 제한 검사, 자리 검사, 저장이 한 문장이고 제한 기록도 같은 묶음이라 동시에 몰려도 한도를 넘지 않는다
  const [r] = await db.batch([
    insertOrder(db, order, ` AND ${ACTIVE("?13", "?14")}<${LIMIT.browser} AND ${BY_IP("?15", "?16")}<${LIMIT.ip} AND ${HOURLY}<${LIMIT.hour}`, [browser, at, ip, today]),
    db.prepare("INSERT INTO booking_limits(code,browser,ip,day) SELECT code,?2,?3,?4 FROM orders WHERE code=?1 AND interaction_id=?5").bind(code, browser, ip, today, order.interactionId)]);
  if (r.meta.changes > 0) return answer(await again());

  const late = await again(); if (late) return same(late);
  const n = await db.prepare(`SELECT ${ACTIVE("?1", "?2")} AS mine, ${BY_IP("?3", "?4")} AS ip, ${HOURLY} AS hourly, ${room("?5", "?6", "''")} AS seat`).bind(browser, at, ip, today, b.date, b.time).first();
  if (n.mine >= LIMIT.browser) return stop("limit_browser", "진행 중인 예약이 이미 있습니다.", 429);
  if (n.ip >= LIMIT.ip) return stop("limit_ip", "오늘 예약할 수 있는 횟수를 넘었습니다.", 429);
  if (n.hourly >= LIMIT.hour) return stop("limit_all", "예약이 몰려 잠시 멈췄습니다.", 429);
  return stop(n.seat ? "retry" : "full", n.seat ? "다시 시도해 주세요." : "방금 마감된 시간입니다.");
}

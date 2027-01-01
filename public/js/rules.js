// public/js/rules.js : 날짜·시간 규칙. 손님 화면, 관리자 화면, 서버가 함께 쓴다 (견적은 quote.js)
import { t, weekday } from "./copy.js";
const pad = (n) => String(n).padStart(2, "0");
const DAY = 864e5;
export const kst = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

// 손님이 예약할 수 있는 마지막 날: 오늘부터 14일 뒤(도배 방지, #T-32)
export const OPEN_DAYS = 14;
export const lastDate = (now = Date.now()) => new Date(Date.parse(kst(now).slice(0, 10)) + OPEN_DAYS * DAY).toISOString().slice(0, 10);

// YYYY-MM-DD이고 달력에 있는 날짜인지. Date.parse는 02-31을 3월로 넘겨 버리므로 되돌려 비교한다
export const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

// 시각 표기: 24시간제 숫자만 쓰지 않고 때를 앞에 붙인다
// 12시는 낮 12:00, 13~23시는 오후 01:00~오후 11:00, 0~6시는 새벽 12:00~새벽 06:00, 7~11시는 오전 07:00~오전 11:00
export const hourParts = (h) => (h === 12 ? ["낮", 12] : h === 0 ? ["새벽", 12] : h < 7 ? ["새벽", h] : h < 12 ? ["오전", h] : ["오후", h - 12]);
// "20:00" → "오후 08:00", "06:00" → "새벽 06:00"
export const timeText = (time) => { const [h, m = "00"] = String(time ?? "").split(":"); const [word, n] = hourParts(+h); return `${word} ${pad(n)}:${m}`; };
// 시(時)만: 12 → "낮 12시", 20 → "오후 8시", 0 → "새벽 12시"
export const hourName = (h) => { const [word, n] = hourParts(+h); return `${word} ${n}시`; };
// 좁은 칸용: 12 → "낮12", 20 → "오후8", 0 → "새벽12"
export const hourShort = (h) => { const [word, n] = hourParts(+h); return `${word}${n}`; };

// 새벽 칸(00~05시)인지. 손님 예약 현황은 달력 날짜 기준이라 전날 영업분 대신 "새벽"으로 적는다(#T-10)
export const isDawn = (time) => time < "06:00";
// "12/25(금) 새벽 01:00 · 24일 밤 영업분"
export function label(date, time, tt = t) {
  const d = new Date(date), w = weekday(date, tt);
  const night = isDawn(time) ? ` ${tt("rules.night", { 전날: new Date(d - DAY).getUTCDate() })}` : "";
  return `${date.slice(5, 7)}/${date.slice(8)}(${w}) ${timeText(time)}${night}`;
}
// "12/25(금) 새벽 01:00"
export const slotLabel = (date, time) => `${date.slice(5, 7)}/${date.slice(8)}(${weekday(date)}) ${timeText(time)}`;

// 견적 계산은 v5.3부터 public/js/quote.js(quote, need, estimate, adminInt)가 맡는다


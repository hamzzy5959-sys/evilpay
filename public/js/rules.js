// public/js/rules.js : 날짜·시간·이름 가림 규칙. 화면, 관리자 화면, 디스코드가 함께 쓴다 (견적은 quote.js)
import { t, weekday } from "./copy.js";
const pad = (n) => String(n).padStart(2, "0");
const DAY = 864e5;
export const kst = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

// 예약 가능한 마지막 날: 한국시간 이번 달 + 3개월의 말일
export function lastDate(now = Date.now()) {
  const [y, m] = kst(now).split("-").map(Number);
  return new Date(Date.UTC(y, m + 3, 0)).toISOString().slice(0, 10);
}

// YYYY-MM-DD이고 달력에 있는 날짜인지. Date.parse는 02-31을 3월로 넘겨 버리므로 되돌려 비교한다
export const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

export function parseDate(text, now = Date.now()) {
  const m = String(text ?? "").trim().match(/^(?:(\d{4})[-./])?(\d{1,2})[-./](\d{1,2})$/);
  if (!m) return null;
  const make = (y) => {
    const d = new Date(Date.UTC(y, m[2] - 1, +m[3]));
    return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? `${y}-${pad(m[2])}-${pad(m[3])}` : null;
  };
  if (m[1]) return make(+m[1]);
  const today = kst(now).slice(0, 10), y = +today.slice(0, 4), d = make(y);
  return !d || Date.parse(today) - Date.parse(d) > 30 * DAY ? make(y + 1) : d; // 12월에 넣은 1/2는 내년
}

// 운영시간이 12:00~06:00이라 "8시"는 20:00뿐이다. 12시와 1~5시는 낮/새벽이 갈려 거부한다
export function parseTime(text) {
  const s = String(text ?? "").replace(/\s/g, "");
  let m = s.match(/^(\d{2}):(\d{2})$/);
  if (m) return +m[1] < 24 && +m[2] < 60 ? s : null;
  m = s.match(/^(오전|오후|새벽)?(\d{1,2})시(?:(\d{1,2})분)?$/);
  if (!m) return null;
  const h = +m[2], min = +(m[3] ?? 0);
  if (h < 1 || h > 12 || min > 59 || (!m[1] && (h < 6 || h === 12))) return null;
  return `${pad((h % 12) + (!m[1] || m[1] === "오후" ? 12 : 0))}:${pad(min)}`;
}

// 결과: { date, time } 또는 { error }. 시간대 자체의 개방 여부는 저장 SQL이 검사한다
// tt: 챗봇이 관리자가 바꾼 글로 답할 때 넘긴다. 디스코드·관리자 화면은 기본 글
export function toSchedule(date, time, now = Date.now(), tt = t) {
  const d = parseDate(date, now), at = parseTime(time);
  if (!d) return { error: tt("chatbot.reply") };
  if (!at) return { error: tt("chatbot.reply_2") };
  if (Date.parse(`${d}T${at}+09:00`) < now - 3600e3) return { error: tt("chatbot.reply_3") }; // 방금 시작한 건은 60분까지 허용
  if (d > lastDate(now)) return { error: tt("chatbot.reply_4", { 마지막날짜: lastDate(now) }) };
  return { date: d, time: at };
}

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
  const night = isDawn(time) ? ` ${tt("chatbot.reply_5", { 전날: new Date(d - DAY).getUTCDate() })}` : "";
  return `${date.slice(5, 7)}/${date.slice(8)}(${w}) ${timeText(time)}${night}`;
}
// "12/25(금) 새벽 01:00"
export const slotLabel = (date, time) => `${date.slice(5, 7)}/${date.slice(8)}(${weekday(date)}) ${timeText(time)}`;

// 견적 계산은 v5.3부터 public/js/quote.js(quote, need, estimate, adminInt)가 맡는다

export const mask = (name) => [...name][0] + "**"; // 글자 수도 드러내지 않는다

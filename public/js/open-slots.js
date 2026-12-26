// public/js/open-slots.js : 예약 가능한 시간을 고르는 규칙. 메인 위젯과 예약현황이 같이 쓴다 (#T-24)
import { isDawn, kst } from "./rules.js";

export const GROUPS = [["새벽", "0~5시", 0, 5], ["낮", "12~17시", 12, 17], ["저녁", "18~23시", 18, 23]];
export const groupSlots = (slots) => GROUPS.map(([name, range, from, to]) => ({ name, range, slots: slots.filter((s) => +s.time.slice(0, 2) >= from && +s.time.slice(0, 2) <= to) })).filter((g) => g.slots.length);

// 이미 시작한 시간은 뺀다(15:00 정각부터 15:00 제외). 서버도 같은 규칙이지만 응답이 30초 저장되므로 화면에서 그릴 때와 누를 때 한 번 더 거른다
export const notStarted = (s, now = Date.now()) => `${s.date}T${s.time}` > kst(now);
export const openSlots = (board, now) => (board?.slots ?? []).filter((s) => s.state === "open" && notStarted(s, now));
export const nextDay = (date) => new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);

// 메인에 보일 시간. 탭마다 최대 6개. 오늘은 가까운 순서, 내일은 새벽·낮·저녁에서 번갈아 고른다(#344).
// 오늘이 3개보다 적으면 이어지는 내일 새벽으로 3개까지 채운다. 오늘이 0개면 비워 두고 화면이 내일을 먼저 연다
export function nearSlots(today, tomorrow) {
  const near = today.slice(0, 6), dawn = tomorrow.filter((s) => isDawn(s.time)), groups = groupSlots(tomorrow).map((g) => g.slots), picks = [];
  for (let i = 0; i < 6; i++) for (const g of groups) if (g[i] && picks.length < 6) picks.push(g[i]);
  return { today: near.length ? [...near, ...dawn.slice(0, Math.max(0, 3 - near.length))] : [], tomorrow: picks.sort((a, b) => (a.time < b.time ? -1 : 1)) };
}

// "12:00 ~ 익일 06:00" 같은 운영시간 문구로 지금 상담 중인지. 시각 두 개를 읽을 수 없으면 null
export function talkOpen(text, now = Date.now()) {
  const t = [...String(text ?? "").matchAll(/(\d{1,2}):(\d{2})/g)].map((m) => m[1].padStart(2, "0") + ":" + m[2]), at = kst(now).slice(11);
  if (t.length !== 2) return null;
  return t[0] < t[1] ? at >= t[0] && at < t[1] : at >= t[0] || at < t[1];
}

// 매시 정각이 지나면 부른다
export function onHour(fn) { setTimeout(() => { fn(); onHour(fn); }, 3600e3 - (Date.now() % 3600e3) + 100); }

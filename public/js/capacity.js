// public/js/capacity.js : 정원 편집 규칙(영업일 = 12시 ~ 다음 날 새벽 5시). 관리자 화면 시간·정원 탭이 쓴다
import { hourName, hourParts, hourShort, kst } from "./rules.js";
export { hourName, hourShort };
const DAY = 864e5, move = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
export const MAX = 50;
// 시간대 묶음 이름은 시각 표기(낮 12시, 오후 1~11시, 새벽 12~5시)와 같은 앞말을 쓴다
export const PARTS = [["낮·오후", "12~17시", [12, 13, 14, 15, 16, 17]], ["오후·밤", "18~23시", [18, 19, 20, 21, 22, 23]], ["새벽", "0~5시", [0, 1, 2, 3, 4, 5]]];
export const HOURS = PARTS.flatMap(([, , hours]) => hours);
export const clampCap = (n) => Math.min(MAX, Math.max(0, Math.round(+n) || 0));
// 새벽 6시 전까지는 전날 영업일이다
export const today = (now = Date.now(), plus = 0) => move(kst(now - 6 * 3600e3).slice(0, 10), plus);
// 영업일의 시간 → 저장되는 달력 날짜, 달력 날짜의 시간 → 영업일
export const slotDate = (day, hour) => (hour < 6 ? move(day, 1) : day);
export const businessDay = (date, hour) => (hour < 6 ? move(date, -1) : date);

// 날짜별 정원을 영업일마다 묶는다: { "2026-12-24": { 12: 0, 13: 2 } }
export function byDay(overrides) {
  const days = {};
  for (const o of overrides) (days[businessDay(o.date, o.hour)] ??= {})[o.hour] = o.capacity;
  return Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1)));
}

// { 12: 0, 13: 0, 20: 3 } → "휴무 낮 12~오후 1시 / 정원 3 오후 8시"
export function summary(caps) {
  const name = (c) => (c ? `정원 ${c}` : "휴무"), list = HOURS.filter((h) => h in caps);
  if (list.length === HOURS.length && list.every((h) => caps[h] === caps[list[0]])) return `하루 전체 ${name(caps[list[0]])}`;
  const groups = new Map();
  for (const h of list) {
    const runs = groups.get(caps[h]) ?? groups.set(caps[h], []).get(caps[h]), last = runs.at(-1);
    if (last && HOURS.indexOf(h) === HOURS.indexOf(last[1]) + 1 && h !== 0) last[1] = h; else runs.push([h, h]);
  }
  const run = ([a, b]) => { if (a === b) return hourName(a); const pa = hourParts(a), pb = hourParts(b); return pa[0] === pb[0] ? `${pa[0]} ${pa[1]}~${pb[1]}시` : `${hourName(a)}~${hourName(b)}`; };
  return [...groups].map(([c, runs]) => `${name(c)} ${runs.map(run).join(", ")}`).join(" / ");
}

// 날짜별 정원 저장 요청. 기본값으로 돌아온 칸은 지운다. 하루가 모두 같은 값(하루 휴무 등)이면 18칸을 전부 고정해, 나중에 기본 정원을 바꿔도 그날은 그대로 둔다
export function dayChange(date, base, own, changed) {
  const caps = { ...base, ...own, ...changed }, first = caps[HOURS[0]];
  if (HOURS.every((h) => caps[h] === first) && HOURS.some((h) => caps[h] !== base[h])) return { date, hour: null, capacity: first };
  return { date, items: Object.entries(changed).map(([h, c]) => ({ hour: +h, capacity: h in own && c === base[h] ? null : c })) };
}

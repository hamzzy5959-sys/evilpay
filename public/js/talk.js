// public/js/talk.js : 상담·작업 시간과 상담 가능/불가 스위치 (#T-26). 손님 화면, 관리자 화면, 저장 API가 같이 쓴다
// 저장 위치는 settings의 talk_json. work가 null이면 작업 시간도 상담 시간과 같다. mode가 open·closed면 until(UTC)까지만 적용한다
import { t } from "./copy.js";
import { kst, timeText } from "./rules.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/, isRange = (r) => !!r && TIME.test(r.start) && TIME.test(r.end);
export const TALK_DEFAULT = { talk: { start: "12:00", end: "06:00" }, work: null, mode: "auto", until: null };
export const MAX_HOURS = 24;

// 예전 hours_text("12:00 ~ 익일 06:00", "낮 12:00 ~ 새벽 06:00")에서 시각 두 개를 읽는다. 못 읽으면 null
export function readHours(text) {
  const m = [...String(text ?? "").matchAll(/(\d{1,2}):(\d{2})/g)].map((x) => `${x[1].padStart(2, "0")}:${x[2]}`), r = { start: m[0], end: m[1] };
  return m.length === 2 && isRange(r) ? r : null;
}
// guessed: 한 번도 저장하지 않았고 예전 글에서도 시각을 읽지 못해 기본 시간을 쓰는 중
export function talkOf(s) {
  let v = null; try { v = JSON.parse(s?.talk_json || "null"); } catch { /* 아래에서 기본값 */ }
  if (isRange(v?.talk)) return { talk: v.talk, work: isRange(v.work) ? v.work : null, mode: ["open", "closed"].includes(v.mode) && Number.isFinite(Date.parse(v.until)) ? v.mode : "auto", until: v.until ?? null, guessed: false };
  const old = readHours(s?.hours_text);
  return { ...TALK_DEFAULT, talk: old ?? TALK_DEFAULT.talk, guessed: !old };
}
export function packTalk(json, now = Date.now()) {
  let v = null; try { v = JSON.parse(json); } catch { /* 아래에서 오류 */ }
  if (!isRange(v?.talk) || (v.work != null && !isRange(v.work))) return { error: "시작과 끝 시각을 모두 골라 주세요." };
  const pick = (r) => ({ start: r.start, end: r.end }), mode = v.mode ?? "auto";
  if (!["auto", "open", "closed"].includes(mode)) return { error: "상담 상태 값이 올바르지 않습니다." };
  let until = null;
  if (mode !== "auto") {
    const at = Date.parse(v.until);
    if (!Number.isFinite(at)) return { error: "언제까지 바꿔 둘지 끝나는 시각을 골라 주세요." };
    if (at <= now) return { error: "끝나는 시각이 이미 지났습니다." };
    if (at > now + MAX_HOURS * 3600e3 + 60e3) return { error: `끝나는 시각은 ${MAX_HOURS}시간 안으로 골라 주세요.` };
    until = new Date(at).toISOString();
  }
  const work = v.work && (v.work.start !== v.talk.start || v.work.end !== v.talk.end) ? pick(v.work) : null;
  return { value: JSON.stringify({ talk: pick(v.talk), work, mode, until }) };
}
export const inRange = (r, hhmm) => (r.start === r.end ? true : r.start < r.end ? hhmm >= r.start && hhmm < r.end : hhmm >= r.start || hhmm < r.end);

// 지금 상담 중인지. manual이면 사장님이 직접 바꾼 상태이고 until이 지나면 저절로 시간표로 돌아간다
export function talkState(v, now = Date.now()) {
  const until = Date.parse(v.until), manual = v.mode !== "auto" && until > now;
  return { open: manual ? v.mode === "open" : inRange(v.talk, kst(now).slice(11)), manual, until: manual ? until : null };
}
// 다시 저장할 때 함께 보낼 스위치 값. 끝나는 시각이 지났으면 시간표대로(auto)로 정리한다
export const switchOf = (v, now = Date.now()) => (talkState(v, now).manual ? { mode: v.mode, until: v.until } : { mode: "auto", until: null });
// 다음 상담이 시작되는 시각(HH:MM). 직접 쉬는 중이면 끝나는 시각이 상담 시간 안인지 본다
export function nextOpen(v, now = Date.now()) {
  const s = talkState(v, now);
  if (s.manual) { const at = kst(s.until).slice(11); if (inRange(v.talk, at)) return at; }
  return v.talk.start;
}
// 화면을 다시 그려야 하는 다음 때까지 남은 시간
export function nextChange(v, now = Date.now()) {
  const minute = 60e3 - (now % 60e3) + 50, s = talkState(v, now);
  return s.until ? Math.min(minute, Math.max(50, s.until - now + 50)) : minute;
}
// "낮 12:00 ~ 새벽 06:00". 새벽은 앞말에 이미 다음 날이 보이므로 '익일'을 붙이지 않고, 오전이 끝이면 '익일 오전 09:00'처럼 적는다
export const hoursText = (r, tt = t) => (r.start === r.end ? tt("talk.all_day") : `${timeText(r.start)} ~ ${r.end <= r.start && r.end >= "07:00" ? `${tt("talk.next_day")} ` : ""}${timeText(r.end)}`);
// 이용 안내·QnA에 적는 줄. 두 시간이 같으면 한 줄, 다르면 두 줄
export const hoursLines = (v, tt = t) => (v.work ? [`${tt("talk.label_talk")} ${hoursText(v.talk, tt)}`, `${tt("talk.label_work")} ${hoursText(v.work, tt)}`] : [`${tt("talk.label_both")} ${hoursText(v.talk, tt)}`]);

// 상담·운영·휴무: 상담·작업 시간, 상담 가능/불가 스위치, 하루 휴무, 시간대별 자리 수 (#T-26)
import { MAX, PARTS, HOURS, byDay, clampCap, dayChange, hourName, slotDate, summary, today } from "../capacity.js";
import { hoursText, inRange, switchOf, talkOf, talkState } from "../talk.js";
import { timeText } from "../rules.js";
import { $, ask, button, card, chip, el, field, guard, input, kst, note, prev, row, S, save, saveSettings, seg, sm, store, tag, tick, when } from "./ui.js";
import { t } from "../copy.js";

/* ---------- 상담 스위치 ---------- */
export const KEEP = "상담 불가로 바꿔도 손님 예약 신청은 계속 들어옵니다.";
const setTalk = (patch, done) => { const v = talkOf(S()); return saveSettings(null, { talk_json: JSON.stringify({ talk: v.talk, work: v.work, ...switchOf(v), ...patch }) }, done); };
async function pickUntil(mode) {
  const v = talkOf(S()), now = Date.now(), at = kst(now), open = mode === "open", list = [["1시간", now + 3600e3], ["3시간", now + 3 * 3600e3]];
  // 상담 시간 안이면 '오늘 상담 끝까지'도 고를 수 있다
  if (inRange(v.talk, at.slice(11)) && v.talk.start !== v.talk.end) { let end = Date.parse(`${at.slice(0, 10)}T${v.talk.end}:00+09:00`); if (end <= now) end += 864e5; list.push([`오늘 상담 끝까지 (${timeText(v.talk.end)})`, end]); }
  let until = list[0][1]; const text = el("p", { className: "big" }), own = input("", "time"), box = el("div");
  const paint = () => { text.textContent = `${when(until)}까지 ${t(open ? "talk.open" : "talk.closed")}`; box.replaceChildren(seg(list.map(([n, x]) => [x, n]), until, (x) => { until = x; own.value = ""; paint(); })); };
  own.onchange = () => { if (!own.value) return; let x = Date.parse(`${at.slice(0, 10)}T${own.value}:00+09:00`); if (x <= Date.now()) x += 864e5; until = x; paint(); };
  paint();
  if (await ask({ title: open ? "지금 상담 중으로 바꿀까요?" : "언제까지 상담을 쉬실 건가요?", ok: open ? "상담 중으로 바꾸기" : "상담 불가로 바꾸기", body: ["정한 시각이 지나면 원래 시간표로 자동 복구됩니다.", box, field("시각을 직접 고르기 (24시간 안)", own), text, open ? "" : note(KEEP)] }))
    await setTalk({ mode, until: new Date(until).toISOString() }, open ? "상담 중으로 바꿨습니다." : "상담 불가로 바꿨습니다. 예약 신청은 계속 받습니다.");
}
export function talkCard() {
  const v = talkOf(S()), now = talkState(v);
  return card("상담 상태 바로 바꾸기", el("p", { className: "big" }, el("span", { className: `dot ${now.open ? "on" : ""}` }), t(now.open ? "talk.open" : "talk.closed")), sm(now.manual ? `직접 바꾼 상태입니다. ${when(now.until)}에 시간표로 돌아갑니다.` : `시간표대로 움직이는 중입니다. (${hoursText(v.talk)})`),
    el("div", { className: "seg" }, now.manual ? button(now.open ? "시간표대로 되돌리기" : "지금 상담 중으로 복구", () => setTalk({ mode: "auto", until: null }, "시간표대로 되돌렸습니다."), now.open ? "alt" : "") : null,
      now.open ? button("지금 상담 불가로 전환", () => pickUntil("closed"), "alt") : !now.manual ? button("지금 상담 중으로 전환", () => pickUntil("open"), "alt") : null), note(KEEP));
}

/* ---------- 자리 수 편집 ---------- */
let capDay = today(), capPart = "전체"; const capDraft = {};
guard.add(() => Object.values(capDraft).some((d) => Object.keys(d).length));
const dayName = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}(${"일월화수목금토"[new Date(d).getUTCDay()]})`;
// 범위를 고르고 숫자를 누르면 한 번에 바뀌고, 칸마다 −/+로도 바꾼다. 저장 전까지는 capDraft에만 있다
function capEditor(key, saved, own, text, submit) {
  const draft = (capDraft[key] ??= {}), cells = {}, value = (hour) => draft[hour] ?? saved[hour] ?? 0;
  const set = (hour, n) => { const c = clampCap(n); if (c === (saved[hour] ?? 0)) delete draft[hour]; else draft[hour] = c; };
  const hours = () => PARTS.find(([name]) => name === capPart)?.[2] ?? HOURS, bulk = (fn) => () => { hours().forEach((hour) => set(hour, fn(value(hour)))); paint(); };
  const state = el("span", { className: "cap-state" }), parts = el("div", { className: "chips" }); state.setAttribute("role", "status");
  const ok = button(text, (b) => submit(b, { ...draft }, () => { delete capDraft[key]; })), undo = button("변경 취소", () => { Object.keys(draft).forEach((k) => delete draft[k]); paint(); }, "alt"), bar = el("div", { className: "cap-save" }, state, undo, ok);
  const cell = (hour) => {
    const name = hourName(hour), i = input("", "number", { min: 0, max: MAX, inputMode: "numeric" }), mark = el("small"); i.setAttribute("aria-label", `${name} 자리 수`);
    i.oninput = () => { if (i.value !== "") { set(hour, i.value); paint(i); } }; i.onchange = () => paint(); i.onfocus = () => i.select();
    const step = (sign, n, word) => { const b = el("button", { type: "button", textContent: sign, onclick: () => { set(hour, value(hour) + n); paint(); } }); b.setAttribute("aria-label", `${name} 자리 ${word}`); return b; };
    const less = step("−", -1, "줄이기"), more = step("+", 1, "늘리기"), node = el("div", { className: "cap" }, el("div", { className: "cap-name" }, el("b", { textContent: name }), mark), el("div", { className: "stepper" }, less, i, more));
    cells[hour] = { i, mark, less, more, node }; return node;
  };
  // 입력 중인 칸(typing)은 숫자를 건드리지 않는다
  function paint(typing) {
    for (const [hour, c] of Object.entries(cells)) { const v = value(hour), changed = hour in draft; if (c.i !== typing) c.i.value = v; c.less.disabled = v <= 0; c.more.disabled = v >= MAX; c.node.classList.toggle("changed", changed); c.node.classList.toggle("off", v === 0);
      c.mark.textContent = [v === 0 ? "휴무" : "", changed ? `${saved[hour] ?? 0}→${v}` : hour in own ? "이 날만" : ""].filter(Boolean).join(" · "); }
    const n = Object.keys(draft).length; state.textContent = n ? `${n}개 시간을 바꿨습니다. 아직 저장 전입니다.` : "바뀐 자리 수가 없습니다."; ok.disabled = undo.disabled = !n; bar.classList.toggle("on", !!n);
  }
  const paintParts = () => parts.replaceChildren(...[["전체", ""], ...PARTS].map(([name, range]) => chip(range ? `${name} ${range}` : name, capPart === name, () => { capPart = name; document.querySelectorAll(".cap-edit").forEach((n) => n.dispatchEvent(new Event("part"))); [...parts.children].find((x) => x.getAttribute("aria-pressed") === "true")?.focus(); })));
  const node = el("div", { className: "cap-edit" }, el("div", { className: "cap-bulk" }, el("b", { textContent: "한 번에 바꾸기" }), el("span", { textContent: "① 시간대" }), parts, el("span", { textContent: "② 자리 수" }), el("div", { className: "chips" }, ...[0, 1, 2, 3, 5].map((n) => chip(n ? `${n}자리` : "휴무", null, bulk(() => n))), chip("−1", null, bulk((v) => v - 1)), chip("+1", null, bulk((v) => v + 1)))),
    ...PARTS.map(([name, range, list]) => el("div", { className: "cap-part" }, el("h3", { textContent: `${name} ${range}` }), el("div", { className: "caps" }, ...list.map(cell)))), bar);
  node.addEventListener("part", paintParts); paintParts(); paint(); return node;
}
const putDay = (b, day, body, done, after) => save(b, "PUT", `overrides?${prev(`override:${day}`)}`, body, done, after);
async function closeDay(day) {
  const busy = store.data.orders.filter((o) => o.status !== "canceled" && ((o.slot_date === day && o.reserve_time >= "12:00") || (o.slot_date === slotDate(day, 0) && o.reserve_time < "06:00")));
  if (await ask({ title: `${dayName(day)} 하루를 쉴까요?`, ok: "하루 쉬기", body: [`${dayName(day)} 낮 12시부터 ${dayName(slotDate(day, 0))} 새벽 5시까지 새 예약을 받지 않습니다.`, busy.length ? note(`이미 받은 예약 ${busy.length}건은 취소되지 않습니다. 손님에게 따로 알려 주세요.`) : ""] }))
    putDay(null, day, { date: day, hour: null, capacity: 0 }, `${dayName(day)} 하루를 휴무로 바꿨습니다.`, () => { delete capDraft[day]; });
}
// 상담·작업 시간과 예약 칸이 어긋난 시간. 첫 화면과 여기서 알려 준다
export function mismatch() {
  const v = talkOf(S()), work = v.work ?? v.talk, out = store.data.slots.filter((s) => s.capacity > 0 && !inRange(work, `${String(s.hour).padStart(2, "0")}:00`)).map((s) => s.hour);
  return out.length ? `작업 시간은 ${hoursText(work)}인데 ${HOURS.filter((h) => out.includes(h)).map(hourName).join(", ")} 예약이 열려 있어요.` : "";
}
export function hoursPage() {
  const s = S(), v = talkOf(s), { data } = store, base = Object.fromEntries(data.slots.map((x) => [x.hour, x.capacity])), days = byDay(data.overrides), own = days[capDay] ?? {};
  const [ts, te, ws, we] = [v.talk.start, v.talk.end, (v.work ?? v.talk).start, (v.work ?? v.talk).end].map((x) => input(x, "time")), work = el("div", { className: "form", hidden: !v.work }, field("작업 시작", ws), field("작업 끝", we)), same = tick("작업 시간도 상담 시간과 같게", !v.work, (on) => { work.hidden = on; });
  // 입력칸의 시각이 손님 화면에 어떤 말로 보이는지 바로 보여 준다 (예: 낮 12:00 ~ 새벽 06:00)
  const say = el("p", { className: "sm", role: "status" }), valid = (x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const showSay = () => { const parts = []; if (valid(ts.value) && valid(te.value)) parts.push(`상담 ${hoursText({ start: ts.value, end: te.value })}`); if (!same.i.checked && valid(ws.value) && valid(we.value)) parts.push(`작업 ${hoursText({ start: ws.value, end: we.value })}`); say.textContent = parts.length ? `손님 화면에는 이렇게 보입니다: ${parts.join(" · ")}` : ""; };
  [ts, te, ws, we].forEach((x) => x.addEventListener("input", showSay)); same.i.addEventListener("change", showSay); showSay();
  const date = input(capDay, "date", { min: today(), required: true }); date.onchange = () => { if (date.value) { capDay = date.value; store.draw(); } }; const bad = mismatch();
  const reset = async (d) => { if (await ask({ title: `${dayName(d)}을 기본 자리 수로 되돌릴까요?`, ok: "되돌리기" })) putDay(null, d, { date: d, hour: null, capacity: null }, "기본 자리 수로 되돌렸습니다.", () => { delete capDraft[d]; }); };
  return { body: [el("div", { className: "grid two" }, talkCard(), card("상담 시간과 작업 시간", v.guessed ? note("상담 시간을 아직 저장한 적이 없습니다. 아래 시각이 맞는지 확인하고 저장해 주세요.") : "", el("div", { className: "form" }, field("상담 시작", ts), field("상담 끝", te, "끝이 시작보다 이르면 다음 날로 봅니다.")), same.node, work,
      sm("메인, 문의, QnA, 모든 화면의 맨 아래에 함께 반영됩니다. 여기를 바꿔도 예약을 받는 시간은 아래 자리 수가 정합니다."), say, bad ? note(bad) : "",
      button("시간 저장", (b) => saveSettings(b, { talk_json: JSON.stringify({ talk: { start: ts.value, end: te.value }, work: same.i.checked ? null : { start: ws.value, end: we.value }, ...switchOf(v) }) }, "상담·작업 시간을 저장했습니다. (손님 화면 반영까지 최대 1분)")))),
    card("하루 휴무와 특정 날짜", sm("고른 날만 쉬거나 자리 수를 다르게 합니다. 매일 쓰는 기본 자리 수는 그대로입니다. 새벽 0~5시는 전날 밤 영업에 들어갑니다."),
      el("div", { className: "tools" }, field("날짜", date), el("div", { className: "chips" }, ...["오늘", "내일", "모레"].map((x, i) => chip(x, today(Date.now(), i) === capDay, () => { capDay = today(Date.now(), i); store.draw(); }))), button(`${dayName(capDay)} 하루 쉬기`, () => closeDay(capDay))),
      el("details", { className: "sec", open: !!Object.keys(capDraft[capDay] ?? {}).length }, el("summary", {}, el("span", { textContent: `${dayName(capDay)} 시간마다 정하기` }), el("small", { textContent: Object.keys(own).length ? summary(own) : "기본 자리 수를 쓰는 중" })), el("div", { className: "sec-body" }, capEditor(capDay, { ...base, ...own }, own, "이 날짜에 저장", (b, changed, done) => putDay(b, capDay, dayChange(capDay, base, own, changed), `${dayName(capDay)} 자리 수를 저장했습니다.`, done)))),
      ...Object.entries(days).map(([d, caps]) => row(dayName(d), summary(caps), button("보기", () => { capDay = d; store.draw(); }, "alt"), button("기본으로", () => reset(d), "alt"))), Object.keys(days).length ? "" : el("p", { className: "empty", textContent: "따로 정한 날짜가 없습니다." })),
    card("매일 받는 자리 수", sm("한 시간에 받을 예약 수입니다. 0은 휴무입니다. 줄여도 이미 받은 예약은 취소되지 않습니다."), capEditor("base", base, {}, "기본 자리 수 저장", (b, changed, done) => save(b, "PUT", `slots?${prev("slots")}`, Object.entries(changed).map(([hour, capacity]) => ({ hour: +hour, capacity })), "기본 자리 수를 저장했습니다.", done)))] };
}

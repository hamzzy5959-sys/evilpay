// 시간·휴무 탭: 영업 시간, 오늘 하루 휴무, 특정 날짜·시간 막기 (#T-32). 상담 상태와 시간마다의 자리 수는 아래 접힌 칸에 둔다 (#T-26)
import { MAX, PARTS, HOURS, byDay, clampCap, hourName, slotDate, summary, today } from "../capacity.js";
import { OPEN_DAYS } from "../rules.js";
import { hoursText, inRange, switchOf, talkOf, talkState } from "../talk.js";
import { timeText } from "../rules.js";
import { api, ask, button, card, chip, el, field, fold, guard, input, kst, note, prev, row, S, save, saveSettings, seg, select, sm, store, when } from "./ui.js";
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
let capPart = "전체"; const capDraft = {};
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
const bookedOn = (day, hours = HOURS) => store.data.orders.filter((o) => !o.done_at && hours.some((h) => o.slot_date === slotDate(day, h) && +o.reserve_time.slice(0, 2) === h));
const stays = (n) => (n ? note(`이미 받은 예약 ${n}건은 취소되지 않습니다. 손님에게 카톡으로 따로 알려 주세요.`) : "");
async function toggleToday(on) {
  const d = today();
  const ok = on ? await ask({ title: "오늘 하루 전체를 쉴까요?", ok: "오늘 쉬기", body: [`${dayName(d)} 영업분(다음 날 새벽 5시까지)에 새 예약을 받지 않습니다.`, stays(bookedOn(d).length)] })
    : await ask({ title: "오늘 예약을 다시 열까요?", ok: "다시 열기", body: ["오늘 막아 둔 시간도 모두 풀려 평소 영업 시간대로 열립니다."] });
  if (ok) await putDay(null, d, { date: d, hour: null, capacity: on ? 0 : null }, on ? "오늘 하루를 휴무로 바꿨습니다." : "오늘 예약을 다시 열었습니다.", () => { delete capDraft[d]; }); else store.draw();
}
const clock = (h, end) => `${end && h === 6 ? "새벽 6시" : hourName(h)}`;
// 막은 시간을 고를 때와 같은 말로 적는다: 오후 7시 ~ 오후 9시. 자리 수를 따로 정한 칸은 예전처럼 요약한다
export function closedText(caps) {
  if (HOURS.every((h) => caps[h] === 0)) return "하루 전체 휴무";
  const runs = []; HOURS.forEach((h, i) => { if (caps[h] !== 0) return; if (runs.at(-1)?.[1] === i) runs.at(-1)[1] = i + 1; else runs.push([i, i + 1]); });
  const rest = Object.fromEntries(Object.entries(caps).filter(([, c]) => c));
  return [...runs.map(([a, b]) => `${clock(HOURS[a])} ~ ${clock([...HOURS, 6][b], true)} 쉬기`), ...(Object.keys(rest).length ? [summary(rest)] : [])].join(" / ");
}
// 시작·끝 시간 고르기. 영업일 순서(낮 12시 → 다음 날 새벽 6시)로 늘어놓고, 끝은 시작 뒤만 고를 수 있다
function range(from, to) {
  const a = select(HOURS.map((h) => [String(h), clock(h)]), String(from)), b = el("select"), all = [...HOURS, 6];
  const ends = (keep) => { const list = all.slice(HOURS.indexOf(+a.value) + 1); b.replaceChildren(...list.map((h) => el("option", { value: h, textContent: clock(h, true), selected: h === keep }))); };
  ends(to); a.onchange = () => ends(+b.value); return { a, b, start: () => +a.value, end: () => +b.value, hours: () => HOURS.slice(HOURS.indexOf(+a.value), all.indexOf(+b.value)) };
}
// 특정 날짜·시간 막기. 예약 탭의 '시간 막기'와 같은 칸이다
export function blockForm(shut) {
  const date = input(today(), "date", { min: today(), required: true }), r = range(19, 21), err = el("p", { className: "err", role: "alert" }), warn = el("div");
  const paint = () => warn.replaceChildren(stays(date.value ? bookedOn(date.value, r.hours()).length : 0) || ""); [date, r.a, r.b].forEach((x) => x.addEventListener("change", paint)); paint();
  return el("div", {}, el("div", { className: "form" }, field("날짜", date, "새벽 시간은 전날 밤 영업에 들어갑니다. 2일 새벽 1시를 막으려면 1일을 고르세요."), field("시작", r.a), field("끝", r.b)), warn, err,
    button("이 시간 막기", async (b) => { if (!date.value) { err.textContent = "날짜를 골라 주세요."; return; } b.disabled = true; err.textContent = "";
      try { await api("PUT", `overrides?${prev(`override:${date.value}`)}`, { date: date.value, items: r.hours().map((hour) => ({ hour, capacity: 0 })) }); } catch (e) { err.textContent = e.message; b.disabled = false; return; }
      shut(); await store.refresh(`${dayName(date.value)} ${clock(r.start())}부터 ${clock(r.end(), true)}까지 막았습니다.`); }));
}
function openBlock() { let shut; ask({ title: "날짜·시간 선택해서 막기", ok: null, body: [blockForm(() => shut(true))], onOpen: (close) => { shut = close; } }); }
function openTimes(open) {
  const r = range(open[0] ?? 12, open.length ? [...HOURS, 6][HOURS.indexOf(open.at(-1)) + 1] : 6), err = el("p", { className: "err", role: "alert" }); let shut;
  ask({ title: "영업 시간 바꾸기", ok: null, body: [el("div", { className: "form" }, field("시작", r.a), field("끝", r.b)), sm("이 시간 안에서만 손님이 예약할 수 있고, 손님 화면의 상담·작업 시간도 함께 바뀝니다. 이미 받은 예약은 그대로입니다."), err,
    button("영업 시간 저장", async (b) => { b.disabled = true; const res = await save(b, "PUT", "hours", { start: r.start(), end: r.end(), prev: store.data.versions.slots ?? 0 }, "영업 시간을 바꿨습니다.", () => { delete capDraft.base; shut(true); }); if (res?.failed) err.textContent = res.failed.message; })], onOpen: (close) => { shut = close; } });
}
export function hoursPage() {
  const { data } = store, base = Object.fromEntries(data.slots.map((x) => [x.hour, x.capacity])), days = byDay(data.overrides), d0 = today(), own = days[d0] ?? {}, open = HOURS.filter((h) => base[h] > 0);
  const off = HOURS.every((h) => (own[h] ?? base[h] ?? 0) === 0), holes = open.length && open.length !== HOURS.indexOf(open.at(-1)) - HOURS.indexOf(open[0]) + 1;
  const sw = el("button", { type: "button", className: "switch", onclick: () => toggleToday(!off) }); sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", off); sw.setAttribute("aria-label", "오늘 하루 전체 휴무");
  const reset = async (d) => { if (await ask({ title: `${dayName(d)}을 평소대로 열까요?`, ok: "막은 시간 풀기" })) putDay(null, d, { date: d, hour: null, capacity: null }, "막은 시간을 풀었습니다.", () => { delete capDraft[d]; }); };
  return { body: [
    el("button", { type: "button", className: "card time-card", onclick: () => openTimes(open) }, el("h2", { textContent: "영업 시간" }), el("p", { className: "big-time", textContent: open.length ? `매일 ${clock(open[0])} ~ ${clock([...HOURS, 6][HOURS.indexOf(open.at(-1)) + 1], true)}` : "모든 시간이 닫혀 있습니다" }), sm(holes ? `가운데 쉬는 시간이 있습니다: ${summary(base)} · 눌러서 바꾸기` : "눌러서 바꾸기")),
    el("section", { className: "card switch-card" }, el("div", {}, el("h2", { textContent: "오늘 하루 전체 휴무" }), sm("켜면 오늘 예약이 모두 닫힙니다")), sw),
    card("특정 날짜·시간만 막기", sm("예: 1월 3일 오후 7시 ~ 9시 쉬기"), button("날짜·시간 선택해서 막기", openBlock, "dark wide"), ...Object.entries(days).map(([d, caps]) => row(dayName(d), closedText(caps), button("풀기", () => reset(d), "alt")))),
    el("p", { className: "info-box", textContent: `예약 오픈 기간: 오늘 ~ ${OPEN_DAYS}일 뒤\n(고정 기본값 · 도배 방지)` }),
    el("div", { className: "card" }, fold("자세한 설정", "상담 상태 · 한 시간에 받을 예약 수", talkCard(), sm("한 시간에 받을 예약 수입니다. 0은 휴무입니다. 줄여도 이미 받은 예약은 취소되지 않습니다."), capEditor("base", base, {}, "자리 수 저장", (b, changed, done) => save(b, "PUT", `slots?${prev("slots")}`, Object.entries(changed).map(([hour, capacity]) => ({ hour: +hour, capacity })), "자리 수를 저장했습니다.", done))))] };
}

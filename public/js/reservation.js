import { $, el, get, loadSite, toast, frame, onCopy } from "./common.js";
import { t, weekday } from "./copy.js";
import { kst, isDate, isDawn, lastDate } from "./rules.js";
import { groupSlots, nextDay, notStarted, onHour, openSlots } from "./open-slots.js";

const note = $("#slotNote");
let board, date = "", month = "", request = 0, drawn = "";
// 예약현황에서 고른 시간을 신청하기(/apply)와 메인 신청서가 이어서 쓰도록 세션에 남긴다
export const PICK_KEY = "evilpayPick";

// 메인에서 시간을 누르면 /reservation?date=2026-12-27&time=18:00으로 온다. 잘못되거나 지난 날짜면 무시하고 오늘을 연다
const link = new URLSearchParams(location.search), day = link.get("date") ?? "", hour = (link.get("time") ?? "").match(/^(\d{1,2})(?::00)?$/)?.[1];
let want = isDate(day) && day >= kst().slice(0, 10) && day <= lastDate() ? { date: day, time: hour ? `${hour.padStart(2, "0")}:00` : "", scrolled: false } : null;

// 시간을 누르면 신청하기(/apply)로 이동한다. 고른 날짜·시간은 주소와 세션에 남겨 신청서에 이어 쓴다
function pick(slot) {
  if (!notStarted(slot)) { drawSlots(); return toast(t("reservation.live")); }
  const picked = { date: slot.date, time: slot.time };
  try { sessionStorage.setItem(PICK_KEY, JSON.stringify(picked)); } catch { /* 저장이 막힌 브라우저 */ }
  location.href = `/apply?${new URLSearchParams(picked)}`;
}

const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const korean = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일(${weekday(d)})`;

// 이번 달부터 예약 가능한 마지막 달까지 월 버튼으로 열어 둔다
function drawCalendar() {
  const list = [], [y, m] = board.first.split("-").map(Number);
  for (let i = 0; iso(y, m - 1 + i, 1) <= board.last; i++) list.push(iso(y, m - 1 + i, 1).slice(0, 7));
  if (!list.includes(month)) month = date.slice(0, 7);
  $("#months").replaceChildren(...list.map((v) => {
    const b = el("button", { type: "button", textContent: `${+v.slice(5)}월`, onclick: () => { month = v; drawCalendar(); $("#months [aria-pressed=true]").focus(); } });
    b.setAttribute("aria-label", `${v.slice(0, 4)}년 ${+v.slice(5)}월`);
    b.setAttribute("aria-pressed", v === month);
    return b;
  }));
  const [cy, cm] = month.split("-").map(Number), count = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  $("#days").replaceChildren(...Array.from({ length: count }, (_, i) => {
    const d = iso(cy, cm - 1, i + 1);
    const b = el("button", { type: "button", textContent: i + 1, disabled: d < board.first || d > board.last,
      onclick: () => choose(d).then(() => $("#days [aria-pressed=true]")?.focus()).catch((e) => toast(e.code === "bad_date" ? t("reservation.bad_date") : e.message)) });
    if (!i) b.style.gridColumnStart = new Date(d).getUTCDay() + 1;
    b.setAttribute("aria-label", korean(d));
    b.setAttribute("aria-pressed", d === date);
    return b;
  }));
}

// 예약 가능한 시간만 새벽·낮·저녁으로 나눠 보여 준다. 잔여 수와 예약자는 서버에서도 내보내지 않는다
function drawSlots() {
  const open = openSlots(board), picked = want?.time && want.date === date ? want : null, key = JSON.stringify([board.first, date, open, picked?.time]);
  if (key === drawn) return;   // 바뀐 것이 없으면 그대로 둬 키보드 초점을 잃지 않는다
  drawn = key;
  $("#slotTitle").textContent = t("reservation.live_2", { 날짜: korean(date) });
  const button = (s) => {
    const on = picked?.time === s.time;
    const b = el("button", { type: "button", className: `cb-slot${on ? " is-picked" : ""}`, onclick: () => pick(s) }, el("b", { textContent: s.time }), el("span", { textContent: on ? t("reservation.live_3") : isDawn(s.time) ? t("common.word.dawn") : t("reservation.live_4") }));
    if (on) b.setAttribute("aria-describedby", "slotNote");
    return b;
  };
  const next = nextDay(date), empty = () => [el("p", { className: "empty", textContent: t("reservation.live_5") }),
    date === board.first && next <= board.last ? el("button", { type: "button", className: "btn cb-empty-next", textContent: t("reservation.live_6"), onclick: () => choose(next).catch((e) => toast(e.code === "bad_date" ? t("reservation.bad_date") : e.message)) }) : null].filter(Boolean);
  $("#inv").replaceChildren(...(open.length ? groupSlots(open).map((g) => el("div", { className: "cb-group" },
    el("h3", { className: "cb-group-title" }, g.name, el("span", { textContent: g.range })), el("div", { className: "cb-inv" }, ...g.slots.map(button)))) : empty()));
  // 메인에서 고른 시간: 새로고침 뒤에도 강조를 남기고, 스크롤은 처음 한 번만 한다.
  // 안내 문구는 고른 시간이 있는 묶음 제목 바로 아래에 둬 시간과 함께 보이게 한다. 고른 시간이 없으면 목록 위로 되돌린다
  const target = $("#inv .is-picked");
  if (target) target.closest(".cb-group").querySelector(".cb-group-title").after(note); else $("#inv").before(note);
  note.hidden = !picked;
  if (!picked) return;
  note.textContent = target ? t("reservation.live_7") : t("reservation.live_8");
  if (!picked.scrolled) { picked.scrolled = true; (target ?? note).scrollIntoView({ block: "center" }); }
}

// 손님이 직접 고른 날짜. 메인에서 넘어온 강조는 지운다
function choose(d) { want = null; return loadBoard(d); }

async function loadBoard(d = "") {
  const id = ++request;
  let next = await get(`/api/status${d ? `?date=${d}` : ""}`);
  // 날짜를 고르지 않았는데 오늘 남은 시간이 없으면(밤 11시 이후, 일찍 다 찬 날) 내일을 연다. 내일을 못 부르면 오늘을 보여 준다
  if (!d && !openSlots(next).length && nextDay(next.date) <= next.last) next = await get(`/api/status?date=${nextDay(next.date)}`).catch(() => next);
  if (id !== request) return;   // 늦게 온 응답은 버린다
  const moved = next.date !== date || next.first !== board?.first || next.last !== board?.last;
  board = next;
  date = next.date;
  if (moved) drawCalendar();
  drawSlots();
}

loadSite().then((s) => frame(s.settings)).catch(() => {});
onCopy(() => { if (board) { drawn = ""; drawCalendar(); drawSlots(); } });   // 문구가 늦게 도착하면 바뀐 글로 다시 그린다

loadBoard(want?.date).catch(() => {
  $("#inv").replaceChildren(el("p", { className: "empty", textContent: t("common.error_6") }));
});

// 정각이 되면 방금 시작한 시간을 바로 뺀다
onHour(() => { if (board) drawSlots(); });
// 자정이 지나 고른 날짜가 어제가 되면 오늘로 넘어간다
setInterval(() => { if (!document.hidden) loadBoard(date < kst().slice(0, 10) ? "" : date).catch(() => {}); }, 30e3);

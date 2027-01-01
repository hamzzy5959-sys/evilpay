// 메인 첫 화면 아래: 슬림 상태 바 3칸, 가까운 예약 가능 시간, 5등급 예상 금액 (#T-24, 시안 v13)
// 예약 시간은 단가와 따로 불러온다. 실패해도 예약 창은 그대로 열린다
import { $, el, won, get, toast, loadSite, onCopy } from "./common.js";
import { t, tierName } from "./copy.js";
import { hoursText, nextChange, nextOpen, talkOf, talkState } from "./talk.js";
import { estimate } from "./quote.js";
import { isDate, kst, slotLabel, timeText } from "./rules.js";
import { nearSlots, nextDay, notStarted, onHour, openSlots } from "./open-slots.js";

const box = $("#v3Slots"), tabs = [...document.querySelectorAll("#v3Tabs button")];
const today = () => kst().slice(0, 10);
const boards = new Map();   // 날짜 → /api/status 응답
let onPick = () => {}, tab = "today", touched = false, loaded = false, drawn = "", request = 0;

function chip(s) {
  const isToday = s.date === today(), day = t(isToday ? "common.word.today" : "common.word.tomorrow"), label = slotLabel(s.date, s.time);
  const a = el("button", { type: "button", className: "slot-chip" },
    el("i", { textContent: isToday ? day : `${day} ${label.replace(` ${timeText(s.time)}`, "")}` }), el("b", { textContent: timeText(s.time) }));
  a.setAttribute("aria-label", t("home.live_20", { 일시: `${day} ${label}` }));
  a.addEventListener("click", () => { if (notStarted(s)) return onPick({ date: s.date, time: s.time }); drawSlots(); toast(t("home.live_2")); });
  return a;
}

function drawSlots() {
  const t0 = today(), t1 = nextDay(t0), open = openSlots(boards.get(t0)), next = openSlots(boards.get(t1)), near = nearSlots(open, next);
  if (!near.today.length && near.tomorrow.length) tab = "tomorrow";
  else if (!near.tomorrow.length || (!touched && near.today.length)) tab = "today";
  const list = near[tab], key = JSON.stringify([t0, tab, near]);
  if (key === drawn) return;   // 바뀐 것이 없으면 그대로 둬 키보드 초점을 잃지 않는다
  drawn = key;
  tabs.forEach((b) => {
    const d = b.dataset.day === "today" ? t0 : t1;
    b.lastElementChild.textContent = `${+d.slice(5, 7)}.${d.slice(8)}`;
    b.hidden = !near[b.dataset.day].length;
    b.setAttribute("aria-pressed", b.dataset.day === tab);
  });
  box.replaceChildren(...(list.length ? list.map(chip) : [el("p", { className: "slot-empty", textContent: t("home.live_3") })]));
  const first = open[0] ?? next[0];
  // 두 날짜를 모두 받았을 때만 마감이라고 말한다. 못 받았으면 단정하지 않는다
  const full = !first && boards.has(t0) && boards.has(t1);
  $("#openText").textContent = t(first ? "home.open" : full ? "home.open_2" : "home.live_7"); $("#openBadge").classList.toggle("is-full", !first);
  $("#w4FastLabel").textContent = first ? t("home.live_4", { "오늘·내일": t(open[0] ? "common.word.today" : "common.word.tomorrow") }) : t("home.live_5");
  $("#w4FastValue").replaceChildren(...(first ? [timeText(first.time), el("em", { textContent: t("home.live_6") })] : [t("home.live_7")]));
}

// 한쪽 날짜만 실패하면 성공한 날짜만 보여 준다
async function loadSlots() {
  const id = ++request, t0 = today(), days = [t0, nextDay(t0)];
  const got = await Promise.allSettled(days.map((d) => get(`/api/status?date=${d}`)));
  if (id !== request) return;
  got.forEach((r) => { if (r.status === "fulfilled" && isDate(r.value.date)) boards.set(r.value.date, r.value); });
  loaded = true;
  drawSlots();
}

export function mountSlots(pick) {
  onPick = pick;
  box.replaceChildren(...Array.from({ length: 6 }, () => { const n = el("span", { className: "slot-chip is-wait" }); n.setAttribute("aria-hidden", "true"); return n; }));
  tabs.forEach((b) => b.addEventListener("click", () => { touched = true; tab = b.dataset.day; drawSlots(); }));
  // 방문이 가장 많은 화면이라 30초마다 부르지 않는다. 화면에 돌아왔을 때와 날짜가 바뀌었을 때만 새로 부른다
  const back = () => { if (document.hidden) return; if (loaded) drawSlots(); loadSlots(); };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("pageshow", (e) => { if (e.persisted) back(); });
  onHour(() => { if (!loaded) return; drawSlots(); if (!document.hidden && !boards.has(nextDay(today()))) loadSlots(); });
  onCopy(() => { if (loaded) { drawn = ""; drawSlots(); } });   // 문구가 늦게 도착하면 바뀐 글로 다시 그린다
  loadSlots();
}

let talk = null, talkTimer;
function drawTalk() {
  const v = $("#w4ChatValue"), now = talk && talkState(talk);
  clearTimeout(talkTimer);
  $("#w4Hours").textContent = talk ? hoursText(talk.talk).replace(" ~ ", "~").replace(`${t("talk.next_day")} `, "") : "";
  v.classList.toggle("is-closed", now?.open === false);
  if (!talk) { v.textContent = t("talk.unknown"); return; }
  talkTimer = setTimeout(drawTalk, nextChange(talk));   // 상담 시작·끝과 직접 바꾼 상태가 끝나는 때에 맞춰 다시 그린다
  $("#w4Chat").title = now.open ? "" : now.manual ? t("talk.pause") : t("talk.off_hint", { 다음상담시작: nextOpen(talk) });
  const dot = el("i", { className: "state-dot" }); dot.setAttribute("aria-hidden", "true");
  v.replaceChildren(dot, t(now.open ? "talk.open" : "talk.closed"), el("small", { textContent: t("kakao.copy") }));
}

// 열어 둔 화면에 돌아오면 상담 상태를 다시 받는다. 사장님이 방금 바꾼 상태가 그대로 남지 않게 한다
document.addEventListener("visibilitychange", () => { if (!document.hidden && talk) loadSite().then(drawBar).catch(() => {}); });

// 상담 상태와 공지. site가 없으면(불러오기 실패) 문의·공지 화면으로 보내는 링크만 남긴다
export function drawBar(site) {
  const s = site?.settings ?? {}, n = site?.notices?.find((x) => x.pinned) ?? site?.notices?.[0];
  talk = site ? talkOf(s) : null;
  drawTalk();
  const badge = $("#w4NoticeBadge");
  badge.hidden = !n;
  badge.textContent = n?.pinned ? t("home.bar_5") : t("home.live_8");
  badge.classList.toggle("is-soft", !n?.pinned);
  $("#w4NoticeLabel").textContent = n?.pinned ? t("home.live_9") : t("home.live_10");
  $("#w4NoticeTitle").textContent = n?.title ?? (site ? t("home.live_11") : t("home.live_12"));
  $("#w4NoticeLink").href = n ? `/notice?id=${n.id}` : "/notice";
}

const TONES = { 실버: "#cbd5e1", 골드: "#fbbf24", 다이아: "#67e8f9", 레드: "#fb7185", 블랙: "#f472b6" };
export function drawPrice(pricing) {
  const list = (pricing?.tiers ?? []).filter((x) => x.active && x.target_amount > 0).sort((a, b) => a.target_amount - b.target_amount), cap = pricing?.cap ?? 0;
  if (!list.length) {
    $("#v3Tiers").hidden = true;
    $("#v3Kicker").textContent = t("common.error_5"); $("#v3Main").textContent = t("common.word.ask_price"); $("#v3Sub").textContent = t("home.live_13");
    return;
  }
  const total = (name, payType) => { const q = estimate(pricing.tiers, cap, { target: name, payType }); return q && !q.error ? q.total : null; };
  const pick = (x) => {
    $("#v3Tiers").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.name === x.name));
    const gift = cap > 0 ? total(x.name, "voucher") : null, cash = total(x.name, "normal"), main = gift ?? cash;
    $("#v3Kicker").textContent = t("home.live_14", { 등급: tierName(x.name), 필요금액: won(x.target_amount) });
    $("#v3Main").replaceChildren(...(main === null ? [t("common.word.ask_price")] : [main.toLocaleString("ko-KR"), el("em", { textContent: "원" })]));
    $("#v3Sub").replaceChildren(...(main === null ? [t("home.live_15")] : gift === null ? [t("home.live_16")] : [`${t("home.live_17")} `, el("b", { textContent: cash === null ? t("common.word.ask_price") : won(cash) })]));
  };
  $("#v3Tiers").replaceChildren(...list.map((x) => {
    const b = el("button", { type: "button", className: "tier-btn", textContent: tierName(x.name), onclick: () => pick(x) });
    b.dataset.name = x.name;
    if (TONES[x.name]) b.style.setProperty("--tone", TONES[x.name]);
    return b;
  }));
  $("#v3Fine").textContent = cap > 0 ? t("home.live_18", { 월한도: `${(cap / 1e4).toLocaleString("ko-KR")}만 원` }) : t("home.live_19");
  pick(list[0]);
}

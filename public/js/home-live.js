// 메인 히어로 아래: 슬림 상태 바 3칸, 가까운 예약 가능 시간, 5등급 예상 금액 (#T-24, 시안 v13)
// 예약 시간은 단가·설문과 따로 불러온다. 실패해도 신청하기는 그대로 열린다
import { $, el, won, get, toast, channels } from "./common.js";
import { estimate } from "./quote.js";
import { isDate, isDawn, kst, slotLabel } from "./rules.js";
import { nearSlots, nextDay, notStarted, onHour, openSlots, talkOpen } from "./open-slots.js";

const box = $("#v3Slots"), tabs = [...document.querySelectorAll("#v3Tabs button")];
const today = () => kst().slice(0, 10);
const boards = new Map();   // 날짜 → /api/status 응답
let tab = "today", touched = false, loaded = false, drawn = "", request = 0;

// 자리를 미리 잡아 불러온 뒤 아래 내용이 밀리지 않게 한다. 오늘 남은 시간이 3개보다 적으면 내일 칸이 두 줄이 된다
const reserve = (count) => box.style.setProperty("--rows", Math.max(1, Math.ceil(count / 3)));

function chip(s) {
  const day = s.date === today() ? "오늘" : "내일", label = slotLabel(s.date, s.time);
  const a = el("a", { className: "slot-chip", href: `/reservation?date=${s.date}&time=${s.time}` },
    el("i", { textContent: day === "오늘" ? day : `${day} ${label.replace(` ${s.time}`, "")}` }), el("b", { textContent: s.time }));
  a.setAttribute("aria-label", `${day} ${label} 예약현황에서 보기`);
  a.addEventListener("click", (e) => {
    if (notStarted(s)) return;
    e.preventDefault(); drawSlots(); toast("방금 시작한 시간이에요. 다른 시간을 골라 주세요.");
  });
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
  reserve(Math.max(near.today.length, near.tomorrow.length));
  box.replaceChildren(...(list.length ? list.map(chip) : [el("p", { className: "slot-empty", textContent: "예약현황에서 원하는 날짜를 골라 보세요." })]));
  const first = open[0] ?? next[0];
  $("#w4FastLabel").textContent = first ? `${open[0] ? "오늘" : "내일"} 가장 빠른 예약` : "예약 가능한 시간";
  $("#w4FastValue").replaceChildren(...(first ? [`${isDawn(first.time) ? "새벽 " : ""}${first.time}`, el("em", { textContent: "부터" })] : ["예약현황 보기"]));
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

export function mountSlots() {
  const wait = kst() >= `${today()}T21:00` ? 6 : 3;
  reserve(wait);
  box.replaceChildren(...Array.from({ length: wait }, () => { const n = el("span", { className: "slot-chip is-wait" }); n.setAttribute("aria-hidden", "true"); return n; }));
  tabs.forEach((b) => b.addEventListener("click", () => { touched = true; tab = b.dataset.day; drawSlots(); }));
  // 방문이 가장 많은 화면이라 30초마다 부르지 않는다. 화면에 돌아왔을 때와 날짜가 바뀌었을 때만 새로 부른다
  const back = () => { if (document.hidden) return; if (loaded) drawSlots(); loadSlots(); };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("pageshow", (e) => { if (e.persisted) back(); });
  onHour(() => { drawTalk(); if (!loaded) return; drawSlots(); if (!document.hidden && !boards.has(nextDay(today()))) loadSlots(); });
  loadSlots();
}

let hours = "";
function drawTalk() {
  const on = talkOpen(hours), v = $("#w4ChatValue");
  $("#w4Hours").textContent = on === null ? "" : hours.match(/\d{1,2}:\d{2}/g).join("~");
  v.classList.toggle("is-closed", on === false);
  if (on === null) { v.textContent = "상담 문의하기"; return; }
  const dot = el("i", { className: "state-dot" }); dot.setAttribute("aria-hidden", "true");
  v.replaceChildren(dot, on ? "상담 중" : "상담 준비 중");
}

// 상담 상태와 공지. site가 없으면(불러오기 실패) 문의·공지 화면으로 보내는 링크만 남긴다
export function drawBar(site) {
  const s = site?.settings ?? {}, [talk] = channels(s), n = site?.notices?.find((x) => x.pinned) ?? site?.notices?.[0];
  hours = s.hours_text ?? "";
  drawTalk();
  if (talk) Object.assign($("#w4Chat"), { href: talk.url, target: "_blank", rel: "noopener" });
  const badge = $("#w4NoticeBadge");
  badge.hidden = !n;
  badge.textContent = n?.pinned ? "중요" : "공지";
  badge.classList.toggle("is-soft", !n?.pinned);
  $("#w4NoticeLabel").textContent = n?.pinned ? "최신 중요 공지" : "최신 공지";
  $("#w4NoticeTitle").textContent = n?.title ?? (site ? "등록된 공지가 없어요" : "공지사항 보기");
  $("#w4NoticeLink").href = n ? `/notice?id=${n.id}` : "/notice";
}

const TONES = { 실버: "#cbd5e1", 골드: "#fbbf24", 다이아: "#67e8f9", 레드: "#fb7185", 블랙: "#f472b6" };
export function drawPrice(pricing) {
  const list = (pricing?.tiers ?? []).filter((t) => t.active && t.target_amount > 0).sort((a, b) => a.target_amount - b.target_amount), cap = pricing?.cap ?? 0;
  if (!list.length) {
    $("#v3Tiers").hidden = true;
    $("#v3Kicker").textContent = "금액을 불러오지 못했어요."; $("#v3Main").textContent = "문의"; $("#v3Sub").textContent = "새로고침하거나 카카오톡으로 문의해 주세요.";
    return;
  }
  const total = (name, payType) => { const q = estimate(pricing.tiers, cap, { target: name, payType }); return q && !q.error ? q.total : null; };
  const pick = (t) => {
    $("#v3Tiers").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.name === t.name));
    const gift = cap > 0 ? total(t.name, "voucher") : null, cash = total(t.name, "normal"), main = gift ?? cash;
    $("#v3Kicker").textContent = `${t.name} · 필요 충전 ${won(t.target_amount)}`;
    $("#v3Main").replaceChildren(...(main === null ? ["문의"] : [main.toLocaleString("ko-KR"), el("em", { textContent: "원" })]));
    $("#v3Sub").replaceChildren(...(main === null ? ["카카오톡으로 문의해 주세요."] : gift === null ? ["현금만 사용할 때"] : ["상품권 사용 시 · 현금만 ", el("b", { textContent: cash === null ? "문의" : won(cash) })]));
  };
  $("#v3Tiers").replaceChildren(...list.map((t) => {
    const b = el("button", { type: "button", className: "tier-btn", textContent: t.name, onclick: () => pick(t) });
    b.dataset.name = t.name;
    if (TONES[t.name]) b.style.setProperty("--tone", TONES[t.name]);
    return b;
  }));
  $("#v3Fine").textContent = cap > 0 ? `상품권 월 한도 ${(cap / 1e4).toLocaleString("ko-KR")}만 원까지 적용 · 이번 달 사용액에 따라 달라질 수 있어요.` : "지금은 상품권을 사용할 수 없어요.";
  pick(list[0]);
}

// 메인: 예약 창(등급·금액 → 날짜·시간 → 예약하기)과 예약 완료 화면 (#T-32)
// 이름·연락처·계좌는 묻지 않는다. 금액은 서버가 다시 계산하고, 자리와 횟수 제한도 서버가 최종으로 본다(functions/_lib/book.js)
import { $, el, won, get, loadSite as fetchSite, toast, frame, popups, onCopy } from "./common.js";
import { splitForm } from "./quote.js";
import { t, tierName, weekday } from "./copy.js";
import { isDate, kst, lastDate, slotLabel, timeText } from "./rules.js";
import { groupSlots, nextDay, notStarted, openSlots } from "./open-slots.js";
import { mountSlots, drawBar, drawPrice } from "./home-live.js";

let site, pricing, step = 1, date = "", time = "", board = null, request = 0, sending = false, key = "";
const gone = new Set();   // 누르는 사이 마감된 시간. 예약현황이 30초 늦게 바뀌므로 화면에서 먼저 뺀다
const today = () => kst().slice(0, 10), man = (n) => `${(n / 1e4).toLocaleString("ko-KR")}만 원`, FIELDS = ["total", "voucher"];
const store = (name, value) => { try { value ? sessionStorage.setItem(name, JSON.stringify(value)) : sessionStorage.removeItem(name); } catch { /* 저장이 막힌 브라우저 */ } };
const load = (name) => { try { return JSON.parse(sessionStorage.getItem(name) ?? "null"); } catch { return null; } };
const newKey = () => { key = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join(""); };

/* ---------- 1단계: 등급·금액 ---------- */
const picked = () => $("input[name=tier]:checked")?.value;
const num = (id) => { const s = $(`#${id}`).value.replace(/[,\s]/g, ""); return /^\d+$/.test(s) ? +s : NaN; };
// 상품권을 뺀 나머지는 현금이다
const form = () => ({ tier: picked(), total: $("#total").value, voucher: $("#voucher").value });
const calc = () => { const f = form(); return splitForm(pricing.tiers, pricing.cap, { ...f, cash: Number.isNaN(num("total")) ? "0" : String(Math.max(0, num("total") - (num("voucher") || 0))) }); };
function drawQuote() {
  const blank = !$("#total").value.trim(), q = calc(), note = $("#splitNote");
  $("#price").textContent = q.error ? (q.code === "no_price" ? t("common.word.ask_price") : "-") : won(q.total);
  note.classList.toggle("bad", !!q.error && !blank);
  note.textContent = blank ? "" : q.code === "no_price" ? t("home.survey_js") : q.error ?? t("home.survey_js_2", { 상품권금액: man(q.voucher), 현금금액: man(q.cash), 총금액: man(q.amount) });
  FIELDS.forEach((id) => $(`#${id}`).setAttribute("aria-invalid", !blank && q.field === id));
}
// 등급을 누르면 그 등급의 필요 충전 금액을 채운다. 직접 적은 금액은 지우지 않는다
function fillTotal() {
  const now = num("total"), row = pricing.tiers.find((x) => x.name === picked());
  if (row && (Number.isNaN(now) || pricing.tiers.some((x) => x.target_amount === now * 1e4))) $("#total").value = row.target_amount / 1e4;
}
function changed() { newKey(); drawQuote(); store("quote", form()); }

/* ---------- 2단계: 날짜·시간 ---------- */
function drawDays() {
  const list = [today()]; while (list.at(-1) < lastDate()) list.push(nextDay(list.at(-1)));
  $("#bookDays").replaceChildren(...list.map((d, i) => {
    const b = el("button", { type: "button", onclick: () => { time = ""; openDay(d); } }, el("small", { textContent: i < 2 ? t(i ? "common.word.tomorrow" : "common.word.today") : weekday(d) }), el("b", { textContent: `${+d.slice(5, 7)}.${+d.slice(8)}` }));
    b.setAttribute("aria-pressed", d === date); b.setAttribute("aria-label", `${+d.slice(5, 7)}월 ${+d.slice(8)}일(${weekday(d)})`); return b;
  }));
  const on = $("#bookDays [aria-pressed=true]"); if (on) $("#bookDays").scrollLeft = on.offsetLeft - 60;
}
function drawSlots() {
  const open = openSlots(board).filter((s) => !gone.has(`${s.date}T${s.time}`));
  if (time && !open.some((s) => s.time === time)) time = "";
  $("#bookSlots").replaceChildren(...(open.length ? groupSlots(open).map((g) => el("div", { className: "b-group" }, el("h3", {}, g.name, el("span", { textContent: g.range })),
    el("div", { className: "b-slots" }, ...g.slots.map((s) => { const b = el("button", { type: "button", textContent: timeText(s.time), onclick: () => { time = s.time; newKey(); showError(); drawSlots(); $("#bookSlots [aria-pressed=true]")?.focus(); } }); b.setAttribute("aria-pressed", s.time === time); return b; }))))
    : [el("p", { className: "empty", textContent: t("reservation.live_5") })]));
  drawSum();
}
function drawSum() {
  const q = calc();
  $("#bookSum").textContent = time && !q.error ? `${tierName(q.tier)} · ${man(q.amount)} · ${won(q.total)} · ${slotLabel(date, time)}` : t("book.pick");
  $("#submitBook").disabled = !time || !!q.error || sending;
}
async function openDay(d) {
  const id = ++request; date = d; board = null; newKey(); showError(); drawDays();
  $("#bookSlots").replaceChildren(el("p", { className: "empty", textContent: t("common.loading") })); drawSum();
  try { const next = await get(`/api/status?date=${d}`); if (id === request) { board = next; drawSlots(); } }
  catch { if (id === request) $("#bookSlots").replaceChildren(el("p", { className: "empty", textContent: t("common.error_6") })); }
}
// 더 예약할 수 없는 오류에는 카톡 ID 복사 버튼을 함께 보여 준다
function showError(text = "", talk = false) {
  const box = $("#bookError"); box.hidden = !text;
  const copy = talk ? el("button", { type: "button", className: "kakao-btn", textContent: t("kakao.copy") }) : null; if (copy) copy.dataset.kakaoCopy = "";
  box.replaceChildren(el("p", { textContent: text }), ...(copy ? [copy] : []));
  if (text) box.scrollIntoView({ block: "nearest" });
}

/* ---------- 예약하기 ---------- */
const FAIL = { full: "book.full", past: "reservation.live", too_far: "reservation.bad_date", bad_time: "reservation.bad_date", limit_browser: "book.limit", limit_ip: "book.limit_2", limit_all: "book.limit_3", price_changed: "book.price", no_price: "home.survey_js", used: "book.fail", retry: "book.fail" };
async function submit() {
  const q = calc(); if (sending || !time || q.error) return;
  if (!notStarted({ date, time })) { drawSlots(); return showError(t("reservation.live")); }
  sending = true; const go = $("#submitBook"); go.textContent = t("book.sending"); drawSum(); showError();
  let r, d; try { r = await fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, tier: q.tier, total: q.amount, voucher: q.voucher, price: q.total, date, time }) }); d = await r.json(); } catch { d = null; }
  sending = false; go.textContent = t("book.submit");
  if (r?.ok && d?.ok) { newKey(); store("evilpayPick"); store("quote"); FIELDS.forEach((id) => { $(`#${id}`).value = ""; }); gone.add(`${date}T${time}`); time = ""; modal.close(); drawQuote(); return showDone(d.booking, true); }
  // 답을 받지 못했으면 저장됐을 수도 있다. 같은 번호(key)로 다시 보내면 서버가 처음 결과를 돌려준다
  if (!d || r.status >= 500) { drawSum(); return showError(t("book.net")); }
  newKey();
  if (["full", "past"].includes(d.code)) { gone.add(`${date}T${time}`); time = ""; drawSlots(); }
  if (d.code === "price_changed") { try { pricing = await get("/api/pricing"); drawQuote(); } catch { /* 다음에 누를 때 다시 비교한다 */ } }
  drawSum(); showError(FAIL[d.code] ? t(FAIL[d.code]) : t("book.fail"), String(d.code).startsWith("limit"));
}

/* ---------- 예약 완료 화면 ---------- */
function showDone(b, fresh) {
  $("#doneTier").textContent = t("done.tier_2", { 등급: tierName(b.tier), 금액: `${(b.amount / 1e4).toLocaleString("ko-KR")}만` });
  $("#donePrice").textContent = won(b.price);
  $("#doneWhen").textContent = `${+b.date.slice(0, 4)}년 ${+b.date.slice(5, 7)}월 ${+b.date.slice(8)}일 (${weekday(b.date)}) ${timeText(b.time)}`;
  $("#homeMain").hidden = true; $("#bookDone").hidden = false;
  if (fresh) { store("evilpayDone", b); history.pushState(null, "", "/#done"); }
  window.scrollTo(0, 0); if (fresh) $("#doneTitle").focus({ preventScroll: true });
}
function route() {
  const b = location.hash === "#done" ? load("evilpayDone") : null;
  if (b && isDate(b.date)) return showDone(b);
  $("#homeMain").hidden = false; $("#bookDone").hidden = true;
  if (location.hash === "#quote") openModal();   // 다른 화면의 '예약하기'로 온 경우
}
addEventListener("popstate", route);
$("#doneHome").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", "/"); route(); window.scrollTo(0, 0); });

/* ---------- 창 ---------- */
const modal = $("#bookModal");
function renderStep(next) {
  step = next;
  document.querySelectorAll(".survey-pane").forEach((p) => { p.hidden = +p.dataset.step !== step; });
  $("#stepBadge").textContent = t("home.survey", { 현재: step, 전체: 2 }); $("#bookBar").style.width = `${step * 50}%`;
  $("#prevStep").hidden = step === 1; $("#nextStep").hidden = step !== 1; $("#submitBook").hidden = step !== 2;
  if (!pricing) return;
  if (step === 1) drawQuote(); else if (date < today()) openDay(today()); else if (!board) openDay(date); else { drawDays(); drawSlots(); }
  modal.scrollTop = 0;
}
// pick: 메인이나 예약현황에서 고른 시간
function openModal(pick = load("evilpayPick")) {
  if (!pricing) return toast(t("common.error_4"));
  if (pick && isDate(pick.date) && /^\d{2}:00$/.test(pick.time) && notStarted(pick) && pick.date <= lastDate()) { date = pick.date; time = pick.time; board = null; store("evilpayPick"); }
  fillTotal(); newKey(); showError(); renderStep(1); if (!modal.open) modal.showModal();
}
function goNext() {
  const q = calc(); if (q.error) { drawQuote(); toast(q.code === "no_price" ? t("home.survey_js") : q.error); return $(`#${q.field ?? "total"}`)?.focus(); }
  const keep = time; board = null; renderStep(2); time = keep;
}
$("#openBook").addEventListener("click", () => openModal());
$("#closeBook").addEventListener("click", () => modal.close());
modal.addEventListener("close", () => { if (location.hash === "#quote") history.replaceState(null, "", "/"); });
modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });
document.addEventListener("click", (e) => { if (e.target.closest('a[href="/#quote"]')) { e.preventDefault(); openModal(); } });
$("#prevStep").addEventListener("click", () => renderStep(1));
$("#nextStep").addEventListener("click", goNext);
$("#book").addEventListener("submit", (e) => { e.preventDefault(); if (step === 1) goNext(); else submit(); });
$("#book").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); if (step === 1) goNext(); } });
$("#book").addEventListener("input", (e) => { if (!pricing) return; if (e.target.name === "tier") fillTotal(); changed(); });
document.querySelectorAll("[data-add]").forEach((b) => { b.onclick = () => { const n = +b.dataset.add; $("#total").value = n ? Math.min(99999, (num("total") || 0) + n) : ""; if (pricing) changed(); }; });
onCopy(() => { if (site) { drawTiers(); notice(); } renderStep(step); });   // 미리보기에서 문구를 고치면 창 안의 글도 다시 칠한다

function drawTiers() {
  const list = [...pricing.tiers].sort((a, b) => a.target_amount - b.target_amount), keep = picked() ?? load("quote")?.tier, on = list.some((x) => x.name === keep) ? keep : list[0]?.name, cap = pricing.cap ?? 0;
  $("#tiers").replaceChildren(...list.map((x) => el("label", {}, el("input", { type: "radio", name: "tier", value: x.name, checked: x.name === on }), el("span", { textContent: tierName(x.name) }))));
  $("#capText").textContent = cap ? t("home.survey_js_10", { 월한도: man(cap) }) : t("home.survey_js_11");
  $("#voucher").disabled = !cap; if (!cap) $("#voucher").value = "";
}
function notice() { const n = $("#homeNotice"), text = site.settings.home_notice?.trim(); n.textContent = text ?? ""; n.hidden = !text; }

mountSlots((slot) => openModal(slot));
if (location.hash === "#done") route();   // 새로고침해도 완료 화면이 먼저 보인다
try {
  const siteLoad = fetchSite(), priceLoad = get("/api/pricing");
  siteLoad.then(drawBar, () => drawBar());        // 하나가 실패해도 나머지 칸은 채운다
  Promise.allSettled([priceLoad, siteLoad]).then(([p]) => drawPrice(p.value));   // 바꾼 문구가 온 뒤에 그린다
  [site, pricing] = await Promise.all([siteLoad, priceLoad]);
  const saved = load("quote"); if (saved) FIELDS.forEach((id) => { $(`#${id}`).value = saved[id] ?? ""; });
  drawTiers(); notice(); frame(site.settings); drawQuote(); route();
  if (!["#quote", "#done"].includes(location.hash)) popups(site.popups);
} catch { toast(t("common.error_4")); }

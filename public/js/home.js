import { $, el, won, get, loadSite as fetchSite, toast, ask, channels, frame, popups, onCopy } from "./common.js";
import { splitForm, quoteLines } from "./quote.js";
import { t, tierName } from "./copy.js";
import { servers, logins, routes, gifts, months, agreeItems, checkApply, applyText } from "./apply-form.js";
import { slotLabel, isDate } from "./rules.js";
import { mountSlots, drawBar, drawPrice } from "./home-live.js";

let site, pricing, step = 1;
// 예약현황에서 고른 시간(sessionStorage.evilpayPick). 신청서에 희망 일시로 넣고 신청 월을 그 달로 맞춘다
const readPick = () => {
  try { const p = JSON.parse(sessionStorage.evilpayPick ?? "null"); return p && isDate(p.date) && /^\d{2}:00$/.test(p.time) ? p : null; } catch { return null; }
};
let pick = readPick();
const STEPS = 5, RESULT = 3, FORM = 4, PICKS = ["month", "server", "login", "route"], FIELDS = ["total", "voucher", "cash"];
const picked = (n) => $(`input[name=${n}]:checked`)?.value;
const tiers = () => [...pricing.tiers].sort((a, b) => a.target_amount - b.target_amount);
const man = (n) => `${(n / 1e4).toLocaleString("ko-KR")}만 원`;
// 만 원 단위 입력값 → 원. 숫자가 아니면 NaN("1.5"를 15로 읽지 않는다)
const read = (id, blank = NaN) => {
  const s = $(`#${id}`).value.replace(/[,\s]/g, "");
  return s === "" ? blank : /^\d+$/.test(s) ? +s * 1e4 : NaN;
};
const form = () => ({ tier: picked("tier"), ...Object.fromEntries(FIELDS.map((id) => [id, $(`#${id}`).value])) });
const calc = () => splitForm(pricing.tiers, pricing.cap, form());

// 총 금액이나 상품권을 바꾸면 나머지를 현금 칸에 채운다. 현금은 그 뒤에 직접 고칠 수 있다
function fillCash() {
  const rest = read("total") - read("voucher", 0);
  $("#cash").value = rest >= 0 ? rest / 1e4 : "";
}

// 1단계: 총 금액만 검사한다(상품권·현금은 2단계에서)
const totalError = () => {
  const q = calc();
  return q.field === "total" ? q.error : "";
};
function drawTotal() {
  const err = $("#total").value.trim() === "" ? "" : totalError();
  $("#totalNote").textContent = err;
  $("#totalNote").classList.toggle("bad", !!err);
  $("#total").setAttribute("aria-invalid", !!err);
}

function drawSplit() {
  const q = calc(), note = $("#splitNote");
  note.classList.toggle("bad", !!q.error);
  note.textContent = q.code === "no_price" ? t("home.survey_js") : q.error
    ?? t("home.survey_js_2", { 상품권금액: man(q.voucher), 현금금액: man(q.cash), 총금액: man(q.amount) });
  ["voucher", "cash"].forEach((id) => $(`#${id}`).setAttribute("aria-invalid", q.field === id));
}

function message() {
  const q = pricing && calc();
  if (!q || q.error) return t("home.survey_js_3");
  return [t("home.survey_js_3"), ...quoteLines(q)].join("\n");
}

function drawResult() {
  const q = calc(), line = $("#line"), price = $("#price"), detail = $("#detail");
  detail.replaceChildren();
  if (q.error) {
    line.textContent = q.code === "no_price" ? t("home.survey_js") : q.error;
    price.textContent = q.code === "no_price" ? t("common.word.ask_price") : "-";
    return;
  }
  line.textContent = t("home.survey_js_4", { 등급: tierName(q.tier), 총금액: man(q.amount) });
  price.textContent = won(q.total);
  // 만 원당 단가는 설문에 표시하지 않는다
  const row = (name, amount, sum) => amount ? el("p", { textContent: `${name} ${man(amount)} → ${won(sum)}` }) : null;
  detail.append(...[row(t("common.word.voucher"), q.voucher, q.voucherPrice), row(t("common.word.cash"), q.cash, q.cashPrice)].filter(Boolean));
}

// 신청서(4단계): 개인정보가 아닌 항목만 읽는다
const applyForm = () => ({ ...Object.fromEntries(PICKS.map((id) => [id, $(`#${id}`).value])),
  used: Object.fromEntries(gifts().map(([id]) => [id, $(`#${id}`).value])),
  agreed: [...document.querySelectorAll("#agree input:checked")].map((x) => x.value) });
const applied = () => checkApply(applyForm(), calc(), pricing.cap, agreeItems(site.settings.agree_text));

function drawApply(saved) {
  const fill = (id, list) => $(`#${id}`).replaceChildren(el("option", { value: "", textContent: t("home.survey_js_5") }),
    ...list.map((x) => { const [value, textContent] = [].concat(x, x); return el("option", { value, textContent }); }));
  fill("month", months()); fill("server", servers()); fill("login", logins()); fill("route", routes());
  $("#gifts").replaceChildren(...gifts().map(([id, name]) => el("label", {}, el("span", { textContent: name }),
    el("input", { id, inputMode: "numeric", autocomplete: "off", maxLength: 5, placeholder: "0" }))));
  $("#agree").replaceChildren(...agreeItems(site.settings.agree_text).map((text, i) => el("label", {},
    el("input", { type: "checkbox", id: `agree${i}`, value: text, checked: !!saved?.agreed?.includes(text) }), el("span", { textContent: text }))));
  PICKS.forEach((id) => { $(`#${id}`).value = saved?.[id] ?? ""; if ($(`#${id}`).selectedIndex < 0) $(`#${id}`).value = ""; });
  if (pick && [...$("#month").options].some((o) => o.value === pick.date.slice(0, 7))) $("#month").value = pick.date.slice(0, 7);
  gifts().forEach(([id]) => { $(`#${id}`).value = saved?.used?.[id] ?? ""; });
}

function applyError(a) {
  $("#applyNote").textContent = a?.error ?? "";
  [...PICKS, ...gifts().map(([id]) => id)].forEach((id) => $(`#${id}`).setAttribute("aria-invalid", a?.field === id));
}

function remember() {
  try { sessionStorage.quote = JSON.stringify(form()); if (site) sessionStorage.apply = JSON.stringify(applyForm()); }
  catch { /* 저장이 막힌 브라우저 */ }
}

function renderStep(next) {
  step = Math.max(1, Math.min(STEPS, next));
  document.querySelectorAll(".survey-pane").forEach((p) => { p.hidden = +p.dataset.step !== step; });
  $("#stepBadge").textContent = t("home.survey", { 현재: step, 전체: STEPS });  $("#surveyBar").style.width = `${step / STEPS * 100}%`;
  $("#prevStep").hidden = step === 1;
  $("#nextStep").hidden = step === STEPS;
  $("#nextStep").textContent = t({ 2: "home.survey_js_6", 3: "home.survey_js_7", 4: "home.survey_js_8" }[step] ?? "home.survey_js_9");
  $("#resetStep").hidden = step !== STEPS;
  if (!pricing) return;
  if (step === 1) drawTotal();
  if (step === 2) drawSplit();
  if (step === RESULT) drawResult();
  if (step === FORM) applyError();
  if (step === STEPS) { $("#applyText").value = applyText(calc(), applied(), pick ? slotLabel(pick.date, pick.time) : ""); $("#sendNote").textContent = ""; }
}
// 미리보기에서 문구를 고치면 설문 단계 표시(1 / 5)도 바로 다시 칠한다
onCopy(() => renderStep(step));

function drawSite() {
  const s = site.settings, list = tiers(), keep = picked("tier") ?? list[0]?.name;
  $("#tiers").replaceChildren(...list.map((x) => el("label", {},
    el("input", { type: "radio", name: "tier", value: x.name, checked: x.name === keep }),
    el("span", { textContent: tierName(x.name) })
  )));
  const cap = pricing.cap ?? 0;
  $("#capText").textContent = cap ? t("home.survey_js_10", { 월한도: man(cap) }) : t("home.survey_js_11");
  $("#voucher").disabled = !cap;
  if (!cap) $("#voucher").value = "";
  const ch = channels(s);
  $("#ask").replaceChildren(...(ch.length ? ch : [{ name: "", url: "" }]).map((c) => el("button", {
    type: "button",
    className: "btn alt",
    style: "flex:1",
    textContent: c.name ? t("home.survey_js_12", { 이름: c.name }) : t("home.survey_js_13"),
    onclick: () => ask(message(), c.url, c.name)
  })));
  const [talk] = ch;
  $("#send").replaceChildren(el("button", { type: "button", className: "btn", style: "flex:1", textContent: talk ? t("home.survey_js_14", { 이름: talk.name }) : t("home.survey_js_15"),
    onclick: async () => {
      const copied = await ask($("#applyText").value, talk?.url, talk?.name);
      $("#sendNote").classList.toggle("bad", !copied);
      $("#sendNote").textContent = copied ? t("home.survey_js_16") : t("common.error_3");
      if (!copied) $("#applyText").select();
    } }));
  drawApply();
  frame(s);
  renderStep(step);
}

const modal = $("#surveyModal");
$("#openSurvey").addEventListener("click", () => {
  renderStep(1);
  modal.showModal();
});
$("#closeSurvey").addEventListener("click", () => modal.close());
// 메인에서는 푸터·상담 카드의 '빠른 견적 받기'가 화면 이동 없이 설문을 바로 연다
document.addEventListener("click", (e) => { if (e.target.closest('a[href="/#quote"]')) { e.preventDefault(); $("#openSurvey").click(); } });
modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });

$("#prevStep").addEventListener("click", () => renderStep(step - 1));
function goNext() {
  if (!pricing) return toast(t("common.error_4"));
  if (step === 1 && totalError()) {   // 총 금액이 있어야 2단계로 넘어간다
    toast(totalError());
    $("#total").focus();
    return;
  }
  const q = calc();
  if (step === 2 && q.error && q.code !== "no_price") {   // 합계가 맞아야 결과로 넘어간다
    drawSplit();
    toast(q.error);
    $(`#${q.field}`)?.focus();
    return;
  }
  if (step === RESULT && q.error) return;   // 단가가 준비되지 않으면 신청서를 만들지 않는다
  if (step === FORM) {
    const a = applied();
    applyError(a);
    if (a.error) return $(`#${a.field}`)?.focus();
  }
  renderStep(step + 1);
  modal.scrollTop = 0;
}
$("#nextStep").addEventListener("click", goNext);
$("#resetStep").addEventListener("click", () => {
  FIELDS.forEach((id) => { $(`#${id}`).value = ""; });
  pick = null;
  try { sessionStorage.removeItem("evilpayPick"); } catch { /* 저장이 막힌 브라우저 */ }
  drawApply();
  remember();
  renderStep(1);
});

function changed(id) {
  if (!pricing) return;
  if (id === "total" || id === "voucher") fillCash();
  if (step === 1) drawTotal();
  if (step === 2) drawSplit();
  if (step === FORM) applyError();
  remember();
}
$("#calc").addEventListener("input", (e) => changed(e.target.id));
$("#calc").addEventListener("submit", (e) => e.preventDefault());
$("#calc").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); if (step < STEPS) goNext(); } });
document.querySelectorAll("[data-add]").forEach((b) => {
  b.onclick = () => {
    const n = +b.dataset.add;
    $("#total").value = n ? Math.min(99999, (read("total", 0) || 0) / 1e4 + n) : "";
    changed("total");
  };
});

async function loadSite() {
  const siteLoad = fetchSite(), priceLoad = get("/api/pricing");
  siteLoad.then(drawBar, () => drawBar());        // 하나가 실패해도 나머지 칸은 채운다
  Promise.allSettled([priceLoad, siteLoad]).then(([p]) => drawPrice(p.value));   // 바꾼 문구가 온 뒤에 그린다
  const [s, p] = await Promise.all([siteLoad, priceLoad]);
  site = s;
  pricing = p;
  drawSite();
}

// 메인 히어로: 스크롤 진행도(--sp 0~1)를 패럴랙스·오로라·헤더 상태에 연동 (스크롤 반응형)
function initHeroScroll() {
  const hero = $(".hero");
  if (!hero) return;
  let raf = 0;
  const update = () => {
    raf = 0;
    const h = hero.offsetHeight || window.innerHeight;
    const p = Math.min(1, Math.max(0, window.scrollY / h));
    hero.style.setProperty("--sp", p.toFixed(4));
    hero.dataset.scrollState = p > 0.6 ? "out" : p > 0.08 ? "moving" : "top";
    document.documentElement.classList.toggle("is-scrolled", window.scrollY > 8);
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();
}
initHeroScroll();

mountSlots();
try {
  await loadSite();
  if (location.hash === "#quote") $("#openSurvey").click(); // 다른 화면의 '견적받기'로 온 경우
  popups(site.popups);
  try {
    drawApply(JSON.parse(sessionStorage.apply ?? "null"));
    const q = JSON.parse(sessionStorage.quote ?? "null");
    if (q) {
      const saved = [...document.querySelectorAll("input[name=tier]")].find((x) => x.value === q.tier);
      if (saved) saved.checked = true;
      FIELDS.forEach((id) => { if (!$(`#${id}`).disabled) $(`#${id}`).value = q[id] ?? ""; });
    }
  } catch { /* 무시 */ }
} catch {
  toast(t("common.error_4"));
}

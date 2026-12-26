import { $, el, won, get, toast, ask, channels, frame, popups } from "./common.js";
import { splitForm, quoteLines } from "./quote.js";
import { SERVERS, LOGINS, ROUTES, GIFTS, months, agreeItems, checkApply, applyText } from "./apply-form.js";
import { statsOf } from "./content.js";

let site, pricing, step = 1;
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
  note.textContent = q.error === "문의" ? "단가·한도 정보가 아직 준비되지 않았습니다." : q.error
    ?? `상품권 ${man(q.voucher)} + 현금 ${man(q.cash)} = 총 ${man(q.amount)}`;
  ["voucher", "cash"].forEach((id) => $(`#${id}`).setAttribute("aria-invalid", q.field === id));
}

function message() {
  const q = pricing && calc();
  if (!q || q.error) return "MVP작 문의드립니다.";
  return ["MVP작 문의드립니다.", ...quoteLines(q)].join("\n");
}

function drawResult() {
  const q = calc(), line = $("#line"), price = $("#price"), detail = $("#detail");
  detail.replaceChildren();
  if (q.error) {
    line.textContent = q.error === "문의" ? "단가·한도 정보가 아직 준비되지 않았습니다." : q.error;
    price.textContent = q.error === "문의" ? "문의" : "-";
    return;
  }
  line.textContent = `${q.tier} · 총 ${man(q.amount)} 충전`;
  price.textContent = won(q.total);
  // 만 원당 단가는 설문에 표시하지 않는다
  const row = (name, amount, sum) => amount ? el("p", { textContent: `${name} ${man(amount)} → ${won(sum)}` }) : null;
  detail.append(...[row("상품권", q.voucher, q.voucherPrice), row("현금", q.cash, q.cashPrice)].filter(Boolean));
}

// 신청서(4단계): 개인정보가 아닌 항목만 읽는다
const applyForm = () => ({ ...Object.fromEntries(PICKS.map((id) => [id, $(`#${id}`).value])),
  used: Object.fromEntries(GIFTS.map(([id]) => [id, $(`#${id}`).value])),
  agreed: [...document.querySelectorAll("#agree input:checked")].map((x) => x.value) });
const applied = () => checkApply(applyForm(), calc(), pricing.cap, agreeItems(site.settings.agree_text));

function drawApply(saved) {
  const fill = (id, list) => $(`#${id}`).replaceChildren(el("option", { value: "", textContent: "선택" }),
    ...list.map((x) => { const [value, textContent] = [].concat(x, x); return el("option", { value, textContent }); }));
  fill("month", months()); fill("server", SERVERS); fill("login", LOGINS); fill("route", ROUTES);
  $("#gifts").replaceChildren(...GIFTS.map(([id, name]) => el("label", {}, el("span", { textContent: name }),
    el("input", { id, inputMode: "numeric", autocomplete: "off", maxLength: 5, placeholder: "0" }))));
  $("#agree").replaceChildren(...agreeItems(site.settings.agree_text).map((text, i) => el("label", {},
    el("input", { type: "checkbox", id: `agree${i}`, value: text, checked: !!saved?.agreed?.includes(text) }), el("span", { textContent: text }))));
  PICKS.forEach((id) => { $(`#${id}`).value = saved?.[id] ?? ""; if ($(`#${id}`).selectedIndex < 0) $(`#${id}`).value = ""; });
  GIFTS.forEach(([id]) => { $(`#${id}`).value = saved?.used?.[id] ?? ""; });
}

function applyError(a) {
  $("#applyNote").textContent = a?.error ?? "";
  [...PICKS, ...GIFTS.map(([id]) => id)].forEach((id) => $(`#${id}`).setAttribute("aria-invalid", a?.field === id));
}

function remember() {
  try { sessionStorage.quote = JSON.stringify(form()); if (site) sessionStorage.apply = JSON.stringify(applyForm()); }
  catch { /* 저장이 막힌 브라우저 */ }
}

function renderStep(next) {
  step = Math.max(1, Math.min(STEPS, next));
  document.querySelectorAll(".survey-pane").forEach((p) => { p.hidden = +p.dataset.step !== step; });
  $("#stepBadge").textContent = `${step} / ${STEPS}`;
  $("#surveyBar").style.width = `${step / STEPS * 100}%`;
  $("#prevStep").hidden = step === 1;
  $("#nextStep").hidden = step === STEPS;
  $("#nextStep").textContent = { 2: "예상 금액 보기 →", 3: "신청서 작성 →", 4: "신청서 만들기 →" }[step] ?? "다음 →";
  $("#resetStep").hidden = step !== STEPS;
  if (!pricing) return;
  if (step === 1) drawTotal();
  if (step === 2) drawSplit();
  if (step === RESULT) drawResult();
  if (step === FORM) applyError();
  if (step === STEPS) { $("#applyText").value = applyText(calc(), applied()); $("#sendNote").textContent = ""; }
}

function drawSite() {
  const s = site.settings, list = tiers(), keep = picked("tier") ?? list[0]?.name;
  $("#tiers").replaceChildren(...list.map((t) => el("label", {},
    el("input", { type: "radio", name: "tier", value: t.name, checked: t.name === keep }),
    el("span", { textContent: t.name })
  )));
  const cap = pricing.cap ?? 0;
  $("#capText").textContent = cap ? `(최대 ${man(cap)})` : "(지금은 사용할 수 없습니다)";
  $("#voucher").disabled = !cap;
  if (!cap) $("#voucher").value = "";
  const ch = channels(s);
  $("#ask").replaceChildren(...(ch.length ? ch : [{ name: "", url: "" }]).map((c) => el("button", {
    type: "button",
    className: "btn alt",
    style: "flex:1",
    textContent: c.name ? `이 견적으로 ${c.name} 문의` : "견적 문구 복사",
    onclick: () => ask(message(), c.url, c.name)
  })));
  const [talk] = ch;
  $("#send").replaceChildren(el("button", { type: "button", className: "btn", style: "flex:1", textContent: talk ? `복사하고 ${talk.name} 열기` : "신청서 복사",
    onclick: async () => {
      const copied = await ask($("#applyText").value, talk?.url, talk?.name);
      $("#sendNote").classList.toggle("bad", !copied);
      $("#sendNote").textContent = copied ? "신청서를 복사했습니다. 카카오톡에 붙여 넣고 빈칸을 채워 주세요." : "자동으로 복사하지 못했습니다. 위 신청서를 길게 눌러 직접 복사해 주세요.";
      if (!copied) $("#applyText").select();
    } }));
  drawApply();
  frame(s);
  renderStep(step);
}

const modal = $("#surveyModal");
function openSurvey() {
  if (modal.open) return;
  renderStep(1);
  modal.showModal();
}
$("#openSurvey").addEventListener("click", openSurvey);
// 다른 화면의 '빠른 견적 받기'(/#openSurvey)로 들어오면 설문을 바로 연다. 다시 눌러도 열리도록 주소에서 지운다
function surveyFromHash() {
  if (location.hash !== "#openSurvey") return;
  history.replaceState(null, "", location.pathname + location.search);
  openSurvey();
}
window.addEventListener("hashchange", surveyFromHash);
surveyFromHash();
$("#closeSurvey").addEventListener("click", () => modal.close());
modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });

$("#prevStep").addEventListener("click", () => renderStep(step - 1));
function goNext() {
  if (!pricing) return toast("단가 정보를 불러오지 못했습니다. 새로고침해 주세요.");
  if (step === 1 && totalError()) {   // 총 금액이 있어야 2단계로 넘어간다
    toast(totalError());
    $("#total").focus();
    return;
  }
  const q = calc();
  if (step === 2 && q.error && q.error !== "문의") {   // 합계가 맞아야 결과로 넘어간다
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

// 하단 숫자 실적 4칸(관리자 화면 문구·연결에서 바꾼다). 불러오지 못하면 index.html에 적힌 기본값을 보여 준다
function drawStats(settings) {
  const box = $("#heroStats");
  if (settings) box.replaceChildren(...statsOf(settings).map((s) => el("div", { className: "hero-stat" },
    el("span", { className: "hero-stat-label", textContent: s.label }),
    el("strong", { className: "hero-stat-value" }, s.value || null, s.unit ? el("em", { textContent: s.unit }) : null))));
  box.classList.add("ready");
}

async function loadSite() {
  const siteLoad = get("/api/site").then((x) => { drawStats(x.settings); return x; }, (e) => { drawStats(); throw e; });
  const [s, p] = await Promise.all([siteLoad, get("/api/pricing")]);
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

// 신청방법: 스크롤을 내리면 단계가 하나씩 나타나고 세로선이 따라 채워진다.
// 한 번 나온 단계는 다시 숨기지 않는다. 스크립트가 없거나 '동작 줄이기'를 켰으면 처음부터 모두 보인다
function initFlow() {
  const flow = $("#flow");
  if (!flow || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const items = [...flow.children];
  let raf = 0;
  flow.classList.add("motion");
  const update = () => {
    raf = 0;
    const line = innerHeight * 0.75, box = flow.getBoundingClientRect();
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    flow.style.setProperty("--fill", end ? 1 : Math.min(1, Math.max(0, (line - box.top) / box.height)).toFixed(4));
    // 화면 위치는 움직임(transform)의 영향을 받지 않는 offsetTop으로 잰다
    items.forEach((li) => { if (end || box.top + li.offsetTop < line) li.classList.add("on"); });
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  update();
}
initFlow();

try {
  await loadSite();
  if (location.hash === "#quote") $("#openSurvey").click(); // 다른 화면의 '견적받기'로 온 경우
  popups(site.popups);
  try {
    drawApply(JSON.parse(sessionStorage.apply ?? "null"));
    const q = JSON.parse(sessionStorage.quote ?? "null");
    if (q) {
      const t = [...document.querySelectorAll("input[name=tier]")].find((x) => x.value === q.tier);
      if (t) t.checked = true;
      FIELDS.forEach((id) => { if (!$(`#${id}`).disabled) $(`#${id}`).value = q[id] ?? ""; });
    }
  } catch { /* 무시 */ }
} catch {
  toast("단가 정보를 불러오지 못했습니다. 새로고침해 주세요.");
}

import { $, el, won, get, toast, ask, channels, frame, popups } from "./common.js";
import { splitForm, quoteLines } from "./quote.js";

let site, pricing, step = 1;
const STEPS = 3, FIELDS = ["total", "voucher", "cash"];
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
  if (!q || q.error) return "메소작 문의드립니다.";
  return ["메소작 문의드립니다.", ...quoteLines(q)].join("\n");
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

function remember() {
  try { sessionStorage.quote = JSON.stringify(form()); }
  catch { /* 저장이 막힌 브라우저 */ }
}

function renderStep(next) {
  step = Math.max(1, Math.min(STEPS, next));
  document.querySelectorAll(".survey-pane").forEach((p) => { p.hidden = +p.dataset.step !== step; });
  $("#stepBadge").textContent = `${step} / ${STEPS}`;
  $("#surveyBar").style.width = `${step / STEPS * 100}%`;
  $("#prevStep").hidden = step === 1;
  $("#nextStep").hidden = step === STEPS;
  $("#nextStep").textContent = step === STEPS - 1 ? "예상 금액 보기 →" : "다음 →";
  $("#resetStep").hidden = step !== STEPS;
  if (!pricing) return;
  if (step === 1) drawTotal();
  if (step === 2) drawSplit();
  if (step === STEPS) drawResult();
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
  $("#rules").replaceChildren(...[["운영시간", s.hours_text], ["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }))));
  $("#guide").hidden = !$("#rules").children.length;
  const ch = channels(s);
  $("#ask").replaceChildren(...(ch.length ? ch : [{ name: "", url: "" }]).map((c, i) => el("button", {
    type: "button",
    className: i ? "btn alt" : "btn",
    style: "flex:1",
    textContent: c.name ? `이 견적으로 ${c.name} 문의` : "견적 문구 복사",
    onclick: () => ask(message(), c.url, c.name)
  })));
  frame(s);
  renderStep(step);
}

const modal = $("#surveyModal");
$("#openSurvey").addEventListener("click", () => {
  renderStep(1);
  modal.showModal();
});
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
  renderStep(step + 1);
}
$("#nextStep").addEventListener("click", goNext);
$("#resetStep").addEventListener("click", () => {
  FIELDS.forEach((id) => { $(`#${id}`).value = ""; });
  remember();
  renderStep(1);
});

function changed(id) {
  if (!pricing) return;
  if (id === "total" || id === "voucher") fillCash();
  if (step === 1) drawTotal();
  else drawSplit();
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
  const [s, p] = await Promise.all([get("/api/site"), get("/api/pricing")]);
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

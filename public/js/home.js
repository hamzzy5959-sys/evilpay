import { $, el, won, get, toast, ask, channels, frame, popups } from "./common.js";
import { estimate } from "./quote.js";

let site, pricing, step = 1;
const picked = (n) => $(`input[name=${n}]:checked`)?.value;
const amountWon = () => (+$("#amount").value.replace(/\D/g, "") || 0) * 1e4;
const tiers = () => [...pricing.tiers].sort((a, b) => a.target_amount - b.target_amount);
const tierByName = (n) => tiers().find((t) => t.name === n);
const payName = (p) => (p === "voucher" ? "상품권" : "현금");
const man = (n) => (n % 1e4 === 0 ? `${n / 1e4}만 원` : won(n));

function calc() {
  const pay = picked("pay"), mode = picked("mode");
  const input = mode === "amount" ? { amount: amountWon(), payType: pay }
    : { target: picked("tier"), current: $("#current").value || undefined, payType: pay };
  return { mode, pay, input, q: estimate(pricing.tiers, pricing.cap, input) };
}

function message() {
  if (!pricing) return "메소작 문의드립니다.";
  const { q, pay } = calc();
  const lines = ["메소작 문의드립니다."];
  if (q && !q.error) lines.push(`적용 등급: ${q.tier}`, `필요 충전 금액: ${won(q.amount)}`, `결제 방법: ${payName(pay)}`, `예상 금액: ${won(q.total)}`);
  return lines.join("\n");
}

function drawResult() {
  if (!pricing) return;
  const { q, pay } = calc();
  const line = $("#line"), total = $("#total"), note = $("#note"), detail = $("#detail");
  detail.replaceChildren();
  note.textContent = "예상 금액";
  if (!q || q.error) {
    if (q?.error === "문의") { line.textContent = "단가·한도 정보가 아직 준비되지 않았습니다."; total.textContent = "문의"; }
    else { line.textContent = q?.error ?? "목표 등급이나 금액을 선택해 주세요."; total.textContent = "-"; }
    return;
  }
  const t = tierByName(q.tier);
  line.textContent = `${q.tier} 기준 · ${payName(pay)} (${won(q.amount)})`;
  total.textContent = won(q.total);
  const parts = [];
  if (q.voucher) parts.push(`상품권 ${won(q.voucher)} × ${won(t.voucher_per_10k)}/만원 = ${won(q.voucherPrice)}`);
  if (q.cash) parts.push(`현금 ${won(q.cash)} × ${won(t.cash_per_10k)}/만원 = ${won(q.cashPrice)}`);
  detail.replaceChildren(
    el("p", { textContent: `적용 등급: ${q.tier}` }),
    ...parts.map((p) => el("p", { textContent: p })),
    el("p", { className: "hint", textContent: `챗봇에서도 이 등급(${q.tier})을 선택해 주세요.` })
  );
  try {
    sessionStorage.quote = JSON.stringify({ mode: picked("mode"), tier: picked("tier"), current: $("#current").value, pay, amount: $("#amount").value });
  } catch { /* 저장이 막힌 브라우저 */ }
}

function syncMode() {
  const m = picked("mode") || "tier";
  $("#tierBox").hidden = m !== "tier";
  $("#amountBox").hidden = m !== "amount";
}

function renderStep(next) {
  step = Math.max(1, Math.min(4, next));
  syncMode();
  document.querySelectorAll(".survey-pane").forEach((p) => { p.hidden = +p.dataset.step !== step; });
  $("#stepBadge").textContent = `${step} / 4`;
  $("#surveyBar").style.width = `${step * 25}%`;
  $("#prevStep").hidden = step === 1;
  $("#nextStep").hidden = step === 4;
  $("#nextStep").textContent = step === 3 ? "예상 금액 보기 →" : "다음 →";
  $("#resetStep").hidden = step !== 4;
  if (step === 4) drawResult();
}

function drawSite() {
  const s = site.settings, list = tiers(), keep = picked("tier") ?? list[0]?.name;
  $("#tiers").replaceChildren(...list.map((t) => el("label", {},
    el("input", { type: "radio", name: "tier", value: t.name, checked: t.name === keep }),
    el("span", { textContent: `${t.name} ${man(t.target_amount)}` })
  )));
  const keepCurrent = $("#current").value;
  $("#current").replaceChildren(
    el("option", { value: "", textContent: "선택 안 함" }),
    ...list.map((t) => el("option", { value: t.name, textContent: `${t.name} (${man(t.target_amount)})`, selected: t.name === keepCurrent }))
  );
  $("#rules").replaceChildren(...[["운영시간", s.hours_text], ["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  const ch = channels(s);
  $("#ask").replaceChildren(...(ch.length ? ch : [{ name: "", url: "" }]).map((c, i) => el("button", {
    type: "button",
    className: i ? "btn alt" : "btn",
    style: "flex:1",
    textContent: c.name ? `이 견적으로 ${c.name} 문의` : "견적 문구 복사",
    onclick: () => ask(message(), c.url, c.name)
  })));
  frame(s, message, "이 견적으로 ");
  syncMode();
  if (step === 4) drawResult();
}

const modal = $("#surveyModal");
$("#openSurvey").addEventListener("click", () => {
  renderStep(1);
  modal.showModal();
});
$("#closeSurvey").addEventListener("click", () => modal.close());
modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });

$("#prevStep").addEventListener("click", () => renderStep(step - 1));
$("#nextStep").addEventListener("click", () => {
  if (step === 2 && picked("mode") === "amount" && amountWon() <= 0) {
    toast("필요 충전 금액을 입력해 주세요.");
    $("#amount").focus();
    return;
  }
  renderStep(step + 1);
});
$("#resetStep").addEventListener("click", () => renderStep(1));

$("#calc").addEventListener("input", () => { if (pricing) { syncMode(); if (step === 4) drawResult(); } });
$("#calc").addEventListener("submit", (e) => e.preventDefault());
$("#current").addEventListener("change", () => { if (pricing && step === 4) drawResult(); });
document.querySelectorAll("[data-add]").forEach((b) => {
  b.onclick = () => {
    const n = +b.dataset.add;
    $("#amount").value = n ? Math.min(99999, amountWon() / 1e4 + n) : "";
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

try {
  await loadSite();
  popups(site.popups);
  try {
    const q = JSON.parse(sessionStorage.quote ?? "null");
    if (q) {
      $(`input[name=mode][value=${q.mode || "tier"}]`)?.click();
      $("#current").value = q.current ?? "";
      const a = $(`input[name=tier][value="${q.tier}"]`);
      if (a) a.checked = true;
      const p = $(`input[name=pay][value=${q.pay || "voucher"}]`);
      if (p) p.checked = true;
      if (q.amount) $("#amount").value = q.amount;
      drawSite();
    }
  } catch { /* 무시 */ }
} catch {
  toast("단가 정보를 불러오지 못했습니다. 새로고침해 주세요.");
}

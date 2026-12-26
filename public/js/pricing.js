import { $, el, won, get, frame } from "./common.js";
import { estimate } from "./quote.js";
import { MVP_TIERS } from "./mvp-tiers.js";
const rows = $("#rows");
try {
  const [{ tiers, cap }, site] = await Promise.all([get("/api/pricing"), get("/api/site")]);
  const list = [...tiers].sort((a, b) => a.target_amount - b.target_amount);
  const est = (name, payType) => { const q = estimate(tiers, cap, { target: name, payType }); return q && !q.error ? won(q.total) : "문의"; };
  const face = (name) => MVP_TIERS.find((t) => t.name === name)?.img ?? MVP_TIERS[0].img;
  // 모바일 비교표는 등급·상품권 사용 시·현금만 3칸만 보인다(guide.css). 칸 이름은 data-label, 표 구조는 role로 남긴다
  const cell = (tag, role, text, label = "", cls = "") => { const n = el(tag, { textContent: text, className: cls }); n.setAttribute("role", role); if (label) n.dataset.label = label; return n; };
  rows.replaceChildren(...list.map((t) => { const tr = el("tr", {}, cell("th", "rowheader", t.name), cell("td", "cell", won(t.target_amount), "필요 충전", "muted"),
    cell("td", "cell", won(t.voucher_per_10k), "상품권 단가 (1만원당)", "muted"), cell("td", "cell", won(t.cash_per_10k), "현금 단가 (1만원당)", "muted"),
    cell("td", "cell", est(t.name, "voucher"), "상품권 사용 시", "voucher"), cell("td", "cell", est(t.name, "normal"), "현금만", "cash")); tr.setAttribute("role", "row"); tr.dataset.name = t.name; return tr; }));

  // 등급을 누르면 머리의 치비와 금액 카드만 바뀐다. 금액을 읽는 화면이라 저절로 넘기지 않는다
  const box = (label, value, cls = "") => el("div", { className: `cb-money-cell ${cls}` }, el("small", { textContent: label }), value);
  const unit = (name, v) => el("span", { className: "unit" }, `${name} `, el("em", { textContent: won(v) }));
  const pick = (t) => {
    $("#cbTiers").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.name === t.name));
    rows.querySelectorAll("tr").forEach((r) => r.classList.toggle("is-selected", r.dataset.name === t.name));
    $("#cbHeadChibi").src = face(t.name);
    $("#cbMoney").replaceChildren(box(`${t.name} 필요 충전`, el("b", { textContent: won(t.target_amount) })),
      box("1만원당 단가", el("span", { className: "line" }, unit("상품권", t.voucher_per_10k), el("span", { className: "sep", textContent: " · " }), unit("현금", t.cash_per_10k))),
      box("상품권 사용 시", el("b", { textContent: est(t.name, "voucher") }), "is-result voucher"), box("현금만", el("b", { textContent: est(t.name, "normal") }), "is-result cash"));
  };
  $("#cbTiers").replaceChildren(...list.map((t) => { const b = el("button", { type: "button", className: "cb-tier", onclick: () => pick(t) },
    el("span", { className: "cb-face" }, el("img", { src: face(t.name), alt: "", width: 54, height: 54 })), el("b", { textContent: t.name })); b.dataset.name = t.name; return b; }));
  if (list.length) pick(list[0]);

  $("#capNote").textContent = cap > 0
    ? `상품권 월 한도 ${won(cap)}: 한도까지는 상품권 단가가 적용되고, 한도를 넘는 금액은 현금 단가로 계산됩니다.`
    : "상품권은 현재 사용할 수 없습니다. (월 한도 0원)";
  const s = site.settings;
  $("#pricingRules").replaceChildren(...[["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).map(([k, v]) => el("details", { open: k === "꼭 확인하세요" }, el("summary", { textContent: k }), el("p", { textContent: v }))));
  $("#pricingRules").closest("section").hidden = !$("#pricingRules").children.length;
  frame(s);
} catch (e) {
  $("#cbTiers").hidden = $("#cbCard").hidden = true;
  $("#pricingRules").closest("section").hidden = true;
  rows.replaceChildren(el("tr", {}, el("td", { className: "cb-fail", colSpan: 6, textContent: e.message || "요금 정보를 불러오지 못했습니다." })));
}

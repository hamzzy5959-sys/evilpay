import { $, el, won, get, loadSite, frame } from "./common.js";
import { t as tt, tierName } from "./copy.js";
import { estimate } from "./quote.js";
import { MVP_TIERS } from "./mvp-tiers.js";
const rows = $("#rows");
try {
  const [{ tiers, cap }, site] = await Promise.all([get("/api/pricing"), loadSite()]);
  const list = [...tiers].sort((a, b) => a.target_amount - b.target_amount);
  const est = (name, payType) => { const q = estimate(tiers, cap, { target: name, payType }); return q && !q.error ? won(q.total) : tt("common.word.ask_price"); };
  const face = (name) => MVP_TIERS.find((t) => t.name === name)?.img ?? MVP_TIERS[0].img;
  // 모바일 비교표는 등급·상품권 사용 시·현금만 3칸만 보인다(guide.css). 칸 이름은 data-label, 표 구조는 role로 남긴다
  const cell = (tag, role, text, label = "", cls = "") => { const n = el(tag, { textContent: text, className: cls }); n.setAttribute("role", role); if (label) n.dataset.label = label; return n; };
  rows.replaceChildren(...list.map((t) => { const tr = el("tr", {}, cell("th", "rowheader", tierName(t.name)), cell("td", "cell", won(t.target_amount), tt("pricing.live"), "muted"),
    cell("td", "cell", won(t.voucher_per_10k), tt("pricing.live_2"), "muted"), cell("td", "cell", won(t.cash_per_10k), tt("pricing.live_3"), "muted"),
    cell("td", "cell", est(t.name, "voucher"), tt("pricing.live_4"), "voucher"), cell("td", "cell", est(t.name, "normal"), tt("pricing.live_5"), "cash")); tr.setAttribute("role", "row"); tr.dataset.name = t.name; return tr; }));

  // 등급을 누르면 머리의 치비와 금액 카드만 바뀐다. 금액을 읽는 화면이라 저절로 넘기지 않는다
  const box = (label, value, cls = "") => el("div", { className: `cb-money-cell ${cls}` }, el("small", { textContent: label }), value);
  const unit = (name, v) => el("span", { className: "unit" }, `${name} `, el("em", { textContent: won(v) }));
  const pick = (t) => {
    $("#cbTiers").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.name === t.name));
    rows.querySelectorAll("tr").forEach((r) => r.classList.toggle("is-selected", r.dataset.name === t.name));
    $("#cbHeadChibi").src = face(t.name);
    $("#cbMoney").replaceChildren(box(tt("pricing.live_6", { 등급: tierName(t.name) }), el("b", { textContent: won(t.target_amount) })),
      box(tt("pricing.live_7"), el("span", { className: "line" }, unit(tt("common.word.voucher"), t.voucher_per_10k), el("span", { className: "sep", textContent: " · " }), unit(tt("common.word.cash"), t.cash_per_10k))),
      box(tt("pricing.live_4"), el("b", { textContent: est(t.name, "voucher") }), "is-result voucher"), box(tt("pricing.live_5"), el("b", { textContent: est(t.name, "normal") }), "is-result cash"));
  };
  $("#cbTiers").replaceChildren(...list.map((t) => { const b = el("button", { type: "button", className: "cb-tier", onclick: () => pick(t) },
    el("span", { className: "cb-face" }, el("img", { src: face(t.name), alt: "", width: 54, height: 54 })), el("b", { textContent: tierName(t.name) })); b.dataset.name = t.name; return b; }));
  if (list.length) pick(list[0]);

  $("#capNote").textContent = cap > 0
    ? tt("pricing.live_8", { 월한도: won(cap) })
    : tt("pricing.live_9");
  const s = site.settings;
  $("#pricingRules").replaceChildren(...[["rules.label", s.contact_text], ["rules.label_2", s.pay_text], ["rules.label_3", s.unpaid_text], ["rules.label_4", s.risk_text]]
    .filter(([, v]) => v).map(([k, v]) => el("details", { open: k === "rules.label_4" }, el("summary", { textContent: tt(k) }), el("p", { textContent: v }))));
  $("#pricingRules").closest("section").hidden = !$("#pricingRules").children.length;
  frame(s);
} catch (e) {
  $("#cbTiers").hidden = $("#cbCard").hidden = true;
  $("#pricingRules").closest("section").hidden = true;
  rows.replaceChildren(el("tr", {}, el("td", { className: "cb-fail", colSpan: 6, textContent: e.code === "network" ? tt("common.error_7") : e.message })));
}

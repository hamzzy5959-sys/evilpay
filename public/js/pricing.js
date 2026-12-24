import { $, el, won, get, frame } from "./common.js";
import { estimate } from "./quote.js";
const rows = $("#rows");
try {
  const [{ tiers, cap }, site] = await Promise.all([get("/api/pricing"), get("/api/site")]);
  const list = [...tiers].sort((a, b) => a.target_amount - b.target_amount);
  const est = (name, payType) => { const q = estimate(tiers, cap, { target: name, payType }); return q && !q.error ? won(q.total) : "문의"; };
  // 모바일에서는 등급마다 카드로 바뀐다(site.css). 칸 이름은 data-label, 표 구조는 role로 남긴다
  const cell = (tag, role, text, label = "", cls = "") => { const n = el(tag, { textContent: text, className: cls }); n.setAttribute("role", role); if (label) n.dataset.label = label; return n; };
  rows.replaceChildren(...list.map((t) => { const tr = el("tr", {}, cell("th", "rowheader", t.name), cell("td", "cell", won(t.target_amount), "필요 충전", "target"),
    cell("td", "cell", won(t.voucher_per_10k), "상품권 단가 (1만원당)", "rate"), cell("td", "cell", won(t.cash_per_10k), "현금 단가 (1만원당)", "rate"),
    cell("td", "cell", est(t.name, "voucher"), "상품권 사용 시", "total"), cell("td", "cell", est(t.name, "normal"), "현금만", "total")); tr.setAttribute("role", "row"); return tr; }));
  $("#capNote").textContent = cap > 0
    ? `상품권 월 한도 ${won(cap)}: 한도까지는 상품권 단가가 적용되고, 한도를 넘는 금액은 현금 단가로 계산됩니다.`
    : "상품권은 현재 사용할 수 없습니다. (월 한도 0원)";
  const s = site.settings;
  $("#hours").textContent = s.hours_text || "12:00 ~ 익일 06:00";
  $("#pricingRules").replaceChildren(...[["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).map(([k, v]) => el("details", { open: k === "꼭 확인하세요" }, el("summary", { textContent: k }), el("p", { textContent: v }))));
  $("#pricingRules").closest("section").hidden = !$("#pricingRules").children.length;
  frame(s);
} catch (e) { rows.replaceChildren(el("tr", {}, el("td", { colSpan: 6, textContent: e.message || "요금 정보를 불러오지 못했습니다." }))); }

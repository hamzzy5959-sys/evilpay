import { $, el, won, get, frame } from "./common.js";
import { estimate } from "./quote.js";
const rows = $("#rows");
try {
  const [{ tiers, cap }, site] = await Promise.all([get("/api/pricing"), get("/api/site")]);
  const list = [...tiers].sort((a, b) => a.target_amount - b.target_amount);
  const est = (name, payType) => { const q = estimate(tiers, cap, { target: name, payType }); return q && !q.error ? won(q.total) : "문의"; };
  rows.replaceChildren(...list.map((t) => el("tr", {}, el("th", { scope: "row", textContent: t.name }), el("td", { textContent: won(t.target_amount) }),
    el("td", { textContent: `${won(t.voucher_per_10k)}원` }), el("td", { textContent: `${won(t.cash_per_10k)}원` }),
    el("td", { textContent: est(t.name, "voucher") }), el("td", { textContent: est(t.name, "normal") }))));
  $("#capNote").textContent = cap > 0
    ? `상품권 월 한도 ${won(cap)}: 한도까지는 상품권 단가가 적용되고, 한도를 넘는 금액은 현금 단가로 계산됩니다.`
    : "상품권은 현재 사용할 수 없습니다. (월 한도 0원)";
  const s = site.settings;
  $("#hours").textContent = s.hours_text || "12:00 ~ 익일 06:00";
  $("#rules").replaceChildren(...[["작업 진행 시간", s.hours_text], ["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  frame(s);
} catch (e) { rows.replaceChildren(el("tr", {}, el("td", { colspan: 6, textContent: e.message || "요금 정보를 불러오지 못했습니다." }))); }

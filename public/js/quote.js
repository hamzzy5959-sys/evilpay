// public/js/quote.js : 견적 규칙(v5.3, #62·#63·#71). 견적기 화면, 관리자 화면, 디스코드, 카톡 스킬이 함께 쓴다.
// tiers 행: { name, sort, active, target_amount, voucher_per_10k, cash_per_10k }
import { t, tierName } from "./copy.js";
// 오류는 고정 코드(code)로 판단한다. 글자는 관리자가 바꿀 수 있으므로 비교하지 않는다(#T-26). key·vars는 챗봇이 바꾼 글로 다시 만들 때 쓴다
const bad = (key, field, vars, code = key) => ({ code, key, vars, error: t(key, vars), ...(field ? { field } : {}) });
const noPrice = () => bad("common.word.ask_price", undefined, undefined, "no_price");
const man = (n) => `${(n / 1e4).toLocaleString("ko-KR")}만 원`;
const posInt = (v) => Number.isSafeInteger(v) && v > 0;

// 월 한도까지 상품권 단가, 초과분은 현금 단가. 값이 비었거나 잘못되면 null(화면에는 common.word.ask_price)
export function quote({ amount, payType, voucherRate, cashRate, cap }) {
  if (!posInt(amount) || !posInt(cashRate) || !["voucher", "normal"].includes(payType)) return null;
  if (payType === "voucher" && (!posInt(voucherRate) || !Number.isSafeInteger(cap) || cap < 0)) return null;
  const voucher = payType === "voucher" ? Math.min(amount, cap) : 0; // 한도 0 = 상품권 받지 않음
  const cash = amount - voucher;
  const voucherPrice = voucher ? Math.round(voucher * voucherRate / 1e4) : 0;
  const cashPrice = Math.round(cash * cashRate / 1e4);
  return { amount, voucher, cash, voucherPrice, cashPrice, total: voucherPrice + cashPrice };
}

// 입력: { target, current? } 또는 { amount }. 결과: { amount, tier } 또는 { error }
export function need(tiers, { target, current, amount }) {
  const list = tiers.filter((t) => t.active && posInt(t.target_amount)).sort((a, b) => a.target_amount - b.target_amount);
  if (!list.length) return noPrice();
  if (amount != null) { // 직접 금액: 그 금액으로 도달하는 등급의 단가(실버 미만은 실버 단가)
    if (!posInt(amount)) return bad("quote.msg");
    return { amount, tier: list.filter((t) => t.target_amount <= amount).at(-1) ?? list[0] };
  }
  const to = list.find((t) => t.name === target);
  const from = current ? list.find((t) => t.name === current) : null;
  if (!to || (current && !from)) return bad("quote.msg_2");
  const gap = to.target_amount - (from?.target_amount ?? 0);
  return gap > 0 ? { amount: gap, tier: to } : bad("quote.msg_3");
}

export function estimate(tiers, cap, input) {
  const n = need(tiers, input);
  if (n.error) return n;
  const q = quote({ amount: n.amount, payType: input.payType, cap,
    voucherRate: n.tier.voucher_per_10k, cashRate: n.tier.cash_per_10k });
  return q ? { tier: n.tier.name, ...q } : noPrice();
}

// 메인 견적 설문(#82): 등급 + 총 충전 금액 + 상품권·현금 사용 금액(모두 원). 상품권 + 현금 = 총 금액이어야 계산한다
export function split(tiers, cap, { tier, total, voucher, cash }) {
  const row = tiers.find((x) => x.active && x.name === tier);
  if (!row) return bad("quote.msg_2");
  if (!posInt(row.voucher_per_10k) || !posInt(row.cash_per_10k) || !Number.isSafeInteger(cap) || cap < 0) return noPrice();
  const ok = (v) => Number.isSafeInteger(v) && v >= 0 && v % 1e4 === 0;
  if (!ok(total) || !total) return bad("quote.msg_4", "total");
  if (!ok(voucher)) return bad("quote.msg_5", "voucher");
  if (voucher > cap) return cap ? bad("quote.msg_6", "voucher", { 월한도: man(cap) }) : bad("quote.msg_7", "voucher");
  if (voucher > total) return bad("quote.msg_8", "voucher");
  if (!ok(cash)) return bad("quote.msg_9", "cash");
  const gap = total - voucher - cash;
  if (gap) return bad("quote.msg_10", "cash", { 차액: man(Math.abs(gap)), "부족·초과": t(gap > 0 ? "quote.msg_11" : "quote.msg_12") });
  const voucherPrice = voucher / 1e4 * row.voucher_per_10k, cashPrice = cash / 1e4 * row.cash_per_10k;
  return { tier: row.name, amount: total, voucher, cash, voucherRate: row.voucher_per_10k, cashRate: row.cash_per_10k,
    voucherPrice, cashPrice, total: voucherPrice + cashPrice };
}

// 견적 설문 입력칸(만 원 단위 문자열) → 견적. 메인과 예약 현황이 같은 금액을 내도록 함께 쓴다
const manToWon = (v, blank = NaN) => { const s = String(v ?? "").replace(/[,\s]/g, ""); return s === "" ? blank : /^\d+$/.test(s) ? +s * 1e4 : NaN; };
export const splitForm = (tiers, cap, f) => split(tiers, cap, { tier: f.tier, total: manToWon(f.total), voucher: manToWon(f.voucher, 0), cash: manToWon(f.cash, 0) });

// 카카오톡 문의 문구의 견적 부분
export function quoteLines(q) {
  return [t("applyform.text", { 등급: tierName(q.tier) }), t("applyform.text_2", { 총금액: man(q.amount) }), t("applyform.text_3", { 상품권금액: man(q.voucher) }), t("applyform.text_4", { 현금금액: man(q.cash) }),
    t("applyform.text_5", { 예상금액: `${q.total.toLocaleString("ko-KR")}원` })];
}

// 관리자 화면 저장 전 검사. 빈칸이 0으로 저장되는 것을 막는다(#58 ②·#69). 통과하면 숫자, 아니면 null
export function adminInt(v, { min = 1, max = 1e8 } = {}) {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  return /^\d+$/.test(s) && +s >= min && +s <= max ? +s : null;
}

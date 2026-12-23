// public/js/quote.js : 견적 규칙(v5.3, #62·#63·#71). 견적기 화면, /admin, 디스코드, 카톡 스킬이 함께 쓴다.
// tiers 행: { name, sort, active, target_amount, voucher_per_10k, cash_per_10k }
const posInt = (v) => Number.isSafeInteger(v) && v > 0;

// 월 한도까지 상품권 단가, 초과분은 현금 단가. 값이 비었거나 잘못되면 null(화면에는 "문의")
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
  if (!list.length) return { error: "문의" };
  if (amount != null) { // 직접 금액: 그 금액으로 도달하는 등급의 단가(실버 미만은 실버 단가)
    if (!posInt(amount)) return { error: "금액을 확인해 주세요." };
    return { amount, tier: list.filter((t) => t.target_amount <= amount).at(-1) ?? list[0] };
  }
  const to = list.find((t) => t.name === target);
  const from = current ? list.find((t) => t.name === current) : null;
  if (!to || (current && !from)) return { error: "등급을 확인해 주세요." };
  const gap = to.target_amount - (from?.target_amount ?? 0);
  return gap > 0 ? { amount: gap, tier: to } : { error: "현재 등급보다 높은 등급을 골라 주세요." };
}

export function estimate(tiers, cap, input) {
  const n = need(tiers, input);
  if (n.error) return n;
  const q = quote({ amount: n.amount, payType: input.payType, cap,
    voucherRate: n.tier.voucher_per_10k, cashRate: n.tier.cash_per_10k });
  return q ? { tier: n.tier.name, ...q } : { error: "문의" };
}

// /admin 저장 전 검사. 빈칸이 0으로 저장되는 것을 막는다(#58 ②·#69). 통과하면 숫자, 아니면 null
export function adminInt(v, { min = 1, max = 1e8 } = {}) {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  return /^\d+$/.test(s) && +s >= min && +s <= max ? +s : null;
}

// functions/_lib/pricing-store.js : 단가·목표 금액·월 한도 조회와 저장. 계산은 quote.js가 한다
import { adminInt } from "./quote.js";
import { putSetting, saveChange } from "./history.js";

export async function loadPricing(db) {
  const [t, s] = await Promise.all([
    db.prepare("SELECT name,sort,active,target_amount,voucher_per_10k,cash_per_10k FROM tiers WHERE active=1 ORDER BY sort").all(),
    db.prepare("SELECT value FROM settings WHERE key='voucher_monthly_cap'").first()]);
  return { tiers: t.results, cap: adminInt(s?.value, { min: 0 }) };
}

// 5등급과 한도를 한 번에 저장. 하나라도 잘못되면 아무것도 저장하지 않는다. 한도 0 = 상품권 받지 않음
export async function savePricing(db, input, actor = "admin", prev) {
  const cap = adminInt(input?.cap, { min: 0 });
  if (cap === null || cap % 1e4) return { error: "상품권 월 한도는 만원 단위로 입력해 주세요." };
  const { results: rows } = await db.prepare("SELECT name FROM tiers WHERE active=1 ORDER BY sort").all();
  const next = [];
  for (const { name } of rows) {
    const x = Array.isArray(input.tiers) && input.tiers.find((t) => t?.name === name);
    if (!x) return { error: `${name} 등급이 빠졌습니다.` };
    const target = adminInt(x.target_amount), voucher = adminInt(x.voucher_per_10k, { max: 1e4 }), cash = adminInt(x.cash_per_10k, { max: 1e4 });
    if (!voucher || !cash) return { error: `${name} 단가는 1~10,000원으로 입력해 주세요.` };
    if (!target || target % 1e4) return { error: `${name} 필요 충전 금액은 만원 단위로 입력해 주세요.` };
    if (target <= (next.at(-1)?.target ?? 0)) return { error: `${name} 필요 충전 금액은 아래 등급보다 커야 합니다.` };
    next.push({ name, target, voucher, cash });
  }
  const old = await loadPricing(db), brief = (list, c) => `${list.join(", ")} / 한도 ${c}`;
  const before = brief(old.tiers.map((t) => `${t.name} ${t.target_amount}·${t.voucher_per_10k}·${t.cash_per_10k}`), old.cap), after = brief(next.map((t) => `${t.name} ${t.target}·${t.voucher}·${t.cash}`), cap);
  if (before === after) return { ok: true };
  const rev = (await db.prepare("SELECT rev FROM settings WHERE key='voucher_monthly_cap'").first())?.rev ?? 0;
  const undo = await saveChange(db, { kind: "price", prev, actor }, [
    db.prepare("INSERT INTO audit_log(code,actor,before,after) VALUES('단가·한도',?1,?2,?3)").bind(actor, before, after),
    ...next.map((t) => db.prepare("UPDATE tiers SET target_amount=?2,voucher_per_10k=?3,cash_per_10k=?4 WHERE name=?1").bind(t.name, t.target, t.voucher, t.cash)),
    putSetting(db, "voucher_monthly_cap", String(cap), rev, actor)]);
  return { ok: true, undo: [undo] };
}

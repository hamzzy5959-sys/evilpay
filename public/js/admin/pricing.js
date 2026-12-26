// 요금·단가: 1만 원당 단가, 목표 충전 금액, 상품권 월 한도. 예상 금액이 크게 달라지면 빨간 경고를 띄운다 (#T-26)
import { estimate } from "../quote.js";
import { tierName } from "../copy.js";
import { ask, button, card, el, field, guard, input, man, note, prev, save, sm, store, won } from "./ui.js";
export const JUMP = 0.3;   // 예상 금액이 이보다 크게 달라지면 0을 빼먹었는지 다시 묻는다
let draft = null; guard.add(() => !!draft);
const shape = (d) => ({ tiers: d.tiers.map((t) => ({ name: t.name, target: String(t.target_amount / 1e4), voucher: String(t.voucher_per_10k), cash: String(t.cash_per_10k) })), cap: d.settings.voucher_monthly_cap ? String(d.settings.voucher_monthly_cap / 1e4) : "" });
const num = (s) => (/^\d+$/.test(String(s).trim()) ? +s : NaN);
const priced = (v) => v.tiers.map((t) => ({ name: t.name, active: 1, target_amount: num(t.target) * 1e4, voucher_per_10k: num(t.voucher), cash_per_10k: num(t.cash) }));
// 100만 원 충전과 등급별 예상 금액을 모두 비교한다. 목표 금액을 함께 바꿔도 단가 실수가 가려지지 않는다
export function jumps(before, after, capA, capB) {
  const out = [], look = (name, a, b, what) => { if (a > 0 && (!(b > 0) || Math.abs(b - a) / a > JUMP)) out.push({ name, what, a, b }); };
  before.forEach((x, i) => { const y = after[i], kinds = [["voucher", "상품권"], ["normal", "현금"]];
    for (const [k, word] of kinds) { const r = k === "voucher" ? "voucher_per_10k" : "cash_per_10k"; look(x.name, x[r] * 100, y[r] * 100, `100만 원 충전 (${word})`); const p = (list, cap, z) => { const q = estimate(list, cap, { target: z.name, payType: k }); return q.error ? 0 : q.total; }; look(x.name, p(before, capA, x), p(after, capB, y), `등급 달성 (${word})`); } });
  return out;
}
export function pricePage() {
  const saved = shape(store.data), v = draft ?? structuredClone(saved), old = priced(saved), oldCap = num(saved.cap) * 1e4, est = el("div", { id: "estList" }), state = el("span", { className: "sm" }), all = [];
  const changed = () => JSON.stringify(v) !== JSON.stringify(saved);
  const paint = () => { draft = changed() ? v : null; const now = priced(v), cap = num(v.cap) * 1e4; go.disabled = undo.disabled = !draft; state.textContent = draft ? "아직 저장 전입니다." : "바뀐 값이 없습니다."; for (const [i, get] of all) i.classList.toggle("chg", i.value !== get());
    est.replaceChildren(...now.flatMap((t, i) => [["voucher", "상품권 사용 시"], ["normal", "현금만"]].map(([k, word]) => { const val = (list, c) => { const q = estimate(list, c, { target: t.name, payType: k }); return q.error ? null : q.total; }, a = val(old, oldCap), b = val(now, cap);
      return el("div", { className: "est" }, el("span", { textContent: `${tierName(t.name)} · ${word}` }), el("span", {}, a !== b && a ? el("s", { textContent: won(a) }) : "", el("b", { textContent: b ? won(b) : "계산 안 됨" }))); }))); };
  const box = (get, set, base, aria) => { const i = input(get(), "text", { inputMode: "numeric", className: "num" }); i.setAttribute("aria-label", aria); i.oninput = () => { set(i.value.replace(/[,\s]/g, "")); paint(); }; all.push([i, base]); return i; };
  const go = button("사이트에 반영", async (b) => {
    const now = priced(v), cap = v.cap === "" ? NaN : num(v.cap) * 1e4; if (now.some((t) => [t.target_amount, t.voucher_per_10k, t.cash_per_10k].some((n) => !(n > 0))) || !(cap >= 0)) return ask({ title: "빈칸이나 잘못된 숫자가 있습니다", body: ["모든 칸을 1 이상의 숫자로 채워 주세요. 상품권 월 한도만 0을 쓸 수 있습니다."], ok: null });
    const big = jumps(old, now, oldCap, cap), first = big[0];
    const ok = big.length ? await ask({ title: "잠깐! 단가가 기존보다 크게 달라집니다", danger: true, ok: "이대로 반영하기", no: "다시 고치기", check: "바뀐 예상 금액을 확인했습니다", body: [el("ul", { className: "warnlist" }, ...big.slice(0, 6).map((x) => el("li", { textContent: `${tierName(x.name)} ${x.what}: ${won(x.a)} → ${x.b > 0 ? won(x.b) : "계산 안 됨"}` })), big.length > 6 ? el("li", { textContent: `외 ${big.length - 6}개` }) : null), "0을 하나 빼먹거나 더 넣지 않으셨는지 확인해 주세요."] })
      : await ask({ title: "단가를 바꿀까요?", ok: "사이트에 반영", body: ["새로 내는 견적과 예약부터 적용됩니다. 이미 받은 예약의 금액은 바뀌지 않습니다."] });
    if (ok) save(b, "PUT", `pricing?${prev("price")}`, { tiers: now, cap }, "요금을 바꿨습니다. (손님 화면 반영까지 최대 1분)", () => { draft = null; });
  }), undo = button("변경 취소", () => { draft = null; store.draw(); }, "alt");
  const table = el("table", { className: "pt" }, el("thead", {}, el("tr", {}, ...["등급", "필요 충전 (만 원)", "상품권 (1만 원당)", "현금 (1만 원당)"].map((x) => el("th", { scope: "col", textContent: x })))), el("tbody", {}, ...v.tiers.map((t, i) => { const s = saved.tiers[i], c = (k, word) => { const td = el("td", {}, box(() => t[k], (x) => { t[k] = x; }, () => s[k], `${t.name} ${word}`)); td.dataset.label = word; return td; };
    return el("tr", {}, el("th", { scope: "row", textContent: tierName(t.name) }), c("target", "필요 충전 (만 원)"), c("voucher", "상품권 (1만 원당)"), c("cash", "현금 (1만 원당)")); })));
  const cap = box(() => v.cap, (x) => { v.cap = x; }, () => saved.cap, "상품권 월 한도"); setTimeout(paint);
  return { body: [el("div", { className: "grid two" }, card("등급별 요금", table, field("상품권 월 한도 (만 원)", cap, "0을 넣으면 상품권을 받지 않습니다."), note("이미 받은 예약의 금액은 바뀌지 않습니다.")), card("손님에게 보이는 예상 금액", est)), el("div", { className: "bar" }, state, el("div", { className: "seg" }, undo, go))] };
}

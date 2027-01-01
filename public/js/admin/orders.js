// 예약 탭: 예약 카드, 진행완료, 취소(자리풀기), 시간 변경, 수동 예약 추가 / 시간 막기 (#T-32)
import { api, ask, button, el, field, input, kst, save, seg, select, store, tag, won } from "./ui.js";
import { HOURS, hourName, slotDate, today } from "../capacity.js";
import { timeText } from "../rules.js";
import { tierName, weekday } from "../copy.js";
import { blockForm } from "./hours.js";
let show = "todo";

const day = (n) => kst(Date.now() + n * 864e5).slice(0, 10);
export const whenText = (o) => `${o.slot_date === day(0) ? "오늘" : o.slot_date === day(1) ? "내일" : o.slot_date === day(-1) ? "어제" : `${+o.slot_date.slice(5, 7)}/${+o.slot_date.slice(8)}(${weekday(o.slot_date)})`} ${timeText(o.reserve_time)}`;
export const active = () => store.data.orders.filter((o) => !o.done_at);
export const todayCount = () => store.data.orders.filter((o) => o.slot_date === day(0)).length;
// 알림이 없으므로 12시간 안에 손님이 직접 넣은 예약을 표시한다
const isNew = (o) => o.source === "web" && !o.done_at && Date.now() - Date.parse(`${o.created_at.replace(" ", "T")}Z`) < 12 * 3600e3;
const title = (o) => `${o.tier ? tierName(o.tier) : "등급 없음"} · ${won(o.quoted_price)}`;
const pay = (o) => (o.voucher_amount === null ? "" : o.voucher_amount ? `상품권 ${o.voucher_amount / 1e4}만 + 현금 ${(o.amount - o.voucher_amount) / 1e4}만` : "전액 현금");

// 날짜와 시간 고르기. 새벽 0~5시도 달력 날짜 그대로 고른다
function slotFields(date = day(0), time = "20:00") {
  const d = input(date, "date", { min: day(0), max: day(90) }), h = select([...HOURS].sort((a, b) => a - b).map((x) => [`${String(x).padStart(2, "0")}:00`, hourName(x)]), time);
  return { nodes: [field("날짜", d, "새벽 시간은 다음 날짜로 고릅니다."), field("시간", h)], value: () => ({ date: d.value, time: h.value }) };
}
// 저장에 실패하면 창을 닫지 않는다. 적은 내용이 남아 바로 고칠 수 있다
function dialog(head, nodes, ok, method, path, body, done) {
  const err = el("p", { className: "err", role: "alert" }); let shut;
  const go = button(ok, async (b) => { b.disabled = true; err.textContent = ""; try { await api(method, path, body()); } catch (e) { err.textContent = e.message; b.disabled = false; return; } shut(true); await store.refresh(done); });
  ask({ title: head, ok: null, body: [...nodes, err, go], onOpen: (close) => { shut = close; } });
}
function openMove(o) {
  const at = slotFields(o.slot_date, o.reserve_time);
  dialog("예약 시간 변경", [el("p", { textContent: `${title(o)} · 지금 ${whenText(o)}` }), ...at.nodes], "이 시간으로 변경", "PUT", "orders", () => ({ code: o.code, ...at.value() }), "예약 시간을 바꿨습니다.");
}
function addForm(shut) {
  const at = slotFields(), tiers = store.data.tiers, tier = select(tiers.map((t) => [t.name, tierName(t.name)]), tiers[0]?.name), amount = input(tiers[0] ? tiers[0].target_amount / 1e4 : "", "number", { min: 1, inputMode: "numeric" }), voucher = input("", "number", { min: 0, inputMode: "numeric", placeholder: "0" }), memo = input("", "text", { maxLength: 20, placeholder: "예: 게임 닉네임" });
  tier.onchange = () => { amount.value = tiers.find((t) => t.name === tier.value).target_amount / 1e4; };
  const err = el("p", { className: "err", role: "alert" }), man = (x) => Math.round((+x.value || 0) * 1e4);
  return el("div", {}, el("div", { className: "form" }, ...at.nodes, field("등급", tier), field("총 충전 금액 (만 원)", amount), field("그중 상품권 (만 원)", voucher), field("메모 (선택)", memo, "연락처나 계정은 적지 마세요.")), err,
    button("예약 추가", async (b) => { b.disabled = true; err.textContent = ""; try { await api("POST", "orders", { ...at.value(), tier: tier.value, amount: man(amount), voucher: man(voucher), name: memo.value }); } catch (e) { err.textContent = e.message; b.disabled = false; return; } shut(); await store.refresh("예약을 추가했습니다."); }));
}
// + 수동 예약 추가 / 시간 막기: 한 창에서 둘 중 하나를 고른다
function openAdd() {
  const box = el("div"); let shut;
  const paint = (mode) => box.replaceChildren(seg([["add", "예약 추가"], ["block", "시간 막기"]], mode, paint), mode === "add" ? addForm(() => shut(true)) : blockForm(() => shut(true)));
  paint("add"); ask({ title: "수동 예약 추가 / 시간 막기", wide: true, ok: null, body: [box], onOpen: (close) => { shut = close; } });
}
async function finish(o, b) {
  b.disabled = true;
  try { await api("POST", "orders/done", { code: o.code }); } catch (e) { b.disabled = false; return store.refresh(e.message); }
  store.refresh("진행완료로 바꿨습니다.", "되돌리기", () => save(null, "POST", "orders/undone", { code: o.code }, "진행 전으로 되돌렸습니다."));
}
async function cancel(o) {
  if (await ask({ title: "이 예약을 취소하고 자리를 풀까요?", danger: true, no: "그대로 두기", ok: "취소하고 자리풀기", body: [`${title(o)} · ${whenText(o)}`, "취소한 예약은 되돌릴 수 없고, 그 시간은 바로 다른 손님이 예약할 수 있습니다.", "손님에게 자동으로 알려지지 않으니 카톡으로 직접 말씀해 주세요."] }))
    save(null, "POST", "orders/cancel", { code: o.code }, "예약을 취소하고 자리를 풀었습니다.");
}
function orderCard(o) {
  const old = o.status === "pending_payment", state = o.done_at ? tag("완료") : old ? tag("예전 미입금", "warn") : tag("확정", "ok");
  const sub = [pay(o), o.source === "web" ? "" : o.name].filter(Boolean).join(" · "), at = `일시: ${whenText(o)}`;
  const move = el("button", { type: "button", className: "when", textContent: `${at}  (눌러서 시간변경)`, onclick: () => openMove(o) });
  return el("article", { className: `card order${o.done_at ? " is-done" : ""}` }, el("div", { className: "order-top" }, el("h2", { textContent: title(o) }), el("div", { className: "seg" }, isNew(o) ? tag("새 예약", "new") : null, state)),
    o.done_at ? el("p", { className: "when", textContent: at }) : move, sub ? el("p", { className: "sm", textContent: `총 ${(o.amount / 1e4).toLocaleString("ko-KR")}만 원 · ${sub}` }) : null,
    o.done_at ? el("p", { className: "done-box", textContent: "완료 처리됨" }) : el("div", { className: "two-btn" }, button("진행완료", (b) => finish(o, b), "dark"), button("취소 (자리풀기)", () => cancel(o), "soft")));
}
export function ordersPage() {
  const all = store.data.orders, t0 = day(0), lists = { todo: active(), today: all.filter((o) => o.slot_date === t0), done: all.filter((o) => o.done_at).reverse() };
  const empty = { todo: "진행할 예약이 없습니다.", today: "오늘 예약이 없습니다.", done: "최근 7일 안에 완료한 예약이 없습니다." }[show];
  return { body: [el("button", { type: "button", className: "add-btn", textContent: "+ 수동 예약 추가 / 시간 막기", onclick: openAdd }),
    seg([["todo", `진행 전 ${lists.todo.length}`], ["today", `오늘 ${lists.today.length}`], ["done", `완료 ${lists.done.length}`]], show, (v) => { show = v; store.draw(); }),
    el("div", { className: "orders" }, ...(lists[show].length ? lists[show].map(orderCard) : [el("p", { className: "card empty", textContent: empty })]))] };
}

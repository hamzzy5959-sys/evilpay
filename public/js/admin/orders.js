// 예약·입금: 들어온 예약 확인, 입금 확정, 시간 변경, 취소, 직접 등록, 입금 기한 (#T-26)
import { API, api, area, ask, button, card, copyText, el, field, fold, input, kst, label, note, row, S, save, saveSettings, seg, select, sm, store, tag, tick, when, won } from "./ui.js";
import { timeText } from "../rules.js";
import { tierName } from "../copy.js";
const SRC = { kakao: "챗봇", discord: "디스코드", admin: "관리자" }, PAY = { voucher: "상품권", normal: "현금" };
let show = "wait", find = "";

export const due = (o) => (o.pay_due_at ? `입금 기한 ${when(o.pay_due_at)}${o.overdue ? " 지남" : "까지"}` : "입금 기한 없음");
export async function confirmPay(o) {
  const ok = await ask({ title: "입금을 확인하고 예약을 확정할까요?", body: [`${o.name} · ${label(o.slot_date, o.reserve_time)}`, el("p", { className: "big", textContent: `받을 금액 ${won(o.quoted_price)}` }), `입금자명 ${o.code.slice(-4)} (접수번호 끝 4자리)`, "은행 앱에서 금액과 입금자명이 같은지 먼저 봐 주세요."], ok: "맞아요, 확정하기" });
  if (ok) await save(null, "POST", "orders/confirm", { code: o.code }, "입금을 확인하고 예약을 확정했습니다.");
}
export async function cancelOrder(o) {
  const paid = o.status === "confirmed", ok = await ask({ title: "이 예약을 취소할까요?", danger: true, no: "그대로 두기", ok: "예약 취소하기", body: [`${o.name} · ${label(o.slot_date, o.reserve_time)}`, "취소한 예약은 되돌릴 수 없습니다. 다시 받으려면 새로 등록해야 합니다.", paid ? `이미 입금을 확인한 예약입니다. 취소하면 '자동 예약·알림'에 환불 확인 할 일이 남습니다. 송금은 직접 해 주세요.` : ""] });
  if (ok) await save(null, "POST", "orders/cancel", { code: o.code }, paid ? "예약을 취소했습니다. 환불을 확인해 주세요." : "예약을 취소했습니다.");
}
function form(o) {
  const name = input(o?.name, "text", { maxLength: 20, disabled: !!o }), date = input(o?.slot_date ?? kst().slice(0, 10), "date"), time = input(o?.reserve_time ?? "20:00", "time", { step: 3600 }), amount = input(o ? o.amount / 1e4 : "", "number", { min: 1, inputMode: "numeric" }),
    tier = select([["", "선택 안 함"], ...store.data.tiers.map((t) => [t.name, tierName(t.name)])], o?.tier), pay = select([["", "선택 안 함"], ["voucher", "상품권"], ["normal", "현금"]], o?.pay_type), paid = tick("이미 입금을 확인했어요 (바로 확정)"), sep = tick("같은 이름의 예약이 있어도 따로 등록");
  return { node: el("div", { className: "form" }, field("예약자명 (닉네임)", name), field("날짜", date, "새벽 0~5시는 다음 날짜로 넣습니다."), field("시간", time), field("신청 금액 (만 원)", amount), field("등급", tier), field("결제 방법", pay), ...(o ? [] : [el("div", { className: "full" }, paid.node, sep.node)])),
    body: () => ({ code: o?.code, name: name.value, date: date.value, time: time.value, amount: Math.round(amount.value * 1e4), tier: tier.value, pay_type: pay.value, paid: paid.i.checked, separate: sep.i.checked }) };
}
// 저장에 실패하면 창을 닫지 않는다. 적은 내용이 남아 바로 고칠 수 있다
export function openForm(o) {
  const f = form(o), err = el("p", { className: "err", role: "alert" });
  const go = button(o ? "변경 저장" : "예약 등록", async (b) => { b.disabled = true; err.textContent = "";
    try { await api(o ? "PUT" : "POST", "orders", f.body()); } catch (e) { err.textContent = e.message; b.disabled = false; return; }
    shut(true); await store.refresh(o ? "예약을 변경했습니다." : "예약을 등록했습니다."); });
  let shut; ask({ title: o ? "예약 시간·내용 변경" : "예약 직접 등록", wide: true, ok: null, body: [o ? `${o.name} · 접수번호 ${o.code}` : "카톡이나 전화로 받은 예약을 넣습니다.", f.node, err, go], onOpen: (close) => { shut = close; } });
}
const line = (o) => `${o.code} / ${o.name} / ${label(o.slot_date, o.reserve_time)} / ${won(o.quoted_price)}${o.overdue ? " / 입금 기한 지남" : ""}`;
export function orderRow(o) {
  const wait = o.status === "pending_payment";
  return el("div", { className: "ord" }, el("div", { className: "t" }, timeText(o.reserve_time), el("small", { textContent: label(o.slot_date, o.reserve_time).split(" ")[0] })),
    el("div", {}, el("b", { textContent: `${o.name}${o.tier ? ` · ${tierName(o.tier)}` : ""}` }), sm([o.code, SRC[o.source], PAY[o.pay_type], `신청 ${won(o.amount)}`].filter(Boolean).join(" · ")), wait ? el("p", { className: o.overdue ? "err" : "sm", textContent: due(o) }) : null),
    el("div", { className: "m" }, won(o.quoted_price)), el("div", { className: "st" }, wait ? tag(o.overdue ? "기한 지남" : "입금 기다리는 중", o.overdue ? "bad" : "warn") : tag("예약 확정", "ok")),
    el("div", { className: "seg" }, wait ? button("입금 확인", () => confirmPay(o)) : null, button("변경", () => openForm(o), "alt"), button("취소", () => cancelOrder(o), "alt")));
}
// 미입금 목록은 지난 날짜의 예약도 담고 있다. 예약 목록과 합쳐 한 건도 빠지지 않게 한다
export function merged() {
  const { orders, unpaid } = store.data, extra = Object.fromEntries(unpaid.map((o) => [o.code, o]));
  return [...unpaid.filter((o) => !orders.some((x) => x.code === o.code)).map((o) => ({ ...o, status: "pending_payment" })), ...orders.filter((o) => o.status !== "canceled").map((o) => ({ ...o, ...extra[o.code] }))];
}
export function ordersPage() {
  const all = merged(), wait = all.filter((o) => o.status === "pending_payment").sort((a, b) => ((a.pay_due_at ?? "9") < (b.pay_due_at ?? "9") ? -1 : 1)), done = all.filter((o) => o.status === "confirmed"), list = el("div", { id: "ordList" });
  const paint = () => { const q = find.replace(/\s/g, "").toUpperCase(), hit = { wait, done, all }[show].filter((o) => !q || `${o.name}${o.code}`.toUpperCase().includes(q));
    list.replaceChildren(...(hit.length ? hit.map(orderRow) : [el("p", { className: "empty", textContent: q ? "찾는 예약이 없습니다. 이름이나 접수번호 끝 4자리를 확인해 주세요." : show === "wait" ? "입금을 기다리는 예약이 없습니다." : "예정된 예약이 없습니다." })])); };
  const search = input(find, "search", { placeholder: "이름 또는 접수번호 끝 4자리" }); search.setAttribute("aria-label", "예약 찾기"); search.oninput = () => { find = search.value; paint(); }; paint();
  const s = S(), hours = input(s.pay_due_hours, "number", { min: 1, max: 72 }), rel = select([["0", "자리를 계속 잡아 두기 (직접 취소)"], ["1", "자리를 풀어 다른 손님이 예약할 수 있게 하기"]], s.release_overdue);
  const saveDue = async (b) => {
    if (rel.value === "1" && s.release_overdue !== "1" && s.auto_confirm !== "1" && !(await ask({ title: "자리를 자동으로 풀까요?", danger: true, ok: "그래도 켜기", check: "입금한 손님이 자리를 잃을 수 있다는 것을 확인했습니다", body: ["입금 자동 확인을 쓰지 않는 동안에는 끄는 것을 권합니다.", "기한 안에 입금했어도 직원 확인이 늦으면 자리가 풀려 다른 손님이 예약할 수 있습니다."] }))) return;
    saveSettings(b, { pay_due_hours: hours.value, release_overdue: rel.value }, "입금 기한을 저장했습니다.");
  };
  return { actions: [button("예약 직접 등록", () => openForm())], body: [
    el("div", { className: "tools" }, seg([["wait", `입금 기다리는 중 ${wait.length}`], ["done", `확정 ${done.length}`], ["all", `전체 ${all.length}`]], show, (v) => { show = v; store.draw(); }), search), card("", list),
    el("div", { className: "tools" }, el("div", { className: "seg" }, button("미입금 목록 복사", () => copyText(wait.map(line).join("\n"), "미입금 목록을 복사했습니다."), "alt"), el("a", { className: "btn alt", href: `${API}/unpaid.csv`, textContent: "엑셀로 내려받기" }))),
    card("", fold("입금 기한 설정", `접수 후 ${s.pay_due_hours}시간 · 기한이 지나면 자리를 ${s.release_overdue === "1" ? "풀기" : "계속 잡아 두기"}`, el("div", { className: "form" }, field("접수 후 몇 시간 안에 입금 (1~72)", hours, "새로 들어오는 예약부터 적용됩니다. 안내 글의 {입금기한}도 함께 바뀝니다."), field("기한이 지난 예약의 자리", rel, "지금 있는 예약에도 바로 적용됩니다.")), button("입금 기한 저장", saveDue)))] };
}

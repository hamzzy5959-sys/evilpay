// 오늘, 자동 예약·알림, 연결·로그인, 변경 기록·되돌리기 화면 (#T-26)
import { HOURS, byDay, hourName, hourShort, slotDate, today } from "../capacity.js";
import { timeText } from "../rules.js";
import { COPY } from "../copy-data.js";
import { META } from "../copy-meta.js";
import { readCopy, tierName } from "../copy.js";
import { API, api, ask, button, card, copyText, el, field, fold, guard, input, kst, label, link, note, row, S, save, saveSettings, sm, store, tag, tick, toast, undo, utc, when, won } from "./ui.js";
import { cancelOrder, confirmPay, due, merged, openForm } from "./orders.js";
import { mismatch, talkCard } from "./hours.js";
import { talkOf, talkState } from "../talk.js";
import { t } from "../copy.js";

/* ---------- 정식 오픈 전에 바꿀 것 ---------- */
export function unready() {
  const s = S(), out = [], add = (name, why, to) => out.push({ name, why, to });
  if (/테스트|검증용/.test(s.biz_text ?? "") || !s.biz_text) add("사업자 정보", s.biz_text || "비어 있음", "copy:biz");
  if (/테스트/.test(s.risk_text ?? "")) add("이용 안내의 '꼭 확인하세요'", s.risk_text, "copy:rules");
  for (const [k, n] of [["terms_text", "이용약관"], ["privacy_text", "개인정보 처리방침"]]) if (!s[k] || /\[(임시|확정 필요|테스트)\]/.test(s[k])) add(n, "[임시] 또는 [확정 필요]가 남아 있음", "copy:policy");
  if (!s.kakao_url || /test/i.test(s.kakao_url)) add("카톡 채널 주소", s.kakao_url || "비어 있음", "link");
  if (!readCopy(s)["common.footer_4"]) add("푸터의 카톡 채널 이름", `${COPY["common.footer_4"]}가 실제 채널 이름인지 확인 (맞으면 그대로)`, "copy:common.footer_4");
  if (store.data.notices.some((n) => n.published && /테스트/.test(n.title + n.body))) add("테스트 공지", "손님에게 보이는 공지에 '테스트'가 있음", "news");
  if (store.data.popups.some((n) => n.visible && /테스트/.test(n.title + n.body))) add("테스트 팝업", "손님에게 보이는 팝업에 '테스트'가 있음", "news");
  if (store.data.test) add("로그인 없는 테스트 모드", "정식 오픈 때 담당자가 꺼야 합니다. 실제 계좌와 키를 넣지 마세요.", "link");
  return out;
}

/* ---------- 할 일 ---------- */
const BAD = { past: "예약 시간이 지난 뒤 입금, 시간 변경·환불 확인", no_seat: "입금됐지만 자리가 이미 찼어요", canceled: "취소한 예약의 입금, 환불 확인", amount_changed: "예약 금액이 바뀐 뒤 예전 금액으로 입금", not_found: "예약을 찾을 수 없는 입금", received: "입금 확인됨, 직접 확정해 주세요" };
const openDeposits = () => store.data.auto.deposits.filter((d) => !d.resolved_at && !(d.result === "received" && d.order_status !== "pending_payment"));
const openSends = () => store.data.auto.outbox.filter((b) => ["failed", "manual", "unknown"].includes(b.status));
const openRegs = () => store.data.auto.unregistered ?? [];
export const autoCount = () => openDeposits().length + openSends().length + openRegs().length;
const whoOf = (x) => (x.name ? `${x.name} · ${label(x.slot_date, x.reserve_time)}` : x.code ?? x.ref);
const depositRow = (d) => row(BAD[d.result], `${whoOf(d)}${d.quoted_price ? ` · ${won(d.quoted_price)}` : ""} · ${when(d.at)}`,
  d.result === "received" ? button("입금 확인", () => confirmPay(d)) : button("안내 문구 복사", () => copyText(store.data.texts[["no_seat", "past"].includes(d.result) ? "nospace" : "check"], "안내 문구를 복사했습니다. 카톡 채팅창에 붙여 넣으세요."), "alt"),
  button(["no_seat", "past", "canceled"].includes(d.result) ? "환불·변경 처리 완료" : "처리 완료", async () => { if (await ask({ title: "처리를 끝냈나요?", ok: "네, 끝냈어요", body: ["송금과 손님 안내는 직접 해 주셔야 합니다. 여기서는 할 일 목록에서만 지웁니다."] })) save(null, "POST", "deposits/resolve", { id: d.id }, "처리 완료로 표시했습니다."); }, "alt"));
const regRow = (o) => row("입금 자동 확인 등록 실패", `${whoOf(o)} · ${won(o.quoted_price)} · 은행 앱에서 입금을 확인해 주세요`, button("입금 확인", () => confirmPay(o)));
const WHY = { not_delivered: "손님에게 도착하지 않았어요. 채널을 추가하지 않았거나 차단했을 수 있어요",  not_connected: "카톡 자동 발송이 아직 연결 전이에요", no_target: "발송 정보가 없어 자동으로 보낼 수 없어요", unknown: "보냈는지 확인되지 않았어요. 카톡 채팅창을 먼저 봐 주세요" };
const sendRow = (b) => row(b.status === "manual" ? "확정 안내를 직접 보내 주세요" : b.status === "unknown" ? "메시지 발송 확인 필요" : "메시지 발송 실패", `${whoOf(b)} · ${WHY[b.status === "unknown" ? "unknown" : b.error] ?? `오류 ${b.error ?? ""}`}`, button("확정 문구 복사", () => copyText(b.text, "확정 문구를 복사했습니다. 카톡 채팅창에 붙여 넣으세요.")),
  b.status === "manual" ? null : button("다시 보내기", async (x) => { if (b.status !== "unknown" || await ask({ title: "다시 보낼까요?", danger: true, ok: "다시 보내기", body: ["이미 갔다면 손님이 같은 메시지를 두 번 받고 15원이 한 번 더 듭니다."] })) save(x, "POST", "outbox/retry", { id: b.id }, "다시 보내기를 요청했습니다. 결과는 자동 예약·알림의 최근 확정 메시지에서 확인해 주세요."); }, "alt"), button("직접 보냈어요", (x) => save(x, "POST", "outbox/done", { id: b.id }, "보낸 것으로 표시했습니다."), "alt"));

/* ---------- 오늘 ---------- */
export function todayPage() {
  const { data } = store, d0 = today(), d1 = slotDate(d0, 0), inDay = (o) => (o.slot_date === d0 && o.reserve_time >= "12:00") || (o.slot_date === d1 && o.reserve_time < "06:00"), all = merged(), mine = all.filter(inDay), now = kst(), wait = all.filter((o) => o.status === "pending_payment"), late = wait.filter((o) => o.overdue).length;
  const base = Object.fromEntries(data.slots.map((s) => [s.hour, s.capacity])), caps = { ...base, ...(byDay(data.overrides)[d0] ?? {}) }, free = S().release_overdue === "1";
  const hours = HOURS.map((h) => { const time = `${String(h).padStart(2, "0")}:00`, list = mine.filter((o) => +o.reserve_time.slice(0, 2) === h), held = list.filter((o) => !(free && o.overdue)), past = `${slotDate(d0, h)}T${time}` <= now, left = Math.max(0, (caps[h] ?? 0) - held.length); return { h, list, past, left, cls: list.some((o) => o.status === "pending_payment") ? "w" : list.length ? "f" : !caps[h] ? "x" : "" }; });
  const next = mine.filter((o) => `${o.slot_date}T${o.reserve_time}` > now).sort((a, b) => (`${a.slot_date}${a.reserve_time}` < `${b.slot_date}${b.reserve_time}` ? -1 : 1))[0], talk = talkOf(S()), st = talkState(talk), todo = unready(), warn = [mismatch(), ...health().filter((x) => x.kind === "bad").map((x) => `${x.name}: ${x.text}`)].filter(Boolean), sorted = [...wait].sort((a, b) => ((a.pay_due_at ?? "9") < (b.pay_due_at ?? "9") ? -1 : 1));
  const kpi = (name, value, sub, to) => el("button", { type: "button", className: "card kpi", onclick: () => store.go(to) }, el("span", { textContent: name }), el("b", { textContent: value }), typeof sub === "string" ? el("span", { textContent: sub }) : sub);
  const recent = el("div", {}, sm("불러오는 중입니다.")); history().then((l) => recent.replaceChildren(...(l.length ? l.slice(0, 4).map((h) => row(h.name, `${when(h.at)} · ${h.actor ?? ""}`, button("보기", () => store.go("log"), "alt"))) : [el("p", { className: "empty", textContent: "아직 바꾼 기록이 없습니다." })]))).catch((e) => recent.replaceChildren(sm(e.message)));
  return { sub: `${+now.slice(5, 7)}월 ${+now.slice(8, 10)}일 ${timeText(now.slice(11, 16))} 기준`, actions: [button("예약 직접 등록", () => openForm(), "alt")], body: [...(warn.length ? [el("div", { className: "note" }, ...warn.map((x) => el("p", { textContent: x })))] : []),
    el("div", { className: "grid g4" }, kpi("오늘 예약", `${mine.length}건`, next ? `다음 ${timeText(next.reserve_time)} ${next.name}` : "남은 예약 없음", "orders"), kpi("입금 기다리는 중", `${wait.length}건`, late ? tag(`기한 지남 ${late}건`, "bad") : "기한 지난 예약 없음", "orders"), kpi("오늘 남은 자리", `${hours.filter((x) => !x.past).reduce((n, x) => n + x.left, 0)}자리`, "지금부터 새벽 6시 전까지", "talk"), kpi("손님에게 보이는 상담 상태", t(st.open ? "talk.open" : "talk.closed"), st.manual ? `${when(st.until)}까지 직접 바꿈` : "시간표대로", "talk")),
    el("div", { className: "grid two" }, card("먼저 처리할 일", ...openDeposits().map(depositRow), ...openRegs().map(regRow), ...openSends().map(sendRow), ...sorted.slice(0, 5).map((o) => row(`${o.name}${o.tier ? ` · ${tierName(o.tier)}` : ""}`, `받을 금액 ${won(o.quoted_price)} · ${due(o)}`, button("입금 확인", () => confirmPay(o)), button("취소", () => cancelOrder(o), "alt"))), wait.length > 5 ? link(`입금 기다리는 예약 ${wait.length}건 모두 보기`, () => store.go("orders")) : "", !wait.length && !autoCount() ? el("p", { className: "empty", textContent: "처리할 일이 없습니다." }) : ""), talkCard()),
    el("div", { className: "grid two" }, card("오늘 시간표", el("div", { className: "hours" }, ...hours.map((x) => { const i = el("i", { className: `${x.cls}${x.past ? " past" : ""}`, textContent: hourShort(x.h) }); i.title = `${hourName(x.h)} · ${x.list.length ? x.list.map((o) => `${o.name} ${o.status === "confirmed" ? "확정" : "입금 대기"}`).join(", ") : caps[x.h] ? "비어 있음" : "휴무"}`; i.setAttribute("aria-label", i.title); i.setAttribute("role", "img"); return i; })), el("div", { className: "legend" }, el("span", { textContent: "진한 칸: 확정" }), el("span", { textContent: "노란 칸: 입금 대기" }), el("span", { textContent: "연한 칸: 비어 있음" }), el("span", { textContent: "빗금: 휴무" }))), card("최근 변경", recent)),
    todo.length ? card(`정식 오픈 전에 바꿀 것 ${todo.length}개`, ...todo.map((x) => row(x.name, x.why.length > 80 ? `${x.why.slice(0, 80)}…` : x.why, button("열기", () => store.go(x.to), "alt")))) : ""] };
}

/* ---------- 연결 상태 ---------- */
// 정상: 마지막 성공이 실패보다 나중. 끊김: 마지막이 실패. 설정 안 됨: 비밀값이 없음
export function health() {
  const { health: h, auto: { secrets: k } } = store.data, s = S(), at = (n, f) => (h[n]?.[f] ? utc(h[n][f]) : 0);
  const of = (id, name, on, idle) => { const ok = at(id, "last_ok_at"), bad = at(id, "last_fail_at"); return !on ? { id, name, kind: "mutd", state: "설정 안 됨", text: "아직 연결 전이에요." } : bad > ok ? { id, name, kind: "bad", state: "끊김", text: `${when(h[id].last_fail_at)}에 실패했어요. (${h[id].last_error ?? ""})` } : ok ? { id, name, kind: "ok", state: "정상", text: `마지막 성공 ${when(h[id].last_ok_at)}` } : { id, name, kind: "warn", state: "확인 전", text: idle }; };
  const ids = ["discord_guild_id", "discord_admin_channel_id", "discord_admin_role_id"].every((x) => s[x]), cron = at("cron", "last_ok_at");
  return [of("kakao_skill", "챗봇 예약 접수", k.kakao_skill, "아직 들어온 챗봇 예약이 없어요."), of("kakao_event", "카톡 확정 메시지", k.kakao_event, "아직 보낸 메시지가 없어요. 시험 예약 1건으로 확인해 주세요."), of("payaction", "입금 자동 확인", k.payaction, "아직 확인된 입금이 없어요."),
    of("discord_send", "디스코드 예약 알림", k.discord_send && ids, "아직 보낸 알림이 없어요."), of("discord_command", "디스코드 직원 명령", k.discord_command && ids, "아직 받은 명령이 없어요."),
    cron && Date.now() - cron > 30 * 60e3 ? { id: "cron", name: "미입금 알림 자동 실행", kind: "bad", state: "끊김", text: `${when(h.cron.last_ok_at)} 뒤로 멈춰 있어요. 담당자에게 알려 주세요.` } : of("cron", "미입금 알림 자동 실행", !!cron, ""), of("unpaid_webhook", "미입금 알림 보내기", at("unpaid_webhook", "last_ok_at") || at("unpaid_webhook", "last_fail_at"), "")];
}
const badge = (x) => tag(x.state, x.kind);

/* ---------- 자동 예약·알림 ---------- */
export function autoPage() {
  const s = S(), { auto, test } = store.data, h = Object.fromEntries(health().map((x) => [x.id, x])), on = s.auto_confirm === "1", jobs = [...openDeposits().map(depositRow), ...openRegs().map(regRow), ...openSends().map(sendRow)], acc = [s.pay_bank, s.pay_account, s.pay_holder].filter(Boolean);
  const HELP = { ok: "카톡과 입금 확인이 잘 연결되어 있습니다.", bad: "연결이 잠깐 끊겼어요. 지금 들어오는 입금은 은행 앱에서 보고 직접 '입금 확인'을 눌러 주세요.", mutd: "아직 연결 전이에요. 자동 예약을 쓰시려면 담당자에게 연결을 요청해 주세요.", warn: "연결됐지만 아직 한 번도 확인하지 못했어요. 시험 예약 1건을 넣어 보세요." };
  const worst = ["bad", "mutd", "warn", "ok"].find((k) => [h.kakao_skill, h.kakao_event, h.payaction].some((x) => x.kind === k));
  const change = async () => { const bank = input(s.pay_bank, "text", { maxLength: 40 }), num = input(s.pay_account, "text", { inputMode: "numeric", maxLength: 30 }), who = input(s.pay_holder, "text", { maxLength: 40 });
    const ok = await ask({ title: "입금 계좌 변경", danger: true, ok: "계좌 바꾸기", check: "계좌번호와 예금주를 은행 앱에서 다시 확인했습니다", body: [note("계좌를 바꾸면 새 예약부터 바뀐 계좌가 안내됩니다. 이미 예전 계좌를 받은 손님의 입금이 끝날 때까지 예전 계좌를 닫지 마세요."), test ? note("지금은 로그인 없는 테스트 사이트입니다. 실제 계좌를 넣지 마세요.") : "", field("은행", bank), field("계좌번호", num, "숫자와 -만 쓸 수 있습니다."), field("예금주", who), sm("세 칸을 모두 비우면 챗봇이 계좌를 안내하지 않습니다. 바꾸면 디스코드에도 알림이 갑니다.")] });
    if (ok) saveSettings(null, { pay_bank: bank.value, pay_account: num.value, pay_holder: who.value }, "입금 계좌를 바꿨습니다. 새 예약부터 안내됩니다."); };
  const flip = async () => { if (await ask(on ? { title: "자동 확정을 끌까요?", ok: "끄기", body: ["예약은 그대로 받고, 확정만 직접 누르게 됩니다. 손님 안내도 '확인한 뒤 확정'으로 바뀝니다."] } : { title: "자동 확정을 켤까요?", ok: "켜기", check: "1~2주 동안 입금 알림과 실제 입금이 모두 같았습니다", body: ["켜면 입금 확인과 예약 확정이 자동으로 진행돼요. 접수번호 끝 4자리와 금액이 모두 맞을 때만 확정합니다."] })) saveSettings(null, { auto_confirm: on ? "0" : "1" }, on ? "자동 확정을 껐습니다. 들어오는 입금은 직접 확인해 주세요." : "자동 확정을 켰습니다."); };
  const STATE = { queued: ["보내는 중", "warn"], sending: ["도착 확인 중", "warn"], sent: ["보냄", "ok"], failed: ["실패", "bad"], unknown: ["확인 필요", "warn"], manual: ["직접 보내기", "warn"] };
  return { body: [card("자동 확정", el("p", { className: "big" }, el("span", { className: `dot ${on ? "on" : ""}` }), on ? "켜져 있음" : "꺼져 있음"), sm("켜면 입금 확인과 예약 확정이 자동으로 진행돼요. 이상할 때 끄면 예약은 그대로 받고 확정만 직접 누를 수 있어요."), auto.secrets.payaction || on ? button(on ? "자동 확정 끄기" : "자동 확정 켜기", flip, on ? "red" : "") : note("입금 자동 확인을 연결하기 전에는 켤 수 없습니다. 지금은 은행 앱을 보고 '입금 확인'을 누르면 예약이 확정됩니다. 쓸지 말지는 사용 설명서의 '사장님이 정하실 것 4번'을 봐 주세요.")),
    card(`지금 처리할 일 ${jobs.length}개`, ...(jobs.length ? [...(openDeposits().length ? [sm("입금 확인 필요: 입금 금액이나 입금자명이 예약과 달라요. 은행 앱에서 확인한 뒤 확정하거나 손님께 안내해 주세요.")] : []), ...(openSends().length ? [sm("메시지 발송 실패: 예약은 확정됐지만 카톡 안내가 안 갔어요. 손님이 채널을 추가했는지 확인하고, 문구를 복사해 직접 보내 주세요.")] : []), ...jobs] : [el("p", { className: "empty", textContent: "처리할 일이 없습니다." })]), note("이름이나 금액이 다르게 들어온 입금은 여기에 자동으로 뜨지 않습니다. 은행 앱을 함께 봐 주세요.")),
    card("연결 상태", note(HELP[worst]), el("ol", { className: "flow" }, ...[["챗봇 접수", h.kakao_skill], ["입금 안내", auto.account ? { kind: "ok", state: "안내 중" } : { kind: "mutd", state: "계좌 없음" }], ["입금 확인", h.payaction.kind === "mutd" ? { kind: "warn", state: "직접 확인" } : h.payaction], ["예약 확정", on ? { kind: "ok", state: "자동" } : { kind: "warn", state: "버튼으로" }], ["카톡 발송", h.kakao_event.kind === "mutd" ? { kind: "warn", state: "직접 보내기" } : h.kakao_event]].map(([n, x]) => el("li", {}, el("b", { textContent: n }), badge(x)))), sm("시험하는 방법: 챗봇에서 시험 예약 1건 → 여기서 '입금 확인' → 카톡 도착 확인 → 예약 취소. 메시지 1건에 15원(부가세 별도)이 듭니다.")),
    el("div", { className: "grid two" }, card("입금 계좌", acc.length === 3 ? el("p", { className: "big", textContent: `${s.pay_bank} ${s.pay_account}` }) : el("p", { className: "empty", textContent: "아직 계좌가 없습니다. 챗봇은 계좌 대신 접수번호만 안내합니다." }), acc.length === 3 ? sm(`예금주 ${s.pay_holder}`) : "", acc.length === 3 && !auto.account ? note("'꼭 확인하세요'에 테스트 문구가 남아 있어 챗봇이 아직 계좌를 안내하지 않습니다.") : "", button("계좌 변경", change, "alt")),
      card("이번 달 카톡 메시지", el("p", { className: "big", textContent: `${auto.sent}건 · 약 ${Math.round(auto.sent * 16.5).toLocaleString("ko-KR")}원` }), sm("1건 15원에 부가세를 더한 예상값입니다. 직접 보낸 것으로 표시한 건도 셉니다. 정확한 금액과 잔액은 카카오 비즈니스에서 확인하세요."), el("a", { className: "btn alt", href: "https://business.kakao.com/", target: "_blank", rel: "noopener", textContent: "카카오 비즈니스 열기" }))),
    card("손님에게 보내는 글", ...[["chatbot.deposit", "입금 안내 (자동 확정 켰을 때)"], ["chatbot.deposit_manual", "입금 안내 (자동 확정 껐을 때)"], ["confirm.copy", "예약 확정"], ["chatbot.check", "확인이 필요한 입금"], ["chatbot.nospace", "예약 시간이 지났거나 자리가 찬 경우"]].map(([k, n]) => row(n, (readCopy(S())[k] ?? COPY[k]).split("\n")[0], button("글 바꾸기", () => store.go(`copy:${k}`), "alt")))),
    card("최근 확정 메시지", ...(auto.outbox.length ? auto.outbox.slice(0, 10).map((b) => row(whoOf(b), when(b.sent_at ?? b.created_at), tag(...STATE[b.status]))) : [el("p", { className: "empty", textContent: "챗봇 예약을 확정하면 여기에 보입니다." })]))] };
}

/* ---------- 연결·로그인 ---------- */
export function linkPage() {
  const s = S(), { test, login } = store.data, h = Object.fromEntries(health().map((x) => [x.id, x])), url = input(s.kakao_url, "url", { placeholder: "https://pf.kakao.com/_채널" }), [g, c, r] = ["discord_guild_id", "discord_admin_channel_id", "discord_admin_role_id"].map((k) => input(s[k], "text", { inputMode: "numeric", maxLength: 20 }));
  const saveUrl = async (b) => { const v = url.value.trim(); if (!v && !(await ask({ title: "카톡 주소를 비울까요?", danger: true, ok: "비우기", body: ["손님 화면의 카카오톡 버튼이 모두 사라집니다."] }))) return; saveSettings(b, { kakao_url: v }, "카톡 채널 주소를 바꿨습니다. 1분 뒤 휴대폰에서 버튼을 눌러 확인해 주세요."); };
  const saveIds = async (b) => { const v = { guild: g.value.trim(), channel: c.value.trim(), role: r.value.trim(), _revs: store.data.revs }; if (!v.guild && !v.channel && !v.role) { if (!(await ask({ title: "디스코드 연결을 끊을까요?", danger: true, ok: "연결 끊기", body: ["직원 명령과 예약 알림이 모두 멈춥니다."] }))) return; v.disconnect = true; } save(b, "PUT", "discord", v, v.disconnect ? "디스코드 연결을 끊었습니다." : "확인하고 저장했습니다. 디스코드에 온 시험 알림의 '연결 확인'을 눌러 주세요."); };
  const secret = (name, id, how) => row(name, `${h[id].text} ${how}`, badge(h[id]));
  return { body: [test ? note("지금은 로그인 없이 열리는 테스트 사이트입니다. 주소를 아는 사람은 누구나 바꿀 수 있으니 실제 계좌, 실제 채널 정보를 넣지 마세요.") : "",
    el("div", { className: "grid two" }, card("카카오톡 채널", field("채널 주소", url, "https://pf.kakao.com/ 으로 시작하는 주소만 저장됩니다."), el("div", { className: "seg" }, button("새 창에서 열어 보기", () => { if (/^https:\/\/pf\.kakao\.com\//.test(url.value.trim())) window.open(url.value.trim(), "_blank", "noopener"); else toast("https://pf.kakao.com/ 으로 시작하는 주소를 넣어 주세요."); }, "alt"), button("저장", saveUrl)), sm("채널 이름(@…)도 바뀌었다면 문구 바꾸기에서 함께 고쳐 주세요."), link("푸터의 채널 이름 바꾸기", () => store.go("copy:common.footer_4"))),
      card("디스코드 (직원 전용)", field("서버 ID", g), field("관리자 채널 ID", c), field("직원 역할 ID", r), sm("17~20자리 숫자 3개입니다. 저장을 누르면 봇이 서버·채널·역할을 확인하고 시험 알림을 보냅니다. 하나라도 틀리면 저장하지 않고 예전 연결을 지킵니다."), button("확인하고 저장", saveIds))),
    card("연결 상태", secret("디스코드 예약 알림", "discord_send", ""), secret("디스코드 직원 명령", "discord_command", ""), row("미입금 알림", `${h.cron.kind === "bad" ? h.cron.text : h.unpaid_webhook.text} 시험을 요청하면 최대 10분 안에 알림이 옵니다.`, badge(h.cron.kind === "bad" ? h.cron : h.unpaid_webhook), button(store.data.health.unpaid_webhook?.requested_at ? "시험 요청됨" : "시험 요청", (b) => save(b, "POST", "webhook-test", {}, "시험을 요청했습니다. 최대 10분 안에 디스코드로 알림이 옵니다."), "alt")), secret("챗봇 예약 접수", "kakao_skill", ""), secret("카톡 확정 메시지", "kakao_event", ""), secret("입금 자동 확인", "payaction", ""), sm("API 키, 봇 토큰, 웹훅 주소는 안전을 위해 이 화면에 넣거나 보여 주지 않습니다. 바뀌면 담당자에게 요청해 주세요.")),
    card("관리자 로그인", row("지금 로그인한 계정", test ? "테스트 모드 (로그인 없음)" : login), note("로그인 이메일은 항상 2개 이상 두세요. 하나뿐이면 그 메일을 못 쓸 때 관리자에 들어올 수 없습니다. 새 이메일로 로그인되는 것을 확인한 뒤 예전 이메일을 지웁니다."), link("이메일 바꾸는 방법 보기", () => store.go("help:g4")))] };
}

/* ---------- 변경 기록·되돌리기 ---------- */
const KEYS = { kakao_url: "카톡 채널 주소", terms_text: "이용약관", privacy_text: "개인정보 처리방침", biz_text: "사업자 정보", hours_text: "예전 운영시간 글", contact_text: "상담 및 문의", pay_text: "입금 안내", unpaid_text: "미입금 주문 안내", risk_text: "꼭 확인하세요", service_text: "서비스 소개", mvp_text: "MVP혜택 나머지 글", mvp_json: "MVP 등급별 혜택", guide_json: "캐릭터 말풍선", qna_json: "QnA", qna_text: "예전 QnA", stats_json: "예전 숫자 실적", agree_text: "신청서 확인 항목", pay_due_hours: "입금 기한(시간)", release_overdue: "기한 지난 자리 풀기", auto_confirm: "자동 확정", pay_bank: "입금 은행", pay_account: "입금 계좌번호", pay_holder: "예금주", share_image: "카톡 미리보기 사진", talk_json: "상담·작업 시간과 상담 상태", discord_guild_id: "디스코드 서버 ID", discord_admin_channel_id: "디스코드 관리자 채널 ID", discord_admin_role_id: "디스코드 직원 역할 ID", voucher_monthly_cap: "상품권 월 한도" };
const GROUP = { copy_common: "전체 공통", copy_meta: "창 제목·카톡 미리보기", copy_home: "메인", copy_chatbot: "챗봇", copy_notfound: "없는 주소" }, KIND = { price: "요금·단가", slots: "매일 받는 자리 수", override: "날짜별 자리 수", notice: "공지", popup: "팝업" };
const keyName = (k) => KEYS[k] ?? (k.startsWith("copy_") ? `문구 · ${GROUP[k] ?? META[Object.keys(META).find((x) => x.startsWith(`${k.slice(5)}.`))]?.[0] ?? k}` : k);
const short = (v) => (v.length > 160 ? `${v.slice(0, 160)}…` : v), ON = { 0: "끔", 1: "켬" };
// 되돌리면 어떤 값이 되는지 한 줄로 보여 준다
function told(h) {
  if (h.value === null) return h.source === "settings" ? "아직 저장한 적이 없던 때 (기본값)" : h.kind === "override" ? "기본 자리 수" : "등록하기 전 (되돌리면 이 글이 내려갑니다)";
  if (h.source === "settings") { if (["release_overdue", "auto_confirm"].includes(h.key)) return ON[h.value] ?? h.value; if (h.key === "talk_json") { const v = talkOf({ talk_json: h.value }); return `상담 ${timeText(v.talk.start)}~${timeText(v.talk.end)}${v.work ? `, 작업 ${timeText(v.work.start)}~${timeText(v.work.end)}` : ""} · ${v.mode === "auto" ? "시간표대로" : v.mode === "open" ? "직접 상담 가능" : "직접 상담 불가"}`; }
    if (h.key.startsWith("copy_")) { const x = Object.entries(readCopy({ [h.key]: h.value }, [h.key])); return x.length ? short(x.map(([, v]) => (Array.isArray(v) ? v.map((y) => y.name).join(", ") : `'${v}'`)).join(" / ")) : "모두 기본 문구"; } return short(h.value) || "(비어 있음)"; }
  const v = JSON.parse(h.value); return h.kind === "price" ? v.tiers.map((x) => `${x.name} ${x.voucher_per_10k}/${x.cash_per_10k}`).join(", ") + ` · 한도 ${won(+v.cap)}` : ["slots", "override"].includes(h.kind) ? short(v.map((x) => `${hourName(x.hour)} ${x.capacity || "휴무"}`).join(", ")) : `'${v.title}'${(v.published ?? v.visible) ? " (보임)" : " (숨김)"}`;
}
export const history = async () => (await api("GET", "history")).map((h) => ({ ...h, name: h.source === "settings" ? keyName(h.key) : `${KIND[h.kind]}${h.kind === "override" ? ` ${h.ref}` : ""}` }));
async function back(h) {
  const body = [`${h.name}을(를) ${when(h.at)}에 바꾸기 전 값으로 돌립니다.`, el("p", { className: "quote", textContent: told(h) })];
  if (h.key?.startsWith("copy_")) body.push(note("그 뒤에 이 화면 묶음에서 바꾼 다른 문구도 함께 그때 값으로 돌아갑니다."));
  if (h.kind === "price") { const list = store.data.orders.filter((o) => o.status === "pending_payment"); body.push(note(`이미 받은 예약 금액은 바뀌지 않습니다.${list.length ? " 입금을 기다리는 아래 예약의 금액을 확인해 주세요." : ""}`), el("ul", {}, ...list.slice(0, 10).map((o) => el("li", { textContent: `${o.name} · ${label(o.slot_date, o.reserve_time)} · ${won(o.quoted_price)}` })))); }
  if (["slots", "override"].includes(h.kind)) body.push(note("이미 받은 예약은 취소되지 않고, 새 예약만 바뀐 자리 수를 따릅니다."));
  if (/^(pay_|kakao_url|discord_)/.test(h.key ?? "")) body.push(note("돈이나 손님 연락이 가는 곳이 바뀝니다. 값이 맞는지 꼭 확인해 주세요."));
  if (await ask({ title: "이전 값으로 되돌릴까요?", ok: "되돌리기", body })) undo([{ source: h.source, id: h.id }]);
}
let logTab = "back";
export function logPage() {
  const box = el("div", {}, sm("불러오는 중입니다.")), fail = (e) => box.replaceChildren(el("p", { className: "empty", textContent: e.message }));
  if (logTab === "back") history().then((l) => box.replaceChildren(...(l.length ? l.map((h) => row(h.name, el("div", {}, sm(`${when(h.at)} · ${h.actor ?? ""}`), el("p", { className: "quote", textContent: `바꾸기 전: ${told(h)}` })), button("이 전으로 되돌리기", () => back(h), "alt"))) : [el("p", { className: "empty", textContent: "아직 바꾼 기록이 없습니다." })])), fail);
  else api("GET", "audit").then((l) => box.replaceChildren(...(l.length ? l.map((r) => { const cells = [["시각", when(r.at)], ["누가", r.actor], ["대상", (r.code ?? "").replace(/^문구·연결 (\w+)$/, (m, k) => keyName(k))], ["바꾸기 전", r.before || "-"], ["바꾼 뒤", r.after || "-"]]; return el("dl", { className: "log" }, ...cells.flatMap(([k, v]) => { const d = el("dd", { textContent: v }); d.dataset.label = k; return [el("dt", { textContent: k }), d]; })); }) : [el("p", { className: "empty", textContent: "아직 기록이 없습니다." })])), fail);
  const pick = el("div", { className: "seg" }, ...[["back", "되돌리기"], ["all", "모든 기록 (최근 100건)"]].map(([v, n]) => { const b = el("button", { type: "button", textContent: n, onclick: () => { logTab = v; store.draw(); } }); b.setAttribute("aria-pressed", v === logTab); return b; }));
  return { body: [el("div", { className: "tools" }, pick), note("내가 하지 않은 변경, 특히 계좌·카톡 주소·단가가 바뀌어 있으면 로그인 이메일부터 확인하세요. 항목마다 최근 20번까지 되돌릴 수 있고, 예약 취소는 되돌릴 수 없습니다."), card("", box)] };
}

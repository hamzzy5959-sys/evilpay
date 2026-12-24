import { $, el, won, day, toast } from "./common.js";
import { label, kst } from "./rules.js";
import { AGREE_DEFAULT } from "./apply-form.js";
import { renderMvp, MVP_TEMPLATE, MVP_MAX } from "./mvp.js";
let data, tab = "예약";
const view = $("#view");

async function api(method, path, body) {
  let r; try { r = await fetch(`/api/admin/${path}`, { method, headers: body && !(body instanceof Blob) ? { "content-type": "application/json" } : {}, body: body instanceof Blob ? body : body && JSON.stringify(body), redirect: "manual" }); }
  catch { throw new Error("연결이 끊겼습니다. 인터넷을 확인하고 다시 저장하세요."); }
  if (r.type === "opaqueredirect" || r.status === 403) throw new Error("로그인이 끝났습니다. 새 탭에서 /admin을 열어 로그인한 뒤 다시 저장하세요.");
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
// 저장에 실패하면 화면을 다시 그리지 않아 작성 중인 내용이 남는다
async function save(btn, method, path, body, done) {
  btn.disabled = true;
  try { await api(method, path, typeof body === "function" ? await body() : body); data = await api("GET", "all"); draw(); toast(done); }
  catch (e) { toast(e.message); } finally { btn.disabled = false; }
}
const button = (text, onclick, alt) => { const b = el("button", { type: "button", className: `btn${alt ? " alt" : ""}`, textContent: text }); b.onclick = () => onclick(b); return b; };
const field = (name, input, full) => el("label", { className: full ? "full" : "" }, el("span", { textContent: name }), input);
const input = (value = "", type = "text", more = {}) => el("input", { type, value: value ?? "", ...more });
const area = (value = "") => el("textarea", { value: value ?? "" });
const check = (text, on) => { const i = el("input", { type: "checkbox", checked: !!on }); return { i, node: el("label", {}, i, text) }; };
const select = (list, value) => el("select", {}, ...list.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === (value ?? "") })));
const table = (heads, rows, none) => rows.length ? el("div", { className: "scroll" }, el("table", { className: "grid" }, el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", { textContent: h })))),
  el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c, i) => { const td = el("td", {}, el("div", {}, ...[].concat(c ?? "-"))); td.dataset.label = heads[i]; return td; })))))) : el("p", { className: "empty", textContent: none });
const h = (t) => el("h2", { textContent: t });
const STATUS = { pending_payment: "입금확인중", confirmed: "예약확정", canceled: "취소" }, SRC = { kakao: "챗봇", discord: "디스코드", admin: "관리자" };

function orderForm(o) {
  const name = input(o?.name, "text", { maxLength: 20, disabled: !!o }), date = input(o?.slot_date ?? kst().slice(0, 10), "date"), time = input(o?.reserve_time ?? "20:00", "time"),
    amount = input(o ? o.amount / 1e4 : "", "number", { min: 1 }), tier = select([["", "선택 안 함"], ...data.tiers.map((t) => [t.name, t.name])], o?.tier), pay = select([["", "선택 안 함"], ["voucher", "상품권"], ["normal", "현금"]], o?.pay_type),
    paid = check("입금 확인됨 (바로 확정)"), sep = check("별도 건 (같은 이름 허용)");
  const body = () => ({ code: o?.code, name: name.value, date: date.value, time: time.value, amount: Math.round(amount.value * 1e4), tier: tier.value, pay_type: pay.value, paid: paid.i.checked, separate: sep.i.checked });
  return el("div", { className: "form" }, field("예약자명 (닉네임)", name), field("날짜 (새벽은 다음 날짜)", date), field("시간", time), field("신청 금액 (만원)", amount), field("등급", tier), field("충전 방법", pay),
    o ? null : el("div", { className: "full checks" }, paid.node, sep.node),
    el("div", { className: "full btns" }, button(o ? "변경 저장" : "예약 등록", (b) => save(b, o ? "PUT" : "POST", "orders", body, o ? "예약을 변경했습니다." : "예약을 등록했습니다.")), o ? button("닫기", draw, true) : null));
}
const act = (o, ok = "입금 확인") => [o.status === "confirmed" ? null : button(ok, (b) => save(b, "POST", "orders/confirm", { code: o.code }, "입금을 확인하고 예약을 확정했습니다.")),
  button("변경", () => { view.replaceChildren(h(`${o.code} 변경`), orderForm(o)); }, true),
  button("취소", (b) => confirm(`${o.name} ${label(o.slot_date, o.reserve_time)} 예약을 취소할까요?`) && save(b, "POST", "orders/cancel", { code: o.code }, "예약을 취소했습니다."), true)].filter(Boolean);

function pictures(keys) {
  const list = [...keys], box = el("div", { className: "thumbs" });
  const paint = () => box.replaceChildren(...list.map((k, i) => el("figure", {}, el("img", { src: `/img/${k}`, alt: `사진 ${i + 1}` }), button("삭제", () => { list.splice(i, 1); paint(); }))));
  const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: true });
  file.onchange = async () => { for (const f of file.files) try { list.push((await api("POST", "images", await shrink(f))).key); paint(); } catch (e) { toast(e.message); } file.value = ""; };
  paint(); return { list, node: el("div", { className: "full" }, field("사진 (저장을 눌러야 반영됩니다)", file), box) };
}
async function shrink(f) { // 올리기 전에 긴 변 1600px로 줄여 저장 공간을 아낀다
  let img; try { img = await createImageBitmap(f); } catch { throw new Error("열 수 없는 사진입니다. JPG, PNG, WEBP로 올리세요."); }
  const r = Math.min(1, 1600 / Math.max(img.width, img.height)), c = el("canvas", { width: Math.round(img.width * r), height: Math.round(img.height * r) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = (type) => new Promise((ok) => c.toBlob(ok, type, 0.85));
  const webp = await blob("image/webp");
  return webp?.type === "image/webp" ? webp : blob("image/jpeg"); // 아이폰 사파리는 webp 대신 큰 PNG를 만들어 5MB를 넘길 수 있다
}
function noticeForm(n) {
  const title = input(n?.title, "text", { maxLength: 120 }), body = area(n?.body), pin = check("상단 고정", n?.pinned), pub = check("노출", n?.published ?? 1), pics = pictures(n?.images ?? []);
  view.replaceChildren(h(n ? "공지 수정" : "공지 등록"), el("div", { className: "form" }, field("제목", title, true), field("내용", body, true), pics.node, el("div", { className: "full" }, pub.node, " ", pin.node),
    el("div", { className: "full btns" }, button("저장", (b) => save(b, n ? "PUT" : "POST", "notices", () => ({ id: n?.id, title: title.value, body: body.value, pinned: pin.i.checked, published: pub.i.checked, images: pics.list }), "공지를 저장했습니다.")), button("닫기", draw, true))));
}
function popupForm(p) {
  const title = input(p?.title, "text", { maxLength: 80 }), body = area(p?.body), on = check("노출", p?.visible), pics = pictures(p?.r2_key ? [p.r2_key] : []);
  view.replaceChildren(h(p ? "팝업 수정" : "팝업 등록"), el("div", { className: "form" }, field("제목", title, true), field("내용", body, true), pics.node, el("p", { className: "full lead", textContent: "사진은 마지막에 올린 1장만 씁니다." }), el("div", { className: "full" }, on.node),
    el("div", { className: "full btns" }, button("저장", (b) => save(b, p ? "PUT" : "POST", "popups", () => ({ id: p?.id, title: title.value, body: body.value, visible: on.i.checked, image: pics.list.at(-1) }), "팝업을 저장했습니다.")), button("닫기", draw, true))));
}
// MVP혜택 편집기: 예전 텍스트 형식도, 직접 쓴 HTML·CSS도 저장할 수 있고 저장 전에 카드 모양을 실시간으로 보여 준다
function mvpEditor(title, ta) {
  ta.classList.add("mvp-src"); ta.spellcheck = false;
  const box = el("div", { className: "mvp-body mvp-preview", id: "mvpPreview" }), count = el("span", { className: "mvp-count" });
  const live = el("input", { type: "checkbox", checked: true, id: "mvpLive" }), liveLabel = el("label", { className: "mvp-live", htmlFor: "mvpLive" }, live, "실시간 미리보기");
  const tally = () => { count.textContent = `${ta.value.length.toLocaleString("ko-KR")} / ${MVP_MAX.toLocaleString("ko-KR")}자`; count.classList.toggle("over", ta.value.length > MVP_MAX); };
  const paint = () => { tally(); box.innerHTML = renderMvp(ta.value) || '<p class="mvp-lead">미리보기에 표시할 내용이 없습니다.</p>'; };
  let timer; ta.addEventListener("input", () => { tally(); if (!live.checked) return; clearTimeout(timer); timer = setTimeout(paint, 200); });
  const loadTemplate = () => { if (!ta.value.trim() || ta.value.trim() === MVP_TEMPLATE.trim() || confirm("입력 중인 MVP혜택 문구를 시안 기본 템플릿으로 바꿀까요?")) { ta.value = MVP_TEMPLATE; paint(); } };
  paint();
  return el("div", { className: "full mvp-edit" },
    el("label", { className: "mvp-label" }, el("span", { textContent: title }), ta),
    el("div", { className: "mvp-tools" }, button("시안 기본 템플릿 불러오기", loadTemplate), button("미리보기", paint, true), liveLabel, count),
    el("p", { className: "mvp-help lead", textContent: "예전 텍스트 형식([실버] 30만 캐시 / · 항목 / [모든 등급 공통] / [꼭 확인해 주세요])을 저장하면 등급별 카드로 바꿔 그립니다. HTML(<div>, <ul>, <style> 등)을 직접 쓰면 그 HTML·CSS를 그대로 적용합니다. '시안 기본 템플릿 불러오기'로 카드형 기본본을 넣을 수 있습니다." }),
    box);
}
const steps = (list) => el("ol", { className: "howto" }, ...list.map((t) => el("li", { textContent: t })));
// 탭을 하는 일에 따라 묶고, 탭을 열면 맨 위에 무엇을 하는 곳인지 먼저 보여 준다
const GROUPS = [["매일 확인", ["예약", "미입금"]], ["예약 규칙", ["단가", "시간·정원"]], ["손님 화면", ["공지", "팝업", "문구·연결"]]];
const ABOUT = {
  예약: "카톡 상담으로 받은 예약을 직접 등록하고, 들어온 예약의 날짜·금액을 바꾸거나 취소하는 곳입니다. 입금 여부만 빠르게 볼 때는 미입금 탭을 쓰세요.",
  미입금: "아직 입금하지 않은 예약만 모아 보고, 입금이 들어오면 확정하는 곳입니다. 입금을 몇 시간 기다릴지는 아래 '입금 기한 설정'에서 정합니다. 받을 금액은 단가 탭에서 바꿉니다.",
  단가: "견적 금액을 계산하는 기준을 정하는 곳입니다. 저장하면 손님 견적과 가격안내에 반영되고, 이미 접수된 예약의 입금할 금액은 바뀌지 않습니다.",
  "시간·정원": "한 시간에 예약을 몇 건까지 받을지 정하는 곳입니다. 위는 매일 쓰는 기본 정원, 아래는 특정 날짜만 다르게 받거나 쉬는 설정입니다.",
  공지: "공지사항 메뉴에 올라가는 글과 사진을 관리하는 곳입니다. '노출'을 끄면 손님에게 보이지 않습니다.",
  팝업: "손님이 사이트에 들어오면 바로 뜨는 안내 창을 관리하는 곳입니다. '노출' 상태인 팝업만 뜹니다.",
  "문구·연결": "사이트 곳곳에 보이는 안내 문구와 카카오톡·디스코드 연결을 바꾸는 곳입니다. 여기 문구를 바꿔도 단가나 입금 기한 같은 실제 설정은 바뀌지 않습니다.",
};
const TABS = {
  예약: () => [h("예약 등록"), orderForm(), h("예약 목록"), table(["일시", "예약자", "등급", "신청 금액", "입금할 금액", "상태", "출처", ""], data.orders.filter((o) => o.status !== "canceled").map((o) =>
    [label(o.slot_date, o.reserve_time), o.name, o.tier, won(o.amount), o.quoted_price ? won(o.quoted_price) : "미입력", STATUS[o.status], SRC[o.source], act(o)]), "예정된 예약이 없습니다. 위에서 등록하세요.")],
  미입금: () => { const s = data.settings, hours = input(s.pay_due_hours, "number", { min: 1, max: 72 }), rel = select([["0", "자리를 계속 잡아 둠"], ["1", "자리를 풀어 다른 손님이 예약할 수 있게 함"]], s.release_overdue);
    const due = (o) => { const t = o.pay_due_at ? kst(Date.parse(`${o.pay_due_at.replace(" ", "T")}Z`)) : null, at = t ? `${+t.slice(5, 7)}/${+t.slice(8, 10)} ${t.slice(11, 16)}까지` : "기한 없음"; return o.overdue ? el("span", { className: "late", textContent: `${at} (지남)` }) : at; };
    const line = (o) => `${o.code} / ${o.name} / ${label(o.slot_date, o.reserve_time)} / ${o.quoted_price ? won(o.quoted_price) : "금액 미입력"}${o.overdue ? " / 입금 기한 지남" : ""}`;
    return [h(`입금 기다리는 예약 ${data.unpaid.length}건`), steps(["통장이나 상품권으로 실제 입금이 들어왔는지 확인합니다.", "들어왔으면 '입금 확인'을 누릅니다. 예약이 확정되고 이 목록에서 빠집니다.", "입금하지 않기로 한 손님은 '취소'를 누릅니다. 기한이 지나도 자동으로 취소되지 않습니다."]),
      el("div", { className: "btns", style: "margin-bottom:16px" }, button("목록 복사", async () => { try { await navigator.clipboard.writeText(data.unpaid.map(line).join("\n")); toast("미입금 목록을 복사했습니다."); } catch { toast("복사하지 못했습니다. 엑셀로 내려받으세요."); } }), el("a", { className: "btn alt", href: "/api/admin/unpaid.csv", textContent: "엑셀 내려받기" })),
      table(["접수번호", "예약자", "예약 일시", "입금할 금액", "입금 기한", ""], data.unpaid.map((o) => [o.code, o.name, label(o.slot_date, o.reserve_time), o.quoted_price ? won(o.quoted_price) : "미입력", due(o), act({ ...data.orders.find((x) => x.code === o.code), ...o, status: "pending_payment" })]), "입금을 기다리는 예약이 없습니다."),
      h("입금 기한 설정"), el("p", { className: "lead", textContent: "위 목록의 '입금 기한'을 정하는 규칙입니다. 기한 시간은 저장한 뒤 새로 들어온 예약부터, 기한이 지난 예약의 자리 처리는 지금 있는 예약에도 바로 적용됩니다." }),
      el("div", { className: "form" }, field("접수 후 몇 시간 안에 입금 (1~72)", hours), field("기한이 지난 예약의 자리", rel)),
      el("div", { className: "act" }, button("입금 기한 저장", (b) => save(b, "PUT", "settings", () => ({ pay_due_hours: hours.value, release_overdue: rel.value }), "입금 기한 설정을 저장했습니다.")))]; },
  단가: () => { const rows = data.tiers.map((t) => ({ t, target: input(t.target_amount / 1e4, "number", { min: 1, step: 1 }), vr: input(t.voucher_per_10k, "number", { min: 1, max: 10000 }), cr: input(t.cash_per_10k, "number", { min: 1, max: 10000 }) }));
    const cap = input(data.settings.voucher_monthly_cap ? data.settings.voucher_monthly_cap / 1e4 : "", "number", { min: 0, placeholder: "0 = 상품권 받지 않음" });
    return [h("등급별 단가 · 필요 충전 금액"), el("p", { className: "lead", textContent: "필요 충전 금액은 만원 단위, 단가는 1만원당 금액(1~10,000원)입니다. 잘못된 값이 하나라도 있으면 저장되지 않습니다." }),
      table(["등급", "필요 충전 (만원)", "상품권 단가 (원/만원)", "현금 단가 (원/만원)"], rows.map((r) => [r.t.name, r.target, r.vr, r.cr]), ""),
      el("div", { className: "form", style: "margin-top:16px" }, field("상품권 월 한도 (만원 · 0 = 상품권 받지 않음)", cap)),
      el("div", { className: "act" }, button("단가·한도 저장", (b) => save(b, "PUT", "pricing", () => ({
        tiers: rows.map((r) => ({ name: r.t.name, target_amount: Math.round(r.target.value) * 1e4, voucher_per_10k: +r.vr.value, cash_per_10k: +r.cr.value })),
        cap: cap.value === "" ? "" : Math.round(+cap.value * 1e4) }), "단가와 한도를 저장했습니다.")))];
  },
  "시간·정원": () => { const order = [...data.slots].sort((a, b) => (a.hour + 12) % 24 - (b.hour + 12) % 24), caps = order.map((s) => ({ s, i: input(s.capacity, "number", { min: 0, max: 50 }) }));
    const date = input(kst().slice(0, 10), "date"), hour = select([["", "하루 전체"], ...order.map((s) => [String(s.hour), `${s.hour < 6 ? "새벽 " : ""}${s.hour}시`])]), cap = input(0, "number", { min: 0, max: 50 });
    const put = (b, capacity, msg) => save(b, "PUT", "overrides", () => ({ date: date.value, hour: hour.value === "" ? null : +hour.value, capacity }), msg);
    return [h("시간당 정원"), el("p", { className: "lead", textContent: "0으로 두면 그 시간은 예약을 받지 않습니다." }), el("div", { className: "caps" }, ...caps.map((c) => field(`${c.s.hour < 6 ? "새벽 " : ""}${c.s.hour}시`, c.i))),
      el("div", { className: "act" }, button("정원 저장", (b) => save(b, "PUT", "slots", () => caps.map((c) => ({ hour: c.s.hour, capacity: c.i.value === "" ? -1 : +c.i.value })), "정원을 저장했습니다."))),
      h("특정 날짜만 바꾸기"), el("p", { className: "lead", textContent: "영업일 기준입니다. 24일 하루 전체는 24일 12시부터 25일 새벽 5시까지입니다." }), el("div", { className: "form" }, field("영업일", date), field("시간", hour), field("정원 (0 = 휴무)", cap),
        el("div", { className: "btns full" }, button("이 날짜에 적용", (b) => put(b, cap.value === "" ? -1 : +cap.value, "날짜별 정원을 적용했습니다.")), button("기본 정원으로 되돌리기", (b) => put(b, null, "기본 정원으로 되돌렸습니다."), true))),
      table(["달력 날짜", "시간", "정원"], data.overrides.map((o) => [o.date, `${o.hour}시`, o.capacity || "휴무"]), "따로 바꾼 날짜가 없습니다.")]; },
  공지: () => [h("공지사항"), button("공지 등록", () => noticeForm()), table(["제목", "등록일", "상태", ""], data.notices.map((n) => [n.title, day(n.created_at), [n.published ? "노출" : "숨김", n.pinned ? ", 고정" : ""], [button("수정", () => noticeForm(n), true), button("삭제", (b) => confirm(`'${n.title}' 공지와 사진을 삭제할까요?`) && save(b, "DELETE", "notices", { id: n.id }, "공지를 삭제했습니다."), true)]]), "등록한 공지가 없습니다.")],
  팝업: () => [h("공지 팝업"), button("팝업 등록", () => popupForm()), table(["제목", "상태", ""], data.popups.map((p) => [p.title, p.visible ? "노출" : "숨김", [button(p.visible ? "숨기기" : "노출하기", (b) => save(b, "PUT", "popups", { id: p.id, title: p.title, body: p.body, image: p.r2_key, visible: !p.visible }, p.visible ? "팝업을 숨겼습니다." : "팝업을 노출했습니다."), true), button("수정", () => popupForm(p), true), button("삭제", (b) => confirm(`'${p.title}' 팝업을 삭제할까요?`) && save(b, "DELETE", "popups", { id: p.id }, "팝업을 삭제했습니다."), true)]]), "등록한 팝업이 없습니다.")],
  "문구·연결": () => { const s = data.settings, long = [["hours_text", "작업 진행 시간"], ["contact_text", "상담 및 문의"], ["pay_text", "입금 안내 (손님에게 보이는 문구)"], ["unpaid_text", "미입금 주문 안내 (손님에게 보이는 문구, 실제 기한은 미입금 탭에서 설정)"], ["service_text", "서비스 소개"], ["risk_text", "이용 전 확인 사항"], ["mvp_text", "신청방법 메뉴의 MVP혜택 (텍스트 또는 HTML·CSS 직접 작성)"], ["qna_text", "신청방법 메뉴의 QnA (첫 줄 질문, 다음 줄부터 답변, 질문 사이는 빈 줄)"], ["agree_text", "신청서 확인 항목 (한 줄에 하나, 손님이 모두 체크해야 합니다)"], ["biz_text", "사업자 정보 (화면 맨 아래)"], ["terms_text", "이용약관"], ["privacy_text", "개인정보 처리방침"]].map(([k, t]) => [k, t, area(k === "agree_text" ? s[k] ?? AGREE_DEFAULT : s[k])]);
    const url = [["kakao_url", "카톡 채널 주소"]].map(([k, t]) => [k, t, input(s[k], "url", { placeholder: "https://" })]),
      ids = [["discord_guild_id", "서버 ID"], ["discord_admin_channel_id", "관리자 채널 ID"], ["discord_admin_role_id", "직원 역할 ID"]].map(([k, t]) => [k, t, input(s[k], "text", { inputMode: "numeric", maxLength: 20 })]);
    return [h("카카오톡 연결"), el("div", { className: "form" }, ...url.map(([, t, i]) => field(t, i, true))),
      h("디스코드 (직원 전용)"), el("p", { className: "lead", textContent: "예약 알림과 /예약, /미입금 명령에만 씁니다. 손님 화면에는 나오지 않습니다." }), el("div", { className: "form" }, ...ids.map(([, t, i]) => field(t, i))), h("안내 문구"), el("p", { className: "lead", textContent: "비워 두면 사이트에 표시하지 않습니다." }), el("div", { className: "form" }, ...long.map(([k, t, i]) => k === "mvp_text" ? mvpEditor(t, i) : field(t, i, true))),
      el("div", { className: "act" }, button("문구·연결 저장", (b) => save(b, "PUT", "settings", () => ({ ...Object.fromEntries([...url, ...ids, ...long].map(([k, , i]) => [k, i.value])) }), "문구와 연결을 저장했습니다.")))]; },
};
function draw() {
  const tabButton = (t) => { const b = el("button", { type: "button", textContent: t === "미입금" && data.unpaid.length ? `미입금 ${data.unpaid.length}` : t, onclick: () => { tab = t; draw(); } }); b.role = "tab"; b.setAttribute("aria-selected", t === tab); return b; };
  $("#tabs").replaceChildren(...GROUPS.map(([name, list]) => { const g = el("div", { className: "tab-group" }, el("span", { textContent: name }), el("div", {}, ...list.map(tabButton))); g.role = "presentation"; return g; }));
  view.replaceChildren(el("p", { className: "about", textContent: ABOUT[tab] }), ...TABS[tab]());
}
try { data = await api("GET", "all"); draw(); } catch (e) { view.replaceChildren(el("p", { className: "empty", textContent: e.message })); }

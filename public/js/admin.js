import { $, el, won, day, toast } from "./common.js";
import { label, kst } from "./rules.js";
import { MAX, PARTS, HOURS, hourName, clampCap, today, slotDate, byDay, summary, dayChange } from "./capacity.js";
import { AGREE_DEFAULT } from "./apply-form.js";
import { MVP_TEMPLATE, MVP_MAX } from "./mvp.js";
import { MVP_TIERS, MVP_LIMIT, checkMvp, mvpTiersOf, mvpView, mvpRest, stageHtml, tierCardHtml } from "./mvp-tiers.js";
import { mountStage } from "./mvp-stage.js";
import { STAT_MAX, QNA_MAX, checkStats, checkQna, statsOf, qnaOf } from "./content.js";
let data, tab = "예약";
// 저장하지 않은 정원은 여기 남겨, 다른 탭에 다녀오거나 다른 항목을 저장해도 사라지지 않는다. 열어 둔 접기 상태도 마찬가지다
let capDay = today(), capPart = "전체"; const capDraft = {}, opened = {};
// 저장하지 않은 숫자 실적·QnA도 같은 방식으로 남긴다
const drafts = {};
const view = $("#view");

// 관리자 API 주소는 지금 열린 화면 주소에서 만든다. 이 파일은 누구나 볼 수 있으므로 주소를 적지 않는다
const API = `/api${location.pathname.replace(/(\.html|\/)$/, "")}`;
async function api(method, path, body) {
  let r; try { r = await fetch(`${API}/${path}`, { method, headers: body && !(body instanceof Blob) ? { "content-type": "application/json" } : {}, body: body instanceof Blob ? body : body && JSON.stringify(body), redirect: "manual" }); }
  catch { throw new Error("연결이 끊겼습니다. 인터넷을 확인하고 다시 저장하세요."); }
  if (r.type === "opaqueredirect" || r.status === 403) throw new Error("로그인이 끝났습니다. 새 탭에서 지금 주소를 다시 열어 로그인한 뒤 다시 저장하세요.");
  const d = await r.json().catch(() => null); if (!r.ok || !d) throw new Error(d?.error || "서버가 응답하지 않습니다. 잠시 뒤 다시 시도하세요."); return d;
}
// after는 저장에 성공했을 때만, 다시 그리기 전에 부른다. 저장에 실패하면 화면을 다시 그리지 않아 작성 중인 내용이 남는다
async function save(btn, method, path, body, done, after) {
  btn.disabled = true;
  try { await api(method, path, typeof body === "function" ? await body() : body); after?.(); }
  catch (e) { toast(e.message); btn.disabled = false; return; }
  try { data = await api("GET", "all"); draw(); toast(done); }
  catch { toast(`${done} 다만 목록을 새로 불러오지 못했으니 새로고침해 주세요.`); } finally { btn.disabled = false; }
}
const button = (text, onclick, alt) => { const b = el("button", { type: "button", className: `btn${alt ? " alt" : ""}`, textContent: text }); b.onclick = () => onclick(b); return b; };
const field = (name, input, full, note) => el("label", { className: full ? "full" : "" }, el("span", { textContent: name }), input, note ? el("small", { textContent: note }) : null);
const help = (text) => el("p", { className: "lead help", textContent: text });
// 접기: 제목 옆에 요약을 붙이고, 열고 닫은 상태는 다시 그려도 유지한다
const fold = (title, note, open, ...kids) => { const d = el("details", { className: "fold", open: opened[title] ?? open }, el("summary", {}, el("b", { textContent: title }), note ? el("span", { textContent: note }) : null), el("div", { className: "fold-body" }, ...kids)); d.addEventListener("toggle", () => { opened[title] = d.open; }); return d; };
const input = (value = "", type = "text", more = {}) => el("input", { type, value: value ?? "", ...more });
const area = (value = "") => el("textarea", { value: value ?? "" });
const check = (text, on) => { const i = el("input", { type: "checkbox", checked: !!on }); return { i, node: el("label", {}, i, text) }; };
const select = (list, value) => el("select", {}, ...list.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === (value ?? "") })));
// 좁은 화면에서는 줄마다 카드로 바뀐다(admin.css). 칸 이름은 data-label로, 표 구조는 role로 남긴다
const role = (n, name) => { n.setAttribute("role", name); return n; };
const table = (heads, rows, none) => rows.length ? el("div", { className: "scroll" }, role(el("table", { className: "grid" }, role(el("thead", {}, role(el("tr", {}, ...heads.map((t) => role(el("th", { textContent: t }), "columnheader"))), "row")), "rowgroup"),
  role(el("tbody", {}, ...rows.map((r) => role(el("tr", {}, ...r.map((c, i) => { const td = role(el("td", {}, el("div", {}, ...[].concat(c ?? "-"))), "cell"); td.dataset.label = heads[i]; return td; })), "row"))), "rowgroup")), "table")) : el("p", { className: "empty", textContent: none });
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
async function shrink(f, max = 1600, other = "image/jpeg") { // 올리기 전에 긴 변을 줄여 저장 공간을 아낀다. 배경이 투명한 그림은 other를 image/png로 준다
  let img; try { img = await createImageBitmap(f); } catch { throw new Error("열 수 없는 사진입니다. JPG, PNG, WEBP로 올리세요."); }
  const r = Math.min(1, max / Math.max(img.width, img.height)), c = el("canvas", { width: Math.round(img.width * r), height: Math.round(img.height * r) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = (type) => new Promise((ok) => c.toBlob(ok, type, 0.85));
  const webp = await blob("image/webp");
  return webp?.type === "image/webp" ? webp : blob(other); // 아이폰 사파리는 webp 대신 큰 PNG를 만들어 5MB를 넘길 수 있다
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
const chip = (text, on, onclick) => { const b = el("button", { type: "button", className: "chip", textContent: text, onclick }); if (on !== null) b.setAttribute("aria-pressed", on); return b; };
const dayName = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}(${"일월화수목금토"[new Date(d).getUTCDay()]})`;
// 정원 편집기: 범위를 고르고 숫자를 누르면 한 번에 바뀌고, 칸마다 −/+로도 바꾼다. 저장 전까지는 capDraft에만 있다
function capEditor(key, saved, own, text, submit) {
  const draft = (capDraft[key] ??= {}), cells = {}, value = (hour) => draft[hour] ?? saved[hour] ?? 0;
  const set = (hour, n) => { const c = clampCap(n); if (c === (saved[hour] ?? 0)) delete draft[hour]; else draft[hour] = c; };
  const hours = () => PARTS.find(([name]) => name === capPart)?.[2] ?? HOURS;
  const bulk = (fn) => () => { hours().forEach((hour) => set(hour, fn(value(hour)))); paint(); };
  const state = el("span", { className: "cap-state" }), parts = el("div", { className: "chips" });
  state.setAttribute("role", "status");
  const ok = button(text, (b) => submit(b, { ...draft }, () => { delete capDraft[key]; })), undo = button("변경 취소", () => { Object.keys(draft).forEach((k) => delete draft[k]); paint(); }, true);
  const bar = el("div", { className: "cap-save" }, state, ok, undo);
  const cell = (hour) => {
    const name = hourName(hour), i = input("", "number", { min: 0, max: MAX, inputMode: "numeric" }), note = el("small");
    i.setAttribute("aria-label", `${name} 정원`);
    i.oninput = () => { if (i.value !== "") { set(hour, i.value); paint(i); } };
    i.onchange = () => paint(); i.onfocus = () => i.select();
    const step = (sign, n, word) => { const b = el("button", { type: "button", textContent: sign, onclick: () => { set(hour, value(hour) + n); paint(); } }); b.setAttribute("aria-label", `${name} 정원 ${word}`); return b; };
    const less = step("−", -1, "줄이기"), more = step("+", 1, "늘리기"), node = el("div", { className: "cap" }, el("div", { className: "cap-name" }, el("b", { textContent: name }), note), el("div", { className: "stepper" }, less, i, more));
    cells[hour] = { i, note, less, more, node }; return node;
  };
  // 입력 중인 칸(typing)은 숫자를 건드리지 않는다
  function paint(typing) {
    for (const [hour, c] of Object.entries(cells)) {
      const v = value(hour), changed = hour in draft;
      if (c.i !== typing) c.i.value = v;
      c.less.disabled = v <= 0; c.more.disabled = v >= MAX;
      c.node.classList.toggle("changed", changed); c.node.classList.toggle("off", v === 0);
      c.note.textContent = [v === 0 ? "휴무" : "", changed ? `${saved[hour] ?? 0}→${v}` : hour in own ? "이 날만" : ""].filter(Boolean).join(" · ");
    }
    const n = Object.keys(draft).length;
    state.textContent = n ? `${n}개 시간 변경됨 · 아직 저장 전` : "바뀐 정원이 없습니다";
    ok.disabled = undo.disabled = !n; bar.classList.toggle("on", !!n);
  }
  const paintParts = () => parts.replaceChildren(...[["전체", ""], ...PARTS].map(([name, range]) => { const b = chip(range ? `${name} ${range}` : name, capPart === name, () => { capPart = name; document.querySelectorAll(".cap-edit").forEach((n) => n.dispatchEvent(new Event("part"))); [...parts.children].find((x) => x.getAttribute("aria-pressed") === "true")?.focus(); }); return b; }));
  const node = el("div", { className: "cap-edit" }, el("div", { className: "cap-bulk" }, el("b", { textContent: "한 번에 바꾸기" }), el("span", { textContent: "① 시간대" }), parts, el("span", { textContent: "② 정원" }),
    el("div", { className: "chips" }, ...[0, 1, 2, 3, 5].map((n) => chip(n ? `${n}명` : "휴무", null, bulk(() => n))), chip("−1", null, bulk((v) => v - 1)), chip("+1", null, bulk((v) => v + 1)))),
  ...PARTS.map(([name, range, list]) => el("div", { className: "cap-part" }, el("h3", { textContent: `${name} ${range}` }), el("div", { className: "caps" }, ...list.map(cell)))), bar);
  node.addEventListener("part", paintParts); paintParts(); paint();
  return node;
}
// MVP혜택 나머지 글 편집기: 예전 텍스트 형식도, 직접 쓴 HTML·CSS도 저장할 수 있고 저장 전에 카드 모양을 실시간으로 보여 준다
function mvpEditor(title, ta) {
  ta.classList.add("mvp-src"); ta.spellcheck = false;
  const box = el("div", { className: "mvp-body mvp-preview", id: "mvpPreview" }), count = el("span", { className: "mvp-count" });
  const live = el("input", { type: "checkbox", checked: true, id: "mvpLive" }), liveLabel = el("label", { className: "mvp-live", htmlFor: "mvpLive" }, live, "실시간 미리보기");
  const tally = () => { count.textContent = `${ta.value.length.toLocaleString("ko-KR")} / ${MVP_MAX.toLocaleString("ko-KR")}자`; count.classList.toggle("over", ta.value.length > MVP_MAX); };
  const paint = () => { tally(); const { head, tail } = mvpRest(ta.value); box.innerHTML = `${head}<p class="mvp-lead">— 이 자리에 성장 스테이지와 등급별 카드가 들어갑니다 —</p>${tail}`; };
  let timer; ta.addEventListener("input", () => { tally(); if (!live.checked) return; clearTimeout(timer); timer = setTimeout(paint, 200); });
  const loadTemplate = () => { if (!ta.value.trim() || ta.value.trim() === MVP_TEMPLATE.trim() || confirm("입력 중인 MVP혜택 문구를 기본 템플릿으로 바꿀까요?")) { ta.value = MVP_TEMPLATE; paint(); } };
  paint();
  return el("div", { className: "full mvp-edit" },
    el("label", { className: "mvp-label" }, el("span", { textContent: title }), ta),
    el("div", { className: "mvp-tools" }, button("기본 템플릿 불러오기", loadTemplate), button("미리보기", paint, true), liveLabel, count),
    el("p", { className: "mvp-help lead", textContent: "머리말, 모든 등급 공통, 꼭 확인해 주세요, 기준일, 맨 아래 버튼을 바꾸는 칸입니다. 텍스트 형식([모든 등급 공통] / · 항목 / [꼭 확인해 주세요])이나 HTML·CSS로 쓸 수 있습니다. 등급별 캐릭터와 혜택은 위 'MVP 등급별 캐릭터·혜택'에서 바꾸며, 여기에 남아 있는 예전 등급 카드는 화면에 나오지 않습니다. 비워 두면 기본 글이 나옵니다." }),
    box);
}
// 숫자 실적·QnA 편집기 공통: 바뀐 것이 있을 때만 저장할 값을 내고, 저장하면 임시본을 지운다
function draftOf(key, saved) {
  const before = JSON.stringify(saved); drafts[key] ??= JSON.parse(before);
  return { list: drafts[key], dirty: () => JSON.stringify(drafts[key]) !== before, reset: () => { delete drafts[key]; draw(); } };
}
const draftBar = (d) => {
  const state = el("span", { className: "cap-state" }), undo = button("변경 취소", () => confirm("저장하지 않은 변경을 모두 취소할까요?") && d.reset(), true); state.setAttribute("role", "status");
  const paint = () => { const on = d.dirty(); state.textContent = on ? "변경됨 · 아래 '문구·연결 저장'을 눌러야 반영됩니다" : "바뀐 내용이 없습니다"; state.classList.toggle("on", on); undo.disabled = !on; };
  return { node: el("div", { className: "draft-bar" }, state, undo), paint };
};
// 메인 하단 숫자 실적 4칸: 입력하는 대로 메인과 같은 색으로 미리 보인다
function statsEditor() {
  const d = draftOf("stats", statsOf(data.settings)), bar = draftBar(d);
  const cards = d.list.map((s, i) => {
    const title = el("small"), num = el("strong"), box = (key, name, placeholder) => { const n = input(s[key], "text", { maxLength: STAT_MAX[key], placeholder }); n.oninput = () => { s[key] = n.value; paint(); }; return field(name, n); };
    const paint = () => { title.textContent = s.label; num.replaceChildren(s.value, el("em", { textContent: s.unit })); bar.paint(); };
    const node = el("fieldset", { className: "st-card" }, el("legend", { textContent: `${i + 1}번째 칸` }), el("div", { className: "st-view" }, title, num),
      el("div", { className: "form" }, box("label", "이름", "예: 누적 작업"), box("value", "숫자 (흰색)", "예: 12,800"), box("unit", "단위 (분홍색)", "예: 건+")));
    paint(); return node;
  });
  return { node: el("div", {}, el("div", { className: "st-cards" }, ...cards), bar.node), value: () => {
    if (!d.dirty()) return undefined;
    const bad = checkStats(d.list);
    if (bad) { cards[bad.index]?.closest("details").setAttribute("open", ""); cards[bad.index]?.querySelector("input").focus(); throw new Error(bad.error); }
    return JSON.stringify(d.list);
  } };
}
// QnA: 질문을 누르면 펼쳐서 고치고, 줄마다 순서 변경·삭제, 맨 아래에서 새 질문을 추가한다
function qnaEditor() {
  const d = draftOf("qna", qnaOf(data.settings, +data.settings.voucher_monthly_cap || 0)), bar = draftBar(d), list = d.list, open = new Set();
  const box = el("div", { className: "qa-list" }), add = button("+ 새 질문 추가", () => {
    if (list.length >= QNA_MAX.items) return toast(`QnA는 ${QNA_MAX.items}개까지 등록할 수 있습니다.`);
    const x = { q: "", a: "" }; list.push(x); open.add(x); paint(); focus(x, "input");
  });
  const focus = (x, what) => { const n = box.children[list.indexOf(x)]?.querySelector(what); n?.focus(); n?.scrollIntoView({ block: "center" }); };
  const row = (x, i) => {
    const name = el("b"), head = el("button", { type: "button", className: "qa-open" }, el("span", { textContent: `${i + 1}` }), name);
    const paintName = () => { name.textContent = x.q.trim() || "(새 질문)"; };
    const q = input(x.q, "text", { maxLength: QNA_MAX.q, placeholder: "예: 예약 시간을 바꿀 수 있나요?" }), a = area(x.a); a.maxLength = QNA_MAX.a; a.placeholder = "답변을 적어 주세요. 줄을 바꾸면 그대로 보입니다.";
    q.oninput = () => { x.q = q.value; paintName(); bar.paint(); }; a.oninput = () => { x.a = a.value; bar.paint(); };
    const body = el("div", { className: "form qa-body" }, field("질문", q, true), field("답변", a, true));
    const show = (on) => { on ? open.add(x) : open.delete(x); body.hidden = !on; head.setAttribute("aria-expanded", on); };
    head.onclick = () => show(body.hidden);
    const move = (sign, step, word) => { const b = chip(sign, null, () => { list.splice(i, 1); list.splice(i + step, 0, x); paint(); const n = box.children[i + step], again = n.querySelector(`.qa-${word}`); (again.disabled ? n.querySelector(".qa-open") : again).focus(); });
      b.classList.add(`qa-${word}`); b.disabled = !list[i + step]; b.setAttribute("aria-label", `${i + 1}번 질문 ${word === "up" ? "위로" : "아래로"} 옮기기`); return b; };
    const del = chip("삭제", null, () => { if ((x.q.trim() || x.a.trim()) && !confirm(`'${x.q.trim() || "새 질문"}' 질문을 삭제할까요? 저장을 눌러야 손님 화면에서 사라집니다.`)) return; list.splice(i, 1); open.delete(x); paint(); (box.children[Math.min(i, list.length - 1)]?.querySelector(".qa-open") ?? add).focus(); });
    del.setAttribute("aria-label", `${i + 1}번 질문 삭제`);
    paintName(); show(open.has(x));
    return el("div", { className: "qa-item" }, el("div", { className: "qa-head" }, head, el("div", { className: "qa-tools" }, move("▲", -1, "up"), move("▼", 1, "down"), del)), body);
  };
  const paint = () => { box.replaceChildren(...(list.length ? list.map(row) : [el("p", { className: "empty", textContent: "등록한 질문이 없습니다. 이대로 저장하면 QnA 화면에 '아직 등록된 질문이 없습니다'라고 나옵니다." })])); bar.paint(); };
  paint();
  return { count: list.length, node: el("div", {}, box, el("div", { className: "qa-add" }, add), bar.node), value: () => {
    if (!d.dirty()) return undefined;
    const bad = checkQna(list);
    if (bad) { const x = list[bad.index]; if (x) { box.closest("details").open = true; open.add(x); paint(); focus(x, x.q.trim() ? "textarea" : "input"); } throw new Error(bad.error); }
    return JSON.stringify(list);
  } };
}
// MVP 등급 5개: 등급을 골라 캐릭터·말풍선·대표 아이템·상세 혜택을 고치고, 손님 화면과 같은 모양을 바로 본다
let mvpAt = 0;
function mvpTierEditor() {
  const d = draftOf("mvp", mvpTiersOf(data.settings)), bar = draftBar(d), L = MVP_LIMIT;
  const tabs = el("div", { className: "chips" }), form = el("div"), box = el("div", { className: "mvp-body mvp-preview", id: "mvpTierPreview" });
  let timer;
  const preview = () => { const view = mvpView(d.list, data.tiers); box.innerHTML = `${stageHtml(view, mvpAt)}<section class="mvp-tier-grid">${tierCardHtml(view[mvpAt])}</section>`; mountStage(box, { index: mvpAt, play: false, onSelect: go }); };
  const changed = () => { bar.paint(); clearTimeout(timer); timer = setTimeout(preview, 150); };
  const go = (i) => { mvpAt = i; paint(); };
  const paint = () => {
    const t = d.list[mvpAt], name = MVP_TIERS[mvpAt].name;
    const box1 = (key, title, note, long) => { const n = long ? area(t[key]) : input(t[key]); n.maxLength = L[key]; n.oninput = () => { t[key] = n.value; changed(); }; return field(title, n, long || key === "sub" || key === "desc", note); };
    const rows = (o, key, title, note) => { const n = area(o[key].join("\n")); n.oninput = () => { o[key] = n.value.split("\n"); changed(); }; return field(title, n, true, note); };
    const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp" }), face = el("img", { src: mvpView(d.list)[mvpAt].src, alt: `${name} 캐릭터` });
    file.onchange = async () => { if (!file.files[0]) return; file.disabled = true;
      try { t.img = (await api("POST", "images", await shrink(file.files[0], 900, "image/png"))).key; } catch (e) { toast(e.message); }
      changed(); if (form.contains(file)) paint(); };
    const back = button("기본 치비로 되돌리기", () => { t.img = ""; changed(); paint(); }, true); back.disabled = !t.img;
    const group = (g, i) => { const title = input(g.title); title.maxLength = L.title; title.oninput = () => { g.title = title.value; changed(); };
      return el("fieldset", { className: "st-card" }, el("legend", { textContent: `혜택 묶음 ${i + 1}` }), el("div", { className: "mt-group" }, field("묶음 제목", title), rows(g, "items", "혜택 (한 줄에 하나)"),
        button("이 묶음 삭제", () => { if (confirm(`'${g.title || `묶음 ${i + 1}`}' 묶음을 삭제할까요? 저장을 눌러야 손님 화면에서 사라집니다.`)) { t.groups.splice(i, 1); changed(); paint(); } }, true))); };
    const add = button("+ 혜택 묶음 추가", () => { t.groups.push({ title: "", items: [] }); changed(); paint(); }, true); add.disabled = t.groups.length >= L.groups;
    tabs.replaceChildren(...MVP_TIERS.map((x, i) => chip(x.name, i === mvpAt, () => { go(i); tabs.children[i].focus(); })));
    form.replaceChildren(el("h3", { textContent: `${name} 캐릭터와 말풍선` }), el("div", { className: "mt-face" }, face, el("div", {}, field("캐릭터 이미지", file, false, "배경이 투명한 PNG나 WEBP를 권합니다."), back)),
      el("div", { className: "form" }, box1("who", "말풍선 이름"), box1("pill", "추천 표시 (카드 위)"), box1("line", "말풍선 설명", `${L.line}자까지`, true), box1("sub", "한 줄 소개")),
      el("h3", { textContent: `${name} 대표 아이템 ('톡!' 카드)` }), el("div", { className: "form" }, box1("icon", "아이콘 (이모지)"), box1("item", "아이템 이름"), box1("desc", "아이템 설명"), rows(t, "chips", "혜택 칩 (한 줄에 하나)", `${L.chips}개까지, 하나에 ${L.chip}자까지`)),
      el("h3", { textContent: `${name} 상세 혜택` }), el("div", { className: "st-cards" }, ...t.groups.map(group)), el("div", { className: "qa-add" }, add));
    bar.paint(); preview();
  };
  paint();
  return { node: el("div", {}, tabs, form, el("h3", { textContent: "미리보기" }), box, bar.node), value: (restChanged) => {
    // 등급 내용을 한 번도 저장하지 않았으면 예전 글에서 이어받아 보여 주고 있다. 그 글을 바꿀 때 함께 저장해 사라지지 않게 한다
    if (!d.dirty() && (data.settings.mvp_json || !restChanged)) return undefined;
    const bad = checkMvp(d.list);
    if (bad) { form.closest("details").open = true; if (bad.index !== undefined) go(bad.index); form.scrollIntoView({ block: "start" }); throw new Error(bad.error); }
    return JSON.stringify(d.list);
  } };
}
const steps = (list) => el("ol", { className: "howto" }, ...list.map((t) => el("li", { textContent: t })));
// 탭을 하는 일에 따라 묶고, 탭을 열면 맨 위에 무엇을 하는 곳인지 먼저 보여 준다
const GROUPS = [["매일 확인", ["예약", "미입금"]], ["예약 규칙", ["단가", "시간·정원"]], ["손님 화면", ["공지", "팝업", "문구·연결"]], ["보안", ["변경 기록"]]];
const ABOUT = {
  예약: "카톡 상담으로 받은 예약을 직접 등록하고, 들어온 예약의 날짜·금액을 바꾸거나 취소하는 곳입니다. 입금 여부만 빠르게 볼 때는 미입금 탭을 쓰세요.",
  미입금: "아직 입금하지 않은 예약만 모아 보고, 입금이 들어오면 확정하는 곳입니다. 입금을 몇 시간 기다릴지는 아래 '입금 기한 설정'에서 정합니다. 받을 금액의 기준은 단가 탭에서 바꾸며, 바꾼 단가는 저장한 뒤 새로 내는 견적과 예약부터 적용됩니다. 이 목록에 이미 있는 예약의 금액은 그대로입니다.",
  단가: "견적 금액을 계산하는 기준을 정하는 곳입니다. 저장하면 손님 견적과 가격안내에 반영되고, 이미 접수된 예약의 입금할 금액은 바뀌지 않습니다.",
  "시간·정원": "한 시간에 예약을 몇 건까지 받을지 정하는 곳입니다. 위는 매일 쓰는 기본 정원, 아래는 특정 날짜만 다르게 받거나 쉬는 설정입니다.",
  "변경 기록": "누가 언제 무엇을 바꿨는지 보는 곳입니다. 내가 하지 않은 변경, 특히 카카오톡 주소나 단가가 바뀌어 있으면 관리자 계정부터 확인하세요.",
  공지: "공지사항 메뉴에 올라가는 글과 사진을 관리하는 곳입니다. '노출'을 끄면 손님에게 보이지 않습니다.",
  팝업: "손님이 사이트에 들어오면 바로 뜨는 안내 창을 관리하는 곳입니다. '노출' 상태인 팝업만 뜹니다.",
  "문구·연결": "메인 화면의 숫자 실적, QnA, MVP 등급별 캐릭터와 혜택, 사이트 곳곳에 보이는 안내 문구와 카카오톡·디스코드 연결을 바꾸는 곳입니다. 여기 내용을 바꿔도 단가나 입금 기한 같은 실제 설정은 바뀌지 않습니다.",
};
const LOG_NAMES = { kakao_url: "카톡 채널 주소", terms_text: "이용약관", privacy_text: "개인정보 처리방침", biz_text: "사업자 정보", hours_text: "작업 진행 시간", contact_text: "상담 및 문의", pay_text: "입금 안내", unpaid_text: "미입금 주문 안내", risk_text: "이용 전 확인 사항",
  service_text: "서비스 소개", mvp_text: "MVP혜택 나머지 글", mvp_json: "MVP 등급별 내용", qna_json: "QnA", stats_json: "메인 숫자 실적", agree_text: "신청서 확인 항목", pay_due_hours: "입금 기한(시간)", release_overdue: "기한 지난 자리 풀기(1=사용)", discord_guild_id: "디스코드 서버 ID", discord_admin_channel_id: "디스코드 관리자 채널 ID", discord_admin_role_id: "디스코드 직원 역할 ID" };
const TABS = {
  예약: () => [fold("예약 직접 등록", "전화·카톡으로 받은 예약을 넣을 때", false, orderForm()), h("예약 목록"), table(["일시", "예약자", "등급", "신청 금액", "입금할 금액", "상태", "출처", ""], data.orders.filter((o) => o.status !== "canceled").map((o) =>
    [label(o.slot_date, o.reserve_time), o.name, o.tier, won(o.amount), o.quoted_price ? won(o.quoted_price) : "미입력", STATUS[o.status], SRC[o.source], act(o)]), "예정된 예약이 없습니다. 위의 '예약 직접 등록'에서 넣을 수 있습니다.")],
  미입금: () => { const s = data.settings, hours = input(s.pay_due_hours, "number", { min: 1, max: 72 }), rel = select([["0", "자리를 계속 잡아 둠"], ["1", "자리를 풀어 다른 손님이 예약할 수 있게 함"]], s.release_overdue);
    const due = (o) => { const t = o.pay_due_at ? kst(Date.parse(`${o.pay_due_at.replace(" ", "T")}Z`)) : null, at = t ? `${+t.slice(5, 7)}/${+t.slice(8, 10)} ${t.slice(11, 16)}까지` : "기한 없음"; return o.overdue ? el("span", { className: "late", textContent: `${at} (지남)` }) : at; };
    const line = (o) => `${o.code} / ${o.name} / ${label(o.slot_date, o.reserve_time)} / ${o.quoted_price ? won(o.quoted_price) : "금액 미입력"}${o.overdue ? " / 입금 기한 지남" : ""}`;
    return [h(`입금 기다리는 예약 ${data.unpaid.length}건`), steps(["통장이나 상품권으로 실제 입금이 들어왔는지 확인합니다.", "들어왔으면 '입금 확인'을 누릅니다. 예약이 확정되고 이 목록에서 빠집니다.", "입금하지 않기로 한 손님은 '취소'를 누릅니다. 기한이 지나도 자동으로 취소되지 않습니다."]),
      el("div", { className: "btns", style: "margin-bottom:16px" }, button("목록 복사", async () => { try { await navigator.clipboard.writeText(data.unpaid.map(line).join("\n")); toast("미입금 목록을 복사했습니다."); } catch { toast("복사하지 못했습니다. 엑셀로 내려받으세요."); } }), el("a", { className: "btn alt", href: `${API}/unpaid.csv`, textContent: "엑셀 내려받기" })),
      table(["접수번호", "예약자", "예약 일시", "입금할 금액", "입금 기한", ""], data.unpaid.map((o) => [o.code, o.name, label(o.slot_date, o.reserve_time), o.quoted_price ? won(o.quoted_price) : "미입력", due(o), act({ ...data.orders.find((x) => x.code === o.code), ...o, status: "pending_payment" })]), "입금을 기다리는 예약이 없습니다."),
      h("입금 기한 설정"), el("p", { className: "lead", textContent: "위 목록의 '입금 기한'을 정하는 규칙입니다. 기한 시간은 저장한 뒤 새로 들어온 예약부터, 기한이 지난 예약의 자리 처리는 지금 있는 예약에도 바로 적용됩니다." }),
      el("div", { className: "form" }, field("접수 후 몇 시간 안에 입금 (1~72)", hours), field("기한이 지난 예약의 자리", rel)),
      el("div", { className: "act" }, button("입금 기한 저장", (b) => save(b, "PUT", "settings", () => ({ pay_due_hours: hours.value, release_overdue: rel.value }), "입금 기한 설정을 저장했습니다.")))]; },
  단가: () => { const rows = data.tiers.map((t) => ({ t, target: input(t.target_amount / 1e4, "number", { min: 1, step: 1 }), vr: input(t.voucher_per_10k, "number", { min: 1, max: 10000 }), cr: input(t.cash_per_10k, "number", { min: 1, max: 10000 }) }));
    const cap = input(data.settings.voucher_monthly_cap ? data.settings.voucher_monthly_cap / 1e4 : "", "number", { min: 0, placeholder: "0 = 상품권 받지 않음" });
    return [h("등급별 단가 · 필요 충전 금액"), el("p", { className: "lead help", textContent: "필요 충전 금액은 만원 단위, 단가는 1만원당 금액(1~10,000원)입니다. 잘못된 값이 하나라도 있으면 저장되지 않습니다." }),
      table(["등급", "필요 충전 (만원)", "상품권 단가 (원/만원)", "현금 단가 (원/만원)"], rows.map((r) => [r.t.name, r.target, r.vr, r.cr]), ""),
      el("div", { className: "form", style: "margin-top:16px" }, field("상품권 월 한도 (만원 · 0 = 상품권 받지 않음)", cap)),
      el("div", { className: "act" }, button("단가·한도 저장", (b) => save(b, "PUT", "pricing", () => ({
        tiers: rows.map((r) => ({ name: r.t.name, target_amount: Math.round(r.target.value) * 1e4, voucher_per_10k: +r.vr.value, cash_per_10k: +r.cr.value })),
        cap: cap.value === "" ? "" : Math.round(+cap.value * 1e4) }), "단가와 한도를 저장했습니다.")))];
  },
  "시간·정원": () => {
    const base = Object.fromEntries(data.slots.map((s) => [s.hour, s.capacity])), days = byDay(data.overrides), own = days[capDay] ?? {};
    const date = input(capDay, "date", { min: today(), required: true }); date.onchange = () => { if (date.value) { capDay = date.value; draw(); } };
    const reset = (d, b) => confirm(`${dayName(d)} 영업일의 날짜별 정원을 지우고 기본 정원으로 되돌릴까요?`) && save(b, "PUT", "overrides", { date: d, hour: null, capacity: null }, "기본 정원으로 되돌렸습니다.", () => { delete capDraft[d]; });
    return [h("시간당 정원 (매일 기본)"), help("한 시간에 받을 예약 수입니다. 정원을 줄여도 이미 받은 예약은 취소되지 않습니다."),
      capEditor("base", base, {}, "기본 정원 저장", (b, changed, done) => save(b, "PUT", "slots", Object.entries(changed).map(([hour, capacity]) => ({ hour: +hour, capacity })), "기본 정원을 저장했습니다.", done)),
      h("특정 날짜만 바꾸기"), fold("날짜 골라 정원 바꾸기", "임시 휴무 · 바쁜 날", false, help("고른 날짜에만 적용하고 매일 기본 정원은 그대로 둡니다."),
      el("div", { className: "cap-days" }, field("영업일", date), el("div", { className: "chips" }, ...["오늘", "내일", "모레"].map((t, i) => chip(t, today(Date.now(), i) === capDay, () => { capDay = today(Date.now(), i); draw(); })))),
      el("p", { className: "cap-range", textContent: `적용 시간: ${dayName(capDay)} 12시 ~ ${dayName(slotDate(capDay, 0))} 새벽 5시` }),
      capEditor(capDay, { ...base, ...own }, own, "이 날짜에 저장", (b, changed, done) => save(b, "PUT", "overrides", dayChange(capDay, base, own, changed), `${dayName(capDay)} 정원을 저장했습니다.`, done))),
      el("h3", { textContent: "따로 바꾼 날짜" }), table(["영업일", "바꾼 정원", ""], Object.entries(days).map(([d, caps]) => [dayName(d), summary(caps), [button("수정", () => { capDay = d; opened["날짜 골라 정원 바꾸기"] = true; draw(); $(".cap-days").scrollIntoView({ block: "center" }); }, true), button("되돌리기", (b) => reset(d, b), true)]]), "따로 바꾼 날짜가 없습니다. 모든 날짜에 기본 정원을 씁니다.")]; },
  공지: () => [h("공지사항"), help("'고정'한 공지는 목록 맨 위에 나옵니다."), button("공지 등록", () => noticeForm()), table(["제목", "등록일", "상태", ""], data.notices.map((n) => [n.title, day(n.created_at), [n.published ? "노출" : "숨김", n.pinned ? ", 고정" : ""], [button("수정", () => noticeForm(n), true), button("삭제", (b) => confirm(`'${n.title}' 공지와 사진을 삭제할까요?`) && save(b, "DELETE", "notices", { id: n.id }, "공지를 삭제했습니다."), true)]]), "등록한 공지가 없습니다.")],
  팝업: () => [h("공지 팝업"), help("노출 중인 팝업이 여러 개면 최근 3개까지 차례로 보입니다."), button("팝업 등록", () => popupForm()), table(["제목", "상태", ""], data.popups.map((p) => [p.title, p.visible ? "노출" : "숨김", [button(p.visible ? "숨기기" : "노출하기", (b) => save(b, "PUT", "popups", { id: p.id, title: p.title, body: p.body, image: p.r2_key, visible: !p.visible }, p.visible ? "팝업을 숨겼습니다." : "팝업을 노출했습니다."), true), button("수정", () => popupForm(p), true), button("삭제", (b) => confirm(`'${p.title}' 팝업을 삭제할까요?`) && save(b, "DELETE", "popups", { id: p.id }, "팝업을 삭제했습니다."), true)]]), "등록한 팝업이 없습니다.")],
  "문구·연결": () => { const s = data.settings, inputs = [];
    const item = (key, title, i, note, node) => { inputs.push([key, i]); return node ?? field(title, i, true, note); };
    const text = (key, title, note) => item(key, title, area(key === "agree_text" ? s[key] ?? AGREE_DEFAULT : s[key]), note);
    const id = (key, title) => item(key, title, input(s[key], "text", { inputMode: "numeric", maxLength: 20 }), "17~20자리 숫자");
    const tall = (n) => { n.querySelector("textarea").rows = 14; return n; };
    const stats = statsEditor(), qna = qnaEditor(), tier = mvpTierEditor(), mvp = area(s.mvp_text), form = (...kids) => el("div", { className: "form" }, ...kids);
    const filled = (...keys) => { const n = keys.filter((k) => s[k]?.trim()).length; return n === keys.length ? "모두 입력됨" : `${keys.length}개 중 ${n}개 입력됨`; };
    return [h("문구·연결"), help("제목을 누르면 펼쳐집니다. 접어 둔 항목도 아래 저장 버튼 하나로 함께 저장됩니다."),
      fold("메인 숫자 실적", "메인 화면 하단 4칸", false, help("메인 화면 아래쪽에 나오는 숫자 4칸입니다. 실제 실적과 맞는 값만 적어 주세요."), stats.node),
      fold("QnA", `질문 ${qna.count}개`, false, help("질문을 누르면 펼쳐서 고칠 수 있습니다. ▲▼로 순서를 바꾸고, 맨 아래에서 새 질문을 추가합니다."), qna.node),
      fold("카카오톡", filled("kakao_url"), true, form(
        item("kakao_url", "카톡 채널 주소", input(s.kakao_url, "url", { placeholder: "https://" }), "비우면 손님 화면의 카카오톡 버튼이 사라집니다."))),
      fold("이용 안내 문구", filled("hours_text", "contact_text", "pay_text", "unpaid_text", "risk_text"), false, help("이용 요금과 문의 화면에 나옵니다. 비워 두면 그 항목은 표시하지 않습니다."), form(
        text("hours_text", "작업 진행 시간", "문의 화면에만 나옵니다."), text("contact_text", "상담 및 문의"), text("pay_text", "입금 안내", "손님에게 보이는 문구입니다."), text("unpaid_text", "미입금 주문 안내", "손님에게 보이는 문구입니다. 실제 입금 기한은 미입금 탭에서 정합니다."), text("risk_text", "이용 전 확인 사항"), text("service_text", "서비스 소개", "지금은 손님 화면에 표시되지 않는 문구입니다."))),
      fold("MVP 등급별 캐릭터·혜택", "실버 · 골드 · 다이아 · 레드 · 블랙", false, help("등급을 고른 뒤 고치면 아래 미리보기에 바로 보입니다. 구간 금액은 단가 탭의 필요 충전 금액을 따릅니다."), tier.node),
      fold("MVP혜택 나머지 글", "머리말 · 공통 · 유의사항", false, item("mvp_text", "", mvp, "", mvpEditor("등급 카드 위아래에 나오는 글 (텍스트 또는 HTML·CSS)", mvp))),
      fold("신청서 확인 항목", filled("agree_text"), false, form(
        text("agree_text", "신청서 확인 항목", "한 줄에 하나씩 적습니다. 손님이 모두 체크해야 신청서를 복사할 수 있습니다."))),
      fold("이용약관 · 개인정보 처리방침", filled("terms_text", "privacy_text"), false, help("모든 손님 화면 맨 아래 링크로 열리는 글입니다. 줄을 바꾸면 그대로 보이고, 한 항목에 2만 자까지 쓸 수 있습니다."), form(
        tall(text("terms_text", "이용약관")), tall(text("privacy_text", "개인정보 처리방침"))),
        el("div", { className: "btns", style: "margin-top:12px" }, ...[["/terms", "이용약관 화면 보기"], ["/privacy", "개인정보 처리방침 화면 보기"]].map(([href, textContent]) => el("a", { className: "btn alt", href, target: "_blank", rel: "noopener", textContent })))),
      fold("사업자 정보", filled("biz_text"), false, form(text("biz_text", "사업자 정보", "모든 손님 화면 맨 아래에 나옵니다."))),
      fold("디스코드 (직원 전용)", filled("discord_guild_id", "discord_admin_channel_id", "discord_admin_role_id"), false, help("예약 알림과 /예약, /미입금 명령에만 씁니다. 손님 화면에는 나오지 않습니다."), form(
        id("discord_guild_id", "서버 ID"), id("discord_admin_channel_id", "관리자 채널 ID"), id("discord_admin_role_id", "직원 역할 ID"))),
      el("div", { className: "act stick" }, button("문구·연결 저장", (b) => save(b, "PUT", "settings", () => Object.fromEntries([...inputs.map(([k, i]) => [k, i.value]), ["stats_json", stats.value()], ["qna_json", qna.value()], ["mvp_json", tier.value(mvp.value.trim() !== (s.mvp_text ?? "").trim())]].filter(([, v]) => v !== undefined)), "문구와 연결을 저장했습니다.",
        () => { delete drafts.stats; delete drafts.qna; delete drafts.mvp; fetch("/api/site", { cache: "reload" }).catch(() => {}); })))]; },
  "변경 기록": () => { const box = el("div", { className: "log" }, el("p", { className: "empty", textContent: "불러오는 중입니다." }));
    const at = (utc) => kst(Date.parse(`${utc.replace(" ", "T")}Z`)).replace("T", " ");
    api("GET", "audit").then((rows) => box.replaceChildren(table(["시각", "누가", "대상", "바꾸기 전", "바꾼 뒤"], rows.map((r) => [at(r.at), r.actor, (r.code ?? "").replace(/^문구·연결 (\w+)$/, (m, k) => LOG_NAMES[k] ?? m), r.before || "-", r.after || "-"]), "아직 기록이 없습니다.")),
      (e) => box.replaceChildren(el("p", { className: "empty", textContent: e.message })));
    return [h("최근 변경 100건"), box]; },
};
function draw() {
  const tabButton = (t) => { const b = el("button", { type: "button", textContent: t === "미입금" && data.unpaid.length ? `미입금 ${data.unpaid.length}` : t, onclick: () => { tab = t; draw(); } }); b.role = "tab"; b.setAttribute("aria-selected", t === tab); return b; };
  $("#tabs").replaceChildren(...GROUPS.map(([name, list]) => { const g = el("div", { className: "tab-group" }, el("span", { textContent: name }), el("div", {}, ...list.map(tabButton))); g.role = "presentation"; return g; }));
  view.replaceChildren(el("p", { className: "about", textContent: ABOUT[tab] }), ...TABS[tab]());
}
try { data = await api("GET", "all"); draw(); } catch (e) { view.replaceChildren(el("p", { className: "empty", textContent: e.message })); }

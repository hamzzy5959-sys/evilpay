// 문구 바꾸기 안의 긴 글 편집기: 안내 글, QnA, MVP 등급·나머지 글, 신청서 확인 항목, 약관, 사업자 정보, 말풍선, 카톡 미리보기 사진 (#T-26)
import { $, api, area, ask, button, card, chip, draftOf, el, field, guard, input, note, pictures, S, saveSettings, shrink, sm, store, toast } from "./ui.js";
import { AGREE_DEFAULT } from "../apply-form.js";
import { QNA_MAX, checkQna, qnaOf } from "../content.js";
import { GUIDE_LINES, GUIDE_MAX, GUIDE_PAGES, guideOf } from "../guide-lines.js";
import { MVP_MAX, MVP_TEMPLATE, sanitizeMvpHtml, isMvpHtml } from "../mvp.js";
import { MVP_LIMIT, MVP_TIERS, checkMvp, mvpRest, mvpTiersOf, mvpView, stageHtml, tierCardHtml } from "../mvp-tiers.js";
import { mountStage } from "../mvp-stage.js";

// key: { 설정 이름: 글 } 임시본 하나와 저장 막대. pack은 저장할 값을 만들고, 잘못됐으면 오류를 던진다
function editor(id, saved, build, pack) {
  const d = draftOf(id, saved), state = el("span", { className: "sm" }); state.setAttribute("role", "status"); guard.add(d.dirty);
  const paint = () => { const on = d.dirty(); state.textContent = on ? "아직 저장 전입니다." : "바뀐 내용이 없습니다."; go.disabled = undo.disabled = !on; };
  const go = button("사이트에 반영", (b) => saveSettings(b, () => pack(d.list), undefined, d.reset)), undo = button("변경 취소", async () => { if (await ask({ title: "저장하지 않은 변경을 모두 취소할까요?", ok: "변경 취소", danger: true, no: "계속 고치기" })) { d.reset(); store.draw(); } }, "alt");
  const node = build(d, paint); paint();
  return [...node, el("div", { className: "bar" }, state, el("div", { className: "seg" }, undo, go))];
}
const texts = (id, items) => () => { const s = S(), saved = Object.fromEntries(items.map(([k, , , , def]) => [k, s[k] ?? def ?? ""]));
  return editor(id, saved, (d, paint) => [card("", ...items.map(([k, name, help, rows = 3]) => { const i = area(d.list[k], rows); i.maxLength = 20000; i.oninput = () => { d.list[k] = i.value; paint(); }; return field(name, i, help); }))], (v) => Object.fromEntries(items.map(([k]) => [k, v[k].trim()]).filter(([k, x]) => x !== saved[k].trim()))); };
const DUE = "{입금기한}이라고 적으면 '예약·입금'에서 정한 시간으로 자동으로 채워집니다.";

function guide() {
  const saved = { ...Object.fromEntries(Object.keys(GUIDE_LINES).map((k) => [k, ""])), ...guideOf(S()) };
  return editor("guide", saved, (d, paint) => [card("캐릭터 말풍선", sm(`각 화면 위쪽 캐릭터가 하는 말입니다. ${GUIDE_MAX}자까지 쓸 수 있고, 비워 두면 흐리게 보이는 기본 글이 나옵니다.`), ...Object.keys(GUIDE_LINES).map((k) => { const i = input(d.list[k], "text", { maxLength: GUIDE_MAX, placeholder: GUIDE_LINES[k] }); i.oninput = () => { d.list[k] = i.value; paint(); }; return field(GUIDE_PAGES[k], i); }))], (v) => ({ guide_json: JSON.stringify(v) }));
}
// QnA: 질문을 누르면 펼쳐서 고치고, 줄마다 순서 변경·삭제, 맨 아래에서 새 질문을 추가한다
function qna() {
  const open = new Set(), box = el("div", { className: "qa-list" });
  const focus = (list, x, what) => { const n = box.children[list.indexOf(x)]?.querySelector(what); n?.focus(); n?.scrollIntoView({ block: "center" }); };
  return editor("qna", qnaOf(S(), +S().voucher_monthly_cap || 0), (d, touched) => { const list = d.list;
    const row = (x, i) => {
      const name = el("b"), head = el("button", { type: "button", className: "qa-open" }, el("span", { textContent: `${i + 1}` }), name), paintName = () => { name.textContent = x.q.trim() || "(새 질문)"; };
      const q = input(x.q, "text", { maxLength: QNA_MAX.q, placeholder: "예: 예약 시간을 바꿀 수 있나요?" }), a = area(x.a, 5); a.maxLength = QNA_MAX.a; a.placeholder = "답변을 적어 주세요. 줄을 바꾸면 그대로 보입니다."; q.oninput = () => { x.q = q.value; paintName(); touched(); }; a.oninput = () => { x.a = a.value; touched(); };
      const body = el("div", { className: "qa-body" }, field("질문", q), field("답변", a)), showBody = (on) => { on ? open.add(x) : open.delete(x); body.hidden = !on; head.setAttribute("aria-expanded", on); }; head.onclick = () => showBody(body.hidden);
      const move = (sign, step, word) => { const b = chip(sign, null, () => { list.splice(i, 1); list.splice(i + step, 0, x); paint(); touched(); const n = box.children[i + step], again = n.querySelector(`.qa-${word}`); (again.disabled ? n.querySelector(".qa-open") : again).focus(); }); b.classList.add(`qa-${word}`); b.disabled = !list[i + step]; b.setAttribute("aria-label", `${i + 1}번 질문 ${word === "up" ? "위로" : "아래로"} 옮기기`); return b; };
      const del = chip("삭제", null, async () => { if ((x.q.trim() || x.a.trim()) && !(await ask({ title: `'${x.q.trim() || "새 질문"}' 질문을 뺄까요?`, ok: "빼기", body: ["'사이트에 반영'을 눌러야 손님 화면에서 사라집니다."] }))) return; list.splice(i, 1); open.delete(x); paint(); touched(); }); del.setAttribute("aria-label", `${i + 1}번 질문 삭제`);
      paintName(); showBody(open.has(x)); return el("div", { className: "qa-item" }, el("div", { className: "qa-head" }, head, el("div", { className: "qa-tools" }, move("▲", -1, "up"), move("▼", 1, "down"), del)), body);
    };
    const paint = () => box.replaceChildren(...(list.length ? list.map(row) : [el("p", { className: "empty", textContent: "등록한 질문이 없습니다. 이대로 반영하면 QnA 화면에 '아직 등록된 질문이 없습니다.'가 나옵니다." })])); paint();
    return [card("QnA 질문과 답변", sm("질문을 누르면 펼쳐서 고칠 수 있습니다."), box, button("+ 새 질문 추가", () => { if (list.length >= QNA_MAX.items) return toast(`QnA는 ${QNA_MAX.items}개까지 등록할 수 있습니다.`); const x = { q: "", a: "" }; list.push(x); open.add(x); paint(); touched(); focus(list, x, "input"); }, "alt"))];
  }, (list) => { const bad = checkQna(list); if (bad) { const x = list[bad.index]; if (x) { box.children[bad.index].querySelector(".qa-body").hidden = false; focus(list, x, x.q.trim() ? "textarea" : "input"); } throw new Error(bad.error); } return { qna_json: JSON.stringify(list) }; });
}
// MVP 등급 5개: 등급을 골라 캐릭터·말풍선·대표 아이템·상세 혜택을 고치고, 손님 화면과 같은 모양을 바로 본다
let at = 0;
function mvpTiers() {
  let go; const L = MVP_LIMIT;
  return editor("mvp", mvpTiersOf(S()), (d, touched) => {
    const tabs = el("div", { className: "chips" }), form = el("div"), box = el("div", { className: "mvp-body mvp-preview", id: "mvpTierPreview" }); let timer;
    const preview = () => { const view = mvpView(d.list, store.data.tiers); box.innerHTML = `${stageHtml(view, at)}<section class="mvp-tier-grid">${tierCardHtml(view[at])}</section>`; mountStage(box, { index: at, play: false, onSelect: go }); };
    const changed = () => { touched(); clearTimeout(timer); timer = setTimeout(preview, 150); }; go = (i) => { at = i; paint(); };
    const paint = () => { const x = d.list[at], name = MVP_TIERS[at].name;
      const one = (key, title, help, long) => { const n = long ? area(x[key], 3) : input(x[key]); n.maxLength = L[key]; n.oninput = () => { x[key] = n.value; changed(); }; return field(title, n, help); };
      const rows = (o, key, title, help) => { const n = area(o[key].join("\n"), 4); n.oninput = () => { o[key] = n.value.split("\n"); changed(); }; return field(title, n, help); };
      const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp" }), face = el("img", { className: "face", src: mvpView(d.list)[at].src, alt: `${name} 캐릭터` });
      file.onchange = async () => { if (!file.files[0]) return; file.disabled = true; try { x.img = (await api("POST", "images", await shrink(file.files[0], 900, "image/png"))).key; } catch (e) { toast(e.message); } changed(); if (form.contains(file)) paint(); };
      const back = button("기본 캐릭터로 되돌리기", () => { x.img = ""; changed(); paint(); }, "alt"); back.disabled = !x.img;
      const group = (g, i) => { const title = input(g.title); title.maxLength = L.title; title.oninput = () => { g.title = title.value; changed(); }; return el("fieldset", {}, el("legend", { textContent: `혜택 묶음 ${i + 1}` }), field("묶음 제목", title), rows(g, "items", "혜택 (한 줄에 하나)"), button("이 묶음 빼기", async () => { if (await ask({ title: `'${g.title || `묶음 ${i + 1}`}' 묶음을 뺄까요?`, ok: "빼기" })) { x.groups.splice(i, 1); changed(); paint(); } }, "alt")); };
      const add = button("+ 혜택 묶음 추가", () => { x.groups.push({ title: "", items: [] }); changed(); paint(); }, "alt"); add.disabled = x.groups.length >= L.groups;
      tabs.replaceChildren(...MVP_TIERS.map((y, i) => chip(y.name, i === at, () => { go(i); tabs.children[i].focus(); })));
      form.replaceChildren(el("h3", { textContent: `${name} 캐릭터와 말풍선` }), el("div", { className: "row" }, face, el("div", { className: "grow" }, field("캐릭터 사진", file, "배경이 투명한 PNG나 WEBP를 권합니다."), back)), el("div", { className: "form" }, one("who", "말풍선 이름"), one("pill", "추천 표시 (카드 위)")), one("line", "말풍선 설명", `${L.line}자까지`, true), one("sub", "한 줄 소개"),
        el("h3", { textContent: `${name} 대표 아이템` }), el("div", { className: "form" }, one("icon", "아이콘 (이모지)"), one("item", "아이템 이름")), one("desc", "아이템 설명"), rows(x, "chips", "혜택 칩 (한 줄에 하나)", `${L.chips}개까지, 하나에 ${L.chip}자까지`), el("h3", { textContent: `${name} 상세 혜택` }), ...x.groups.map(group), add); preview(); };
    paint(); return [sm("등급 이름은 '전체 공통'의 등급 이름에서, 구간 금액은 '요금·단가'에서 바꿉니다."), tabs, el("div", { className: "grid two" }, card("", form), card("미리보기", box))];
  }, (list) => { const bad = checkMvp(list); if (bad) { if (bad.index !== undefined) go(bad.index); throw new Error(bad.error); } return { mvp_json: JSON.stringify(list) }; });
}
// 등급 카드 위아래의 글. 글머리표 글이나 간단한 HTML로 쓴다. 허용하지 않는 태그·모양 코드는 화면에 나오지 않는다
function mvpText() {
  return editor("mvptext", { v: S().mvp_text ?? "" }, (d, touched) => { const ta = area(d.list.v, 18), box = el("div", { className: "mvp-body mvp-preview" }), count = sm(""); ta.classList.add("code"); ta.spellcheck = false; let timer;
    const paint = () => { const { head, tail } = mvpRest(ta.value), cut = isMvpHtml(ta.value) && /<style|\sstyle\s*=/i.test(ta.value); box.innerHTML = `${head}<p class="mvp-lead">— 이 자리에 등급별 카드가 들어갑니다 —</p>${tail}`; count.textContent = `${ta.value.length.toLocaleString("ko-KR")} / ${MVP_MAX.toLocaleString("ko-KR")}자${cut ? " · 모양 코드(style)는 안전을 위해 화면에 적용되지 않습니다. 미리보기를 확인해 주세요." : ""}`; };
    ta.oninput = () => { d.list.v = ta.value; touched(); clearTimeout(timer); timer = setTimeout(paint, 200); }; paint();
    return [el("div", { className: "grid two" }, card("MVP혜택 나머지 글", sm("머리말, 모든 등급 공통, 꼭 확인해 주세요, 기준일, 맨 아래 버튼입니다. 비워 두면 기본 글이 나옵니다. '공식 서비스가 아닙니다' 문장은 예전에 정한 대로 화면에서 빠집니다."), ta, count, button("기본 글 불러오기", async () => { if (!ta.value.trim() || await ask({ title: "기본 글로 바꿀까요?", ok: "불러오기", body: ["적어 둔 글이 기본 글로 바뀝니다. 반영하기 전까지는 손님 화면이 그대로입니다."] })) { ta.value = MVP_TEMPLATE; ta.oninput(); } }, "alt")), card("미리보기", box))];
  }, (v) => { if (v.v.length > MVP_MAX) throw new Error(`${MVP_MAX.toLocaleString("ko-KR")}자까지 쓸 수 있습니다.`);
    // 등급 내용을 한 번도 저장하지 않았으면 예전 글에서 이어받아 보여 주고 있다. 그 글을 바꿀 때 함께 저장해 사라지지 않게 한다
    return { mvp_text: isMvpHtml(v.v) ? sanitizeMvpHtml(v.v) : v.v, ...(S().mvp_json ? {} : { mvp_json: JSON.stringify(mvpTiersOf(S())) }) }; });
}
function share() {
  return editor("share", { k: S().share_image ?? "" }, (d, touched) => { const pics = pictures(d.list.k ? [d.list.k] : [], { max: 1, changed: () => { d.list.k = pics.list[0] ?? ""; touched(); paint(); } }), img = el("img", { className: "sharepic", alt: "카톡 미리보기 사진" }), paint = () => { img.src = pics.list[0] ? `/img/${pics.list[0]}` : "/assets/share.jpg"; }; paint();
    return [card("카톡에 주소 보낼 때 뜨는 사진", img, sm("가로 1200 × 세로 630 크기를 권합니다. 비워 두면 기본 사진이 나옵니다. 제목과 소개는 왼쪽 '전체 공통'에서 바꿉니다."), pics.node, note("바꾼 뒤에도 카톡에 예전 글·사진이 보이면 사용 설명서의 '카톡 미리보기 새로고침'을 따라 해 주세요."))];
  }, (v) => ({ share_image: v.k }));
}
export const EDITORS = [
  ["share", "카톡 미리보기 사진", share, "카톡 링크 공유 이미지 og 썸네일", "/"],
  ["guide", "캐릭터 말풍선", guide, "치비 오르카 말풍선 인사말", "/apply"],
  ["rules", "이용 안내 글", texts("rules", [["contact_text", "상담 및 문의"], ["pay_text", "입금"], ["unpaid_text", "미입금 주문", DUE], ["risk_text", "꼭 확인하세요", "테스트 문구가 남아 있으면 챗봇이 입금 계좌를 안내하지 않습니다."]]), "입금 안내 미입금 유의사항 문의 방법 이용 안내", "/contact"],
  ["qna", "QnA", qna, "자주 묻는 질문 답변", "/qna"],
  ["mvp", "MVP 등급별 혜택", mvpTiers, "실버 골드 다이아 레드 블랙 캐릭터 혜택 쿠폰", "/mvp"],
  ["mvptext", "MVP혜택 나머지 글", mvpText, "모든 등급 공통 꼭 확인해 주세요 기준일", "/mvp"],
  ["agree", "신청서 확인 항목", texts("agree", [["agree_text", "신청서 확인 항목", "한 줄에 하나씩 적습니다. 손님이 모두 체크해야 신청서를 복사할 수 있습니다. 모두 지우면 확인 없이 넘어갑니다.", 6, AGREE_DEFAULT]]), "동의 체크 확인 충전한도", "/"],
  ["policy", "이용약관 · 개인정보 처리방침", texts("policy", [["terms_text", "이용약관", "줄을 바꾸면 그대로 보입니다. [확정 필요]는 정식 오픈 전에 모두 채워 주세요.", 16], ["privacy_text", "개인정보 처리방침", "무엇을 적을지는 사용 설명서의 '사장님이 정하실 것 5번'에서 고를 수 있습니다.", 16]]), "약관 개인정보 환불 보관 책임자", "/privacy"],
  ["biz", "사업자 정보", texts("biz", [["biz_text", "사업자 정보", "모든 손님 화면 맨 아래에 나옵니다."]]), "상호 대표자 사업자등록번호 주소 통신판매", "/"],
];

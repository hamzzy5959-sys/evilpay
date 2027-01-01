// 설정 탭과 변경 기록·되돌리기 (#T-32)
import { hourName } from "../capacity.js";
import { timeText } from "../rules.js";
import { META } from "../copy-meta.js";
import { readCopy } from "../copy.js";
import { NOTICE_MAX } from "../kakao-id.js";
import { talkOf } from "../talk.js";
import { api, ask, button, card, draftOf, el, field, input, lateNote, note, row, S, saveSettings, sm, store, undo, when, won } from "./ui.js";

/* ---------- 정식 오픈 전에 바꿀 것 ---------- */
// 예전 방식(입금 확인, 챗봇, 신분증·비밀번호 요청)이 남은 글. 기본 글은 새로 바뀌었지만 직접 저장한 글은 그대로 나가므로 알려 준다
export const OLD_WORDS = /입금|계좌|챗봇|디스코드|오픈\s?채팅|카톡 채널|카카오톡 채널|신분증|비밀번호|비번|pf\.kakao/;
export function unready() {
  const s = S(), out = [], add = (name, why, to) => out.push({ name, why, to });
  if (/테스트|검증용/.test(s.biz_text ?? "") || !s.biz_text) add("사업자 정보", s.biz_text || "비어 있음", "copy:biz");
  if (/테스트/.test(s.risk_text ?? "")) add("이용 안내의 '꼭 확인하세요'", s.risk_text, "copy:rules");
  for (const [k, n] of [["terms_text", "이용약관"], ["privacy_text", "개인정보 처리방침"]]) if (!s[k] || /\[(임시|확정 필요|테스트)\]/.test(s[k])) add(n, "[임시] 또는 [확정 필요]가 남아 있음", "copy:policy");
  const to = { terms_text: "copy:policy", privacy_text: "copy:policy", biz_text: "copy:biz", contact_text: "copy:rules", risk_text: "copy:rules", qna_json: "copy:qna", qna_text: "copy:qna", guide_json: "copy:guide", mvp_text: "copy:mvptext", mvp_json: "copy:mvp" };
  for (const [k, v] of Object.entries(s)) { if (k.startsWith("copy_")) { for (const [c, text] of Object.entries(readCopy({ [k]: v }, [k]))) if (OLD_WORDS.test(String(text))) add("예전 안내가 남은 문구", String(text).slice(0, 60), `copy:${c}`); } else if (to[k] && k !== "privacy_text" && !String(v).startsWith("[임시]") && OLD_WORDS.test(v)) add(keyName(k), `예전 안내 낱말이 있음: ${v.match(OLD_WORDS)[0]}`, to[k]); }
  for (const [list, on, name] of [[store.data.notices, "published", "공지"], [store.data.popups, "visible", "팝업"]]) { const live = list.filter((n) => n[on]).map((n) => n.title + n.body); if (live.some((x) => /테스트/.test(x))) add(`테스트 ${name}`, `손님에게 보이는 ${name}에 '테스트'가 있음`, "news"); if (live.some((x) => OLD_WORDS.test(x))) add(`예전 안내가 남은 ${name}`, "입금·챗봇 같은 예전 안내가 있는지 확인", "news"); }
  return out;
}

/* ---------- 설정 ---------- */
export function setPage() {
  const s = S(), d = draftOf("set", { kakao_id: s.kakao_id ?? "", home_notice: s.home_notice ?? "" }), todo = unready();
  const id = input(d.list.kakao_id, "text", { maxLength: 31, autocapitalize: "none", autocomplete: "off", spellcheck: false, className: "kakao-in" }), line = input(d.list.home_notice, "text", { maxLength: NOTICE_MAX, placeholder: "비워 두면 보이지 않습니다" });
  const paint = () => { go.disabled = !d.dirty(); }; id.oninput = () => { d.list.kakao_id = id.value; paint(); }; line.oninput = () => { d.list.home_notice = line.value; paint(); };
  const go = button("저장하기", async (b) => {
    const now = { kakao_id: id.value.trim().replace(/^@/, ""), home_notice: line.value.trim() }, diff = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== (s[k] ?? "")));
    if (diff.kakao_id !== undefined && !(await ask({ title: "카톡 ID를 바꿀까요?", ok: "이 ID로 바꾸기", body: [el("p", { className: "big", textContent: now.kakao_id || "(비어 있음)" }), "메인, 예약 완료 화면, 떠 있는 버튼, 모든 화면의 맨 아래가 함께 바뀝니다. 다른 휴대폰에서 이 ID로 친구 추가가 되는지 먼저 확인해 주세요."] }))) return;
    saveSettings(b, diff, "저장했습니다. (손님 화면 반영까지 최대 1분)", d.reset, d.revs);
  }, "dark wide"); paint();
  const open = (text, to) => el("button", { type: "button", className: "adv", textContent: `· ${text} →`, onclick: () => store.go(to) });
  return { body: [lateNote(d), store.data.test ? note("지금은 로그인 없이 열리는 테스트 사이트입니다. 주소를 아는 사람은 누구나 바꿀 수 있으니 실제 카톡 ID를 넣지 마세요.") : "",
    field("사장님 카카오톡 ID (한 곳만 바꾸면 전체 반영)", id), field("메인 한 줄 공지 (선택)", line),
    el("div", { className: "field" }, el("b", { textContent: "단가 · 등급 목표 금액" }), el("button", { type: "button", className: "open-btn", textContent: "실버~블랙 5종 수정 열기 →", onclick: () => store.go("price") })), go,
    el("section", { className: "adv-box" }, el("p", { textContent: "고급 관리 (필요할 때만)" }), open("문구·약관·처리방침 수정", "copy"), open("공지사항·팝업 글 수정", "news"), open("변경 기록·되돌리기", "log"), open("사용 설명서", "help")),
    todo.length ? card(`정식 오픈 전에 바꿀 것 ${todo.length}개`, ...todo.map((x) => row(x.name, x.why, button("고치기", () => store.go(x.to), "alt")))) : "",
    sm(`로그인: ${store.data.test ? "테스트 모드 (로그인 없음)" : store.data.login}`)] };
}

/* ---------- 변경 기록·되돌리기 ---------- */
const KEYS = { kakao_id: "사장님 카톡 ID", home_notice: "메인 한 줄 공지", terms_text: "이용약관", privacy_text: "개인정보 처리방침", biz_text: "사업자 정보", hours_text: "예전 운영시간 글", contact_text: "상담 및 문의", risk_text: "꼭 확인하세요", service_text: "서비스 소개", mvp_text: "MVP혜택 나머지 글", mvp_json: "MVP 등급별 혜택", guide_json: "캐릭터 말풍선", qna_json: "QnA", qna_text: "예전 QnA", stats_json: "예전 숫자 실적", share_image: "카톡 미리보기 사진", talk_json: "상담·작업 시간과 상담 상태", voucher_monthly_cap: "상품권 월 한도" };
const GROUP = { copy_common: "전체 공통", copy_meta: "창 제목·카톡 미리보기", copy_home: "메인", copy_notfound: "없는 주소" }, KIND = { price: "요금·단가", slots: "매일 받는 자리 수", override: "날짜별 자리 수", notice: "공지", popup: "팝업" };
const keyName = (k) => KEYS[k] ?? (k.startsWith("copy_") ? `문구 · ${GROUP[k] ?? META[Object.keys(META).find((x) => x.startsWith(`${k.slice(5)}.`))]?.[0] ?? k}` : k);
const short = (v) => (v.length > 160 ? `${v.slice(0, 160)}…` : v);
// 되돌리면 어떤 값이 되는지 한 줄로 보여 준다
function told(h) {
  if (h.value === null) return h.source === "settings" ? "아직 저장한 적이 없던 때 (기본값)" : h.kind === "override" ? "기본 자리 수" : "등록하기 전 (되돌리면 이 글이 내려갑니다)";
  if (h.source === "settings") { if (h.key === "talk_json") { const v = talkOf({ talk_json: h.value }); return `상담 ${timeText(v.talk.start)}~${timeText(v.talk.end)}${v.work ? `, 작업 ${timeText(v.work.start)}~${timeText(v.work.end)}` : ""} · ${v.mode === "auto" ? "시간표대로" : v.mode === "open" ? "직접 상담 가능" : "직접 상담 불가"}`; }
    if (h.key.startsWith("copy_")) { const x = Object.entries(readCopy({ [h.key]: h.value }, [h.key])); return x.length ? short(x.map(([, v]) => (Array.isArray(v) ? v.map((y) => y.name).join(", ") : `'${v}'`)).join(" / ")) : "모두 기본 문구"; } return short(h.value) || "(비어 있음)"; }
  const v = JSON.parse(h.value); return h.kind === "price" ? v.tiers.map((x) => `${x.name} ${x.voucher_per_10k}/${x.cash_per_10k}`).join(", ") + ` · 한도 ${won(+v.cap)}` : ["slots", "override"].includes(h.kind) ? short(v.map((x) => `${hourName(x.hour)} ${x.capacity || "휴무"}`).join(", ")) : `'${v.title}'${(v.published ?? v.visible) ? " (보임)" : " (숨김)"}`;
}
export const history = async () => (await api("GET", "history")).map((h) => ({ ...h, name: h.source === "settings" ? keyName(h.key) : `${KIND[h.kind]}${h.kind === "override" ? ` ${h.ref}` : ""}` }));
async function back(h) {
  const body = [`${h.name}을(를) ${when(h.at)}에 바꾸기 전 값으로 돌립니다.`, el("p", { className: "quote", textContent: told(h) })];
  if (h.key?.startsWith("copy_")) body.push(note("그 뒤에 이 화면 묶음에서 바꾼 다른 문구도 함께 그때 값으로 돌아갑니다."));
  if (h.kind === "price") body.push(note("이미 받은 예약 금액은 바뀌지 않습니다."));
  if (["slots", "override"].includes(h.kind)) body.push(note("이미 받은 예약은 취소되지 않고, 새 예약만 바뀐 자리 수를 따릅니다."));
  if (h.key === "kakao_id") body.push(note("손님이 연락할 곳이 바뀝니다. 지금 쓰는 카톡 ID가 맞는지 꼭 확인해 주세요."));
  if (await ask({ title: "이전 값으로 되돌릴까요?", ok: "되돌리기", body })) undo([{ source: h.source, id: h.id }]);
}
let logTab = "back";
export function logPage() {
  const box = el("div", {}, sm("불러오는 중입니다.")), fail = (e) => box.replaceChildren(el("p", { className: "empty", textContent: e.message }));
  if (logTab === "back") history().then((l) => box.replaceChildren(...(l.length ? l.map((h) => row(h.name, el("div", {}, sm(`${when(h.at)} · ${h.actor ?? ""}`), el("p", { className: "quote", textContent: `바꾸기 전: ${told(h)}` })), button("이 전으로 되돌리기", () => back(h), "alt"))) : [el("p", { className: "empty", textContent: "아직 바꾼 기록이 없습니다." })])), fail);
  else api("GET", "audit").then((l) => box.replaceChildren(...(l.length ? l.map((r) => { const cells = [["시각", when(r.at)], ["누가", r.actor], ["대상", (r.code ?? "").replace(/^문구·연결 (\w+)$/, (m, k) => keyName(k))], ["바꾸기 전", r.before || "-"], ["바꾼 뒤", r.after || "-"]]; return el("dl", { className: "log" }, ...cells.flatMap(([k, v]) => { const d = el("dd", { textContent: v }); d.dataset.label = k; return [el("dt", { textContent: k }), d]; })); }) : [el("p", { className: "empty", textContent: "아직 기록이 없습니다." })])), fail);
  const pick = el("div", { className: "seg" }, ...[["back", "되돌리기"], ["all", "모든 기록 (최근 100건)"]].map(([v, n]) => { const b = el("button", { type: "button", textContent: n, onclick: () => { logTab = v; store.draw(); } }); b.setAttribute("aria-pressed", v === logTab); return b; }));
  return { body: [el("div", { className: "tools" }, pick), note("내가 하지 않은 변경, 특히 카톡 ID와 단가가 바뀌어 있으면 로그인 이메일부터 확인하세요. 항목마다 최근 20번까지 되돌릴 수 있고, 예약 취소는 되돌릴 수 없습니다."), card("", box)] };
}

// 문구 바꾸기: 손님 화면을 직접 눌러 고치는 비주얼 에디터(기본)와 목록·검색 편집기 (#T-26)
import { COPY } from "../copy-data.js";
import { META } from "../copy-meta.js";
import { fill, isList, readCopy, varsIn } from "../copy.js";
import { missingVars, multiline, packCopy } from "../copy-check.js";
import { talkOf, hoursText } from "../talk.js";
import { timeText } from "../rules.js";
import { $, API, area, ask, button, card, chip, el, field, guard, input, link, note, S, save, sm, store, tag, toast } from "./ui.js";
import { clashes } from "./draft.js";
import { EDITORS } from "./editors.js";
import { keysOf as keysIn } from "./visual-keys.js";

const PAGE_URL = { "전체 공통": "/", 메인: "/", 신청방법: "/apply", MVP혜택: "/mvp", "이용 요금": "/pricing", QnA: "/qna", 예약현황: "/reservation", 공지사항: "/notice", 문의: "/contact", 이용약관: "/terms", "개인정보 처리방침": "/privacy", "없는 주소(404)": "/404" };
// 화면에서 직접 고치기의 페이지 탭: 손님 화면이 있는 11개
const TABS = ["메인", "신청방법", "MVP혜택", "이용 요금", "QnA", "예약현황", "공지사항", "문의", "이용약관", "개인정보 처리방침", "없는 주소(404)"];
const pages = [...new Set(Object.values(META).map((m) => m[0]))], norm = (s) => String(s).replace(/\s/g, "").toLowerCase();
// view: visual = 손님 화면에서 직접(기본), list = 목록·검색
let at = "메인", view = "visual", find = "", edits = {}, bases = {}, errors = {}, focusKey = "", previewOn = true;
let sheet = null, sheetFrom = "", locDlg = null, barPaint = () => {}, liveTimer, findTimer;
// bases: 칸마다 고치기 시작할 때의 서버 값. 그 사이 다른 사람이 같은 칸을 바꿨는지 저장 전에 본다
const edit = (k, v, sv) => { if (!(k in edits)) bases[k] = sv[k] ?? null; edits[k] = v; }, drop = (k) => { delete edits[k]; delete bases[k]; }, clear = () => { edits = {}; bases = {}; errors = {}; };
guard.add(() => Object.keys(edits).length > 0);
// 검색 도움: 이 낱말을 찾으면 관련 설정도 함께 보여 준다
const JUMPS = [[/상담|운영|영업|문의시간|휴무|쉬는/, "상담 가능/불가, 상담·작업 시간, 휴무 바꾸기", "talk"], [/단가|금액|요금|한도/, "요금·단가 바꾸기", "price"], [/공지|팝업/, "공지·팝업 올리기", "news"], [/카톡|카카오|채널/, "카톡 채널 주소 바꾸기", "link"], [/계좌|입금/, "입금 계좌와 입금 기한", "auto"]];

const saved = () => readCopy(S()), text = (v) => (Array.isArray(v) ? v.map((x) => x.name).join(" ") : v);
const nameOf = (k) => META[k][4] || (isList(k) ? META[k][1] : fillShort(COPY[k]));
const fillShort = (s) => (s.length > 34 ? `${s.slice(0, 34)}…` : s.replaceAll("\n", " "));
const sampleVars = () => ({ 상담시간: hoursText(talkOf(S()).talk), 등급: "실버", 금액: "78,000원", 총금액: "100만 원", 접수번호: "EP-1227-A7K2", 접수번호끝4자리: "A7K2", 예약일시: `12/27(일) ${timeText("20:00")}`, 일시: `12/27(일) ${timeText("20:00")}`, 계좌: "은행 000-0000", 예금주: "예금주", 기한: `12월 27일 ${timeText("21:00")}`, 현재: "1", 전체: "5" });

/* ---------- 저장 전 글을 손님 화면에 바로 반영 ---------- */
const packDraft = () => { const ok = {}; for (const [k, v] of Object.entries({ ...saved(), ...edits })) { const r = packCopy(k, v); if (!r.error && r.value !== null) ok[k] = r.value; } return ok; };
// sessionStorage.copyDraft에 남기고(새로 열 때도 이어 보이게), 떠 있는 미리보기 iframe 모두에 새로고침 없이 다시 칠한다
function applyDraft() {
  const ok = packDraft();
  try { sessionStorage.copyDraft = JSON.stringify(ok); } catch { /* 저장이 막힌 브라우저 */ }
  for (const f of document.querySelectorAll("iframe.ep-frame")) { try { f.contentWindow?.__epPreviewApply?.(ok); } catch { /* 아직 불러오는 중이면 load 때 읽는다 */ } }
}
// 입력 중에는 120ms 묶어서, 적용·되돌리기는 바로
function live(now) { clearTimeout(liveTimer); if (now) applyDraft(); else liveTimer = setTimeout(applyDraft, 120); }

/* ---------- iframe 손님 화면 위에서 편집할 자리 찾기 ---------- */
const KEYSEL = "[data-t],[data-ta],[data-tl]";
// 요소에 걸린 문구 칸: data-t(글자 조각 순서) · data-ta(aria-label, alt 같은 속성) · data-tl(링크가 든 글)
const keysOf = (node) => keysIn(node, META);
const findEl = (doc, key) => [...doc.querySelectorAll(KEYSEL)].find((n) => n.getClientRects().length && keysOf(n).some((x) => x.k === key)) ?? null;
function highlight(frame, key) {
  const ep = frame.__ep; if (!ep) return false;
  const n = ep.find(key); if (!n) return false;
  ep.setSel(n); try { n.scrollIntoView({ block: "center" }); } catch { /* 다른 화면 */ } return true;
}
const highlightAll = (key) => { if (key) for (const f of document.querySelectorAll("iframe.ep-frame")) highlight(f, key); };
const HINT = `[data-t],[data-ta],[data-tl]{cursor:pointer!important}.ep-hint{outline:2px dashed #ff8fc3!important;outline-offset:3px!important;border-radius:3px}.ep-sel{outline:3px solid #e6287c!important;outline-offset:4px!important;border-radius:3px}`;

// 미리보기 iframe 안에 포인터 힌트와 클릭 가로채기를 건다. 글자·버튼을 누르면 그 자리의 문구 칸을 고치는 시트가 열린다
function attachFrame(frame, focus) {
  let doc; try { doc = frame.contentDocument; } catch { return; }
  if (!doc?.body) return;
  if (!doc.getElementById("ep-hint-style")) { const st = doc.createElement("style"); st.id = "ep-hint-style"; st.textContent = HINT; doc.head.append(st); }
  const pick = (n) => (n?.closest ? n.closest(KEYSEL) : null);
  let hovered = null, selected = null;
  const setSel = (n) => { selected?.classList.remove("ep-sel"); selected = n; if (n) n.classList.add("ep-sel"); };
  doc.addEventListener("pointerover", (e) => { const n = pick(e.target); if (hovered === n) return; hovered?.classList.remove("ep-hint"); hovered = n; if (n && n !== selected) n.classList.add("ep-hint"); }, true);
  doc.addEventListener("click", (e) => {
    const n = pick(e.target);
    if (!n) { if (e.target?.closest?.("a,button,summary,label,input,select,textarea,option")) { e.preventDefault(); e.stopPropagation(); } return; }   // 고칠 수 없는 버튼·링크도 화면이 넘어가지 않게 막는다
    e.preventDefault(); e.stopPropagation();
    const ks = keysOf(n); if (!ks.length) return;
    setSel(n);
    openSheet(ks[0].k, ks.map((x) => x.k));
  }, true);
  doc.addEventListener("submit", (e) => e.preventDefault(), true);
  frame.__ep = { setSel, find: (key) => findEl(doc, key) };
  if (focus) highlight(frame, focus);
}
const previewSrc = (pageName) => `${API}/preview?page=${encodeURIComponent(PAGE_URL[pageName] ?? "/")}&t=${Date.now()}`;
function frameFor(pageName, focus, cls = "ep-frame") {
  const frame = el("iframe", { className: cls, title: "손님 화면" });
  frame.addEventListener("load", () => attachFrame(frame, focus));
  frame.src = previewSrc(pageName);
  return frame;
}
// 화면에서 직접 고치기: 안내 글 + 실제 손님 화면 iframe
function mountViewer(pageName, focus = "") {
  const tip = el("p", { className: "sm ep-tip", textContent: "손님 화면에서 바꿀 글자나 버튼을 직접 누르면 고치는 칸이 열립니다. 가리키면 분홍 테두리가 보입니다." });
  const frame = frameFor(pageName, focus);
  frame.title = "손님 화면 (직접 고치기)";
  frame.addEventListener("load", () => { if (focus && !frame.__ep?.find(focus)) tip.textContent = "이 화면에서 그 글자를 찾지 못했습니다. 다른 화면에 있거나 지금은 숨김 상태일 수 있습니다."; });
  return el("div", { className: "ep-view" }, tip, frame);
}

/* ---------- 고치는 시트 (모바일에서는 아래에서 올라오는 시트) ---------- */
function closeSheet(silent = false) {
  if (!sheet) return;
  const d = sheet, from = sheetFrom; sheet = null; sheetFrom = "";
  d.close?.(); d.remove();
  if (silent) return;
  if (from === "list") store.draw(); else barPaint();
}
// 다시 그리기 전에 떠 있는 시트·위치 보기 창을 조용히 닫는다
function closeOverlays() {
  if (sheet) { const d = sheet; sheet = null; sheetFrom = ""; d.close?.(); d.remove(); }
  if (locDlg) { const d = locDlg; locDlg = null; d.close?.(); d.remove(); }
}
function openSheet(key, keys = [key]) {
  if (!META[key]) return;
  closeSheet(true);
  sheetFrom = locDlg ? "loc" : view === "list" ? "list" : "visual";
  let cur = key;
  const dlg = el("dialog", { className: "ep-sheet" }); dlg.setAttribute("aria-label", "문구 고치기");
  const inner = el("div", { className: "ep-sheet-in" }); dlg.append(inner);
  const draw = () => {
    const k = cur, [page, where, max, kind, , , help] = META[k], sv = saved(), base = sv[k] ?? COPY[k], curVal = () => (k in edits ? edits[k] ?? COPY[k] : base);
    const err = el("p", { className: "err", role: "alert" }), fix = el("div"), count = el("span"), vars = isList(k) ? [] : varsIn(COPY[k]), sample = el("p", { className: "sm" });
    let ctl, back, ok;
    const state = () => { const r = packCopy(k, curVal()); errors[k] = r.error ?? ""; if (!r.error) delete errors[k]; err.textContent = r.error ?? "";
      if (!isList(k)) count.textContent = `${[...String(curVal())].length}/${max}`; back.hidden = JSON.stringify(curVal()) === JSON.stringify(COPY[k]);
      if (vars.length) sample.textContent = r.error ? "" : `손님에게는 이렇게 보여요: ${fill(String(curVal()), sampleVars())}`;
      fix.replaceChildren(...(r.missing ? [button("빠진 자리 다시 넣기", () => { if (!ctl.value) return; ctl.value = `${ctl.value.trimEnd()}${multiline(k) ? "\n" : " "}${missingVars(k, ctl.value).join(" ")}`; ctl.oninput(); ctl.focus(); }, "alt")] : []));
      ok.disabled = !!r.error; barPaint(); };
    const touch = (v) => { const same = JSON.stringify(v) === JSON.stringify(base); if (same) drop(k); else edit(k, v, sv); state(); live(); };
    back = link("기본 문구로 되돌리기", () => { if (k in sv) edit(k, null, sv); else drop(k); draw(); live(true); });
    if (isList(k)) ctl = listField(k, curVal(), touch); else { ctl = multiline(k) ? area(curVal(), Math.min(8, COPY[k].split("\n").length + 2)) : input(curVal()); ctl.oninput = () => touch(ctl.value); ctl.setAttribute("aria-label", nameOf(k)); }
    ok = button("적용", () => { if (errors[k]) return toast(errors[k]); closeSheet(); });
    inner.replaceChildren(
      el("div", { className: "ep-sheet-head" }, el("div", {}, el("b", { className: "ep-sheet-title", textContent: nameOf(k) }), el("p", { className: "sm", textContent: `${page} · ${where}` }), kind === "낭독" ? tag("화면을 읽어 주는 글") : null),
        el("button", { type: "button", className: "ep-x", "aria-label": "닫기", textContent: "×", onclick: () => closeSheet() })),
      ...(keys.length > 1 ? [sm("이 자리에 문구가 여러 개 들어 있습니다. 고칠 것을 고르세요."), el("div", { className: "chips" }, ...keys.map((x) => chip(nameOf(x) || x, x === k, () => { cur = x; draw(); })))] : []),
      ...(vars.length ? [sm(`${vars.join(", ")}처럼 중괄호로 묶인 글자는 손님마다 자동으로 채워집니다. 지우지 말고 앞뒤 말만 바꿔 주세요.`)] : []),
      ctl, err, fix, sample, ...(help ? [sm(help)] : []),
      el("div", { className: "meta" }, el("span", { textContent: isList(k) ? "" : `기본 문구: ${COPY[k].includes("\n") ? `${COPY[k].split("\n")[0]} …` : COPY[k]}` }), count),
      el("div", { className: "ep-sheet-foot" }, back, el("div", { className: "seg end" }, button("닫기", () => closeSheet(), "alt"), ok)));
    state();
  };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(); });
  document.body.append(dlg); sheet = dlg; dlg.showModal(); draw();
  const f = dlg.querySelector("input,textarea"); if (f) { f.focus({ preventScroll: true }); }
}

/* ---------- 목록의 [위치 보기]: 그 문구가 있는 손님 화면을 띄워 분홍 테두리로 표시 ---------- */
function closeLoc(redraw = true) {
  if (!locDlg) return;
  const d = locDlg; locDlg = null; d.close?.(); d.remove();
  if (redraw) store.draw();   // 그 사이 고친 값을 목록 카드에도 반영
}
function openLoc(k) {
  const page = META[k]?.[0], url = PAGE_URL[page];
  if (!url) return toast("이 문구는 화면에 직접 보이는 자리가 없습니다.");
  if (sheet) { const d = sheet; sheet = null; sheetFrom = ""; d.close?.(); d.remove(); }
  closeLoc(false);
  const dlg = el("dialog", { className: "ep-loc" });
  const bar = el("div", { className: "ep-loc-bar" }, el("div", {}, el("b", { textContent: `${page} 화면에서 보기` }), el("p", { className: "sm", textContent: nameOf(k) })), button("닫기", () => closeLoc(), "alt"));
  dlg.append(el("div", { className: "ep-loc-in" }, bar, el("div", { className: "ep-loc-body" }, mountViewer(page, k))));
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); closeLoc(); });
  document.body.append(dlg); locDlg = dlg; dlg.showModal();
}

function listField(k, cur, touch) {
  const list = structuredClone(cur), box = el("div");
  const paint = () => { box.replaceChildren(...list.map((x, i) => { const n = input(x.name, "text", { maxLength: META[k][2] }); n.setAttribute("aria-label", `${i + 1}번째 이름`); n.oninput = () => { x.name = n.value; touch(structuredClone(list)); };
    const up = chip("▲", null, () => { list.splice(i - 1, 0, ...list.splice(i, 1)); paint(); touch(structuredClone(list)); }); up.disabled = !i; up.setAttribute("aria-label", `${x.name} 위로`); const del = chip("빼기", null, () => { list.splice(i, 1); paint(); touch(structuredClone(list)); }); del.disabled = list.length < 2; del.setAttribute("aria-label", `${x.name} 빼기`);
    return el("div", { className: "lrow" }, n, up, del); }), button("+ 항목 추가", () => { let n = 1; while (list.some((x) => x.id === `x${n}`)) n++; list.push({ id: `x${n}`, name: "" }); paint(); touch(structuredClone(list)); box.querySelectorAll("input")[list.length - 1].focus(); }, "alt")); };
  paint(); return box;
}
// 목록 카드 하나
function one(k, bar) {
  const [page, where, max, kind, , , help] = META[k], sv = saved(), base = sv[k] ?? COPY[k], cur = () => (k in edits ? edits[k] ?? COPY[k] : base), node = el("div", { className: "fld", id: `c-${k}` });
  const err = el("p", { className: "err", role: "alert" }), fix = el("div"), count = el("span"), vars = isList(k) ? [] : varsIn(COPY[k]), sample = el("p", { className: "sm" });
  const state = () => { const r = packCopy(k, cur()); errors[k] = r.error ?? ""; if (!r.error) delete errors[k]; err.textContent = r.error ?? ""; node.classList.toggle("ch", k in edits);
    if (!isList(k)) count.textContent = `${[...String(cur())].length}/${max}`; back.hidden = JSON.stringify(cur()) === JSON.stringify(COPY[k]);
    if (vars.length) sample.textContent = r.error ? "" : `손님에게는 이렇게 보여요: ${fill(String(cur()), sampleVars())}`;
    fix.replaceChildren(...(r.missing ? [button("빠진 자리 다시 넣기", () => { ctl.value = `${ctl.value.trimEnd()}${multiline(k) ? "\n" : " "}${missingVars(k, ctl.value).join(" ")}`; ctl.oninput(); ctl.focus(); }, "alt")] : [])); bar(); };
  const touch = (v) => { const same = JSON.stringify(v) === JSON.stringify(base); if (same) drop(k); else edit(k, v, sv); state(); live(); };
  const back = link("기본 문구로 되돌리기", () => { if (k in sv) edit(k, null, sv); else drop(k); live(true); store.draw(); });
  let ctl; if (isList(k)) ctl = listField(k, cur(), touch); else { ctl = multiline(k) ? area(cur(), Math.min(8, COPY[k].split("\n").length + 2)) : input(cur()); ctl.oninput = () => touch(ctl.value); ctl.onfocus = () => look(k); ctl.setAttribute("aria-label", nameOf(k)); }
  const url = PAGE_URL[page];
  // 같은 글자를 쓰는 다른 칸. 저장할 때 함께 바꿀지 묻는다
  node.append(el("div", { className: "row0" }, el("b", { textContent: nameOf(k) }), kind === "낭독" ? tag("화면을 읽어 주는 글") : "", url ? el("button", { type: "button", className: "btn alt ep-jump", textContent: "위치 보기", onclick: () => openLoc(k) }) : null), sm(`${page} · ${where}`), ...(vars.length ? [sm(`${vars.join(", ")}처럼 중괄호로 묶인 글자는 손님마다 자동으로 채워집니다. 지우지 말고 앞뒤 말만 바꿔 주세요.`)] : []), ctl, err, fix, sample, ...(help ? [sm(help)] : []), el("div", { className: "meta" }, el("span", { textContent: isList(k) ? "" : `기본 문구: ${COPY[k].includes("\n") ? `${COPY[k].split("\n")[0]} …` : COPY[k]}` }), count), back); state(); return node;
}
const look = (k) => { if (focusKey === k) return; focusKey = k; highlightAll(k); };
const twins = (k) => { const rep = META[k][7]; return rep ? Object.keys(META).filter((x) => x !== k && META[x][7] === rep) : []; };
async function apply(b) {
  if (Object.keys(errors).length) { const k = Object.keys(errors)[0]; toast(errors[k]); open(k); return; }
  // 같은 글자가 다른 화면에도 있으면 함께 바꿀지 묻는다
  const changes = { ...edits }, sv = saved(), revs = store.data.revs, late = clashes(edits, bases, sv), say = (k, v) => text(v ?? COPY[k]);
  if (late.length && !(await ask({ title: "다른 사람이 먼저 바꾼 문구가 있습니다", danger: true, ok: "내 글로 바꾸기", no: "다시 확인하기", body: ["고치는 사이 아래 문구가 다른 곳에서 바뀌었습니다. 이대로 반영하면 그 글이 사라집니다.", el("ul", {}, ...late.map((k) => el("li", { textContent: `${nameOf(k)}: 지금 '${say(k, sv[k])}' → 내 글 '${say(k, edits[k])}'` })))] }))) return open(late[0]);
  for (const [k, v] of Object.entries(edits)) { if (isList(k)) continue; const old = sv[k] ?? COPY[k], also = twins(k).filter((x) => !(x in changes) && (sv[x] ?? COPY[x]) === old); if (!also.length) continue;
    const next = v ?? COPY[k]; if (next !== old && await ask({ title: "같은 글자를 함께 바꿀까요?", ok: "함께 바꾸기", no: "여기만 바꾸기", body: [`'${old}'이(가) 아래 ${also.length}곳에도 있습니다.`, el("ul", {}, ...also.map((x) => el("li", { textContent: `${META[x][0]} · ${META[x][1]}` }))), `새 글자: ${next}`] })) for (const x of also) if (!packCopy(x, next).error) changes[x] = v; }
  const r = await save(b, "PUT", "copy", { changes, _revs: revs }, undefined, clear);
  if (r.failed?.errors) { const k = Object.keys(r.failed.errors)[0]; open(k); }
}
// 다른 화면에서 부르는 열기: 화면에서 직접 고치기면 그 페이지를 열고 그 자리를 표시, 아니면 목록 카드로
export function open(k) {
  closeOverlays(); find = "";
  if (EDITORS.some(([id]) => id === k)) { at = k; focusKey = ""; store.draw(); return; }
  if (!META[k]) return;
  const page = META[k][0];
  if (view === "visual" && PAGE_URL[page] && !EDITORS.some(([id]) => id === page)) { at = page === "전체 공통" ? "메인" : page; focusKey = k; store.draw(); return; }   // 전체 공통 글자는 모든 화면에 있어 메인에서 찾는다
  view = "list"; at = page; focusKey = k; store.draw();
  requestAnimationFrame(() => { const n = document.getElementById(`c-${k}`); n?.scrollIntoView({ block: "center" }); n?.querySelector("input,textarea")?.focus({ preventScroll: true }); });
}
const hit = (k, q) => norm(`${META[k][4] ?? ""}${text(COPY[k])}${text(saved()[k] ?? "")}${text(edits[k] ?? "")}`).includes(q) || (META[k][5] ?? "").split(",").some((w) => { const x = norm(w); return x && (x.includes(q) || q.includes(x)); }) || norm(`${META[k][0]}${META[k][1]}`).includes(q);

export function copyPage() {
  closeOverlays();
  // 저장·되돌리기·취소 뒤에는 서버 값 기준으로 copyDraft를 다시 맞춰, 옛 임시본이 새 미리보기를 덮지 않게 한다
  applyDraft();
  const q = norm(find), special = EDITORS.find(([id]) => id === at && !q), search = input(find, "search", { placeholder: "사이트에서 본 글자를 그대로 적어 보세요. 예: 상담 불가, 운영시간, 신청하기", id: "copyFind" }); search.setAttribute("aria-label", "바꿀 글자 찾기");
  const count = (p) => Object.keys(META).filter((k) => META[k][0] === p).length, touched = (p) => Object.keys(edits).some((k) => META[k][0] === p);
  const bar = el("div", { className: "bar" }), paintBar = () => { const n = Object.keys(edits).length, bad = Object.values(errors).filter(Boolean).length; bar.hidden = !n; bar.replaceChildren(el("span", { className: bad ? "err" : "", textContent: bad ? `고칠 곳이 ${bad}칸 있습니다.` : `${n}칸 바꿈 · 아직 손님에게는 안 보입니다.` }), el("div", { className: "seg" }, button("취소", async () => { if (await ask({ title: "바꾼 글자를 모두 되돌릴까요?", ok: "모두 취소", danger: true, no: "계속 고치기" })) { clear(); live(true); store.draw(); } }, "alt"), button("사이트에 반영", apply))); };
  barPaint = paintBar;
  const mode = el("div", { className: "seg ep-mode" }, ...[["visual", "화면에서 직접 고치기"], ["list", "목록으로 보기"]].map(([v, name]) => { const b = el("button", { type: "button", textContent: name, onclick: () => { if (view === v) return; view = v; find = ""; focusKey = ""; if (v === "visual" && !TABS.includes(at)) at = TABS[0]; store.draw(); } }); b.setAttribute("aria-pressed", view === v); return b; }));
  const top = el("div", { className: "card ep-top" }, mode, view === "list" ? search : null);

  /* ---------- 화면에서 직접 고치기 (기본) ---------- */
  if (view === "visual") {
    const tabs = el("div", { className: "card ep-tabs" }, ...TABS.map((p) => { const b = el("button", { type: "button", onclick: () => { if (at === p) return; at = p; focusKey = ""; store.draw(); } }, el("span", { textContent: `${p}${touched(p) ? " •" : ""}` })); b.setAttribute("aria-pressed", at === p); return b; }));
    const eds = el("div", { className: "ep-editors" }, el("span", { className: "sm", textContent: "긴 글과 사진" }), ...EDITORS.map(([id, name]) => { const b = el("button", { type: "button", className: "chip", textContent: name, onclick: () => { at = id; store.draw(); } }); if (at === id) b.setAttribute("aria-pressed", true); return b; }));
    return { body: [top, tabs, special ? el("div", { className: "wide" }, ...special[2]()) : el("div", { className: "card ep-stage" }, mountViewer(at, focusKey)), eds, bar] };
  }

  /* ---------- 목록·검색 ---------- */
  const pick = (id, name, n) => { const b = el("button", { type: "button", onclick: () => { at = id; find = ""; focusKey = ""; store.draw(); } }, el("span", { textContent: `${name}${PAGE_URL[id] && touched(id) ? " •" : ""}` }), n ? el("small", { textContent: n }) : null); b.setAttribute("aria-pressed", !q && at === id); return b; };
  const side = el("div", { className: "card pages" }, el("h2", { textContent: "화면" }), ...pages.map((p) => pick(p, p, count(p))), el("h2", { textContent: "긴 글과 사진" }), ...EDITORS.map(([id, name]) => pick(id, name)));
  let main;
  if (special) main = el("div", { className: "wide" }, ...special[2]());
  else {
    const keys = Object.keys(META).filter((k) => (q ? hit(k, q) : META[k][0] === at)), quiet = "눈이 불편한 손님에게 읽어 주는 글", found = q ? EDITORS.filter(([, name, , words]) => norm(name + words).includes(q)) : [], jumps = q ? JUMPS.filter(([re]) => re.test(find)) : [], shown = keys.slice(0, 200), body = [];
    if (q) body.push(sm(`'${find}' 문구 ${keys.length}개${jumps.length + found.length ? ` · 관련 설정 ${jumps.length + found.length}개` : ""}`), ...jumps.map(([, name, to]) => el("div", { className: "go" }, el("b", { textContent: name }), button("열기", () => store.go(to), "alt"))), ...found.map(([id, name]) => el("div", { className: "go" }, el("b", { textContent: name }), button("열기", () => { at = id; find = ""; store.draw(); }, "alt"))), ...(keys.length + jumps.length + found.length ? [] : [el("p", { className: "empty", textContent: "찾는 글자가 없습니다. 띄어쓰기를 줄이거나 짧은 낱말로 찾아보세요. 날짜와 금액 모양은 자동으로 만들어져 바꿀 수 없습니다." })]));
    // 자주 바꾸는 상담 상태를 맨 앞에, 화면에 보이지 않는 낭독용 글은 맨 뒤에 모은다
    const secOf = (k) => (META[k][3] === "낭독" ? quiet : META[k][1]), rank = (k) => (secOf(k) === quiet ? 2 : META[k][1] === "상담 상태" ? 0 : 1); if (!q) { const first = [...new Set(shown.map(secOf))]; shown.sort((a, b) => rank(a) - rank(b) || first.indexOf(secOf(a)) - first.indexOf(secOf(b))); }
    let sec = ""; for (const k of shown) { if (!q && secOf(k) !== sec) { sec = secOf(k); body.push(el("h3", { textContent: sec })); } body.push(one(k, paintBar)); }
    if (at === "카톡 챗봇" || at === "카톡 안내") body.unshift(note("챗봇이 받는 값(상품권, 현금)과 디스코드 명령 이름은 카카오·디스코드 설정과 맞물려 있어 여기서 바꿀 수 없습니다. 카톡 확정 메시지 모양은 챗봇 관리자센터의 확정 안내 블록도 함께 봐 주세요."));
    main = el("div", { className: "card" }, ...body);
  }
  search.oninput = () => { find = search.value; clearTimeout(findTimer); findTimer = setTimeout(() => { store.draw(); const n = $("#copyFind"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  const url = PAGE_URL[at], canSee = !special && !q && url;
  const pv = canSee ? el("div", { className: "card pv" }, el("h2", { textContent: "미리보기" }), sm("고치는 글자에 분홍 테두리가 생깁니다. 비워 두면 기본 문구가 나옵니다."), previewOn ? frameFor(at, focusKey, "ep-frame pv-frame") : "", button(previewOn ? "미리보기 접기" : "미리보기 펴기", () => { previewOn = !previewOn; store.draw(); }, "alt")) : null;
  paintBar();
  return { body: [top, el("div", { className: `copy${pv ? "" : " nopv"}` }, side, main, pv ?? ""), bar] };
}

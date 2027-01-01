import { guideOf } from "./guide-lines.js";
import { linkParts, readCopy, setCopy, t } from "./copy.js";
import { kakaoIdOf } from "./kakao-id.js";
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }
export const won = (n) => n.toLocaleString("ko-KR") + "원";
export const day = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
export async function get(url) { const r = await fetch(url), d = await r.json().catch(() => null); if (!r.ok || !d) throw Object.assign(new Error(d?.error || t("common.error")), { code: d?.code ?? (d?.error ? "" : "network") }); return d; }

// 문구(#T-26): HTML의 data-t(글자), data-ta(낭독·입력 예시), data-tl(링크가 든 글)을 관리자가 바꾼 글로 채운다. 글자로만 넣고 HTML로 읽지 않는다
// data-t="가,나"는 그 요소 바로 아래 글자 조각의 순서다. 다른 코드가 이미 바꾼 글자는 건드리지 않는다
const spots = [], redraw = [];
let kakaoId = "", loaded = false, savedCopy = {};
function collect() {
  for (const n of document.querySelectorAll("[data-t]")) {
    const texts = [...n.childNodes].filter((x) => x.nodeType === 3 && x.data.trim());
    n.dataset.t.split(",").forEach((k, i) => { const x = texts[i]; if (k !== "-" && x) spots.push({ k, last: x.data.trim(), read: () => (x.isConnected ? x.data.trim() : null), write: (v) => { x.data = x.data.replace(x.data.trim(), () => v); } }); });
  }
  for (const n of document.querySelectorAll("[data-ta]")) for (const one of n.dataset.ta.split(";")) { const [name, k] = one.split("="); spots.push({ k, last: n.getAttribute(name), read: () => n.getAttribute(name), write: (v) => n.setAttribute(name, v) }); }
  for (const n of document.querySelectorAll("[data-tl]")) spots.push({ k: n.dataset.tl, last: "", read: () => "", write: (v) => n.replaceChildren(...linkParts(v).map((p) => (p.href ? el("a", { href: p.href, textContent: p.text }) : p.text))) });
}
const VARS = { "home.survey": () => null };   // home.survey(1 / 2)는 home.js가 채운다
function paint() {
  if (!spots.length) collect();
  for (const s of spots) {
    const vars = VARS[s.k]?.(); if (vars === null || s.read() !== s.last) continue;
    const v = t(s.k, vars); if (v !== s.last || !s.last) { s.write(v); if (s.last) s.last = v; }
  }
  document.querySelectorAll("[data-week]").forEach((n) => t("common.weekdays").split(",").forEach((d, i) => { if (n.children[i]) n.children[i].textContent = d.trim(); }));
}
export const onCopy = (fn) => redraw.push(fn);
// 관리자 화면의 미리보기 안에서는 저장 전 글(sessionStorage.copyDraft)을 덮어 보여 주고, 링크를 눌러도 이동하지 않는다
const PREVIEW = window.parent !== window && /\/preview$/.test(location.pathname);
const draft = () => { try { return PREVIEW ? JSON.parse(sessionStorage.copyDraft ?? "{}") : {}; } catch { return {}; } };
if (PREVIEW) document.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); }, true);
// 관리자 비주얼 편집기에서 저장 전 글을 지금 화면에 바로 다시 칠한다(새로고침 없이). 다음에 불러올 때도 남게 sessionStorage라고 저장한다
export const previewApply = (next) => {
  try { sessionStorage.copyDraft = JSON.stringify(next); } catch { /* 저장이 막힌 브라우저 */ }
  setCopy({ ...readCopy(savedCopy), ...next });
  spots.length = 0; paint();
  redraw.forEach((fn) => fn());
  return true;
};
if (PREVIEW) window.__epPreviewApply = previewApply;
const SAVED = "evilpayCopy";
// 지난 방문 때 받은 글을 먼저 그려, 기본 글이 잠깐 보였다 바뀌는 일을 줄인다
if (!document.body.classList.contains("admin")) {
  try { const old = JSON.parse(localStorage[SAVED] ?? "null"); kakaoId = kakaoIdOf({ kakao_id: old?.id }); setCopy({ ...readCopy(old?.copy), ...draft() }); } catch { /* 저장이 막힌 브라우저 */ }
  paint(); paintId();
}
// 모든 손님 화면은 이 함수로 /api/site를 읽는다. 바꾼 문구를 먼저 적용한 뒤 돌려준다
export const loadSite = () => (siteLoad = readSite());
let siteLoad = null;
async function readSite() {
  const site = await get("/api/site"), s = site.settings, copy = Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("copy_")));
  const changed = setCopy({ ...readCopy(copy), ...draft() });
  savedCopy = copy;
  kakaoId = kakaoIdOf(s); loaded = true; paintId();
  paint();
  if (changed) redraw.forEach((fn) => fn());
  if (!PREVIEW) try { localStorage[SAVED] = JSON.stringify({ id: kakaoId, copy }); } catch { /* 저장이 막힌 브라우저 */ }
  return site;
}
// 알림은 창(dialog)이 열려 있으면 그 안에 넣어야 가려지지 않는다
let timer;
export function toast(text, ms = 4000) { const n = $("#toast"); ($("dialog[open]") ?? document.body).append(n); n.textContent = text; n.hidden = false; clearTimeout(timer); timer = setTimeout(() => { n.hidden = true; document.body.append(n); }, ms); }

/* ---------- 사장님 카톡 ID (#T-32) ----------
   settings.kakao_id 하나로 모든 화면의 [data-kakao-id] 글자를 채운다. 복사 버튼은 어디에 있든 data-kakao-copy만 붙이면 된다 */
function paintId() {
  document.querySelectorAll("[data-kakao-id]").forEach((n) => { n.textContent = kakaoId; });
  // 불러왔는데 ID가 없으면 빈 카드와 버튼을 보이지 않는다
  document.querySelectorAll("[data-kakao-box], .lh-copy, .k-float").forEach((n) => { n.hidden = loaded && !kakaoId; });
}
// ① 클립보드 API ② 예전 복사 명령 ③ 둘 다 막힌 인앱 브라우저에서는 false. 실제로 복사됐을 때만 true다
export async function copyText(text) {
  try { let late; await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => { late = setTimeout(() => no(new Error("late")), 800); })]).finally(() => clearTimeout(late)); return true; } catch { /* 아래에서 다시 */ }
  const back = document.activeElement, box = el("textarea", { value: text, readOnly: true, className: "copy-box" }); box.setAttribute("aria-hidden", "true");
  try { ($("dialog[open]") ?? document.body).append(box); box.focus({ preventScroll: true }); box.select(); box.setSelectionRange(0, text.length); return document.execCommand("copy"); }
  catch { return false; } finally { box.remove(); back?.focus?.({ preventScroll: true }); }
}
async function copyId(from) {
  if (!kakaoId) { try { await (siteLoad ?? loadSite()); } catch { /* 아래에서 안내 */ } }
  if (!kakaoId) return toast(t("kakao.none"));
  if (await copyText(kakaoId)) return toast(`✓ ${t("kakao.done")}`);
  // 직접 복사할 수 있게 가까운 ID 글자를 선택해 두고, 알림에도 ID를 적는다
  const near = from.closest("[data-kakao-box]")?.querySelector("[data-kakao-id]") ?? [...document.querySelectorAll("[data-kakao-id]")].find((n) => n.getClientRects().length);
  if (near) try { getSelection().selectAllChildren(near); } catch { /* 선택이 막힌 브라우저 */ }
  toast(t("kakao.fail", { 카톡ID: kakaoId }), 12000);
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-kakao-copy]"); if (!b) return; e.preventDefault(); copyId(b); });

// 모든 손님 화면 공통: 푸터 사업자 문구, 치비 말풍선 문구
export function frame(s) {
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $(".ep-biz-row").hidden = false; }
  for (const [k, v] of Object.entries(guideOf(s))) { const n = $(`[data-guide="${k}"]`); if (n) n.textContent = v; }   // 관리자가 바꾼 말풍선 문구
}

// 오른쪽 아래에 늘 보이는 노란 [카톡 ID 복사] 버튼. 관리자 화면에는 푸터가 없어 생기지 않는다
if ($(".ep-footer")) {
  const label = el("span"), b = el("button", { type: "button", className: "kakao-btn k-float", innerHTML: `<svg class="ic-talk" viewBox="0 0 24 22" aria-hidden="true"><path d="M12 1C5.9 1 1 4.9 1 9.7c0 3.1 2.1 5.8 5.2 7.3l-1 3.7c-.1.4.3.7.6.5l4.4-2.9c.6.1 1.2.1 1.8.1 6.1 0 11-3.9 11-8.7S18.1 1 12 1z" fill="currentColor"/></svg>` }, label);
  const name = () => { label.textContent = t("kakao.copy"); }; name(); onCopy(name);
  b.dataset.kakaoCopy = ""; document.body.append(b);
}

// 메인과 같은 고정 헤더: 스크롤을 내리면 배경을 더 진하게 바꾼다(메인은 home.js도 같이 켠다)
const onScroll = () => document.documentElement.classList.toggle("is-scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

// 공지 팝업: 사이트에 노출 중인 팝업을 차례대로 보여 준다. '오늘 그만 보기'를 누르면 그날은 숨긴다
export function popups(list = []) {
  const box = $("#pops"); if (!box || !list.length || PREVIEW) return;
  const today = new Date().toLocaleDateString("sv"); let hide = {}; try { hide = JSON.parse(localStorage.popups ?? "{}"); } catch { /* 무시 */ }
  const pending = list.filter((p) => hide[p.id] !== today);
  const show = () => { const p = pending.shift(); if (!p) return;
    const close = () => { d.close(); d.remove(); show(); };
    const d = el("dialog", {}, el("div", {}, el("h2", { textContent: p.title }), p.image ? el("img", { src: `/img/${p.image}`, alt: p.title }) : null, el("p", { textContent: p.body }),
      el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("common.word.close"), onclick: close }),
        el("button", { className: "btn alt", textContent: t("common.misc_5"), onclick: () => { hide[p.id] = today; try { localStorage.popups = JSON.stringify(hide); } catch { /* 무시 */ } close(); } }))));
    d.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
    box.append(d); d.showModal(); };
  show();
}

// 상단 메뉴의 신청방법 드롭다운: 바깥을 누르거나 Esc를 누르면 닫힌다
const drop = $(".drop");
if (drop) {
  const btn = $(".drop-btn", drop), menu = $(".drop-menu", drop);
  const open = (on) => { menu.hidden = !on; btn.setAttribute("aria-expanded", on); };
  btn.addEventListener("click", () => open(menu.hidden));
  document.addEventListener("click", (e) => { if (!drop.contains(e.target)) open(false); });
  drop.addEventListener("focusout", (e) => { if (e.relatedTarget && !drop.contains(e.relatedTarget)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { open(false); btn.focus(); } });
}

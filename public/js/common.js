import { guideOf } from "./guide-lines.js";
import { linkParts, readCopy, setCopy, t } from "./copy.js";
import { hoursText, talkOf } from "./talk.js";
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }
export const won = (n) => n.toLocaleString("ko-KR") + "원";
export const day = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
export async function get(url) { const r = await fetch(url), d = await r.json().catch(() => null); if (!r.ok || !d) throw Object.assign(new Error(d?.error || t("common.error")), { code: d?.code ?? (d?.error ? "" : "network") }); return d; }

// 문구(#T-26): HTML의 data-t(글자), data-ta(낭독·입력 예시), data-tl(링크가 든 글)을 관리자가 바꾼 글로 채운다. 글자로만 넣고 HTML로 읽지 않는다
// data-t="가,나"는 그 요소 바로 아래 글자 조각의 순서다. 다른 코드가 이미 바꾼 글자는 건드리지 않는다
const spots = [], redraw = [];
let hours = "", savedCopy = {};
function collect() {
  for (const n of document.querySelectorAll("[data-t]")) {
    const texts = [...n.childNodes].filter((x) => x.nodeType === 3 && x.data.trim());
    n.dataset.t.split(",").forEach((k, i) => { const x = texts[i]; if (k !== "-" && x) spots.push({ k, last: x.data.trim(), read: () => (x.isConnected ? x.data.trim() : null), write: (v) => { x.data = x.data.replace(x.data.trim(), () => v); } }); });
  }
  for (const n of document.querySelectorAll("[data-ta]")) for (const one of n.dataset.ta.split(";")) { const [name, k] = one.split("="); spots.push({ k, last: n.getAttribute(name), read: () => n.getAttribute(name), write: (v) => n.setAttribute(name, v) }); }
  for (const n of document.querySelectorAll("[data-tl]")) spots.push({ k: n.dataset.tl, last: "", read: () => "", write: (v) => n.replaceChildren(...linkParts(v).map((p) => (p.href ? el("a", { href: p.href, textContent: p.text }) : p.text))) });
}
const VARS = { "common.footer_2": () => (hours ? { 상담시간: hours } : null), "home.survey": () => null };   // home.survey(1 / 5)는 home.js가 채운다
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
  try { const old = JSON.parse(localStorage[SAVED] ?? "null"); hours = old?.hours ?? ""; setCopy({ ...readCopy(old?.copy), ...draft() }); } catch { /* 저장이 막힌 브라우저 */ }
  paint();
}
// 모든 손님 화면은 이 함수로 /api/site를 읽는다. 바꾼 문구를 먼저 적용한 뒤 돌려준다
export async function loadSite() {
  const site = await get("/api/site"), s = site.settings, copy = Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("copy_")));
  const changed = setCopy({ ...readCopy(copy), ...draft() });
  savedCopy = copy;
  hours = hoursText(talkOf(s).talk);
  document.querySelectorAll("[data-auto]").forEach((n) => { n.hidden = !site.auto && !PREVIEW; });   // 자동 확정이 꺼져 있으면 약속하지 않는다(#T-27)
  paint();
  if (changed) redraw.forEach((fn) => fn());
  if (!PREVIEW) try { localStorage[SAVED] = JSON.stringify({ hours, copy }); } catch { /* 저장이 막힌 브라우저 */ }
  return site;
}
let timer;
export function toast(text) { const t = $("#toast"); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 4000); }

// 문구를 복사한 뒤 상담창을 연다. 주소가 아직 없으면 복사만 한다
export async function ask(text, url, name, failed = t("common.error_2")) {
  let copied = true, writing; try { writing = navigator.clipboard.writeText(text); } catch { copied = false; }  // 새 창이 열리면 포커스를 잃으므로 복사를 먼저 시작한다
  const win = url ? window.open(url, "_blank") : null;            // 기다리지 않고 바로 열어야 팝업 차단에 걸리지 않는다
  if (win) win.opener = null;
  try { await writing; } catch { copied = false; }
  toast(copied ? (url ? t("common.misc", { 이름: name }) : t("common.misc_2")) : failed);
  return copied;
}
// 손님 문의 창구는 카카오톡 하나만 쓴다(#80)
export const channels = (s) => [["kakao_url", t("common.word.kakao")]].filter(([k]) => /^https:\/\//.test(s[k] ?? "")).map(([k, name]) => ({ url: s[k], name }));

// 모든 손님 화면 공통: 푸터 사업자 문구, 치비 말풍선 문구, 상담 카드의 카카오톡 버튼 주소. 카톡 주소가 없으면 카톡 버튼만 숨긴다
export function frame(s) {
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $(".ep-biz-row").hidden = false; }
  for (const [k, v] of Object.entries(guideOf(s))) { const n = $(`[data-guide="${k}"]`); if (n) n.textContent = v; }   // 관리자가 바꾼 말풍선 문구
  labelChat();
  const [talk] = channels(s), link = $("#epPop [data-kakao]");
  if (talk) { link.href = talk.url; link.hidden = false; }
}

// 오른쪽 아래 '빠른 견적 · 문의' 버튼을 누르면 견적 카드가 열린다. 다시 누르거나 ×, Esc, 바깥을 누르면 닫힌다
// 설정을 불러오지 못해도 견적 버튼은 쓸 수 있게 화면이 열릴 때 바로 만든다
let labelChat = () => {};
const FACE = "/assets/chibi_orca_v2_profile.webp";
function chat() {
  const btn = el("button", { type: "button", className: "ep-chat", innerHTML: `<span class="ep-chat-label"><i aria-hidden="true">✦</i><span data-chat="button"></span></span>
    <span class="ep-chat-face"><img src="${FACE}" alt="" width="82" height="82"><i class="a" aria-hidden="true">✦</i><i class="b" aria-hidden="true">✦</i><i class="c" aria-hidden="true">✦</i></span>` });
  const card = el("div", { className: "ep-pop", id: "epPop", hidden: true, innerHTML: `<button type="button" class="ep-pop-close" >×</button>
    <div class="ep-cta"><svg class="pin" aria-hidden="true"><use href="#ic-bow"/></svg>
      <p class="ep-cta-kicker"><span class="mini"><img src="${FACE}" alt="" width="28" height="28"></span><span data-chat="kicker"></span></p>
      <h4 data-chat="title"></h4><p data-chat="desc"></p><p class="ep-cta-hours" data-chat="hours" hidden></p>
      <div class="ep-cta-btns"><a class="ep-btn primary" href="/#quote"><span data-chat="quote"></span> <span class="arr" aria-hidden="true">→</span></a>
        <a class="ep-btn kakao" data-kakao target="_blank" rel="noopener" hidden data-chat="kakao"></a></div></div>` });
  const open = (on) => { card.hidden = !on; btn.setAttribute("aria-expanded", on); label(); };
  // 글은 뼈대를 만든 뒤 글자로만 채운다. '빠른 견적 · 문의'처럼 · 앞부분은 굵게 보인다
  const label = labelChat = () => {
    for (const n of [...btn.querySelectorAll("[data-chat]"), ...card.querySelectorAll("[data-chat]")]) {
      const k = n.dataset.chat;
      if (k === "button") { const [head, ...rest] = t("chat.button").split(" · "); n.replaceChildren(el("b", { textContent: head }), rest.length ? ` · ${rest.join(" · ")}` : ""); }
      else if (k === "hours") { n.hidden = !hours; n.textContent = `${t("talk.label_hours")} ${hours}`; }
      else n.textContent = t(`chat.${k}`);
    }
    $(".ep-pop-close", card).setAttribute("aria-label", t("common.word.close")); card.setAttribute("aria-label", t("common.misc_4"));
    btn.setAttribute("aria-label", t("common.misc_3", { "열기·닫기": t(card.hidden ? "chat.open_label" : "common.word.close") }));
  };
  card.setAttribute("role", "group");
  btn.setAttribute("aria-controls", card.id);
  btn.addEventListener("click", () => open(card.hidden));
  $(".ep-pop-close", card).addEventListener("click", () => { open(false); btn.focus(); });
  card.addEventListener("click", (e) => { if (e.target.closest("a")) open(false); });
  document.addEventListener("click", (e) => { if (!card.contains(e.target) && !btn.contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !card.hidden) { open(false); btn.focus(); } });
  open(false);
  document.body.append(btn, card);
}
if ($(".ep-footer")) chat();   // 관리자 화면에는 푸터가 없다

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

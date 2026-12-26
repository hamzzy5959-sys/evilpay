import { $, el, day, get, loadSite, frame, popups } from "./common.js";
import { t } from "./copy.js";
// 안내 머리는 그대로 두고 #noticeBody 안만 바꾼다. 목록은 고정 → 최신순(API 순서)
const id = new URLSearchParams(location.search).get("id"), body = $("#noticeBody");
const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
const CHEV = '<svg class="nv1-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>';
const svg = (html) => el("template", { innerHTML: html }).content;
const link = (n, className = "") => el("a", { href: `/notice?id=${n.id}`, className });
const time = (n) => el("time", { textContent: day(n.created_at) });

function banner(n) {
  const a = link(n, "nv1-banner"), badge = el("span", { className: "nv1-badge" }), go = el("span", { className: "nv1-go", textContent: t("notice.live") });
  badge.append(svg(PIN), t("notice.live_2")); go.append(svg(CHEV));
  a.append(badge, el("h2", { className: "nv1-title", textContent: n.title }), el("span", { className: "nv1-foot" }, time(n), go));
  return a;
}
function drawList(list) {
  if (!list.length) return body.replaceChildren(el("p", { className: "empty", textContent: t("notice.live_3") }));
  // 고정 공지가 여러 개면 가장 최근 것만 배너로, 나머지는 '중요' 표시를 달아 목록 위쪽에 둔다
  const top = list[0].pinned ? list[0] : null, rest = top ? list.slice(1) : list;
  const row = (n) => { const a = link(n), title = el("span", { className: "nv1-t" }, n.pinned ? el("span", { className: "nv1-pin", textContent: t("common.word.important") }) : null, n.title); a.append(title, time(n), svg(CHEV)); return el("li", {}, a); };
  body.replaceChildren(...[top && banner(top), ...(rest.length ? [
    el("div", { className: "nv1-listhead" }, el("h2", { className: "nv1-h nv-bar", textContent: rest[0].pinned ? t("notice.live_4") : t("notice.live_5") }), el("span", { className: "nv1-count", textContent: t("notice.live_6", { 개수: rest.length }) })),
    el("ul", { className: "nv1-list" }, ...rest.map(row))] : [])].filter(Boolean));
}
function drawPost(n) {
  document.title = t("notice.live_7", { 제목: n.title });
  body.replaceChildren(el("article", { className: "cb-post" }, el("h1", { textContent: n.title }), time(n), el("div", { className: "prose", textContent: n.body }),
    ...n.images.map((k, i) => el("img", { src: `/img/${k}`, alt: t("notice.live_8", { 제목: n.title, 번호: i + 1 }) }))));
}

if (id) {   // 상세에서는 공지 제목이 h1이다
  $(".cb-head").classList.add("is-slim");
  $(".cb-title").replaceWith(el("p", { className: "cb-title", textContent: t("notice.live_9") }));
  $(".cb-says").hidden = true;
}
// 바꾼 문구를 먼저 받아 두고 그린다. 실패하면 기본 글로 그린다
const load = get(id ? `/api/notices?id=${encodeURIComponent(id)}` : "/api/notices"); load.catch(() => {});
await loadSite().then((s) => { frame(s.settings); if (!id) popups(s.popups); }).catch(() => {});
try { if (id) drawPost(await load); else drawList(await load); }
catch (e) { body.replaceChildren(el("p", { className: "empty", textContent: e.code === "gone" ? t("notice.gone") : e.code === "network" ? t("common.error_8") : e.message })); }
if (id) body.append(el("p", { className: "cb-back" }, el("a", { href: "/notice", textContent: t("notice.live_10") })));

import { $, el, day, get, frame, popups } from "./common.js";
// 안내 머리는 그대로 두고 #noticeBody 안만 바꾼다. 목록은 고정 → 최신순(API 순서)
const id = new URLSearchParams(location.search).get("id"), body = $("#noticeBody");
const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
const CHEV = '<svg class="nv1-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>';
const svg = (html) => el("template", { innerHTML: html }).content;
const link = (n, className = "") => el("a", { href: `/notice?id=${n.id}`, className });
const time = (n) => el("time", { textContent: day(n.created_at) });

function banner(n) {
  const a = link(n, "nv1-banner"), badge = el("span", { className: "nv1-badge" }), go = el("span", { className: "nv1-go", textContent: "바로 보기" });
  badge.append(svg(PIN), "중요 공지"); go.append(svg(CHEV));
  a.append(badge, el("h2", { className: "nv1-title", textContent: n.title }), el("span", { className: "nv1-foot" }, time(n), go));
  return a;
}
function drawList(list) {
  if (!list.length) return body.replaceChildren(el("p", { className: "empty", textContent: "아직 올라온 공지가 없습니다." }));
  // 고정 공지가 여러 개면 가장 최근 것만 배너로, 나머지는 '중요' 표시를 달아 목록 위쪽에 둔다
  const top = list[0].pinned ? list[0] : null, rest = top ? list.slice(1) : list;
  const row = (n) => { const a = link(n), title = el("span", { className: "nv1-t" }, n.pinned ? el("span", { className: "nv1-pin", textContent: "중요" }) : null, n.title); a.append(title, time(n), svg(CHEV)); return el("li", {}, a); };
  body.replaceChildren(...[top && banner(top), ...(rest.length ? [
    el("div", { className: "nv1-listhead" }, el("h2", { className: "nv1-h nv-bar", textContent: rest[0].pinned ? "다른 공지" : "일반 공지" }), el("span", { className: "nv1-count", textContent: `${rest.length}건 · 최신순` })),
    el("ul", { className: "nv1-list" }, ...rest.map(row))] : [])].filter(Boolean));
}
function drawPost(n) {
  document.title = `${n.title} | 악녀페이`;
  body.replaceChildren(el("article", { className: "cb-post" }, el("h1", { textContent: n.title }), time(n), el("div", { className: "prose", textContent: n.body }),
    ...n.images.map((k, i) => el("img", { src: `/img/${k}`, alt: `${n.title} 사진 ${i + 1}` }))));
}

if (id) {   // 상세에서는 공지 제목이 h1이다
  $(".cb-head").classList.add("is-slim");
  $(".cb-title").replaceWith(el("p", { className: "cb-title", textContent: "공지사항" }));
  $(".cb-says").hidden = true;
}
get("/api/site").then((s) => { frame(s.settings); if (!id) popups(s.popups); }).catch(() => {});
try { if (id) drawPost(await get(`/api/notices?id=${encodeURIComponent(id)}`)); else drawList(await get("/api/notices")); }
catch (e) { body.replaceChildren(el("p", { className: "empty", textContent: e.message || "공지를 불러오지 못했습니다. 새로고침해 주세요." })); }
if (id) body.append(el("p", { className: "cb-back" }, el("a", { href: "/notice", textContent: "← 공지 목록으로" })));

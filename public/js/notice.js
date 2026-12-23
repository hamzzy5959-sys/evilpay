import { $, el, day, get, frame, popups } from "./common.js";
const id = new URLSearchParams(location.search).get("id"), main = $("#main");
get("/api/site").then((s) => { frame(s.settings); if (!id) popups(s.popups); }).catch(() => {});
try {
  if (id) {
    const n = await get(`/api/notices?id=${encodeURIComponent(id)}`);
    document.title = `${n.title} | 악녀페이`;
    main.replaceChildren(el("article", {}, el("h1", { textContent: n.title }), el("time", { className: "lead", textContent: day(n.created_at) }), el("div", { className: "prose", textContent: n.body }),
      ...n.images.map((k, i) => el("img", { src: `/img/${k}`, alt: `${n.title} 사진 ${i + 1}` }))), el("p", { style: "margin:40px 0" }, el("a", { href: "/notice", textContent: "공지 목록으로" })));
  } else {
    const list = await get("/api/notices");
    main.append(list.length ? el("ul", { className: "news" }, ...list.map((n) => el("li", {}, el("a", { href: `/notice?id=${n.id}` }, el("span", {}, n.pinned ? el("span", { className: "pin", textContent: "중요" }) : null, n.title), el("time", { textContent: day(n.created_at) })))))
      : el("p", { className: "empty", textContent: "아직 올라온 공지가 없습니다." }));
  }
} catch (e) { main.append(el("p", { className: "empty", textContent: e.message || "공지를 불러오지 못했습니다. 새로고침해 주세요." })); }

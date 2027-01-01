// 관리자 화면 뼈대: 탭 3개(예약 · 시간·휴무 · 설정)와 설정 아래의 '고급 관리' 화면 (#T-32). 주소의 # 뒤로 화면을 고른다. 화면마다의 내용은 js/admin/ 폴더에 있다
import { $, api, button, el, reload, store, toast } from "./admin/ui.js";
import { active, ordersPage, todayCount } from "./admin/orders.js";
import { hoursPage } from "./admin/hours.js";
import { leaveNews, newsPage } from "./admin/news.js";
import { pricePage } from "./admin/pricing.js";
import { copyPage, open } from "./admin/copy-page.js";
import { logPage, setPage } from "./admin/more.js";
import { guideHtml } from "./admin/guide-text.js";

const TABS = [["orders", "예약", ordersPage], ["talk", "시간·휴무", hoursPage], ["set", "설정", setPage]];
// 설정 탭에서만 들어가는 화면
const MORE = [["price", "단가 · 등급 목표 금액", pricePage], ["copy", "문구·약관·처리방침 수정", copyPage], ["log", "변경 기록·되돌리기", logPage], ["news", "공지사항·팝업 글", newsPage],
  ["help", "사용 설명서", () => ({ body: [el("div", { className: "guide", innerHTML: guideHtml() })] })]];
const PAGES = Object.fromEntries([...TABS, ...MORE].map((x) => [x[0], x]));
let at = "orders";
const tabOf = (id) => (TABS.some(([t]) => t === id) ? id : "set");
const item = ([id, name], cls) => { const n = id === "orders" ? active().length : 0, b = el("button", { type: "button", className: cls, onclick: () => store.go(id) }, el("span", { textContent: name }), n ? el("span", { className: "n", textContent: n }) : null); if (n) b.setAttribute("aria-label", `${name}, 진행 전 예약 ${n}건`); if (id === tabOf(at)) b.setAttribute("aria-current", "page"); return b; };

store.draw = () => {
  const [, title, page] = PAGES[at], v = page(), sub = tabOf(at) !== at;
  $("#nav").replaceChildren(...TABS.map((x) => item(x, "nav"))); $("#tabs").replaceChildren(...TABS.map((x) => item(x, "")));
  document.title = `${title} | 악녀페이 관리자`;
  $("#view").replaceChildren(el("div", { className: "head" }, el("h1", { textContent: sub ? title : `악녀페이 관리 · ${title}`, tabIndex: -1 }), at === "orders" ? el("span", { className: "today", textContent: `오늘 ${todayCount()}건` }) : sub ? button("← 설정으로", () => store.go("set"), "alt") : null), ...v.body.filter(Boolean));
};
// "copy:biz"처럼 :뒤에 문구 칸을 적으면 그 자리로 간다
store.go = (to) => {
  const [id, spot] = to.split(/:(.*)/); if (id !== at) leaveNews();
  at = id; if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
  if (id === "copy" && spot) open(spot); else store.draw();
  window.scrollTo(0, 0); if (!spot) $("#view h1").focus({ preventScroll: true });
};
store.refresh = async (done, ...more) => { try { await reload(); toast(done, ...more); } catch { toast(`${done} 다만 목록을 새로 불러오지 못했으니 새로고침해 주세요.`); } };
const read = () => { const id = location.hash.slice(1); return PAGES[id] ? id : "orders"; };
addEventListener("popstate", () => { at = read(); if (store.data) store.draw(); });
// 새 예약 알림이 따로 없으므로 예약 탭은 다시 돌아왔을 때와 1분마다 새로 받는다. 창이 떠 있거나 고치는 중이면 건드리지 않는다
const busy = () => document.hidden || at !== "orders" || document.querySelector("dialog[open]") || document.activeElement?.matches("input,select,textarea");
const fresh = async () => { if (busy()) return; try { const d = await api("GET", "all"); if (!busy()) { store.data = d; store.draw(); } } catch { /* 다음 차례에 다시 */ } };
document.addEventListener("visibilitychange", fresh); setInterval(fresh, 60e3);
at = read();
try { await reload(); } catch (e) { $("#view").replaceChildren(el("div", { className: "card" }, el("p", { className: "empty", textContent: e.message }), button("다시 불러오기", () => location.reload()))); }

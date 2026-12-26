// 관리자 화면 뼈대: 메뉴 10개, 휴대폰 아래 탭 5개, 주소의 # 뒤로 화면을 고른다 (#T-26). 화면마다의 내용은 js/admin/ 폴더에 있다
import { $, api, button, el, reload, store, toast } from "./admin/ui.js";
import { ordersPage } from "./admin/orders.js";
import { hoursPage } from "./admin/hours.js";
import { leaveNews, newsPage } from "./admin/news.js";
import { pricePage } from "./admin/pricing.js";
import { copyPage, open } from "./admin/copy-page.js";
import { autoCount, autoPage, linkPage, logPage, todayPage } from "./admin/more.js";
import { guideHtml, mountChoices } from "./admin/guide-text.js";

const MENU = [["매일", [["home", "오늘", "오늘 예약·미입금·상담 상태를 한눈에 보고 바로 처리하는 첫 화면입니다.", todayPage], ["orders", "예약·입금", "들어온 예약을 확인하고, 입금이 맞으면 확정 처리하는 곳입니다.", ordersPage], ["auto", "자동 예약·알림", "챗봇 예약의 입금 자동 확인과 카톡 확정 메시지 상태를 관리합니다.", autoPage]]],
  ["손님 화면", [["copy", "문구 바꾸기", "사이트에 보이는 모든 글자, 버튼, 카톡 링크 미리보기까지 검색해서 바꿉니다.", copyPage], ["talk", "상담·운영·휴무", "상담·작업 시간, 하루 휴무, 시간대별 예약 가능 자리 수를 정합니다.", hoursPage], ["news", "공지·팝업", "공지사항과 사이트 첫 화면 팝업을 올리거나 숨깁니다.", newsPage], ["price", "요금·단가", "등급별 1만 원당 단가, 목표 충전 금액, 상품권 월 한도를 바꿉니다.", pricePage]]],
  ["설정", [["link", "연결·로그인", "카톡 채널 주소, 디스코드 알림, 관리자 로그인 이메일 상태를 확인합니다.", linkPage], ["log", "변경 기록·되돌리기", "누가 언제 무엇을 바꿨는지 보고, 잘못 고친 내용은 이전으로 되돌립니다.", logPage], ["help", "사용 설명서", "매일 쓰는 방법과 카톡·디스코드가 바뀔 때 따라 하는 안내서입니다.", () => { const g = el("div", { className: "guide", innerHTML: guideHtml() }); mountChoices(g); g.addEventListener("click", (e) => { const a = e.target.closest('a[href^="#"]'); if (a) { e.preventDefault(); g.querySelector(a.getAttribute("href"))?.scrollIntoView(); } }); return { body: [g] }; }]]]];
const TABS = [["home", "오늘"], ["orders", "예약"], ["copy", "문구"], ["talk", "시간·휴무"], ["more", "더보기"]], PAGES = Object.fromEntries(MENU.flatMap(([, l]) => l.map((x) => [x[0], x])));
let at = "home";
const badge = (id) => (id === "orders" ? store.data.unpaid.length : id === "auto" ? autoCount() : 0);
const item = (id, name, cls = "nav") => { const n = badge(id), b = el("button", { type: "button", className: cls, onclick: () => store.go(id) }, el("span", { textContent: name }), n ? el("span", { className: "n", textContent: n }) : null); if (n) b.setAttribute("aria-label", `${name}, 처리할 일 ${n}건`); if (id === at) b.setAttribute("aria-current", "page"); return b; };

store.draw = () => {
  const [, title, help, page] = PAGES[at] ?? ["more", "더보기", "나머지 메뉴입니다.", () => ({ body: MENU.map(([g, l]) => el("section", { className: "card" }, el("h2", { textContent: g }), ...l.filter(([id]) => !TABS.some(([t]) => t === id)).map(([id, name, sub]) => { const b = item(id, name, "nav line"); b.append(el("small", { textContent: sub })); return b; }))) })];
  $("#nav").replaceChildren(...MENU.flatMap(([g, l]) => [el("h3", { textContent: g }), ...l.map(([id, name]) => item(id, name))]));
  $("#tabs").replaceChildren(...TABS.map(([id, name]) => { const b = item(id, name, ""); if (id === "more" && !TABS.some(([t]) => t === at)) b.setAttribute("aria-current", "page"); return b; }));
  const v = page(); document.title = `${title} | 악녀페이 관리자`;
  $("#view").replaceChildren(el("div", { className: "head" }, el("div", {}, el("h1", { textContent: title, tabIndex: -1 }), el("p", { textContent: help }), v.sub ? el("p", { className: "sm", textContent: v.sub }) : null), el("div", { className: "seg" }, ...(v.actions ?? []))), ...v.body.filter(Boolean));
};
// "copy:talk.closed"처럼 :뒤에 문구 칸이나 설명서 장을 적으면 그 자리로 간다
store.go = (to) => {
  const [id, spot] = to.split(/:(.*)/); if (id !== at) leaveNews();
  at = id; if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
  if (id === "copy" && spot) open(spot); else store.draw();
  window.scrollTo(0, 0); if (spot && id === "help") document.getElementById(spot)?.scrollIntoView(); else if (!spot) $("#view h1").focus({ preventScroll: true });
};
store.refresh = async (done) => { try { await reload(); toast(done); } catch { toast(`${done} 다만 목록을 새로 불러오지 못했으니 새로고침해 주세요.`); } };
const read = () => { const id = location.hash.slice(1); return PAGES[id] || id === "more" ? id : "home"; };
addEventListener("popstate", () => { at = read(); if (store.data) store.draw(); });
// 오늘·예약 화면은 다시 돌아왔을 때와 1분마다 새로 받는다. 창이 떠 있거나 다른 메뉴에서 고치는 중이면 건드리지 않는다
const fresh = async () => { if (document.hidden || !["home", "orders"].includes(at) || document.querySelector("dialog[open]") || document.activeElement?.matches("input,select,textarea")) return; try { const d = await api("GET", "all"); if (["home", "orders"].includes(at) && !document.querySelector("dialog[open]") && !document.activeElement?.matches("input,select,textarea")) { store.data = d; store.draw(); } } catch { /* 다음 차례에 다시 */ } };
document.addEventListener("visibilitychange", fresh); setInterval(fresh, 60e3);
at = read();
try { await reload(); } catch (e) { $("#view").replaceChildren(el("div", { className: "card" }, el("p", { className: "empty", textContent: e.message }), button("다시 불러오기", () => location.reload()))); }

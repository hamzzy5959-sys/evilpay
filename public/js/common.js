export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }
export const won = (n) => n.toLocaleString("ko-KR") + "원";
export const day = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
export async function get(url) { const r = await fetch(url), d = await r.json(); if (!r.ok) throw new Error(d.error || "불러오지 못했습니다."); return d; }
let timer;
export function toast(text) { const t = $("#toast"); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 4000); }

// 문구를 복사한 뒤 상담창을 연다. 주소가 아직 없으면 복사만 한다
export async function ask(text, url, name, failed = "복사하지 못했어요. 견적을 직접 적어 문의해 주세요.") {
  let copied = true, writing; try { writing = navigator.clipboard.writeText(text); } catch { copied = false; }  // 새 창이 열리면 포커스를 잃으므로 복사를 먼저 시작한다
  const win = url ? window.open(url, "_blank") : null;            // 기다리지 않고 바로 열어야 팝업 차단에 걸리지 않는다
  if (win) win.opener = null;
  try { await writing; } catch { copied = false; }
  toast(copied ? (url ? `문의 문구를 복사했어요. ${name}에 붙여 넣으세요.` : "문의 문구를 복사했어요.") : failed);
  return copied;
}
// 손님 문의 창구는 카카오톡 하나만 쓴다(#80)
export const channels = (s) => [["kakao_url", "카카오톡"]].filter(([k]) => /^https:\/\//.test(s[k] ?? "")).map(([k, name]) => ({ url: s[k], name }));

const TALK_ICON = '<svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor" aria-hidden="true"><path d="M12 3C6.48 3 2 6.46 2 10.7c0 2.72 1.86 5.11 4.66 6.47l-.95 3.47c-.08.3.26.54.52.37l4.16-2.75c.53.05 1.06.08 1.61.08 5.52 0 10-3.4 10-7.64S17.52 3 12 3z"/></svg>';

// 모든 손님 화면 공통: 푸터 이용 안내, 사업자 문구와 오른쪽 아래 카카오톡 버튼. 주소가 없으면 버튼을 만들지 않는다
export function frame(s) {
  const rules = $("footer #rules");
  if (rules) {
    rules.replaceChildren(...[["운영시간", s.hours_text], ["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
      .filter(([, v]) => v).map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }))));
    const guide = $("footer #guide");
    if (guide) guide.hidden = !rules.children.length;
  }
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $("#biz").hidden = false; }
  const [talk] = channels(s);
  if (!talk) return;
  const link = el("a", { className: "talk", href: talk.url, target: "_blank", rel: "noopener", title: `${talk.name} 문의`, innerHTML: TALK_ICON });
  link.setAttribute("aria-label", `${talk.name} 문의 (새 창)`);
  document.body.append(link);
}

// 메인과 같은 고정 헤더: 스크롤을 내리면 배경을 더 진하게 바꾼다(메인은 home.js도 같이 켠다)
const onScroll = () => document.documentElement.classList.toggle("is-scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

// 공지 팝업: 사이트에 노출 중인 팝업을 차례대로 보여 준다. '오늘 그만 보기'를 누르면 그날은 숨긴다
export function popups(list = []) {
  const box = $("#pops"); if (!box || !list.length) return;
  const today = new Date().toLocaleDateString("sv"); let hide = {}; try { hide = JSON.parse(localStorage.popups ?? "{}"); } catch { /* 무시 */ }
  const pending = list.filter((p) => hide[p.id] !== today);
  const show = () => { const p = pending.shift(); if (!p) return;
    const close = () => { d.close(); d.remove(); show(); };
    const d = el("dialog", {}, el("div", {}, el("h2", { textContent: p.title }), p.image ? el("img", { src: `/img/${p.image}`, alt: p.title }) : null, el("p", { textContent: p.body }),
      el("div", { className: "btns" }, el("button", { className: "btn", textContent: "닫기", onclick: close }),
        el("button", { className: "btn alt", textContent: "오늘 그만 보기", onclick: () => { hide[p.id] = today; try { localStorage.popups = JSON.stringify(hide); } catch { /* 무시 */ } close(); } }))));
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

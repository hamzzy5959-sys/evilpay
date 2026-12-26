export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }
export const won = (n) => n.toLocaleString("ko-KR") + "원";
export const day = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
export async function get(url) { const r = await fetch(url), d = await r.json().catch(() => null); if (!r.ok || !d) throw new Error(d?.error || "불러오지 못했습니다. 새로고침해 주세요."); return d; }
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

// 모든 손님 화면 공통: 푸터 사업자 문구와 오른쪽 아래 치비 버튼
export function frame(s) {
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $("#biz").hidden = false; }
  chibi(channels(s)[0]);
}

// 치비 버튼(#T-21): 누르면 '빠른 견적 받기 + 카카오톡 바로 문의' 카드가 열린다. 카톡 주소가 없으면 카톡 버튼만 뺀다
function chibi(talk) {
  if ($(".chibi")) return;
  const face = () => el("img", { src: "/assets/avatar_1751.png", alt: "", width: 260, height: 260 });
  const btn = el("button", { type: "button", className: "chibi-btn" }, face());
  const close = el("button", { type: "button", className: "chibi-close", textContent: "×" });
  const quote = el("a", { className: "chibi-link quote", href: "/#openSurvey", textContent: "빠른 견적 받기 →" });
  const chat = talk ? el("a", { className: "chibi-link kakao", href: talk.url, target: "_blank", rel: "noopener", textContent: `${talk.name} 바로 문의` }) : null;
  const card = el("div", { className: "chibi-card", id: "chibiCard", hidden: true },
    el("p", { className: "chibi-kicker" }, face(), "Quick Quote"), el("h2", { id: "chibiTitle", textContent: "빠른 견적 받기" }),
    el("p", { textContent: "등급과 충전 금액만 고르면 예상 금액을 바로 확인할 수 있어요." }), quote, chat, close);
  card.setAttribute("role", "group");
  card.setAttribute("aria-labelledby", "chibiTitle");
  close.setAttribute("aria-label", "닫기");
  btn.setAttribute("aria-controls", "chibiCard");
  const open = (on) => { card.hidden = !on; btn.setAttribute("aria-expanded", on); btn.setAttribute("aria-label", on ? "빠른 견적·문의 닫기" : "빠른 견적·문의 열기"); };
  const box = el("div", { className: "chibi" }, btn, card);
  open(false);
  btn.addEventListener("click", () => open(card.hidden));
  close.addEventListener("click", () => { open(false); btn.focus(); });
  [quote, chat].forEach((a) => a?.addEventListener("click", () => open(false)));
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !card.hidden) { open(false); btn.focus(); } });
  document.body.append(box);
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

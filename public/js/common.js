import { guideOf } from "./guide-lines.js";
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

// 모든 손님 화면 공통: 푸터 사업자 문구, 치비 말풍선 문구, 상담 카드의 카카오톡 버튼 주소. 카톡 주소가 없으면 카톡 버튼만 숨긴다
export function frame(s) {
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $(".ep-biz-row").hidden = false; }
  for (const [k, v] of Object.entries(guideOf(s))) { const n = $(`[data-guide="${k}"]`); if (n) n.textContent = v; }   // 관리자가 바꾼 말풍선 문구
  const [talk] = channels(s), link = $("#epPop [data-kakao]");
  if (talk) { link.href = talk.url; link.hidden = false; }
}

// 오른쪽 아래 '빠른 견적 · 문의' 버튼을 누르면 견적 카드가 열린다. 다시 누르거나 ×, Esc, 바깥을 누르면 닫힌다
// 설정을 불러오지 못해도 견적 버튼은 쓸 수 있게 화면이 열릴 때 바로 만든다
const FACE = "/assets/chibi_orca_v2_profile.webp";
function chat() {
  const btn = el("button", { type: "button", className: "ep-chat", innerHTML: `<span class="ep-chat-label"><i aria-hidden="true">✦</i><b>빠른 견적</b> · 문의</span>
    <span class="ep-chat-face"><img src="${FACE}" alt="" width="82" height="82"><i class="a" aria-hidden="true">✦</i><i class="b" aria-hidden="true">✦</i><i class="c" aria-hidden="true">✦</i></span>` });
  const card = el("div", { className: "ep-pop", id: "epPop", hidden: true, innerHTML: `<button type="button" class="ep-pop-close" aria-label="닫기">×</button>
    <div class="ep-cta"><svg class="pin" aria-hidden="true"><use href="#ic-bow"/></svg>
      <p class="ep-cta-kicker"><span class="mini"><img src="${FACE}" alt="" width="28" height="28"></span>Quick Quote</p>
      <h4>빠른 견적 받기</h4><p>등급과 충전 금액만 고르면 예상 금액을 바로 확인할 수 있어요.</p>
      <div class="ep-cta-btns"><a class="ep-btn primary" href="/#quote">빠른 견적 받기 <span class="arr" aria-hidden="true">→</span></a>
        <a class="ep-btn kakao" data-kakao target="_blank" rel="noopener" hidden>카카오톡 바로 문의</a></div></div>` });
  const open = (on) => { card.hidden = !on; btn.setAttribute("aria-expanded", on); btn.setAttribute("aria-label", `빠른 견적 · 문의 ${on ? "닫기" : "열기"}`); };
  card.setAttribute("role", "group"); card.setAttribute("aria-label", "빠른 견적 · 문의");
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

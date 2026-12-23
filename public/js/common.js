export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }
export const won = (n) => n.toLocaleString("ko-KR") + "원";
export const day = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
export async function get(url) { const r = await fetch(url), d = await r.json(); if (!r.ok) throw new Error(d.error || "불러오지 못했습니다."); return d; }
let timer;
export function toast(text) { const t = $("#toast"); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 4000); }

// 문구를 복사한 뒤 상담창을 연다. 주소가 아직 없으면 복사만 한다
export async function ask(text, url, name) {
  const win = url ? window.open(url, "_blank") : null;            // 먼저 열어야 팝업 차단에 걸리지 않는다
  if (win) win.opener = null;
  let copied = true; try { await navigator.clipboard.writeText(text); } catch { copied = false; }
  toast(copied ? (url ? `문의 문구를 복사했어요. ${name}에 붙여 넣으세요.` : "문의 문구를 복사했어요.") : "복사하지 못했어요. 견적을 직접 적어 문의해 주세요.");
}
// 손님 문의 창구는 카카오톡 하나만 쓴다(#80)
export const channels = (s) => [["kakao_url", "카카오톡"]].filter(([k]) => /^https:\/\//.test(s[k] ?? "")).map(([k, name]) => ({ url: s[k], name }));

export function frame(s, message = () => "메소작 문의드립니다.", prefix = "") {
  if (s.biz_text) { $("#biz").textContent = s.biz_text; $("#biz").hidden = false; }
  const list = channels(s);
  $("#dock").replaceChildren(el("a", { className: "btn alt", href: "/#quote", textContent: "견적 보기" }),
    ...list.map((c, i) => el("button", { className: i ? "btn alt" : "btn", type: "button", textContent: `${prefix}${c.name} 문의`, onclick: () => ask(message(), c.url, c.name) })));
  $("#dock").hidden = false;
}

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

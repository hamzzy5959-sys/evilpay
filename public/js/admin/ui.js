// public/js/admin/ui.js : 관리자 화면의 공통 도구 (#T-26). 서버 호출, 저장·되돌리기 알림, 확인 창, 입력칸
import { $, el } from "../common.js";
import { kst, label, timeText } from "../rules.js";
import { anyDirty, draftOf as openDraft } from "./draft.js";
export { $, el, kst, label };

// 관리자 API 주소는 지금 열린 화면 주소에서 만든다. 이 파일은 누구나 볼 수 있으므로 주소를 적지 않는다
export const API = `/api${location.pathname.replace(/(\.html|\/)$/, "")}`;
export const store = { data: null, draw: () => {}, go: () => {} };
export const S = () => store.data.settings;
export const won = (n) => (n == null ? "미입력" : `${n.toLocaleString("ko-KR")}원`);
export const man = (n) => `${(n / 1e4).toLocaleString("ko-KR")}만 원`;
export const utc = (s) => Date.parse(`${s.replace(" ", "T")}Z`);
// 날짜·시각: "오늘 새벽 03:17", "12/27 오후 08:00" (시각은 rules.js의 timeText와 같은 표기)
export const when = (s) => { const k = kst(typeof s === "number" ? s : utc(s)), t = kst().slice(0, 10); return `${k.slice(0, 10) === t ? "오늘" : `${+k.slice(5, 7)}/${+k.slice(8, 10)}`} ${timeText(k.slice(11, 16))}`; };

export async function api(method, path, body) {
  let r; try { r = await fetch(`${API}/${path}`, { method, headers: body && !(body instanceof Blob) ? { "content-type": "application/json" } : {}, body: body instanceof Blob ? body : body && JSON.stringify(body), redirect: "manual" }); }
  catch { throw new Error("연결이 끊겼습니다. 인터넷을 확인하고 다시 저장하세요."); }
  if (r.type === "opaqueredirect" || r.status === 403) throw new Error("로그인이 끝났습니다. 새 탭에서 지금 주소를 다시 열어 로그인한 뒤 다시 저장하세요.");
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw Object.assign(new Error(d?.error || "서버가 응답하지 않습니다. 잠시 뒤 다시 시도하세요."), { stale: d?.stale, errors: d?.errors });
  return d;
}
export async function reload() { store.data = await api("GET", "all"); store.draw(); }

let timer;
export function toast(text, action, onclick) {
  const t = $("#toast"); clearTimeout(timer);
  t.replaceChildren(el("span", { textContent: text }), action ? el("button", { type: "button", textContent: action, onclick: () => { t.hidden = true; onclick(); } }) : "");
  t.hidden = false; timer = setTimeout(() => { t.hidden = true; }, action ? 12000 : 5000);
}
export async function undo(items) {
  try { const r = await api("POST", "restore", { items }); await reload(); toast("이전 값으로 되돌렸습니다. (손님 화면 반영까지 최대 1분)", "되돌리기 취소", () => undo(r.undo)); }
  catch (e) { toast(e.message); }
}
// 저장: 성공하면 [방금 수정 되돌리기]가 붙은 알림을 띄운다. 실패하면 화면을 다시 그리지 않아 적던 내용이 남는다
// after는 저장에 성공했을 때만, 다시 그리기 전에 부른다(임시본 지우기)
export async function save(btn, method, path, body, done = "사이트에 반영했습니다. (손님 화면 반영까지 최대 1분)", after) {
  if (btn) btn.disabled = true;
  try {
    const r = await api(method, path, typeof body === "function" ? await body() : body); after?.(r);
    try { await reload(); } catch { toast(`${done} 다만 목록을 새로 불러오지 못했으니 새로고침해 주세요.`); return r; }
    toast(done, r.undo?.length ? "방금 수정 되돌리기" : "", () => undo(r.undo)); return r;
  } catch (e) {
    if (e.stale) toast(e.message, "새로 불러오기", () => reload().catch((x) => toast(x.message))); else toast(e.message);
    return { failed: e };
  } finally { if (btn) btn.disabled = false; }
}
export const saveSettings = (btn, values, done, after, revs = store.data.revs) => save(btn, "PUT", "settings", async () => { const v = typeof values === "function" ? await values() : values; return { ...v, _revs: revs }; }, done, after);
export const prev = (key, versions = store.data.versions) => `prev=${versions[key] ?? 0}`;
// 저장하지 않은 임시본. 다른 메뉴에 다녀와도 남는다
export const draftOf = (key, saved) => openDraft(key, saved, store.data);
export const lateNote = (d) => (d.late ? note("고치는 사이 다른 곳에서 저장된 내용이 바뀌었습니다. 같은 글을 고쳤다면 저장되지 않습니다. 적던 글을 복사해 두고 '변경 취소'를 누르면 새 내용이 나옵니다.") : "");

/* ---------- 확인 창 ---------- */
// check: 이 글을 체크해야 확인 버튼이 눌린다. ok가 null이면 닫기만 있다. 결과: 확인하면 true
export function ask({ title, body = [], ok = "확인", no = "취소", danger = false, check = "", wide = false, onOpen }) {
  return new Promise((resolve) => {
    const d = el("dialog", { className: `dlg${danger ? " danger" : ""}${wide ? " wide" : ""}` }), h = el("h2", { textContent: title, id: "dlgTitle" });
    const yes = ok && el("button", { type: "button", className: `btn${danger ? " red" : ""}`, textContent: ok, disabled: !!check, onclick: () => close(true) });
    const box = check ? tick(check, false, (on) => { yes.disabled = !on; }) : null;
    const close = (v) => { d.close(); d.remove(); resolve(v); };
    d.setAttribute("aria-labelledby", h.id);
    d.append(h, ...[].concat(body).filter(Boolean).map((x) => (typeof x === "string" ? el("p", { textContent: x }) : x)), ...(box ? [box.node] : []),
      el("div", { className: "seg end" }, el("button", { type: "button", className: "btn alt", textContent: ok ? no : "닫기", onclick: () => close(false) }), yes || null));
    d.addEventListener("cancel", (e) => { e.preventDefault(); close(false); });
    document.body.append(d); d.showModal(); onOpen?.(close, d);
  });
}

/* ---------- 조각 ---------- */
let seq = 0;
export const button = (text, onclick, cls = "") => { const b = el("button", { type: "button", className: `btn ${cls}`.trim(), textContent: text }); b.onclick = () => onclick(b); return b; };
export const link = (text, onclick) => el("button", { type: "button", className: "link", textContent: text, onclick });
export const tag = (text, kind = "mutd") => el("span", { className: `tag ${kind}`, textContent: text });
export const card = (title, ...kids) => el("section", { className: "card" }, title ? el("h2", { textContent: title }) : null, ...kids);
export const note = (...kids) => el("p", { className: "note" }, ...kids);
export const sm = (text) => el("p", { className: "sm", textContent: text });
export const row = (title, sub, ...right) => el("div", { className: "row" }, el("div", { className: "grow" }, el("b", { textContent: title }), sub ? (typeof sub === "string" ? el("p", { textContent: sub }) : sub) : null), el("div", { className: "seg" }, ...right));
export const input = (value = "", type = "text", more = {}) => el("input", { type, value: value ?? "", ...more });
export const area = (value = "", rows = 4) => el("textarea", { value: value ?? "", rows });
export const field = (name, control, help) => { control.id ||= `f${++seq}`; return el("div", { className: "field" }, el("label", { htmlFor: control.id, textContent: name }), control, help ? el("small", { textContent: help }) : null); };
export const tick = (text, on, onchange) => { const i = el("input", { type: "checkbox", checked: !!on }); i.onchange = () => onchange?.(i.checked); return { i, node: el("label", { className: "ck" }, i, el("span", { textContent: text })) }; };
export const select = (list, value, onchange) => { const s = el("select", {}, ...list.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === (value ?? "") }))); if (onchange) s.onchange = () => onchange(s.value); return s; };
export const seg = (list, value, onpick) => el("div", { className: "seg" }, ...list.map(([v, t]) => { const b = el("button", { type: "button", textContent: t, onclick: () => onpick(v) }); b.setAttribute("aria-pressed", v === value); return b; }));
export const chip = (text, on, onclick) => { const b = el("button", { type: "button", className: "chip", textContent: text, onclick }); if (on !== null) b.setAttribute("aria-pressed", on); return b; };
export const fold = (title, sub, ...kids) => el("details", { className: "sec" }, el("summary", {}, el("span", { textContent: title }), sub ? el("small", { textContent: sub }) : null), el("div", { className: "sec-body" }, ...kids));
export async function copyText(text, done = "복사했습니다.") { try { await navigator.clipboard.writeText(text); toast(done); } catch { await ask({ title: "직접 복사해 주세요", body: ["자동으로 복사하지 못했습니다. 아래 글을 길게 눌러 복사하세요.", area(text, 8)], ok: null }); } }

/* ---------- 사진 ---------- */
export async function shrink(f, max = 1600, other = "image/jpeg", only) { // 올리기 전에 긴 변을 줄여 저장 공간을 아낀다. 배경이 투명한 그림은 other를 image/png로 준다
  let img; try { img = await createImageBitmap(f); } catch { throw new Error("열 수 없는 사진입니다. JPG, PNG, WEBP로 올리세요."); }
  const r = Math.min(1, max / Math.max(img.width, img.height)), c = el("canvas", { width: Math.round(img.width * r), height: Math.round(img.height * r) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = (type) => new Promise((ok) => c.toBlob(ok, type, 0.85)); if (only) return blob(only);
  const webp = await blob("image/webp");
  return webp?.type === "image/webp" ? webp : blob(other); // 아이폰 사파리는 webp 대신 큰 PNG를 만들어 5MB를 넘길 수 있다
}
export function pictures(keys, { max = 10, changed = () => {} } = {}) {
  const list = [...keys], box = el("div", { className: "thumbs" });
  const paint = () => box.replaceChildren(...list.map((k, i) => el("figure", {}, el("img", { src: `/img/${k}`, alt: `사진 ${i + 1}` }), el("div", { className: "seg" },
    i ? chip("◀", null, () => { list.splice(i - 1, 0, ...list.splice(i, 1)); paint(); changed(); }) : null, chip("빼기", null, () => { list.splice(i, 1); paint(); changed(); })))));
  const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: max > 1 });
  file.onchange = async () => { file.disabled = true;
    for (const f of file.files) { if (max === 1) list.length = 0; if (list.length >= max) { toast(`사진은 ${max}장까지 넣을 수 있습니다.`); break; } try { list.push((await api("POST", "images", await shrink(f))).key); } catch (e) { toast(e.message); } }
    file.value = ""; file.disabled = false; paint(); changed(); };
  paint(); return { list, node: el("div", {}, field(max > 1 ? `사진 (${max}장까지)` : "사진 (1장)", file, "저장을 눌러야 손님 화면에 반영됩니다."), box) };
}
export const guard = new Set([anyDirty]);   // 저장하지 않은 내용이 있는지 묻는 함수들. 창을 닫을 때 확인한다
addEventListener("beforeunload", (e) => { if ([...guard].some((fn) => fn())) e.preventDefault(); });

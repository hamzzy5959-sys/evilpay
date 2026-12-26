// 공지·팝업: 올리기, 고치기, 숨기기. 삭제보다 숨기기를 먼저 권한다 (#T-26)
import { ask, area, button, card, el, field, input, link, note, pictures, prev, save, seg, sm, store, tag, tick } from "./ui.js";
import { day } from "../common.js";
let tab = "notice", edit = null;   // edit: { kind, item } | null
const WARN = "삭제하면 손님 화면에서 바로 사라집니다. 잠깐 내릴 거라면 '숨기기(노출 끄기)'를 써 주세요. 잘못 지웠다면 '변경 기록·되돌리기'에서 최근 20번까지 되살릴 수 있습니다.";
const path = (kind, id) => `${kind}s${id ? `?${prev(`${kind}:${id}`)}` : ""}`;
const bodyOf = (kind, x) => (kind === "notice" ? { id: x.id, title: x.title, body: x.body, pinned: !!x.pinned, published: !!x.published, images: x.images } : { id: x.id, title: x.title, body: x.body, visible: !!x.visible, image: x.r2_key });
function item(kind, x) {
  const on = kind === "notice" ? x.published : x.visible, img = kind === "notice" ? x.images[0] : x.r2_key, key = kind === "notice" ? "published" : "visible", name = kind === "notice" ? "공지" : "팝업";
  return el("article", { className: `card nc${on ? "" : " offd"}` }, img ? el("img", { className: "ph", src: `/img/${img}`, alt: "" }) : el("div", { className: "ph no", textContent: "사진 없음" }), el("div", { className: "in" }, el("div", { className: "seg" }, tag(on ? "손님에게 보임" : "숨김", on ? "ok" : "mutd"), x.pinned ? tag("맨 위 고정", "warn") : null), el("b", { textContent: x.title }), sm(day(x.created_at)),
    el("div", { className: "seg" }, button("수정", () => { edit = { kind, item: x }; store.draw(); }), button(on ? "숨기기" : "보이기", (b) => save(b, "PUT", path(kind, x.id), { ...bodyOf(kind, x), [key]: !on }, on ? `${name}를 숨겼습니다.`.replace("팝업를", "팝업을") : `${name}를 다시 보이게 했습니다.`.replace("팝업를", "팝업을")), "alt"),
      link("삭제", async () => { if (await ask({ title: `'${x.title}' ${name}${kind === "notice" ? "를" : "을"} 삭제할까요?`, danger: true, ok: "삭제하기", no: "그대로 두기", body: [WARN] })) save(null, "DELETE", path(kind, x.id), { id: x.id }, `${name}${kind === "notice" ? "를" : "을"} 삭제했습니다.`); }))));
}
function editor({ kind, item }) {
  // 새로 불러온 뒤에는 최신 글에서 다시 고친다. 예전 글로 덮어쓰지 않게 한다
  const x = item && (store.data[`${kind}s`].find((n) => n.id === item.id) ?? item);
  const notice = kind === "notice", name = notice ? "공지" : "팝업", title = input(x?.title, "text", { maxLength: notice ? 120 : 80 }), body = area(x?.body, 10), on = tick("손님에게 보이기", x ? (notice ? x.published : x.visible) : true), pin = tick("맨 위에 고정하고 메인에 먼저 보이기", x?.pinned), pv = el("div", { className: "phone" });
  const paint = () => pv.replaceChildren(el("p", { className: "mini", textContent: notice ? "공지사항 화면" : "사이트에 들어오면 뜨는 창" }), el("h3", { textContent: title.value || "제목" }), ...pics.list.slice(0, notice ? 10 : 1).map((k) => el("img", { src: `/img/${k}`, alt: "" })), el("p", { className: "pre", textContent: body.value || "내용" }));
  const pics = pictures(notice ? x?.images ?? [] : x?.r2_key ? [x.r2_key] : [], { max: notice ? 10 : 1, changed: () => paint() });
  body.maxLength = notice ? 20000 : 2000; title.oninput = body.oninput = paint; paint();
  const start = JSON.stringify([title.value, body.value, pics.list, on.i.checked, pin.i.checked]), dirty = () => JSON.stringify([title.value, body.value, pics.list, on.i.checked, pin.i.checked]) !== start;
  const back = async () => { if (dirty() && !(await ask({ title: "저장하지 않고 나갈까요?", ok: "나가기", body: ["적은 내용이 사라집니다."] }))) return; edit = null; store.draw(); };
  return [el("div", { className: "grid two" }, card(x ? `${name} 고치기` : `새 ${name}`, field("제목", title, `${title.maxLength}자까지`), field("내용", body, "줄을 바꾸면 그대로 보입니다."), pics.node, on.node, notice ? pin.node : null,
    el("div", { className: "seg end" }, button("목록으로", back, "alt"), button("사이트에 반영", (b) => save(b, x ? "PUT" : "POST", path(kind, x?.id), notice ? { id: x?.id, title: title.value, body: body.value, pinned: pin.i.checked, published: on.i.checked, images: pics.list } : { id: x?.id, title: title.value, body: body.value, visible: on.i.checked, image: pics.list[0] }, `${name}${notice ? "를" : "을"} 저장했습니다. (손님 화면 반영까지 최대 1분)`, () => { edit = null; })))), card("미리보기", pv))];
}
export function newsPage() {
  if (edit) return { body: editor(edit) };
  const list = tab === "notice" ? store.data.notices : store.data.popups;
  return { actions: [button(tab === "notice" ? "새 공지 쓰기" : "새 팝업 만들기", () => { edit = { kind: tab }; store.draw(); })], body: [el("div", { className: "tools" }, seg([["notice", `공지 ${store.data.notices.length}`], ["popup", `팝업 ${store.data.popups.length}`]], tab, (v) => { tab = v; store.draw(); })),
    tab === "popup" ? sm("보이는 팝업이 여러 개면 최근 3개까지 차례로 뜹니다. 내 화면에 안 보이면 '오늘 그만 보기'를 눌렀는지 확인하세요.") : "", list.length ? el("div", { className: "nw" }, ...list.map((x) => item(tab, x))) : el("p", { className: "empty", textContent: tab === "notice" ? "등록한 공지가 없습니다." : "등록한 팝업이 없습니다." }), note("끝난 글은 삭제하지 말고 '숨기기'를 눌러 두면 나중에 다시 쓸 수 있습니다.")] };
}
export const leaveNews = () => { edit = null; };

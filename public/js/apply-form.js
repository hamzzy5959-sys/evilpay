import { quoteLines } from "./quote.js";
import { kst } from "./rules.js";
import { list, t } from "./copy.js";
// public/js/apply-form.js : 신청서(#T-05). 개인정보가 아닌 항목만 사이트에서 받고, 이름·연락처·계정·사진은 복사한 문구의 빈칸으로 남겨 카카오톡에서 채운다.
// 이 파일과 화면은 개인정보를 입력받지도 저장하지도 않는다. 항목을 추가할 때도 지킨다
// 목록은 관리자에서 이름·순서를 바꾸고 더하거나 지울 수 있다. 검사와 분기는 id로 하고 이름은 보여 줄 때만 쓴다(#T-26)
const pairs = (key) => list(key).map((x) => [x.id, x.name]);
export const servers = () => pairs("applyform.servers"), logins = () => pairs("applyform.logins"), routes = () => pairs("applyform.routes"), gifts = () => pairs("applyform.gifts");
const nameOf = (options, id) => options.find(([v]) => v === id)?.[1];
const BARCODE_OVER = 600000;   // 신청 금액이 이보다 크면 넥슨 바코드 사진이 필요하다
// 관리자 화면 문구·연결의 agree_text를 한 번도 저장하지 않았을 때 쓰는 확인 항목(한 줄에 하나)
export const AGREE_DEFAULT = ["넥슨 홈페이지 > 넥슨캐시 > 충전한도 설정에서 한도를 200만~300만 원으로 올려 두었습니다.",
  "진행 중에는 접속을 강제로 끊거나 비밀번호를 바꾸지 않겠습니다.", "입금이 확인되어야 예약이 확정되는 것을 확인했습니다."].join("\n");
export const agreeItems = (text) => (text ?? AGREE_DEFAULT).split("\n").map((s) => s.trim()).filter(Boolean);

// 신청 월: 한국시간 이번 달부터 3개월 뒤까지 4개(예약 달력과 같은 범위). [["2026-12", "2026년 12월"], ...]
export function months(now = Date.now()) {
  const [y, m] = kst(now).split("-").map(Number);
  return [0, 1, 2, 3].map((i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7)).map((v) => [v, `${v.slice(0, 4)}년 ${+v.slice(5)}월`]);
}

// f: { month, server, login, route, used: { culture, happy, nexon }(만 원 단위 문자열), agreed: [확인한 문구] }, q: 견적(split 결과)
// 결과: { month, server, login, route, used, agreed } 또는 { error, field }
export function checkApply(f, q, cap, items, now = Date.now()) {
  const month = months(now).find(([v]) => v === f?.month)?.[1];
  if (!month) return { error: t("applyform.msg"), field: "month" };
  const server = nameOf(servers(), f.server), login = nameOf(logins(), f.login), route = nameOf(routes(), f.route);
  if (!server) return { error: t("applyform.msg_2"), field: "server" };
  if (!login) return { error: t("applyform.msg_3"), field: "login" };
  const used = [];
  for (const [id, name] of gifts()) {
    const s = String(f.used?.[id] ?? "").replace(/[,\s]/g, "");
    if (!/^\d{0,5}$/.test(s)) return { error: t("applyform.msg_4", { 이름: name }), field: id };
    if (+s) used.push([name, +s]);
  }
  const left = Math.max(0, cap - used.reduce((a, [, n]) => a + n, 0) * 1e4);
  if (q.voucher > left) return { error: t("applyform.msg_5", { 남은한도: `${left / 1e4}만 원` }), field: gifts()[0][0] };
  if (!route) return { error: t("applyform.msg_6"), field: "route" };
  const missing = items.findIndex((x) => !f.agreed?.includes(x));
  if (missing >= 0) return { error: t("applyform.msg_7"), field: `agree${missing}` };
  return { month, server, login, loginId: f.login, route, used: used.map(([n, v]) => `${n} ${v}만 원`).join(", ") || t("applyform.msg_8"), agreed: items };
}

// 예약 현황에서 고른 날짜(YYYY-MM-DD)의 달로 신청 월을 맞춘다. 이미 쓴 상품권은 월 기준이라 세 칸을 모두 다시 받는다(없으면 0)
export function moveMonth(f, date, used, q, cap, items, now = Date.now()) {
  const empty = gifts().find(([id]) => !String(used?.[id] ?? "").trim());
  if (empty) return { error: t("applyform.msg_9", { 이름: empty[1] }), field: empty[0] };
  return checkApply({ ...f, month: date.slice(0, 7), used }, q, cap, items, now);
}

// 카카오톡에 붙여 넣을 신청서. a는 checkApply 결과, when은 예약 현황에서 고른 시간
export function applyText(q, a, when = "") {
  return [t("applyform.text_6"), ...(when ? [t("applyform.text_7", { 일시: when })] : []), ...quoteLines(q),
    t("applyform.text_8", { 신청월: a.month }), t("applyform.text_9", { 서버: a.server }), t("applyform.text_10", { 로그인: a.login }), t("applyform.text_11", { 사용내역: a.used }), t("applyform.text_12", { 경로: a.route }),
    ...(a.agreed.length ? ["", t("applyform.text_13"), ...a.agreed.map((x) => `- ${x}`)] : []),
    "", t("applyform.text_14"), ...["applyform.text_15", "applyform.text_16", "applyform.text_17", "applyform.text_18", ...(a.loginId === "naver" ? ["applyform.text_19"] : [])].map((k) => `${t(k)} `),
    "", t("applyform.text_20"), t("applyform.text_21"),
    ...(q.amount > BARCODE_OVER ? [t("applyform.text_22")] : [])].join("\n");
}

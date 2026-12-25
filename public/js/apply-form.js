import { quoteLines } from "./quote.js";
import { kst } from "./rules.js";
// public/js/apply-form.js : 신청서(#T-05). 개인정보가 아닌 항목만 사이트에서 받고, 이름·연락처·계정·사진은 복사한 문구의 빈칸으로 남겨 카카오톡에서 채운다.
// 이 파일과 화면은 개인정보를 입력받지도 저장하지도 않는다. 항목을 추가할 때도 지킨다
export const SERVERS = ["스카니아", "베라", "루나", "제니스", "크로아", "유니온", "엘리시움", "이노시스", "레드", "오로라", "아케인", "노바", "에오스", "핼리오스"];
export const LOGINS = ["넥슨 이메일 로그인", "네이버 로그인", "애플 로그인"];
export const ROUTES = ["검색", "지인 소개", "커뮤니티·SNS", "재이용", "기타"];
export const GIFTS = [["culture", "컬처"], ["happy", "해피"], ["nexon", "넥슨카드"]];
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
  if (!month) return { error: "신청 월을 골라 주세요.", field: "month" };
  if (!SERVERS.includes(f.server)) return { error: "신청 서버를 골라 주세요.", field: "server" };
  if (!LOGINS.includes(f.login)) return { error: "로그인 방식을 골라 주세요.", field: "login" };
  const used = [];
  for (const [id, name] of GIFTS) {
    const s = String(f.used?.[id] ?? "").replace(/[,\s]/g, "");
    if (!/^\d{0,5}$/.test(s)) return { error: `${name} 사용 금액을 만 원 단위 숫자로 입력해 주세요.`, field: id };
    if (+s) used.push([name, +s]);
  }
  const left = Math.max(0, cap - used.reduce((a, [, n]) => a + n, 0) * 1e4);
  if (q.voucher > left) return { error: `이미 쓴 금액을 빼면 상품권은 ${left / 1e4}만 원까지 쓸 수 있습니다. 견적에서 상품권 금액을 줄여 주세요.`, field: GIFTS[0][0] };
  if (!ROUTES.includes(f.route)) return { error: "신청 경로를 골라 주세요.", field: "route" };
  const missing = items.findIndex((t) => !f.agreed?.includes(t));
  if (missing >= 0) return { error: "확인 항목을 모두 체크해 주세요.", field: `agree${missing}` };
  return { month, server: f.server, login: f.login, route: f.route, used: used.map(([n, v]) => `${n} ${v}만 원`).join(", ") || "없음", agreed: items };
}

// 예약 현황에서 고른 날짜(YYYY-MM-DD)의 달로 신청 월을 맞춘다. 이미 쓴 상품권은 월 기준이라 세 칸을 모두 다시 받는다(없으면 0)
export function moveMonth(f, date, used, q, cap, items, now = Date.now()) {
  const empty = GIFTS.find(([id]) => !String(used?.[id] ?? "").trim());
  if (empty) return { error: `${empty[1]} 사용 금액을 입력해 주세요. 없으면 0을 입력합니다.`, field: empty[0] };
  return checkApply({ ...f, month: date.slice(0, 7), used }, q, cap, items, now);
}

// 카카오톡에 붙여 넣을 신청서. a는 checkApply 결과, when은 예약 현황에서 고른 시간
export function applyText(q, a, when = "") {
  return ["[MVP작 신청서]", ...(when ? [`희망 일시: ${when}`] : []), ...quoteLines(q),
    `신청 월: ${a.month}`, `신청 서버: ${a.server}`, `로그인 방식: ${a.login}`, `신청 월에 이미 쓴 상품권: ${a.used}`, `신청 경로: ${a.route}`,
    ...(a.agreed.length ? ["", "[확인한 내용]", ...a.agreed.map((t) => `- ${t}`)] : []),
    "", "[아래 빈칸만 채워 보내 주세요]", "입금자명(카카오톡 프로필명): ", "연락처: ", "계정 아이디: ", "계정 비밀번호: ",
    ...(a.login === "네이버 로그인" ? ["ARS 본인확인(성함/생년월일/통신사/휴대폰번호): "] : []),
    "", "[이 채팅방에 사진으로 보내 주세요]", "- 신분증 사진 (주민등록번호 뒷자리는 가려 주세요)",
    ...(q.amount > BARCODE_OVER ? ["- 넥슨 바코드 사진 (넥슨플레이 앱 > 넥슨캐시 > 캐시 충전하기)"] : [])].join("\n");
}

// public/js/guide-lines.js : 페이지별 치비 말풍선 문구의 기본값·검사 (#T-24). 손님 화면, 관리자 화면, 저장 API가 같이 쓴다
// 저장 위치는 settings의 guide_json(JSON 문자열). 기본 문구는 HTML에도 같은 글로 적혀 있어 API가 실패해도 말풍선이 비지 않는다
export const GUIDE_MAX = 40;
export const GUIDE_PAGES = { home: "메인 (PC 화면)", pricing: "이용 요금", qna: "QnA", apply: "신청방법", reservation: "예약현황", notice: "공지사항", contact: "문의" };
export const GUIDE_LINES = {
  home: "실버부터 블랙까지, 한 번의 예약으로 끝내 드릴게요.",
  pricing: "등급을 고르면 필요한 충전 금액과 예상 금액을 바로 보여 드릴게요.",
  qna: "궁금한 질문을 눌러 보세요. 답이 바로 펼쳐져요.",
  apply: "네 단계면 끝나요. 1번부터 차근차근 따라오세요!",
  reservation: "날짜를 고르고 시간을 누르면 신청하기 페이지로 이동해요.",
  notice: "새 소식을 모아 뒀어요. 제목을 누르면 자세히 볼 수 있어요.",
  contact: "견적·예약·입금 문의는 카카오톡에서 받아요.",
};
const str = (v) => (typeof v === "string" ? v.trim() : "");
const read = (json) => { try { return JSON.parse(json || "null"); } catch { return null; } };
const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// 관리자가 바꾼 문구만. 비었거나 형식이 틀리면 빠지고 HTML의 기본 문구가 그대로 남는다
export function guideOf(s) {
  const saved = read(s?.guide_json);
  return isMap(saved) ? Object.fromEntries(Object.keys(GUIDE_LINES).map((k) => [k, str(saved[k])]).filter(([k, v]) => v && v.length <= GUIDE_MAX && v !== GUIDE_LINES[k])) : {};
}
// 저장 API용: { value } 또는 { error }. 기본값과 같은 문구는 저장하지 않는다
export function packGuide(json) {
  if (!json.trim()) return { value: "" };
  const list = read(json);
  if (!isMap(list) || Object.keys(list).some((k) => !Object.hasOwn(GUIDE_LINES, k) || typeof list[k] !== "string")) return { error: "말풍선 문구 형식이 올바르지 않습니다." };
  const long = Object.keys(list).find((k) => str(list[k]).length > GUIDE_MAX);
  if (long) return { error: `말풍선 문구(${GUIDE_PAGES[long]})는 ${GUIDE_MAX}자까지 쓸 수 있습니다.` };
  const kept = guideOf({ guide_json: json });
  return { value: Object.keys(kept).length ? JSON.stringify(kept) : "" };
}

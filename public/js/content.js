// public/js/content.js : QnA와 예전 메인 숫자 실적(#T-24부터 화면에 없음, 저장값만 보존)의 형식·검사. 손님 화면, 관리자 화면, 저장 API가 같이 쓴다
// 저장 위치는 settings의 stats_json, qna_json(JSON 문자열). 비어 있으면 아래 기본값을 쓴다
import { t } from "./copy.js";
import { hoursLines, talkOf } from "./talk.js";
export const STAT_MAX = { label: 12, value: 12, unit: 8 };
export const QNA_MAX = { items: 50, q: 200, a: 2000, total: 50000 };
export const STATS = [
  { label: "누적 작업", value: "12,800", unit: "건+" },
  { label: "재이용률", value: "96.4%", unit: "" },
  { label: "평균 응대", value: "", unit: "3분 이내" },
  { label: "등급 티어", value: "", unit: "5단계" },
];
const str = (v) => (typeof v === "string" ? v.trim() : "");
const read = (json) => { try { return JSON.parse(json); } catch { return null; } };

// 문제가 없으면 null, 있으면 { error, index }
export function checkStats(list) {
  if (!Array.isArray(list) || list.length !== STATS.length) return { error: "숫자 실적은 4칸이어야 합니다." };
  for (const [index, s] of list.entries()) {
    const bad = (error) => ({ error: `숫자 실적 ${index + 1}번째 칸: ${error}`, index });
    if (!str(s?.label)) return bad("이름을 입력하세요.");
    if (!str(s.value) && !str(s.unit)) return bad("숫자나 단위를 입력하세요.");
    if (Object.entries(STAT_MAX).some(([k, n]) => str(s[k]).length > n)) return bad(`이름·숫자는 ${STAT_MAX.value}자, 단위는 ${STAT_MAX.unit}자까지 쓸 수 있습니다.`);
  }
  return null;
}
export function checkQna(list) {
  if (!Array.isArray(list)) return { error: "QnA 형식이 올바르지 않습니다." };
  if (list.length > QNA_MAX.items) return { error: `QnA는 ${QNA_MAX.items}개까지 등록할 수 있습니다.` };
  for (const [index, x] of list.entries()) {
    const bad = (error) => ({ error: `QnA ${index + 1}번: ${error}`, index });
    if (!str(x?.q)) return bad("질문을 입력하세요.");
    if (!str(x.a)) return bad("답변을 입력하세요.");
    if (str(x.q).length > QNA_MAX.q || str(x.a).length > QNA_MAX.a) return bad(`질문은 ${QNA_MAX.q}자, 답변은 ${QNA_MAX.a}자까지 쓸 수 있습니다.`);
  }
  if (JSON.stringify(list).length > QNA_MAX.total) return { error: "QnA 전체 글이 너무 깁니다. 답변을 줄이거나 질문을 나눠 지워 주세요." };
  return null;
}
export const cleanStats = (list) => list.map((s) => ({ label: str(s.label), value: str(s.value), unit: str(s.unit) }));
export const cleanQna = (list) => list.map((x) => ({ q: str(x.q), a: str(x.a) }));
// 저장 API용: JSON 문자열을 검사해 { value } 또는 { error }. 빈 문자열은 기본값으로 되돌리기
export function packContent(key, json) {
  if (!json.trim()) return { value: "" };
  const [check, clean] = key === "stats_json" ? [checkStats, cleanStats] : [checkQna, cleanQna];
  const list = read(json), bad = check(list);
  return bad ? { error: bad.error } : { value: JSON.stringify(clean(list)) };
}

export function statsOf(s) {
  const list = read(s.stats_json || "null");
  return cleanStats(checkStats(list) ? STATS : list);
}
// 예전 형식(qna_text): 빈 줄로 나눈 묶음마다 첫 줄은 질문, 나머지는 답변
const parse = (text) => text.trim().split(/\n\s*\n/).map((b) => { const [q, ...a] = b.trim().split("\n"); return { q, a: a.join("\n") }; }).filter((x) => x.q);
// QnA를 아직 쓰지 않았으면 이미 등록된 안내 문구로 채운다
const basic = (s, cap) => [[t("qna.fallback"), hoursLines(talkOf(s)).join("\n")], [t("qna.fallback_6"), t("qna.fallback_answer_2")], [t("qna.fallback_2"), t("kakao.ask")],
  [t("qna.fallback_7"), t("qna.fallback_answer_3")], [t("qna.fallback_5"), cap > 0 ? t("qna.fallback_answer", { 월한도: `${cap.toLocaleString("ko-KR")}원` }) : ""]]
  .filter(([, a]) => a).map(([q, a]) => ({ q, a }));
// 관리자가 모두 지우고 저장한 목록([])은 빈 목록 그대로 보여 준다
export function qnaOf(s, cap) {
  const list = read(s.qna_json || "null");
  return !checkQna(list) ? cleanQna(list) : s.qna_text?.trim() ? parse(s.qna_text) : basic(s, cap);
}

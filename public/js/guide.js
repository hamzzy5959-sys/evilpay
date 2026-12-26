import { $, el, get, frame } from "./common.js";
import { renderMvpPage } from "./mvp-tiers.js";
import { mountStage } from "./mvp-stage.js";
import { qnaOf } from "./content.js";
// 신청방법·MVP혜택·QnA 화면. MVP혜택과 QnA 내용은 관리자 화면 문구·연결에서 바꾼다
const mvp = $("#mvpText"), qna = $("#qnaList");
try {
  const { settings: s, cap, tiers } = await get("/api/site");
  frame(s);
  // MVP혜택: 등급 5개는 mvp_json, 나머지 글은 mvp_text로 그린다 (mvp-tiers.js)
  if (mvp) { mvp.innerHTML = renderMvpPage(s, tiers); mountStage(mvp); }
  if (qna) {
    const list = qnaOf(s, cap);
    qna.replaceChildren(...(list.length ? list.map(({ q, a }) => el("details", {}, el("summary", { textContent: q }), el("p", { textContent: a })))
      : [el("p", { className: "empty", textContent: "아직 등록된 질문이 없습니다." })]));
  }
} catch {
  const box = mvp ?? qna;
  if (box) box.textContent = "내용을 불러오지 못했습니다. 새로고침해 주세요.";
}

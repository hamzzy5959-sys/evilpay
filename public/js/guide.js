import { $, el, get, frame } from "./common.js";
import { renderMvp } from "./mvp.js";
import { qnaOf } from "./content.js";
// 신청방법·MVP혜택·QnA 화면. MVP혜택과 QnA 내용은 /admin 문구·연결에서 바꾼다
const mvp = $("#mvpText"), qna = $("#qnaList");
try {
  const { settings: s, cap } = await get("/api/site");
  frame(s);
  // MVP혜택: 저장된 문구가 HTML이면 그대로, 예전 텍스트 형식이면 카드 레이아웃으로 그린다 (mvp.js)
  if (mvp) mvp.innerHTML = renderMvp(s.mvp_text) || '<p class="mvp-lead">MVP 혜택 안내를 준비하고 있습니다. 궁금한 점은 카카오톡으로 문의해 주세요.</p>';
  if (qna) {
    const list = qnaOf(s, cap);
    qna.replaceChildren(...(list.length ? list.map(({ q, a }) => el("details", {}, el("summary", { textContent: q }), el("p", { textContent: a })))
      : [el("p", { className: "empty", textContent: "아직 등록된 질문이 없습니다." })]));
  }
} catch {
  const box = mvp ?? qna;
  if (box) box.textContent = "내용을 불러오지 못했습니다. 새로고침해 주세요.";
}

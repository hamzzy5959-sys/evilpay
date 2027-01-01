import { $, el, loadSite, frame } from "./common.js";
import { renderMvpPage } from "./mvp-tiers.js";
import { mountStage } from "./mvp-stage.js";
import { t } from "./copy.js";
import { qnaOf } from "./content.js";
// 신청방법·MVP혜택·QnA 화면. MVP혜택과 QnA 내용은 관리자 화면 문구·연결에서 바꾼다
const mvp = $("#mvpText"), qna = $("#qnaList");
try {
  const { settings: s, cap, tiers } = await loadSite();
  frame(s);
  // MVP혜택: 등급 5개는 mvp_json, 나머지 글은 mvp_text로 그린다 (mvp-tiers.js)
  if (mvp) { mvp.innerHTML = renderMvpPage(s, tiers); mountStage(mvp);
    // 문의 버튼은 카톡 ID를 복사한다. 예전에 저장한 글의 카톡 채널 링크도 주소가 걸러진 채 남아 있으면 같은 버튼으로 쓴다
    mvp.querySelectorAll("a.mvp-btn-g, a:not([href])").forEach((a) => { a.href = "/contact"; a.dataset.kakaoCopy = ""; }); }
  if (qna) {
    const list = qnaOf(s, cap);
    qna.replaceChildren(...(list.length ? list.map(({ q, a }) => el("details", {}, el("summary", { textContent: q }), el("p", { textContent: a })))
      : [el("p", { className: "empty", textContent: t("common.empty") })]));
  }
} catch {
  const box = mvp ?? qna;
  if (box) box.textContent = t("common.error_10");
}

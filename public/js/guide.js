import { $, el, loadSite, frame } from "./common.js";
import { isDate, kst, lastDate, slotLabel } from "./rules.js";
import { renderMvpPage } from "./mvp-tiers.js";
import { mountStage } from "./mvp-stage.js";
import { t } from "./copy.js";
import { qnaOf } from "./content.js";
// 신청방법·MVP혜택·QnA 화면. MVP혜택과 QnA 내용은 관리자 화면 문구·연결에서 바꾼다
const mvp = $("#mvpText"), qna = $("#qnaList");
// 예약현황에서 고른 시간(/apply?date=&time=)이 오면 선택한 시간을 보여 주고, 메인 신청서가 이어 쓰도록 세션에 남긴다
const pickBox = $("#applyPick");
if (pickBox) {
  const q = new URLSearchParams(location.search), d = q.get("date") ?? "", t = (q.get("time") ?? "").match(/^(\d{1,2})(?::00)?$/)?.[1];
  const time = t ? `${t.padStart(2, "0")}:00` : "";
  if (isDate(d) && time && d >= kst().slice(0, 10) && d <= lastDate()) {
    pickBox.hidden = false;
    $("#applyPickWhen").textContent = slotLabel(d, time);
    try { sessionStorage.evilpayPick = JSON.stringify({ date: d, time }); } catch { /* 저장이 막힌 브라우저 */ }
  }
}
try {
  const { settings: s, cap, tiers } = await loadSite();
  frame(s);
  // MVP혜택: 등급 5개는 mvp_json, 나머지 글은 mvp_text로 그린다 (mvp-tiers.js)
  if (mvp) { mvp.innerHTML = renderMvpPage(s, tiers); mountStage(mvp); }
  if (qna) {
    const list = qnaOf(s, cap);
    qna.replaceChildren(...(list.length ? list.map(({ q, a }) => el("details", {}, el("summary", { textContent: q }), el("p", { textContent: a })))
      : [el("p", { className: "empty", textContent: t("common.empty") })]));
  }
} catch {
  const box = mvp ?? qna;
  if (box) box.textContent = t("common.error_10");
}

import { $, el, won, get, frame } from "./common.js";
import { renderMvp } from "./mvp.js";
// 신청방법·MVP혜택·QnA 화면. MVP혜택과 QnA 내용은 /admin 문구·연결에서 바꾼다
const mvp = $("#mvpText"), qna = $("#qnaList");
// 빈 줄로 나눈 묶음마다 첫 줄은 질문, 나머지는 답변
const parse = (text) => text.trim().split(/\n\s*\n/).map((b) => { const [q, ...a] = b.trim().split("\n"); return [q, a.join("\n")]; }).filter(([q]) => q);
// QnA를 아직 쓰지 않았으면 이미 등록된 안내 문구로 채운다
const basic = (s, cap) => [["운영시간이 어떻게 되나요?", s.hours_text], ["문의는 어떻게 하나요?", s.contact_text], ["입금하면 언제 진행되나요?", s.pay_text],
  ["입금하지 않은 예약은 어떻게 되나요?", s.unpaid_text], ["상품권은 얼마까지 쓸 수 있나요?", cap > 0 ? `월 ${won(cap)}까지 상품권 단가가 적용되고, 넘는 금액은 현금 단가로 계산됩니다.` : ""]].filter(([, a]) => a);
try {
  const { settings: s, cap } = await get("/api/site");
  frame(s);
  // MVP혜택: 저장된 문구가 HTML이면 그대로, 예전 텍스트 형식이면 카드 레이아웃으로 그린다 (mvp.js)
  if (mvp) mvp.innerHTML = renderMvp(s.mvp_text) || '<p class="mvp-lead">MVP 혜택 안내를 준비하고 있습니다. 궁금한 점은 카카오톡으로 문의해 주세요.</p>';
  if (qna) {
    const list = s.qna_text ? parse(s.qna_text) : basic(s, cap);
    qna.replaceChildren(...(list.length ? list.map(([q, a]) => el("details", {}, el("summary", { textContent: q }), el("p", { textContent: a })))
      : [el("p", { className: "empty", textContent: "아직 등록된 질문이 없습니다." })]));
  }
} catch {
  const box = mvp ?? qna;
  if (box) box.textContent = "내용을 불러오지 못했습니다. 새로고침해 주세요.";
}

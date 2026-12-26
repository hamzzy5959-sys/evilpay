import { $, el, get, channels, frame } from "./common.js";
try {
  const site = await get("/api/site"), s = site.settings, list = channels(s);
  const box = $("#channels");
  box.replaceChildren(...list.map((c, i) => el("a", { className: i ? "btn alt channel" : "btn channel cb-kakao", href: c.url, target: "_blank", rel: "noopener noreferrer",
    textContent: `${c.name} 채널 열기` })));
  $("#none").hidden = list.length > 0;
  // 이용 안내: 예전에는 모든 화면 푸터에 있던 내용. 값이 있는 항목만 보여 준다
  $("#rules").replaceChildren(...[["운영시간", s.hours_text], ["상담 및 문의", s.contact_text], ["입금", s.pay_text], ["미입금 주문", s.unpaid_text], ["꼭 확인하세요", s.risk_text]]
    .filter(([, v]) => v).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  $("#guide").hidden = !$("#rules").children.length;
  frame(s);
} catch { $("#none").hidden = false; $("#none").textContent = "문의 정보를 불러오지 못했습니다. 새로고침해 주세요."; }

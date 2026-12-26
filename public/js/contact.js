import { $, el, loadSite, channels, frame } from "./common.js";
import { t } from "./copy.js";
import { hoursLines, hoursText, nextChange, nextOpen, talkOf, talkState } from "./talk.js";
// 지금 상담 가능/불가. 직접 바꾼 상태는 끝나는 시각에 저절로 시간표로 돌아간다
let talk, timer;
function drawTalk() {
  const now = talkState(talk), again = t("talk.off_hint", { 다음상담시작: nextOpen(talk) });
  $("#talkNow").replaceChildren(el("b", { className: now.open ? "" : "is-closed", textContent: t(now.open ? "talk.can" : "talk.closed") }), el("span", { textContent: `${t("talk.label_ask")} ${hoursText(talk.talk)}` }),
    now.open ? "" : el("span", { textContent: now.manual ? `${t("talk.pause")} · ${again}` : again }));
  $("#talkNow").hidden = false;
  clearTimeout(timer); timer = setTimeout(drawTalk, nextChange(talk));
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && talk) loadSite().then((x) => { talk = talkOf(x.settings); drawTalk(); }).catch(() => {}); });
try {
  const site = await loadSite(), s = site.settings, list = channels(s);
  talk = talkOf(s); drawTalk();
  const box = $("#channels");
  box.replaceChildren(...list.map((c, i) => el("a", { className: i ? "btn alt channel" : "btn channel cb-kakao", href: c.url, target: "_blank", rel: "noopener noreferrer",
    textContent: t("contact.live", { 이름: c.name }) })));
  $("#none").hidden = list.length > 0;
  // 이용 안내: 예전에는 모든 화면 푸터에 있던 내용. 값이 있는 항목만 보여 준다
  $("#rules").replaceChildren(...[[t("rules.label_5"), hoursLines(talk).join("\n")], [t("rules.label"), s.contact_text], [t("rules.label_2"), s.pay_text], [t("rules.label_3"), s.unpaid_text], [t("rules.label_4"), s.risk_text]]
    .filter(([, v]) => v).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  $("#guide").hidden = !$("#rules").children.length;
  frame(s);
} catch { $("#none").hidden = false; $("#none").textContent = t("common.error_9"); }

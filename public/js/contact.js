import { $, el, get, channels, frame } from "./common.js";
try {
  const site = await get("/api/site"), s = site.settings, list = channels(s);
  const box = $("#channels");
  box.replaceChildren(...list.map((c, i) => el("a", { className: i ? "btn alt channel" : "btn channel", href: c.url, target: "_blank", rel: "noopener noreferrer",
    textContent: `${c.name} 채널 열기` })));
  $("#none").hidden = list.length > 0;
  $("#contact").textContent = s.contact_text || "";
  frame(s);
} catch { $("#none").hidden = false; $("#none").textContent = "문의 정보를 불러오지 못했습니다. 새로고침해 주세요."; }

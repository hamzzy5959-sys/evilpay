import { $, get, frame } from "./common.js";
const box = $("#policy");
get("/api/site").then(({ settings }) => { frame(settings); box.textContent = settings[box.dataset.key] || "내용을 준비하고 있습니다. 궁금한 점은 상담으로 문의해 주세요."; })
  .catch(() => { box.textContent = "내용을 불러오지 못했습니다. 새로고침해 주세요."; });

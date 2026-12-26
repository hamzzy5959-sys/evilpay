import { get, frame } from "./common.js";
// 없는 주소 화면: 푸터 사업자 문구와 치비 상담 버튼만 붙인다
get("/api/site").then(({ settings }) => frame(settings)).catch(() => {});

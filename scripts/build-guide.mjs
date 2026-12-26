// 납품용 사장님 사용 설명서를 만든다: node scripts/build-guide.mjs → docs/owner-guide.html (관리자 화면의 '사용 설명서'와 같은 글)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path"; import { fileURLToPath } from "node:url";
import { guideHtml, mountChoices } from "../public/js/admin/guide-text.js";
const css = readFileSync(new URL("../public/css/guide-doc.css", import.meta.url), "utf8");
export const page = () => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>악녀페이 사장님 사용 설명서</title>
<style>${css}</style></head><body class="doc"><header><h1>악녀페이 사장님 사용 설명서</h1><p>매일 쓰는 기능부터 차례로 적었습니다. 관리자 화면의 '사용 설명서' 메뉴와 같은 내용입니다.</p></header><main class="guide" id="guide">
${guideHtml()}
</main><script>(${mountChoices})(document.getElementById("guide"));</script></body></html>
`;
if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) { mkdirSync(new URL("../docs/", import.meta.url), { recursive: true }); writeFileSync(new URL("../docs/owner-guide.html", import.meta.url), page()); console.log("docs/owner-guide.html"); }

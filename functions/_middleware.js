// 손님 화면 10개와 홈 화면 앱 설정만 여기서 채운다. API와 사진은 그대로 넘긴다 (#T-26)
import { MANIFEST, page, PAGES } from "./_lib/pages.js";
export const onRequest = (ctx) => {
  const path = new URL(ctx.request.url).pathname;
  return ["GET", "HEAD"].includes(ctx.request.method) && (PAGES.includes(path) || path === MANIFEST) ? page(ctx) : ctx.next();
};

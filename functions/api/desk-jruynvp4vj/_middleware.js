import { accessEmail } from "../../_lib/access.js";
import { fail } from "../../_lib/http.js";

// 관리자 API 보호. 운영에서는 Cloudflare Access가 붙여 주는 Cf-Access-Jwt-Assertion 토큰을 직접 검증한다.
// 테스트 배포(evilpay-test.pages.dev)에서만 TEST_ADMIN_OPEN=1 환경 변수로 로그인 없이 열어 볼 수 있다.
// 운영 배포에는 TEST_ADMIN_OPEN을 넣지 말고 Cloudflare Access를 관리자 화면과 이 폴더의 API 주소에 반드시 붙인다.
const LOGGED = { slots: "기본 정원", overrides: "날짜별 정원", notices: "공지", popups: "팝업" };
export async function onRequest(ctx) {
  const { request, env, data } = ctx, url = new URL(request.url);
  const local = env.DEV_ADMIN === "1" && url.hostname === "localhost";
  const testOpen = env.TEST_ADMIN_OPEN === "1" && (url.hostname === "evilpay-test.pages.dev" || url.hostname === "localhost");
  const email = local ? "local" : testOpen ? "test-admin" : await accessEmail(request, env);
  if (!email) return fail("로그인이 필요합니다.", 403);
  if (request.method !== "GET" && request.headers.get("origin") !== url.origin) return fail("허용되지 않은 요청입니다.", 403);
  data.admin = email;
  data.actor = local ? "admin" : email;   // 변경 기록에 남는 이름. 운영에서는 로그인한 이메일
  const what = url.pathname.split("/").slice(3).join("/");
  try {
    const res = await ctx.next();
    // 예약은 DB 트리거가, 문구·단가는 저장 함수가 바뀐 값까지 남긴다. 나머지는 무엇을 했는지만 남긴다
    if (res.ok && request.method !== "GET" && LOGGED[what]) ctx.waitUntil(env.DB.prepare("INSERT INTO audit_log(code,actor,after) VALUES(?1,?2,?3)")
      .bind(LOGGED[what], email, { POST: "등록", PUT: "수정", DELETE: "삭제" }[request.method] ?? request.method).run().catch((e) => console.error("audit", e?.message)));
    return res;
  } catch (e) { console.error(e?.message); return fail("저장하지 못했습니다. 잠시 뒤 다시 시도하세요.", 500); }
}

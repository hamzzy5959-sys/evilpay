// 손님 직접 예약 (#T-32). 규칙은 functions/_lib/book.js
import { book } from "../_lib/book.js";
import { fail, uncache } from "../_lib/http.js";
export async function onRequestPost(ctx) {
  try {
    const r = await book(ctx), d = r.ok && (await r.clone().json()).booking;
    if (d) await uncache(ctx.request, `/api/status?date=${d.date}`);
    return r;
  } catch (e) { console.error("book", e?.message); return fail("예약하지 못했습니다.", 500, { code: "server" }); }
}

import { cached, fail } from "../_lib/http.js";
import { status } from "../_lib/public.js";
import { kst, lastDate } from "../../public/js/rules.js";
export function onRequestGet(ctx) {
  const today = kst().slice(0, 10), date = new URL(ctx.request.url).searchParams.get("date") || today;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || date < today || date > lastDate()) return fail("조회할 수 없는 날짜입니다.");
  return cached(ctx, () => status(ctx.env.DB, date));
}

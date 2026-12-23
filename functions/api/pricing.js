// functions/api/pricing.js : 공개 조회. 견적기와 요금 안내가 이 값과 quote.js의 estimate()로 계산한다
import { loadPricing } from "../_lib/pricing-store.js";
export const onRequestGet = async ({ env }) =>
  Response.json(await loadPricing(env.DB), { headers: { "cache-control": "no-store" } }); // 저장 즉시 반영

// functions/api/admin/pricing.js : 단가 조회·저장. Access JWT(또는 테스트 모드)를 검증한 _middleware.js가 data.admin을 채운다. 없으면 거부
import { loadPricing, savePricing } from "../../_lib/pricing-store.js";
const no = () => Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
export const onRequestGet = async ({ env, data }) => data?.admin ? Response.json(await loadPricing(env.DB)) : no();
export const onRequestPut = async ({ request, env, data }) => {
  if (!data?.admin) return no();
  const r = await savePricing(env.DB, await request.json().catch(() => null));
  return Response.json(r.error ? r : await loadPricing(env.DB), { status: r.error ? 400 : 200 });
};

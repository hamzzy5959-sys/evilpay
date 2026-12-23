// 10분마다 실행: 새로 입금 기한을 넘긴 예약을 사장님 전용 채널에 한 번 알린다
import { alertOverdue } from "../functions/_lib/orders.js";
import { overdueText } from "../functions/_lib/discord.js";
export const run = (env, send = fetch, now = Date.now()) => alertOverdue(env.DB, async (rows) => {
  const r = await send(env.UNPAID_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: overdueText(rows), allowed_mentions: { parse: [] } }) });
  return r.ok;
}, now);
export default { scheduled: (_event, env, ctx) => ctx.waitUntil(run(env)) };

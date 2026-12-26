// 10분마다 실행: 새로 입금 기한을 넘긴 예약을 사장님 전용 채널에 한 번 알린다
// 할 일이 없어도 실행 시각을 남긴다. 관리자 화면이 '조용한 것'과 '멈춘 것'을 구분할 수 있다(#T-26)
import { alertOverdue } from "../functions/_lib/orders.js";
import { overdueText } from "../functions/_lib/discord.js";
import { mark } from "../functions/_lib/health.js";
import { drain, forgetOld, ready } from "../functions/_lib/notify.js";
export async function run(env, send = fetch, now = Date.now()) {
  const post = async (content) => {
    const r = await send(env.UNPAID_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) }).catch(() => null);
    await mark(env.DB, "unpaid_webhook", !!r?.ok, r ? `http_${r.status}` : "network"); return !!r?.ok;
  };
  await mark(env.DB, "cron", true);
  // 관리자 화면의 '시험 요청'
  if (await env.DB.prepare("UPDATE integration_health SET requested_at=NULL WHERE name='unpaid_webhook' AND requested_at IS NOT NULL RETURNING name").first()) await post("미입금 알림 연결 시험입니다. 이 글이 보이면 정상입니다.");
  const sent = await alertOverdue(env.DB, (rows) => post(overdueText(rows)), now);
  await forgetOld(env.DB);
  if (ready(env)) await drain(env);   // 카톡 발송 비밀값을 이 워커에도 넣었을 때만 남은 확정 메시지를 다시 보낸다
  return sent;
}
export default { scheduled: (_event, env, ctx) => ctx.waitUntil(run(env)) };

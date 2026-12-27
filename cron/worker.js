// 10분마다 실행: 새로 입금 기한을 넘긴 예약을 사장님 전용 채널에 한 번 알린다
// 입금 자동 확인과 카톡 발송에서 끝내지 못한 일도 이어서 한다(#T-27)
// 할 일이 없어도 실행 시각을 남긴다. 관리자 화면이 '조용한 것'과 '멈춘 것'을 구분할 수 있다(#T-26)
import { alertOverdue } from "../functions/_lib/orders.js";
import { flushAlerts } from "../functions/_lib/alerts.js";
import { overdueText, tell } from "../functions/_lib/discord.js";
import { mark } from "../functions/_lib/health.js";
import { checkSent, drain, forgetOld, ready } from "../functions/_lib/notify.js";
import { resume, resync } from "../functions/_lib/payaction.js";
// 한 가지가 실패해도 나머지는 계속한다
const step = async (name, fn) => { try { return await fn(); } catch (e) { console.error("cron", name, e?.message); } };
export async function run(env, send = fetch, now = Date.now()) {
  const post = async (content) => {
    const r = await send(env.UNPAID_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: { parse: [] } }) }).catch(() => null);
    await mark(env.DB, "unpaid_webhook", !!r?.ok, r ? `http_${r.status}` : "network"); return !!r?.ok;
  };
  await mark(env.DB, "cron", true);
  // 관리자 화면의 '시험 요청'
  if (await env.DB.prepare("UPDATE integration_health SET requested_at=NULL WHERE name='unpaid_webhook' AND requested_at IS NOT NULL RETURNING name").first()) await post("미입금 알림 연결 시험입니다. 이 글이 보이면 정상입니다.");
  await step("resume", () => resume(env));
  const sent = await step("overdue", () => alertOverdue(env.DB, (rows) => post(overdueText(rows)), now)) ?? 0;
  if (ready(env)) { await step("drain", () => drain(env)); await step("result", () => checkSent(env)); }   // 카톡 발송 비밀값을 이 워커에도 넣었을 때만
  await step("forget", () => forgetOld(env.DB));
  // 봇이 연결돼 있으면 관리자 채널로, 아니면 미입금 알림과 같은 채널로 보낸다
  const owner = async (text) => (await tell(env, text)) || (!!env.UNPAID_WEBHOOK_URL && post(text));
  await step("register", () => resync(env, { send: owner }));
  await step("alerts", () => flushAlerts(env, { send: owner }));
  return sent;
}
export default { scheduled: (_event, env, ctx) => ctx.waitUntil(run(env)) };

// functions/_lib/health.js : 연결 상태 기록 (#T-26). 오류에는 상태 코드만 남기고 키·주소는 적지 않는다
export async function mark(db, name, ok, error = "") {
  try {
    await (ok ? db.prepare("INSERT INTO integration_health(name,last_ok_at) VALUES(?1,datetime('now')) ON CONFLICT(name) DO UPDATE SET last_ok_at=excluded.last_ok_at,last_error=NULL").bind(name)
      : db.prepare("INSERT INTO integration_health(name,last_fail_at,last_error) VALUES(?1,datetime('now'),?2) ON CONFLICT(name) DO UPDATE SET last_fail_at=excluded.last_fail_at,last_error=excluded.last_error").bind(name, String(error).slice(0, 60))).run();
  } catch (e) { console.error("health", name, e?.message); }   // 기록 실패가 본래 일을 막지 않는다
}
export const has = (env, ...names) => names.every((n) => !!env[n]);
// 비밀값이 들어 있는지만 알린다. 값은 어디에도 내보내지 않는다
export const secrets = (env) => ({
  kakao_skill: has(env, "KAKAO_SKILL_KEY", "KAKAO_USER_SALT"), kakao_event: has(env, "KAKAO_REST_API_KEY", "KAKAO_BOT_ID", "NOTIFY_ENC_KEY"),
  discord_send: has(env, "DISCORD_BOT_TOKEN"), discord_command: has(env, "DISCORD_PUBLIC_KEY"), payaction: has(env, "PAYACTION_API_KEY", "PAYACTION_MALL_ID", "PAYACTION_WEBHOOK_KEY"),
});

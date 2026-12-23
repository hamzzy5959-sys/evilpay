// 디스코드 서버에 명령어 등록: DISCORD_APP_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN을 환경변수로 넣고 실행
const s = (name, description, more = {}) => ({ type: 3, name, description, ...more });
const who = (ac) => s("예약자명", ac ? "목록에서 고르거나 직접 입력" : "게임 닉네임 권장", { required: true, ...(ac ? { autocomplete: true } : { max_length: 20 }) });
const amount = (required) => s("금액", "신청 금액. 예: 300000 또는 30만", { required }), date = (required) => s("날짜", "예: 12/24", { required });
const time = (required) => s("시간", "예: 20:00", { required, autocomplete: true });
const extra = [s("등급", "등급", { choices: ["실버", "골드", "다이아", "레드", "블랙"].map((x) => ({ name: x, value: x })) }),
  s("상품권", "신청 금액 중 상품권으로 낼 금액. 나머지는 현금. 예: 60만, 전액 현금이면 0")];
const separate = s("별도건", "같은 이름으로 하나 더 넣을 때만", { choices: [{ name: "예", value: "예" }] });
const sub = (name, description, options) => ({ type: 1, name, description, options });
export const commands = [
  { name: "예약", description: "예약 관리 (관리자 전용)", default_member_permissions: "0", options: [
    sub("확정", "입금 확인된 예약 확정", [who(true), amount(false), date(false), time(false), ...extra, separate]),
    sub("취소", "예약 취소", [who(true), amount(false), date(false)]),
    sub("변경", "날짜·시간·금액 변경 (입력한 값이 새 값)", [who(true), amount(false), date(false), time(false), ...extra]),
    sub("접수", "입금 전 예약 직접 등록", [who(false), amount(true), date(true), time(true), ...extra, separate])] },
  { name: "미입금", description: "미입금 예약 목록 (관리자 전용)", default_member_permissions: "0" },
];
if (import.meta.main ?? process.argv[1]?.endsWith("register-commands.mjs")) {
  const { DISCORD_APP_ID: a, DISCORD_GUILD_ID: g, DISCORD_BOT_TOKEN: t } = process.env;
  if (!a || !g || !t) throw new Error("환경변수 3개가 필요합니다.");
  const r = await fetch(`https://discord.com/api/v10/applications/${a}/guilds/${g}/commands`, { method: "PUT", headers: { authorization: `Bot ${t}`, "content-type": "application/json" }, body: JSON.stringify(commands) });
  console.log(r.status, r.ok ? "등록 완료" : await r.text());
  if (!r.ok) process.exitCode = 1;
}

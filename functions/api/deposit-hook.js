// 입금 확인 서비스가 입금을 알리는 주소. 비밀값이 없거나 틀리면 모든 요청을 401로 거부한다 (#T-26)
import { depositHook } from "../_lib/payaction.js";
import { depositAlert } from "../_lib/discord.js";
import { drain } from "../_lib/notify.js";
export const onRequestPost = ({ request, env, waitUntil }) => depositHook(request, env, { alert: (...a) => waitUntil(depositAlert(env, ...a)), settled: (code) => waitUntil(drain(env, { code })) });

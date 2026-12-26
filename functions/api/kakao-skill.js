// 카톡 챗봇이 접수 내용을 넘기는 주소. 챗봇 제작이 정해지기 전에는 비밀값이 없어 모든 요청을 401로 거부한다
import { kakaoSkill } from "../_lib/kakao.js";
import { sendCard } from "../_lib/discord.js";
import { mark } from "../_lib/health.js";
import { syncPay } from "../_lib/payaction.js";
export const onRequestPost = ({ request, env, waitUntil }) => kakaoSkill(request, env, { notify: (code) => { waitUntil(sendCard(env, code)); waitUntil(syncPay(env, code)); }, seen: () => waitUntil(mark(env.DB, "kakao_skill", true)) });

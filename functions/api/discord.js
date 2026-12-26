// 디스코드 Interactions 주소. 직원 전용이며 DISCORD_PUBLIC_KEY가 없으면 모든 요청을 401로 거부한다
import { discord } from "../_lib/discord.js";
export const onRequestPost = ({ request, env, waitUntil }) => discord(request, env, waitUntil);

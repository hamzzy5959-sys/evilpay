import { toSchedule, mask, label, kst } from "../../public/js/rules.js";
import { quote, adminInt } from "./quote.js";
import { create } from "./orders.js";
// functions/_lib/kakao.js : 카톡 챗봇 스킬 → 입금확인중 등록 (v5.3 5장)
const enc = new TextEncoder();
async function hmac(secret, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const won = (n) => n.toLocaleString("en-US") + "원";
const say = (text) => Response.json({ version: "2.0", template: { outputs: [{ simpleText: { text } }] } });

// 챗봇 설정에 따라 "30만"처럼 글자로도, {"amount":300000}·{"value":"2026-12-24"} 같은 JSON 글자로도 올 수 있다
function plain(v) {
  let s = String(v ?? "").trim();
  if (s.startsWith("{")) try { const o = JSON.parse(s); s = String(o.value ?? o.amount ?? ""); } catch { return ""; }
  return s;
}
export function parseAmount(v) {
  const m = plain(v).replace(/[\s,]/g, "").match(/^(\d{1,9})(만)?원?$/);
  const n = m ? +m[1] * (m[2] ? 1e4 : 1) : 0;
  return n > 0 && n % 1e4 === 0 ? n : null;
}
export function newCode(date) {                             // EP-1224-A7K2. 헷갈리는 0 O 1 I L 제외
  const A = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";              // 31자
  let s = "";
  while (s.length < 4) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += A[b % 31]; }
  return `EP-${date.slice(5, 7)}${date.slice(8)}-${s}`;
}

// 요청 원문(req, body)은 저장도 console.log도 하지 않는다. notify(code)는 waitUntil로 디스코드 카드를 보내는 함수
export async function kakaoSkill(req, env, { notify = () => {}, now = Date.now() } = {}) {
  if (!env.KAKAO_SKILL_KEY || !env.KAKAO_USER_SALT) return new Response(null, { status: 401 });   // 설정 누락 = 거부
  const [a, b] = await Promise.all([req.headers.get("x-skill-key") ?? "", env.KAKAO_SKILL_KEY].map((x) => hmac(env.KAKAO_USER_SALT, x)));
  if (a !== b) return new Response(null, { status: 401 });
  try {
    const body = await req.json(), p = body?.action?.params ?? {}, uid = body?.userRequest?.user?.id;
    const name = plain(p.name), amount = parseAmount(p.amount), tier = plain(p.tier);
    const payType = { 상품권: "voucher", 일반: "normal" }[plain(p.pay)] ?? null;
    if (typeof uid !== "string" || !uid || !name) return say("신청 정보를 읽지 못했어요. 처음부터 다시 신청해 주세요.");
    if (!amount) return say("금액은 만원 단위로 입력해 주세요. 예: 30만");
    const s = toSchedule(plain(p.date), plain(p.time).replace(/^(\d\d:\d\d):\d\d$/, "$1"), now);
    if (s.error) return say(s.error);
    const t = await env.DB.prepare("SELECT voucher_per_10k, cash_per_10k FROM tiers WHERE name=?1 AND active=1").bind(tier).first();
    if (!t) return say("등급을 다시 골라 주세요.");
    const set = Object.fromEntries((await env.DB.prepare(
      "SELECT key,value FROM settings WHERE key IN('voucher_monthly_cap','pay_due_hours')").all()).results.map((r) => [r.key, r.value]));
    const cap = adminInt(set.voucher_monthly_cap, { min: 0 }), due = adminInt(set.pay_due_hours) ?? 3;
    const quoted = payType && quote({ amount, payType, cap, voucherRate: t.voucher_per_10k, cashRate: t.cash_per_10k })?.total;

    const r = await create(env.DB, { ...s, code: newCode(s.date), status: "pending_payment", name: mask(name), tier, payType, amount, quoted,
      dueHours: due, source: "kakao", userKey: await hmac(env.KAKAO_USER_SALT, uid), actor: "kakao", separate: true }, kst(now).slice(0, 10));
    if (r.result === "limit") return say("입금을 기다리는 신청이 이미 2건 있어요. 상담원에게 문의해 주세요.");
    if (r.result === "full") return say(`${label(s.date, s.time)}은 마감됐거나 운영시간이 아니에요. 다른 시간을 골라 주세요.`);
    const o = r.order ?? { amount, tier, pay_type: payType, quoted_price: quoted };
    if (o.amount !== amount || o.tier !== tier || o.pay_type !== payType)
      return say(`같은 시간에 접수된 신청(${r.code})이 있어요. 내용을 바꾸려면 상담원에게 문의해 주세요.`);
    if (r.result === "created") try { notify(r.code); } catch { /* 알림 실패가 접수를 막지 않는다 */ }
    return say([`접수번호 ${r.code}`, `희망 일시 ${label(s.date, s.time)}`,
      `입금할 금액 ${o.quoted_price ? won(o.quoted_price) : "상담 후 안내"}`,
      `입금자명 뒤에 ${r.code.slice(-4)}를 붙여 입금한 뒤, 이 채팅방에 접수번호를 보내 주세요.`,
      `${due}시간 안에 입금이 확인되면 예약이 확정됩니다.`].join("\n"));
  } catch {
    return say("접수되지 않았어요. 잠시 뒤 다시 시도하거나 상담원에게 문의해 주세요.");
  }
}

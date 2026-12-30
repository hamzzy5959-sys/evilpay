import { toSchedule, mask, label, kst } from "../../public/js/rules.js";
import { split, adminInt } from "./quote.js";
import { loadPricing } from "./pricing-store.js";
import { settings } from "./http.js";
import { create } from "./orders.js";
import { copyOf, readCopy } from "../../public/js/copy.js";
import { remember } from "./notify.js";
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
  return n > 0 && n <= 1e9 && n % 1e4 === 0 ? n : null;   // 상한은 관리자 화면 등록과 같은 10억 원
}
// 0도 받는 금액(전액 현금). 틀리면 null
export const parseVoucher = (v) => /^0(만|원|만원)?$/.test(plain(v).replace(/\s/g, "")) ? 0 : parseAmount(v);
// 결제 방법 + 상품권으로 낼 금액 → { voucher } 또는 { error }. 모르는 값은 짐작하지 않고 다시 묻는다
function payment(pay, voucher, tt) {
  const kind = new Map([["", ""], ["상품권", "voucher"], ["상품권+현금", "voucher"], ["현금", "cash"], ["일반", "cash"]]).get(plain(pay).replace(/\s/g, ""));
  if (kind === undefined) return { error: tt("chatbot.reply_6") };
  const blank = plain(voucher) === "", n = blank ? null : parseVoucher(voucher);
  if (!blank && n === null) return { error: tt("chatbot.reply_7") };
  if (kind === "cash") return n ? { error: tt("chatbot.reply_8") } : { voucher: 0 };
  if (blank || (kind === "voucher" && !n)) return { error: tt("chatbot.reply_9") };
  return { voucher: n };
}
export function newCode(date) {                             // EP-1224-A7K2. 헷갈리는 0 O 1 I L 제외
  const A = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";              // 31자
  let s = "";
  while (s.length < 4) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += A[b % 31]; }
  return `EP-${date.slice(5, 7)}${date.slice(8)}-${s}`;
}

// 입금자명은 접수번호 끝 4자리만 받으므로, 입금을 기다리는 예약끼리는 끝 4자리가 겹치지 않게 뽑는다(#T-26)
export async function freshCode(db, date) {
  let code = newCode(date);
  for (let i = 0; i < 8 && await db.prepare("SELECT 1 AS x FROM orders WHERE code=?1 OR (status='pending_payment' AND substr(code,-4)=?2)").bind(code, code.slice(-4)).first(); i++) code = newCode(date);
  return code;
}
// 입금 계좌. 하나라도 비었거나 유의사항이 아직 테스트 글이면 손님에게 계좌를 안내하지 않는다
export const account = (s) => (s.pay_bank?.trim() && s.pay_account?.trim() && s.pay_holder?.trim() && !/테스트\s*사이트/.test(s.risk_text ?? "") ? { bank: s.pay_bank, number: s.pay_account, holder: s.pay_holder } : null);
const until = (utc) => { const k = kst(Date.parse(`${utc.replace(" ", "T")}Z`)); return `${+k.slice(5, 7)}월 ${+k.slice(8, 10)}일 ${k.slice(11)}`; };

// 요청 원문(req, body)은 저장도 console.log도 하지 않는다. notify(code)는 waitUntil로 디스코드 카드를 보내는 함수
export async function kakaoSkill(req, env, { notify = () => {}, seen = () => {}, now = Date.now() } = {}) {
  if (!env.KAKAO_SKILL_KEY || !env.KAKAO_USER_SALT) return new Response(null, { status: 401 });   // 설정 누락 = 거부
  const [a, b] = await Promise.all([req.headers.get("x-skill-key") ?? "", env.KAKAO_SKILL_KEY].map((x) => hmac(env.KAKAO_USER_SALT, x)));
  if (a !== b) return new Response(null, { status: 401 });
  let tt = copyOf();
  try {
    const set = await settings(env.DB); tt = copyOf(readCopy(set));
    const body = await req.json(), p = body?.action?.params ?? {}, uid = body?.userRequest?.user?.id;
    const name = plain(p.name), amount = parseAmount(p.amount), tier = plain(p.tier);
    if (typeof uid !== "string" || !uid || !name) return say(tt("chatbot.reply_10"));
    if (!amount) return say(tt("chatbot.reply_11"));
    const s = toSchedule(plain(p.date), plain(p.time).replace(/^(\d\d:\d\d):\d\d$/, "$1"), now, tt);
    if (s.error) return say(s.error);
    const { tiers, cap } = await loadPricing(env.DB);
    if (!tiers.some((t) => t.name === tier)) return say(tt("chatbot.reply_12"));
    const pay = payment(p.pay, p.voucher, tt);
    if (pay.error) return say(pay.error);
    // 메인 견적 설문과 같은 계산(split). 견적이 안 나오면 접수하지 않는다
    const q = split(tiers, cap, { tier, total: amount, voucher: pay.voucher, cash: Math.max(amount - pay.voucher, 0) });
    if (q.error) return say(q.code === "no_price" ? tt("chatbot.reply_13") : tt(q.key, q.vars));
    const payType = q.voucher ? "voucher" : "normal", quoted = q.total, due = adminInt(set.pay_due_hours) ?? 3;

    const r = await create(env.DB, { ...s, code: await freshCode(env.DB, s.date), status: "pending_payment", name: mask(name), tier, payType, amount, quoted,
      dueHours: due, source: "kakao", userKey: await hmac(env.KAKAO_USER_SALT, uid), actor: "kakao", separate: true }, kst(now).slice(0, 10));
    if (r.result === "limit") return say(tt("chatbot.reply_14"));
    if (r.result === "full") return say(tt("chatbot.reply_15", { 일시: label(s.date, s.time, tt) }));
    const o = r.order ?? { amount, tier, pay_type: payType, quoted_price: quoted };
    // 상품권·현금을 나눈 금액은 저장하지 않으므로 입금할 금액으로 비교한다
    if (o.amount !== amount || o.tier !== tier || o.pay_type !== payType || o.quoted_price !== quoted)
      return say(tt("chatbot.reply_16", { 접수번호: r.code }));
    if (r.result === "created") {
      try { await remember(env, r.code, uid); } catch (e) { console.error("remember", e?.message); }   // 확정 메시지를 못 보낼 뿐 접수는 그대로다
      try { notify(r.code); } catch { /* 알림 실패가 접수를 막지 않는다 */ }
    }
    seen();
    const pay_to = account(set), tail = r.code.slice(-4), saved = r.order ?? await env.DB.prepare("SELECT pay_due_at FROM orders WHERE code=?1").bind(r.code).first();
    // 자동 확정이 꺼져 있으면 '확인한 뒤 확정'으로 안내한다. 켜 두지 않았는데 자동이라고 말하지 않는다
    return say([tt("chatbot.reply_17", { 접수번호: r.code }), tt("chatbot.reply_18", { 일시: label(s.date, s.time, tt) }),
      tt("chatbot.reply_19", { 총금액: won(amount), 상품권금액: won(q.voucher), 현금금액: won(q.cash) }),
      ...(pay_to ? ["", tt(set.auto_confirm === "1" ? "chatbot.deposit" : "chatbot.deposit_manual", { 계좌: `${pay_to.bank} ${pay_to.number}`, 예금주: pay_to.holder, 금액: won(quoted), 접수번호끝4자리: tail, 기한: until(saved.pay_due_at) })]
        : [tt("chatbot.reply_20", { 예상금액: won(quoted) }), tt("chatbot.reply_21", { 접수번호끝4자리: tail }), tt("chatbot.reply_22", { 입금기한: `${due}시간` })])].join("\n"));
  } catch {
    return say(tt("chatbot.reply_23"));
  }
}

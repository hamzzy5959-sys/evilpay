// /api/discord : 서명 확인 → 권한 확인 → 명령어·버튼·자동완성
import { settings } from "./http.js";
import { cancel, change, confirm, create, find, match, similar, unpaid } from "./orders.js";
import { newCode, parseAmount, parseVoucher } from "./kakao.js";
import { loadPricing } from "./pricing-store.js";
import { adminInt } from "./quote.js";
import { rooms } from "./public.js";
import { copyOf, readCopy } from "../../public/js/copy.js";
import { confirmText, drain } from "./notify.js";
import { syncPay } from "./payaction.js";
import { mark } from "./health.js";
import { kst, label, parseDate, toSchedule } from "../../public/js/rules.js";

const hex = (h) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export async function verify(req, publicKey, now = Date.now()) {
  const sig = req.headers.get("X-Signature-Ed25519") ?? "", ts = req.headers.get("X-Signature-Timestamp") ?? "", body = await req.text();
  if (!/^[0-9a-f]{64}$/i.test(publicKey ?? "") || !/^[0-9a-f]{128}$/i.test(sig) || !(Math.abs(now / 1000 - ts) < 300)) return null; // 5분 지난 요청 재사용 차단
  const key = await crypto.subtle.importKey("raw", hex(publicKey), { name: "Ed25519" }, false, ["verify"]);
  return await crypto.subtle.verify("Ed25519", key, hex(sig), new TextEncoder().encode(ts + body)) ? JSON.parse(body) : null;
}
const isId = (v) => typeof v === "string" && /^\d{17,20}$/.test(v);
export function isAdmin(i, s) {
  const { discord_guild_id: g, discord_admin_role_id: r, discord_admin_channel_id: c } = s ?? {};
  return [g, r, c].every(isId) && r !== g && [2, 3, 4].includes(i?.type)
    && i.guild_id === g && i.channel_id === c && Array.isArray(i.member?.roles) && i.member.roles.includes(r);
}

const won = (n) => n == null ? "미입력" : `${n.toLocaleString("en-US")}원`;
const safe = (s) => `\`${String(s).replaceAll("`", "'")}\``;                // 이름에 든 멘션·서식이 작동하지 않게
const STATE = { pending_payment: "입금확인중", confirmed: "예약확정", canceled: "취소" };
const line = (o) => `${safe(o.code)} · ${safe(o.name)} · ${label(o.slot_date, o.reserve_time)} · 신청 ${won(o.amount)} · 입금할 금액 ${won(o.quoted_price)} · ${STATE[o.status]}`;
const say = (content, { open = false, buttons = [], type = 4 } = {}) => Response.json({ type, data: {
  content: content.slice(0, 2000), allowed_mentions: { parse: [] }, ...(open ? {} : { flags: 64 }),
  components: buttons.length ? [{ type: 1, components: buttons.slice(0, 5) }] : [] } });
const button = (custom_id, text, style = 3) => ({ type: 2, style, label: text.slice(0, 80), custom_id });
const get = (db, code) => db.prepare("SELECT * FROM orders WHERE code=?1").bind(code).first();
const kakaoText = (x, o) => `카톡에 붙여 넣을 안내\n\`\`\`\n${confirmText(o, x.tt).replaceAll("`", "'")}\n\`\`\``;

// 견적: 상품권으로 낼 금액(voucher)과 나머지 현금에 등급 단가를 각각 적용한다. 결과: { quoted, payType } 또는 { error }
async function price(db, { tier, amount, voucher }) {
  if (voucher == null) return tier ? { error: "등급을 넣을 때는 상품권 금액도 입력해 주세요. 전액 현금이면 0을 넣으면 됩니다." } : { quoted: null, payType: null };
  if (!tier) return { error: "상품권 금액으로 견적을 내려면 등급도 골라 주세요." };
  const { tiers, cap } = await loadPricing(db), t = tiers.find((x) => x.name === tier);
  if (!t) return { error: "등급을 다시 골라 주세요." };
  if (voucher > amount) return { error: "상품권 금액이 신청 금액보다 큽니다." };
  if (voucher > (cap ?? 0)) return { error: `상품권은 ${won(cap ?? 0)}까지 쓸 수 있습니다.` };
  return { quoted: Math.round(voucher * t.voucher_per_10k / 1e4) + Math.round((amount - voucher) * t.cash_per_10k / 1e4), payType: voucher ? "voucher" : "normal" };
}

// x = { db, tt(관리자가 바꾼 글), after(code): 확정·취소·변경 뒤에 할 일 }
async function done(x, action, code, actor, view) {
  const db = x.db;
  const ok = action === "confirm" ? await confirm(db, code, actor) : await cancel(db, code, actor) ? "canceled" : "stale";
  const o = await get(db, code);
  if (ok === "full") return say("입금 기한이 지나 풀린 자리에 다른 예약이 찼습니다. 시간을 바꾸거나 환불해 주세요.");
  if (ok === "stale") return say(o ? `이미 처리된 예약입니다.\n${line(o)}` : "예약을 찾을 수 없습니다.");
  x.after(code);
  return say(`${ok === "confirmed" ? "예약을 확정했습니다." : "예약을 취소했습니다."} (${actor})\n${line(o)}${ok === "confirmed" ? `\n${kakaoText(x, o)}` : ""}`, { open: true, ...view });
}
async function add(x, v, actor, interactionId, status) {
  const db = x.db, s = toSchedule(v.date, v.time);
  if (s.error) return say(s.error);
  const p = await price(db, v);
  if (p.error) return say(p.error);
  const set = await settings(db);
  const r = await create(db, { ...s, code: newCode(s.date), status, name: v.name, tier: v.tier, payType: p.payType, amount: v.amount, quoted: p.quoted,
    interactionId, dueHours: adminInt(set.pay_due_hours) ?? 3, actor, separate: v.separate }, kst().slice(0, 10));
  if (r.result === "same_name") return say(`같은 이름의 예약이 있어 저장하지 않았습니다: ${r.codes.map(safe).join(", ")}\n따로 하나 더 넣으려면 \`별도건: 예\`를 골라 주세요.`);
  if (r.result === "full") return say(`${label(s.date, s.time)}은 마감됐거나 운영시간이 아닙니다.`);
  const o = await get(db, r.code), wait = o.status === "pending_payment";
  return say(`${wait ? "입금 전 예약을 등록했습니다." : "예약을 확정 등록했습니다."} (${actor})\n${line(o)}${wait ? "" : `\n${kakaoText(x, o)}`}`,
    { open: true, buttons: wait ? [button(`ok|${o.code}`, "입금 확인 → 예약확정")] : [] });
}

async function command(i, x, actor) {
  const db = x.db;
  if (i.data.name === "미입금") {
    const rows = await unpaid(db), sum = rows.reduce((n, r) => n + (r.quoted_price ?? 0), 0);
    if (!rows.length) return say("미입금 예약이 없습니다.");
    return say([`미입금 ${rows.length}건 · 입금할 금액 합계 ${won(sum)}`, ...rows.slice(0, 15).map((r) =>
      `${r.overdue ? "[기한 경과] " : ""}${safe(r.code)} · ${safe(r.name)} · ${label(r.slot_date, r.reserve_time)} · ${won(r.quoted_price)}`),
      rows.length > 15 ? `외 ${rows.length - 15}건은 관리자 화면 미입금 탭에서 볼 수 있습니다.` : ""].join("\n"));
  }
  const sub = i.data.options?.[0], o = Object.fromEntries((sub?.options ?? []).map((x) => [x.name, x.value]));
  if (i.data.name !== "예약" || !sub) return say("알 수 없는 명령어입니다.");
  const text = String(o["예약자명"] ?? "").trim(), isCode = /^EP-\d{4}-[0-9A-Z]{4}$/.test(text);
  const amount = o["금액"] == null ? null : parseAmount(o["금액"]), date = o["날짜"] == null ? null : parseDate(o["날짜"]);
  if (!text || (!isCode && [...text].length > 20)) return say("예약자명은 1~20자로 입력해 주세요.");
  if (o["금액"] != null && !amount) return say("금액은 만원 단위로 입력해 주세요. 예: 300000 또는 30만");
  if (o["날짜"] != null && !date) return say("날짜는 12/24 또는 2026-12-24처럼 입력해 주세요.");
  const voucher = o["상품권"] == null ? null : parseVoucher(o["상품권"]);
  if (o["상품권"] != null && voucher === null) return say("상품권 금액은 만원 단위로 입력해 주세요. 예: 60만, 전액 현금이면 0");
  const v = { name: text, amount, date, time: o["시간"], tier: o["등급"] ?? null, voucher, separate: o["별도건"] === "예" };

  if (sub.name === "접수") {
    if (isCode || !amount || !date || !v.time) return say("예약자명, 금액, 날짜, 시간을 모두 입력해 주세요.");
    return add(x, v, actor, i.id, "pending_payment");
  }
  if (sub.name === "변경") {
    const rows = (await find(db, text, kst().slice(0, 10))).filter((r) => r.status !== "canceled");
    if (!rows.length) return say("바꿀 예약을 찾지 못했습니다. 예약자명 목록에서 골라 주세요.");
    if (rows.length > 1) return say(`같은 이름이 ${rows.length}건입니다. 목록에서 골라 주세요.\n${rows.slice(0, 10).map(line).join("\n")}`);
    const b = rows[0], n = { ...b, amount: amount ?? b.amount, tier: v.tier ?? b.tier };
    if (date || v.time) {
      const s = toSchedule(date ?? b.slot_date, v.time ?? b.reserve_time);
      if (s.error) return say(s.error);
      Object.assign(n, { slot_date: s.date, reserve_time: s.time });
    }
    if (n.amount !== b.amount || n.tier !== b.tier || voucher !== null) {
      // 상품권을 섞은 건은 나눈 금액을 저장하지 않으므로, 금액을 바꿀 때 다시 받는다. 전액 현금 건만 그대로 이어 간다
      const p = await price(db, { ...n, voucher: voucher ?? (b.pay_type === "normal" ? 0 : null) });
      if (p.error) return say(p.error);
      Object.assign(n, { quoted_price: p.quoted, pay_type: p.payType });
    } else if (n.slot_date === b.slot_date && n.reserve_time === b.reserve_time) return say("바뀐 내용이 없습니다.");
    if (!await change(db, b, n, actor)) return say("자리가 없거나 다른 사람이 먼저 바꿨습니다. 다시 확인해 주세요.");
    x.after(b.code);
    return say(`예약을 변경했습니다. (${actor})\n이전: ${line(b)}\n변경: ${line(n)}`, { open: true });
  }
  const action = { 확정: "confirm", 취소: "cancel" }[sub.name];
  if (!action) return say("알 수 없는 명령어입니다.");
  if (isCode) {
    const b = await get(db, text);
    if (b && ((amount && amount !== b.amount) || (date && date !== b.slot_date))) return say(`입력한 금액·날짜가 예약과 달라 처리하지 않았습니다.\n${line(b)}`);
    return done(x, action, text, actor);
  }
  if (!amount || !date) return say("목록에서 예약을 고르거나, 금액과 날짜까지 함께 입력해 주세요.");
  const key = action === "confirm" ? "ok" : "no", word = sub.name;
  const m = await match(db, { action, name: text, amount, date });
  // 새로 넣겠다고 '별도건: 예'를 고르면 기존 건 찾기를 건너뛴다
  if (!(action === "confirm" && v.separate)) {
    if (m.result === "one") return done(x, action, m.rows[0].code, actor);
    if (m.result === "check") return say(`챗봇 접수 건이라 이름이 가려져 있습니다. 이 예약이 맞나요?\n${line(m.rows[0])}`, { buttons: [button(`${key}|${m.rows[0].code}`, `맞음 → ${word}`)] });
    if (m.result === "many") return say(`조건이 같은 예약이 ${m.rows.length}건입니다. 접수번호를 확인하고 목록에서 골라 주세요.\n${m.rows.slice(0, 10).map(line).join("\n")}`);
    if (action === "cancel") return say("조건에 맞는 예약이 없습니다.");
    const near = await similar(db, text);
    if (near.length) {
      const id = v.time ? ["new", text, amount, date, String(v.time).replaceAll("|", ""), v.tier ?? "", v.voucher ?? ""].join("|") : "";
      return say(`금액·날짜는 다르지만 이름이 같은 미입금 예약이 있습니다.\n${near.map(line).join("\n")}${id ? "" : "\n새 예약이면 시간을 넣어 다시 입력해 주세요."}`,
        { buttons: [...near.slice(0, 4).map((r) => button(`ok|${r.code}`, `${r.code.slice(-4)} 확정`)), ...(id && id.length <= 100 && !text.includes("|") ? [button(id, "새 예약으로 등록", 2)] : [])] });
    }
  }
  if (!v.time) return say("맞는 미입금 예약이 없습니다. 새 예약으로 넣으려면 시간도 입력해 주세요.");
  return add(x, v, actor, i.id, "confirmed");
}

async function autocomplete(i, db) {
  const opts = i.data.options?.[0]?.options ?? [], f = opts.find((x) => x.focused), sub = i.data.options?.[0]?.name;
  const typed = String(f?.value ?? "").replace(/\s/g, "").toUpperCase();
  let choices = [];
  if (f?.name === "예약자명" && sub !== "접수") {
    const { results } = await db.prepare(`SELECT * FROM orders WHERE status='pending_payment' OR (?1=1 AND status='confirmed' AND slot_date>=?2)
      ORDER BY slot_date,reserve_time LIMIT 500`).bind(sub === "확정" ? 0 : 1, kst().slice(0, 10)).all();
    // 통장에 찍힌 '홍길동A7K2'를 그대로 쳐도 찾는다
    choices = results.filter((o) => !typed || o.name.toUpperCase().includes(typed) || o.code.includes(typed) || typed.endsWith(o.code.slice(-4)) || (o.source === "kakao" && o.name[0] === typed[0]))
      .map((o) => ({ name: `${o.name} · ${o.code.slice(-4)} · ${label(o.slot_date, o.reserve_time)} · ${o.amount / 1e4}만 · ${STATE[o.status]}`.slice(0, 100), value: o.code }));
  } else if (f?.name === "시간") {
    let d = parseDate(opts.find((x) => x.name === "날짜")?.value);
    if (!d && sub === "변경") d = (await get(db, String(opts.find((x) => x.name === "예약자명")?.value ?? "")))?.slot_date;
    if (d) choices = (await rooms(db, d)).filter((r) => r.left).map((r) => { const t = `${String(r.hour).padStart(2, "0")}:00`; return { name: `${t} (잔여 ${r.left})`, value: t, d }; })
      .filter((c) => c.name.startsWith(typed) && !toSchedule(d, c.value).error).map(({ name, value }) => ({ name, value }));
  }
  return Response.json({ type: 8, data: { choices: choices.slice(0, 25) } });
}
async function press(i, x, actor) {
  const [k, ...a] = String(i.data.custom_id).split("|");
  // 공개 카드의 버튼은 카드를 바꾸고, 나만 보이는 확인창의 버튼은 채널에 결과를 새로 남긴다
  const view = { type: (i.message?.flags ?? 0) & 64 ? 4 : 7 };
  if (k === "ok" || k === "no") return done(x, k === "ok" ? "confirm" : "cancel", a[0], actor, view);
  if (k === "ping") return say(`연결이 확인됐습니다. (${actor})`, { open: true, ...view });
  if (k === "new") return add(x, { name: a[0], amount: +a[1], date: a[2], time: a[3], tier: a[4] || null, voucher: a[5] ? +a[5] : null, separate: true }, actor, `btn-${i.message?.id}`, "confirmed");
  return say("알 수 없는 버튼입니다.");
}

export async function discord(req, env, waitUntil = () => {}) {
  const i = await verify(req, env.DISCORD_PUBLIC_KEY).catch(() => null);
  if (!i) return new Response("invalid request signature", { status: 401 });
  if (i.type === 1) return Response.json({ type: 1 });
  const empty = () => Response.json({ type: 8, data: { choices: [] } });
  try {
    const set = await settings(env.DB);
    if (!isAdmin(i, set)) return i.type === 4 ? empty() : say("관리자 전용입니다. 예약 문의는 카카오톡 채널로 해 주세요.");
    const actor = `디스코드 ${String(i.member.user?.username ?? i.member.user?.id ?? "관리자").replace(/[`*_~|<>@]/g, "")}`;
    if (i.type !== 4) waitUntil(mark(env.DB, "discord_command", true));
    const x = { db: env.DB, tt: copyOf(readCopy(set)), after: (code) => { waitUntil(drain(env, { code })); waitUntil(syncPay(env, code)); } };
    return await (i.type === 2 ? command(i, x, actor) : i.type === 3 ? press(i, x, actor) : autocomplete(i, env.DB));
  } catch (e) {
    console.error("discord", e.message);
    return i.type === 4 ? empty() : say("처리하지 못했습니다. 다시 시도하기 전에 관리자 화면에서 예약 상태를 확인해 주세요.");
  }
}

// 챗봇·관리자 화면 접수 직후 관리자 채널에 카드 1건. /예약 명령은 응답이 이미 채널에 남으므로 보내지 않는다
export async function sendCard(env, code, send = fetch) {
  const [o, s] = await Promise.all([get(env.DB, code), settings(env.DB)]);
  if (!o || !env.DISCORD_BOT_TOKEN || !isId(s.discord_admin_channel_id)) return false;
  const wait = o.status === "pending_payment";
  return post(env, s.discord_admin_channel_id, `${o.source === "kakao" ? "챗봇" : "관리자 화면"} 새 예약\n${line(o)}`, wait ? [button(`ok|${code}`, "입금 확인 → 예약확정")] : [], send);
}
async function post(env, channel, content, buttons = [], send = fetch) {
  const r = await send(`https://discord.com/api/v10/channels/${channel}/messages`, { method: "POST",
    headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: { parse: [] }, components: buttons.length ? [{ type: 1, components: buttons }] : [] }) }).catch(() => null);
  if (!r?.ok) console.error("discord card", r?.status ?? "network");
  await mark(env.DB, "discord_send", !!r?.ok, r ? `http_${r.status}` : "network");
  return !!r?.ok;
}
// 직원에게 급히 알리는 글(입금 계좌 변경, 자리가 없는 입금 등)
export async function tell(env, content) {
  const s = await settings(env.DB);
  return !!env.DISCORD_BOT_TOKEN && isId(s.discord_admin_channel_id) && post(env, s.discord_admin_channel_id, content);
}
const DEPOSIT = { received: "입금이 확인됐습니다. 자동 확정이 꺼져 있으니 보고 확정해 주세요.", no_seat: "입금됐지만 그 시간 자리가 이미 찼습니다. 시간 변경이나 환불이 필요합니다.", canceled: "취소한 예약에 입금됐습니다. 환불을 확인해 주세요.", amount_changed: "예약 금액이 바뀐 뒤 예전 금액으로 입금됐습니다. 확인해 주세요.", not_found: "예약을 찾을 수 없는 입금입니다. 입금 확인 서비스에서 봐 주세요." };
export const depositAlert = (env, result, o, ref) => tell(env, `[입금 확인 필요] ${DEPOSIT[result]}\n${o ? line(o) : safe(ref)}`);

// 새 서버·채널·역할이 맞는지 봇으로 확인하고 시험 알림까지 보낸다. 모두 성공했을 때만 저장한다(#T-26). 결과: 문제가 없으면 null
export async function checkIds(env, { guild, channel, role }) {
  if (![guild, channel, role].every(isId)) return "ID 3개를 모두 17~20자리 숫자로 입력해 주세요.";
  if (role === guild) return "직원 역할 ID가 서버 ID와 같습니다. 직원에게 준 역할의 ID를 넣어 주세요.";
  if (!env.DISCORD_BOT_TOKEN) return "사이트에 디스코드 봇이 아직 연결되지 않아 확인할 수 없습니다. 담당자에게 연결을 요청해 주세요.";
  const read = async (path) => { const r = await fetch(`https://discord.com/api/v10/${path}`, { headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
  const c = await read(`channels/${channel}`);
  if (!c) return "봇이 그 채널을 볼 수 없습니다. 채널 ID와 봇의 채널 권한을 확인해 주세요.";
  if (c.guild_id !== guild) return "그 채널은 입력한 서버의 채널이 아닙니다. 서버 ID와 채널 ID를 확인해 주세요.";
  const roles = await read(`guilds/${guild}/roles`);
  if (!Array.isArray(roles) || !roles.some((r) => r.id === role)) return "그 역할이 서버에 없습니다. 직원 역할 ID를 확인해 주세요.";
  return await post(env, channel, "악녀페이 관리자 화면에서 보낸 연결 시험입니다. 아래 버튼을 누르면 명령 연결까지 확인됩니다.", [button("ping", "연결 확인", 2)]) ? null : "시험 알림을 보내지 못했습니다. 봇에게 그 채널의 메시지 보내기 권한을 주세요.";
}
// 입금 기한 경과 알림 본문 (Cron Worker가 사용)
export const overdueText = (rows) => [`입금 기한이 지난 예약 ${rows.length}건`, ...rows.map((r) => `${safe(r.code)} · ${safe(r.name)} · ${label(r.slot_date, r.reserve_time)} · ${won(r.quoted_price)}`)].join("\n");

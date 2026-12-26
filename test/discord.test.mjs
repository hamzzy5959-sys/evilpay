import test from "node:test"; import assert from "node:assert/strict";
import { makeEnv, handle, DESK } from "../dev.mjs";
import { kst } from "../public/js/rules.js";
import { run } from "../cron/worker.js";
import { commands } from "../scripts/register-commands.mjs";
const G = "111111111111111111", R = "222222222222222222", C = "333333333333333333", O = "http://localhost";
const D = kst(Date.now() + 2 * 864e5).slice(0, 10), ed = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const hex = (b) => Buffer.from(b).toString("hex"), PUB = hex(await crypto.subtle.exportKey("raw", ed.publicKey));

async function setup(t, { ids = true } = {}) {
  const env = makeEnv({ DEV_ADMIN: "1", DISCORD_PUBLIC_KEY: PUB, DISCORD_BOT_TOKEN: "t", UNPAID_WEBHOOK_URL: "https://hook", WAITS: [] }), calls = [];
  t.mock.method(globalThis, "fetch", async (u, o) => { if (String(u).endsWith(`/channels/${C}`)) return Response.json({ guild_id: G }); if (String(u).endsWith("/roles")) return Response.json([{ id: R }]); calls.push([String(u), JSON.parse(o.body)]); return new Response("{}"); });
  const adm = async (m, p, b) => { const r = await handle(new Request(`${O}/api/${DESK}/${p}`, { method: m, headers: { origin: O }, body: b && JSON.stringify(b) }), env); await Promise.all(env.WAITS); return { s: r.status, ...(await r.json()) }; };
  if (ids) { assert.equal((await adm("PUT", "discord", { guild: G, role: R, channel: C })).s, 200); assert.equal(calls.length, 1); calls.length = 0; }   // 시험 알림까지 성공해야 저장된다
  let n = 1;
  const disc = async (i, more = {}) => {
    const body = JSON.stringify({ id: String(n++), guild_id: G, channel_id: C, member: { roles: more.roles ?? [R], user: { username: "boss" } }, ...i }), ts = String(more.ts ?? Math.floor(Date.now() / 1000));
    const sig = more.sig ?? hex(await crypto.subtle.sign("Ed25519", ed.privateKey, Buffer.from(ts + body)));
    const r = await handle(new Request(`${O}/api/discord`, { method: "POST", body, headers: { "X-Signature-Ed25519": sig, "X-Signature-Timestamp": ts } }), env);
    return r.status === 200 ? r.json() : { status: r.status };
  };
  const options = (o, focus) => Object.entries(o).map(([name, value]) => ({ name, value, focused: name === focus }));
  const cmd = async (sub, o, more) => (await disc({ type: 2, data: { name: "예약", options: [{ name: sub, options: options(o) }] } }, more)).data;
  const auto = async (sub, o, focus) => (await disc({ type: 4, data: { name: "예약", options: [{ name: sub, options: options(o, focus) }] } })).data.choices;
  const press = async (custom_id, flags = 0) => disc({ type: 3, data: { custom_id }, message: { id: String(n++), flags } });
  return { env, calls, adm, disc, cmd, auto, press, rows: () => env.DB.raw.prepare("SELECT * FROM orders ORDER BY id").all() };
}
const base = { 예약자명: "버섯", 금액: "100만", 날짜: D, 시간: "21:00", 등급: "블랙", 상품권: "60만" };

test("서명·권한: 위조, 오래된 요청, 역할·채널 불일치, ID 미설정은 거부", async (t) => { const k = await setup(t);
  assert.equal((await k.disc({ type: 1 })).type, 1); assert.equal((await k.disc({ type: 1 }, { sig: "0".repeat(128) })).status, 401); assert.equal((await k.disc({ type: 1 }, { ts: 1 })).status, 401);
  assert.match((await k.cmd("접수", base, { roles: [] })).content, /관리자 전용/);
  assert.match((await k.disc({ type: 2, channel_id: "444444444444444444", data: { name: "미입금" } })).data.content, /관리자 전용/);
  const none = await setup(t, { ids: false }); assert.match((await none.cmd("접수", base)).content, /관리자 전용/); assert.equal(k.rows().length + none.rows().length, 0);
  k.env.DISCORD_PUBLIC_KEY = undefined; assert.equal((await k.disc({ type: 1 })).status, 401); });
test("카톡 문의 건을 /예약 접수로 등록하면 현황판에 바로 반영, 상품권+현금 단가 각각 적용", async (t) => { const k = await setup(t);
  const r = await k.cmd("접수", base); assert.match(r.content, /272,000원/); assert.equal(k.rows()[0].quoted_price, 60 * 2600 + 40 * 2900);
  const r2 = await handle(new Request(`${O}/api/status?date=${D}`), k.env), txt = await r2.text(), s = JSON.parse(txt); assert.equal(s.slots.find((x) => x.time === "21:00").state, "full"); assert.ok(!("orders" in s) && !/버\*\*/.test(txt));
  assert.match((await k.cmd("접수", { ...base, 예약자명: "나비" })).content, /마감/);
  assert.match((await k.cmd("접수", { ...base, 시간: "22:00" })).content, /같은 이름/);
  assert.equal((await k.press(r.components[0].components[0].custom_id)).type, 7); assert.equal(k.rows()[0].status, "confirmed"); });
test("상품권 금액 검사: 한도 초과, 신청 금액 초과, 단위 오류, 등급만 입력", async (t) => { const k = await setup(t);
  for (const [v, re] of [["61만", /600,000원까지/], ["5천", /만원 단위/]]) assert.match((await k.cmd("접수", { ...base, 상품권: v })).content, re);
  assert.match((await k.cmd("접수", { ...base, 금액: "30만", 상품권: "40만" })).content, /신청 금액보다/);
  const { 상품권, ...no } = base; assert.match((await k.cmd("접수", no)).content, /상품권 금액도/); assert.equal(k.rows().length, 0);
  assert.match((await k.cmd("접수", { ...base, 상품권: "0" })).content, /290,000원/); assert.equal(k.rows()[0].pay_type, "normal"); });
test("변경: 시간만 바꾸면 섞은 견적 유지(/예약, 관리자 모두), 금액을 바꾸면 상품권 재입력", async (t) => { const k = await setup(t);
  await k.cmd("접수", { ...base, 금액: "60만", 등급: "골드", 상품권: "30만" }); const code = k.rows()[0].code, price = 30 * 2600 + 30 * 2900; assert.equal(k.rows()[0].quoted_price, price);
  assert.match((await k.cmd("변경", { 예약자명: code, 시간: "22:00" })).content, /변경했습니다/); assert.equal(k.rows()[0].quoted_price, price);
  const o = { code, date: D, time: "23:00", amount: 600000, tier: "골드", pay_type: "voucher" }; assert.equal((await k.adm("PUT", "orders", o)).s, 200); assert.deepEqual([k.rows()[0].reserve_time, k.rows()[0].quoted_price], ["23:00", price]);
  assert.match((await k.cmd("변경", { 예약자명: code, 금액: "90만" })).content, /상품권 금액도/);
  assert.match((await k.cmd("변경", { 예약자명: code, 금액: "90만", 등급: "다이아", 상품권: "50만" })).content, /246,000원/);
  assert.match((await k.cmd("취소", { 예약자명: code })).content, /취소했습니다/); assert.equal(k.rows()[0].status, "canceled"); });
test("확정: 이름이 같은 미입금 건 안내, 새 예약 버튼은 두 번 눌러도 1건", async (t) => { const k = await setup(t); await k.cmd("접수", base);
  const r = await k.cmd("확정", { ...base, 금액: "50만", 시간: "23:00", 등급: "실버", 상품권: "20만" }), b = r.components[0].components; assert.equal(b.length, 2);
  for (let i = 0; i < 2; i++) await k.disc({ type: 3, data: { custom_id: b[1].custom_id }, message: { id: "m", flags: 64 } });
  assert.equal(k.rows().length, 2); assert.deepEqual([k.rows()[1].status, k.rows()[1].quoted_price], ["confirmed", 20 * 2600 + 30 * 2900]); });
test("자동완성: 예약 찾기와 빈 시간", async (t) => { const k = await setup(t); await k.cmd("접수", base); const { code } = k.rows()[0];
  assert.equal((await k.auto("확정", { 예약자명: `홍길동${code.slice(-4)}` }, "예약자명"))[0].value, code);
  const x = (await k.auto("접수", { 날짜: D, 시간: "" }, "시간")).map((c) => c.value); assert.ok(x.includes("20:00") && !x.includes("21:00")); });
test("예약 알림: 관리자 등록은 카드 1건, 디스코드 장애여도 등록 성공", async (t) => { const k = await setup(t);
  const o = { name: "@everyone", date: D, time: "20:00", amount: 300000, tier: "실버", pay_type: "voucher" }; assert.equal((await k.adm("POST", "orders", o)).s, 200);
  assert.equal(k.calls.length, 1); assert.ok(k.calls[0][0].includes(`/channels/${C}/`)); assert.deepEqual(k.calls[0][1].allowed_mentions, { parse: [] }); assert.equal(k.calls[0][1].components[0].components[0].custom_id, `ok|${k.rows()[0].code}`);
  t.mock.method(console, "error", () => {}); globalThis.fetch = async () => { throw new Error("down"); }; assert.equal((await k.adm("POST", "orders", { ...o, name: "나비", time: "21:00" })).s, 200); });
test("미입금 알림: 오전 보류, 실패하면 다음에 재시도, 건당 1회. /미입금 목록", async (t) => { const k = await setup(t); await k.cmd("접수", base);
  k.env.DB.raw.exec("UPDATE orders SET pay_due_at=datetime('now','-1 minute')"); assert.match((await k.disc({ type: 2, data: { name: "미입금" } })).data.content, /1건[^]*기한 경과/);
  const at = (h) => Date.parse(`2026-12-24T${h}:00+09:00`); let n = 0; const ok = async () => { n++; return new Response("{}"); };
  assert.equal(await run(k.env, ok, at("07")), 0); assert.equal(await run(k.env, async () => new Response("", { status: 500 }), at("13")), 0);
  assert.equal(await run(k.env, ok, at("13")), 1); assert.equal(await run(k.env, ok, at("13")), 0); assert.equal(n, 1); });
test("손님 화면·공개 API에 디스코드가 없고, 잘못된 ID는 저장 거부", async (t) => { const k = await setup(t);
  for (const p of ["/", "/pricing", "/notice", "/contact", "/js/common.js", "/js/contact.js", "/js/home.js", "/api/site"]) { const x = await (await handle(new Request(O + p), k.env)).text(); assert.ok(!/discord|디스코드|1{18}/i.test(x), p); }
  assert.equal((await k.adm("PUT", "settings", { discord_guild_id: "abc" })).s, 400);
  // 형식은 맞지만 없는 채널·역할·다른 서버면 저장하지 않고 예전 연결을 지킨다(#T-26)
  for (const bad of [{ guild: "abc", channel: C, role: R }, { guild: G, channel: "444444444444444444", role: R }, { guild: G, channel: C, role: "555555555555555555" }, { guild: "666666666666666666", channel: C, role: R }, { guild: "", channel: "", role: "" }]) assert.equal((await k.adm("PUT", "discord", bad)).s, 400, JSON.stringify(bad));
  assert.equal((await k.adm("GET", "all")).settings.discord_admin_channel_id, C);
  assert.equal((await k.press("ping")).data.content.includes("연결이 확인"), true); assert.ok((await k.adm("GET", "all")).health.discord_command.last_ok_at);
  assert.equal((await k.adm("PUT", "discord", { guild: "", channel: "", role: "", disconnect: true })).s, 200); });
test("명령어 정의: 필수 항목이 선택 항목보다 앞, 기본은 서버 관리자만", () => {
  for (const c of commands) assert.equal(c.default_member_permissions, "0");
  for (const s of commands[0].options) { const r = s.options.map((o) => !!o.required); assert.deepEqual(r, [...r].sort((a, b) => b - a), s.name); } });
test("예약 알림: 챗봇 접수는 관리자 채널에 카드 1건, 같은 신청을 다시 보내도 늘지 않는다", async (t) => { const k = await setup(t); Object.assign(k.env, { KAKAO_SKILL_KEY: "k", KAKAO_USER_SALT: "s" });
  const body = JSON.stringify({ action: { params: { name: "악녀", tier: "블랙", amount: "100만", pay: "상품권", voucher: "30만", date: D, time: "20:00" } }, userRequest: { user: { id: "u" } } });
  for (let i = 0; i < 2; i++) await handle(new Request(`${O}/api/kakao-skill`, { method: "POST", headers: { "x-skill-key": "k" }, body }), k.env);
  await new Promise((r) => setTimeout(r, 20)); assert.equal(k.rows().length, 1); assert.equal(k.calls.length, 1);
  assert.match(k.calls[0][1].content, /챗봇 새 예약[^]*281,000원/); });

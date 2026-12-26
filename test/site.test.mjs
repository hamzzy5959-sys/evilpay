import test from "node:test"; import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { makeEnv, handle, DESK } from "../dev.mjs";
import { estimate, quote, split, splitForm, quoteLines, adminInt } from "../public/js/quote.js";
import { months, agreeItems, checkApply, moveMonth, applyText } from "../public/js/apply-form.js";
import { lastDate, kst, slotLabel } from "../public/js/rules.js";
import { HOURS, today, slotDate, businessDay, byDay, summary, clampCap, dayChange } from "../public/js/capacity.js";
import { status } from "../functions/_lib/public.js";
import { accessEmail } from "../functions/_lib/access.js";
import { STATS, statsOf, qnaOf } from "../public/js/content.js";
import { GUIDE_LINES, GUIDE_MAX, guideOf } from "../public/js/guide-lines.js";
import { nearSlots, openSlots } from "../public/js/open-slots.js";
import { talkOf, talkState } from "../public/js/talk.js";
import { MVP_TIERS, MVP_DEFAULT, checkMvp, mvpTiersOf, mvpRest, renderMvpPage } from "../public/js/mvp-tiers.js";
import { MVP_TEMPLATE, parseMvp, mvpToHtml, sanitizeMvpHtml, isMvpHtml, MVP_MAX, MVP_QUOTE_HREF, MVP_CONTACT_HREF } from "../public/js/mvp.js";
const O = "http://localhost", day = (n) => kst(Date.now() + n * 864e5).slice(0, 10), D = day(2);
const TIERS = [
  { name: "실버", sort: 1, active: 1, target_amount: 300000, voucher_per_10k: 2600, cash_per_10k: 2900 },
  { name: "골드", sort: 2, active: 1, target_amount: 600000, voucher_per_10k: 2600, cash_per_10k: 2900 },
  { name: "다이아", sort: 3, active: 1, target_amount: 900000, voucher_per_10k: 2600, cash_per_10k: 2900 },
  { name: "레드", sort: 4, active: 1, target_amount: 1500000, voucher_per_10k: 2600, cash_per_10k: 2900 },
  { name: "블랙", sort: 5, active: 1, target_amount: 2500000, voucher_per_10k: 2600, cash_per_10k: 2900 },
];
const setup = () => { const env = makeEnv({ DEV_ADMIN: "1" });
  const call = async (m, p, b, h = {}) => { const r = await handle(new Request(O + p, { method: m, headers: { origin: O, ...h }, body: b === undefined ? undefined : b instanceof Uint8Array ? b : JSON.stringify(b) }), env); const t = await r.clone().text(); let j; try { j = JSON.parse(t); } catch { /* CSV 등 */ } return { s: r.status, t, j, r }; };
  return { env, call }; };
const order = (o = {}) => ({ name: "악녀", date: D, time: "20:00", amount: 300000, tier: "다이아", pay_type: "voucher", ...o });
const PRICING = { tiers: TIERS.map((t) => ({ name: t.name, target_amount: t.target_amount, voucher_per_10k: t.voucher_per_10k, cash_per_10k: t.cash_per_10k })), cap: 600000 };

test("견적 v5.3: 등급표 10개 금액, 직접 금액, 차액, 오류", () => {
  const T = (name, payType) => estimate(TIERS, 600000, { target: name, payType }).total;
  assert.deepEqual(["실버", "골드", "다이아", "레드", "블랙"].map((n) => T(n, "voucher")), [78000, 156000, 243000, 417000, 707000]);
  assert.deepEqual(["실버", "골드", "다이아", "레드", "블랙"].map((n) => T(n, "normal")), [87000, 174000, 261000, 435000, 725000]);
  assert.equal(estimate(TIERS, 600000, { amount: 610000, payType: "voucher" }).total, 158900);   // 60만 + 1만
  assert.equal(estimate(TIERS, 600000, { target: "레드", current: "골드", payType: "voucher" }).total, 243000); // 차액 90만
  assert.equal(estimate(TIERS, 600000, { target: "골드", current: "골드", payType: "voucher" }).error, "현재 등급보다 높은 등급을 골라 주세요.");
  assert.equal(estimate(TIERS, 600000, { amount: 200000, payType: "voucher" }).tier, "실버");
  assert.equal(estimate(TIERS, 600000, { amount: 2500000, payType: "normal" }).tier, "블랙");
  assert.equal(quote({ amount: 3e5, payType: "voucher", voucherRate: 2600, cashRate: 2900, cap: 0 }).total, 87000); // 한도 0 = 상품권 미사용
  assert.equal(quote({ amount: 3e5, payType: "normal", voucherRate: null, cashRate: 2900, cap: 600000 }).total, 87000);
  assert.equal(quote({ amount: 3e5, payType: "voucher", voucherRate: null, cashRate: 2900, cap: 600000 }), null);
  assert.equal(adminInt("1,200"), 1200); assert.equal(adminInt(""), null); assert.equal(adminInt("0"), null); assert.equal(adminInt("0", { min: 0 }), 0);
});
test("견적 설문: 등급 단가 × (상품권 + 현금), 한도·합계 불일치 안내", () => {
  const list = TIERS.map((t) => (["레드", "블랙"].includes(t.name) ? t : { ...t, voucher_per_10k: 2500, cash_per_10k: 2800 }));
  const S = (tier, total, voucher, cash, cap = 60) => split(list, cap * 1e4, { tier, total: total * 1e4, voucher: voucher * 1e4, cash: cash * 1e4 });
  assert.equal(S("블랙", 100, 60, 40).total, 272000);  // #82 계산 예시
  assert.equal(S("실버", 100, 60, 40).total, 262000); assert.equal(S("골드", 30, 30, 0).total, 75000); assert.equal(S("레드", 100, 0, 100).total, 290000);
  assert.match(S("블랙", 100, 61, 39).error, /최대 60만 원/); assert.match(S("블랙", 100, 60, 30).error, /10만 원 부족/); assert.match(S("블랙", 100, 60, 50).error, /10만 원 많/);
  assert.equal(S("블랙", 50, 60, 0).field, "voucher"); assert.equal(S("블랙", 0, 0, 0).field, "total"); assert.equal(S("블랙", NaN, 0, 0).field, "total"); assert.equal(S("블랙", 100, 60, -60).field, "cash");
  assert.match(S("블랙", 100, 10, 90, 0).error, /사용할 수 없습니다/); assert.ok(S("없음", 100, 60, 40).error); assert.equal(split(list, null, { tier: "블랙", total: 1e6, voucher: 0, cash: 1e6 }).code, "no_price");
});
test("견적 문구: 메인과 예약 현황이 저장된 입력값으로 같은 금액을 낸다", () => {
  const F = (f) => splitForm(TIERS, 600000, { tier: "블랙", total: "100", voucher: "60", cash: "40", ...f });
  assert.deepEqual(quoteLines(F()), ["목표 등급: 블랙", "총 충전 금액: 100만 원", "상품권 사용: 60만 원", "현금 사용: 40만 원", "예상 금액: 272,000원"]);
  assert.equal(F({ voucher: "", cash: "100" }).total, 290000); assert.equal(F({ total: "1.5" }).field, "total");
  assert.ok(splitForm(TIERS, 600000, { mode: "tier", tier: "블랙", pay: "voucher" }).error);   // 예전 형식으로 저장된 값은 쓰지 않는다
});
test("+3개월 말일", () => { assert.equal(lastDate(Date.parse("2026-12-23T03:00Z")), "2027-03-31"); assert.equal(lastDate(Date.parse("2027-01-05T03:00Z")), "2027-04-30"); });
test("/api/pricing 공개값과 관리자 단가 저장·검증", async () => { const { call } = setup();
  const p = await call("GET", "/api/pricing"); assert.equal(p.j.cap, 600000); assert.equal(p.j.tiers.length, 5);
  assert.equal(p.j.tiers.find((t) => t.name === "블랙").target_amount, 2500000); assert.equal(p.j.tiers[0].voucher_per_10k, 2600);
  const edited = { ...PRICING, tiers: PRICING.tiers.map((t) => (t.name === "다이아" ? { ...t, voucher_per_10k: 2500 } : t)) };
  assert.equal((await call("PUT", `/api/${DESK}/pricing`, edited)).s, 200);
  assert.equal((await call("GET", "/api/pricing")).j.tiers.find((t) => t.name === "다이아").voucher_per_10k, 2500);
  assert.equal((await call("GET", "/api/pricing")).j.tiers.find((t) => t.name === "실버").voucher_per_10k, 2600);
  assert.equal((await call("PUT", `/api/${DESK}/pricing`, { ...edited, cap: "" })).s, 400);
  assert.equal((await call("PUT", `/api/${DESK}/pricing`, { ...edited, tiers: edited.tiers.slice(0, 4) })).s, 400);
  assert.equal((await call("PUT", `/api/${DESK}/pricing`, { ...edited, tiers: edited.tiers.map((t, i) => (i === 1 ? { ...t, target_amount: 250000 } : t)) })).s, 400);
  assert.equal((await call("PUT", `/api/${DESK}/pricing`, { ...edited, tiers: edited.tiers.map((t, i) => (i === 0 ? { ...t, target_amount: 300050 } : t)) })).s, 400);
  assert.equal((await call("GET", "/api/pricing")).j.tiers.find((t) => t.name === "다이아").voucher_per_10k, 2500); // 실패 시 기존 값 유지
});
test("예약 등록 → 현황판(예약자·잔여 수·금액·접수번호 없음) → 확정 → 취소 후 자리 복구", async () => { const { call } = setup();
  const { j } = await call("POST", `/api/${DESK}/orders`, order()); assert.ok(j.code);
  let s = await call("GET", `/api/status?date=${D}`); assert.deepEqual(Object.keys(s.j).sort(), ["date", "first", "last", "slots"]); assert.deepEqual(Object.keys(s.j.slots[0]).sort(), ["date", "state", "time"]);
  assert.ok(!/악녀|악\*\*|EP-|78000|300000/.test(s.t)); assert.equal(s.j.slots.find((x) => x.time === "20:00").state, "full");
  assert.equal((await call("POST", `/api/${DESK}/orders`, order({ name: "다른이" }))).s, 409);
  assert.equal((await call("GET", `/api/${DESK}/all`)).j.unpaid[0].quoted_price, 78000);
  assert.ok((await call("GET", `/api/${DESK}/unpaid.csv`)).t.includes("악녀"));
  assert.equal((await call("POST", `/api/${DESK}/orders/confirm`, { code: j.code })).s, 200);
  assert.equal((await call("POST", `/api/${DESK}/orders/confirm`, { code: j.code })).s, 409);
  assert.equal((await call("PUT", `/api/${DESK}/orders`, { ...order({ time: "21:00" }), code: j.code })).s, 200);
  assert.equal((await call("POST", `/api/${DESK}/orders/cancel`, { code: j.code })).s, 200);
  s = await call("GET", `/api/status?date=${D}`); assert.ok(s.j.slots.every((x) => x.state === "open")); });
test("예약 현황은 고른 달력 날짜만: 새벽 예약은 그 날짜에, 하루 휴무(영업일)는 다음 날 5시까지", async () => { const { call } = setup(), N = day(3);
  const slots = async (d) => (await call("GET", `/api/status?date=${d}`)).j.slots, pick = async (d, state) => (await slots(d)).filter((x) => x.state === state).map((x) => x.time);
  const dawn = ["00:00", "01:00", "02:00", "03:00", "04:00", "05:00"];
  assert.ok((await slots(D)).every((x) => x.date === D)); assert.deepEqual((await slots(D)).map((x) => x.time).slice(0, 7), [...dawn, "12:00"]); assert.equal((await slots(D)).length, 18);
  await call("POST", `/api/${DESK}/orders`, order({ date: N, time: "01:00", tier: "", pay_type: "" }));
  assert.deepEqual(await pick(D, "full"), []); assert.deepEqual(await pick(N, "full"), ["01:00"]);
  await call("PUT", `/api/${DESK}/overrides`, { date: D, hour: null, capacity: 0 });
  assert.deepEqual(await pick(D, "open"), dawn); assert.deepEqual(await pick(N, "closed"), dawn);
  await call("PUT", `/api/${DESK}/overrides`, { date: D, hour: null, capacity: null }); assert.equal((await pick(D, "open")).length, 18); });
test("예약 현황: 자정부터 오늘 날짜로 바뀌고 지난 새벽은 닫힌다", async () => { const { env } = setup();
  const s = await status(env.DB, "2026-12-25", Date.parse("2026-12-25T02:30:00+09:00")); assert.equal(s.first, "2026-12-25");
  assert.deepEqual(s.slots.slice(0, 4).map((x) => x.state), ["past", "past", "past", "open"]);
  const at = async (t) => (await status(env.DB, "2026-12-26", Date.parse(`2026-12-26T${t}:00+09:00`))).slots.filter((x) => x.state === "open").map((x) => x.time);
  assert.equal((await at("14:59"))[0], "15:00"); assert.equal((await at("15:00"))[0], "16:00"); assert.equal((await at("15:33"))[0], "16:00");
  assert.deepEqual(await at("22:59"), ["23:00"]); assert.deepEqual(await at("23:00"), []);
  assert.equal((await status(env.DB, "2026-12-24", Date.parse("2026-12-24T23:59:00+09:00"))).first, "2026-12-24"); });
test("예약 문의 문구: 시각 앞에 낮·오후·새벽을 붙이고, 00~05시만 새벽", () => { assert.equal(slotLabel("2026-12-25", "00:00"), "12/25(금) 새벽 12:00"); assert.equal(slotLabel("2026-12-25", "05:00"), "12/25(금) 새벽 05:00"); assert.equal(slotLabel("2026-12-24", "12:00"), "12/24(목) 낮 12:00"); assert.equal(slotLabel("2026-12-24", "20:00"), "12/24(목) 오후 08:00"); });
test("한도 60만 초과분은 현금 단가, 정원 변경 반영, 운영시간 밖 거부", async () => { const { call } = setup();
  const r = await call("POST", `/api/${DESK}/orders`, order()); assert.ok(r.j.code);
  const u = (await call("GET", `/api/${DESK}/all`)).j.unpaid.find((x) => x.code === r.j.code);
  assert.equal(u.quoted_price, 78000);
  await call("POST", `/api/${DESK}/orders`, order({ name: "큰손", time: "21:00", tier: "블랙", pay_type: "voucher", amount: 2500000 }));
  assert.equal((await call("GET", `/api/${DESK}/all`)).j.unpaid.find((x) => x.name === "큰손").quoted_price, 707000);
  assert.equal((await call("POST", `/api/${DESK}/orders`, order({ name: "늦은이", time: "08:00", pay_type: "normal" }))).s, 409);
  await call("PUT", `/api/${DESK}/slots`, [{ hour: 20, capacity: 3 }]); assert.equal((await call("GET", `/api/status?date=${D}`)).j.slots.find((x) => x.time === "20:00").state, "open");
  // 단가를 바꿔도 이미 접수된 금액은 그대로
  const edited = { ...PRICING, tiers: PRICING.tiers.map((t) => ({ ...t, voucher_per_10k: 2500, cash_per_10k: 2800 })) };
  await call("PUT", `/api/${DESK}/pricing`, edited);
  assert.equal((await call("GET", `/api/${DESK}/all`)).j.unpaid.find((x) => x.code === r.j.code).quoted_price, 78000); });
test("공지: 등록·사진·수정 시 사진 정리·숨김·삭제", async () => { const { call, env } = setup(), png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
  const [a, b] = [(await call("POST", `/api/${DESK}/images`, png)).j.key, (await call("POST", `/api/${DESK}/images`, png)).j.key];
  assert.equal((await call("POST", `/api/${DESK}/images`, new TextEncoder().encode("<svg onload=x>"))).s, 400);
  const id = (await call("POST", `/api/${DESK}/notices`, { title: "공지", body: "<b>x</b>", published: true, images: [a, b] })).j.id;
  assert.deepEqual((await call("GET", `/api/notices?id=${id}`)).j.images, [a, b]); assert.equal((await call("GET", `/img/${a}`)).r.headers.get("content-type"), "image/png");
  await call("PUT", `/api/${DESK}/notices`, { id, title: "수정", body: "", published: false, images: [b] }); assert.equal(env.IMAGES.files.has(a), true, "보관 기록이 쓰는 사진은 남긴다(#T-26)");
  assert.equal((await call("GET", `/api/notices?id=${id}`)).s, 404); assert.equal((await call("GET", "/api/site")).j.notices.length, 0);
  await call("DELETE", `/api/${DESK}/notices`, { id }); assert.equal((await call("GET", `/api/notices?id=${id}`)).s, 404); assert.equal(env.IMAGES.files.size, 2, "지운 공지를 되돌릴 수 있게 사진을 남긴다(#T-26)"); });
test("팝업 노출 여부", async () => { const { call } = setup(); await call("POST", `/api/${DESK}/popups`, { title: "안내", body: "", visible: false }); assert.equal((await call("GET", "/api/site")).j.popups.length, 0);
  await call("PUT", `/api/${DESK}/popups`, { id: 1, title: "안내", body: "", visible: true }); assert.equal((await call("GET", "/api/site")).j.popups.length, 1); });
test("관리자 보호: 로그인 없음, 다른 출처, 배포 주소에서 DEV_ADMIN 무시, 테스트 모드", async () => { const { call, env } = setup();
  assert.equal((await handle(new Request(`https://evilpay.example/api/${DESK}/all`), env)).status, 403);
  env.DEV_ADMIN = undefined; assert.equal((await call("GET", `/api/${DESK}/all`)).s, 403);
  env.TEST_ADMIN_OPEN = "1"; assert.equal((await handle(new Request(`https://evilpay-test.pages.dev/api/${DESK}/all`), env)).status, 200);
  assert.equal((await handle(new Request(`https://other.pages.dev/api/${DESK}/all`), env)).status, 403);
  assert.equal((await handle(new Request(`https://evilpay-test.pages.dev/api/${DESK}/pricing`, { method: "PUT", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: JSON.stringify(PRICING) }), env)).status, 403);
  env.DEV_ADMIN = "1"; assert.equal((await call("PUT", `/api/${DESK}/settings`, { hours_text: "x" }, { origin: "https://evil.example" })).s, 403); assert.equal((await call("PUT", `/api/${DESK}/settings`, { kakao_url: "javascript:alert(1)" })).s, 400);
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { voucher_discount_pct: "5" })).s, 400);
  assert.equal((await call("PUT", `/api/${DESK}/all`, { hours_text: "x" })).s, 404); });
test("Access JWT: 정상만 통과, 위조·만료·다른 앱 거부", async () => {
  const k = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", k.publicKey)), kid: "1" }, enc = (x) => Buffer.from(x).toString("base64url"), env = { ACCESS_TEAM_DOMAIN: "t.example", ACCESS_AUD: "app" };
  const run = async (over = {}, bad) => { const p = `${enc('{"alg":"RS256","kid":"1"}')}.${enc(JSON.stringify({ iss: "https://t.example", aud: ["app"], exp: Date.now() / 1000 + 60, email: "a@b.c", ...over }))}`;
    const s = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k.privateKey, new TextEncoder().encode(p))); if (bad) s[5] ^= 1;
    return accessEmail(new Request("https://x.example", { headers: { "cf-access-jwt-assertion": `${p}.${enc(s)}` } }), env, { fetcher: async () => Response.json({ keys: [jwk] }) }); };
  assert.equal(await run(), "a@b.c"); assert.equal(await run({}, true), null); assert.equal(await run({ exp: 1 }), null); assert.equal(await run({ aud: ["other"] }), null); assert.equal(await run({ iss: "https://x" }), null); });
const kakao = () => { const { call, env } = setup(); Object.assign(env, { KAKAO_SKILL_KEY: "k", KAKAO_USER_SALT: "s" });
  const send = (params, uid = "u") => call("POST", "/api/kakao-skill", { action: { params: { name: "악녀", tier: "블랙", amount: "100만", date: D, time: "20:00", ...params } }, userRequest: { user: { id: uid } } }, { "x-skill-key": "k" });
  return { call, env, send, unpaid: async () => (await call("GET", `/api/${DESK}/all`)).j.unpaid }; };
test("챗봇 접수: 키 없으면 401, 상품권+현금 견적이 사이트와 같다", async () => { const { call, send, unpaid } = kakao();
  assert.equal((await call("POST", "/api/kakao-skill", {})).s, 401);
  const site = splitForm(TIERS, 600000, { tier: "블랙", total: "100", voucher: "30", cash: "70" }).total; assert.equal(site, 281000);
  const r = await send({ pay: "상품권", voucher: "30만" }); assert.match(r.t, /281,000원/); assert.match(r.t, /상품권 300,000원 \+ 현금 700,000원/);
  const [o] = await unpaid(); assert.equal(o.name, "악**"); assert.equal(o.quoted_price, site);
  assert.match((await send({ voucher: '{"amount":600000,"unit":"원"}', time: "21:00" }, "u2")).t, /272,000원/);   // 결제 방법 없이 상품권 금액만
  assert.match((await send({ tier: "다이아", amount: "30만", pay: "상품권", voucher: "30만", time: "22:00" }, "u3")).t, /78,000원/); });
test("챗봇 접수: 현금·일반은 전액 현금 단가", async () => { const { call, send } = kakao();
  assert.match((await send({ pay: "현금" })).t, /290,000원/); assert.match((await send({ pay: "일반", voucher: "0", time: "21:00" }, "u2")).t, /290,000원/);
  assert.match((await send({ voucher: "0원", time: "22:00" }, "u3")).t, /290,000원/);
  assert.ok((await call("GET", `/api/${DESK}/all`)).j.orders.every((o) => o.pay_type === "normal")); });
test("챗봇 접수: 결제값을 모르거나 금액이 안 맞으면 저장하지 않고 다시 묻는다", async () => { const { send, unpaid, call } = kakao();
  for (const [p, re] of [[{ pay: "카드" }, /상품권 또는 현금/], [{ pay: "constructor" }, /상품권 또는 현금/], [{}, /상품권으로 낼 금액/], [{ pay: "상품권" }, /상품권으로 낼 금액/], [{ pay: "상품권", voucher: "0" }, /상품권으로 낼 금액/],
    [{ pay: "상품권", voucher: "5천" }, /만원 단위/], [{ pay: "상품권", voucher: "61만" }, /최대 60만 원/], [{ pay: "상품권", voucher: "40만", amount: "30만" }, /총 충전 금액보다/], [{ pay: "현금", voucher: "30만" }, /다시 골라/], [{ pay: "현금", tier: "없음" }, /등급을 다시/]]) {
    const { t } = await send(p); assert.match(t, re, JSON.stringify(p)); assert.ok(!/접수번호|입금할/.test(t)); }
  assert.equal((await unpaid()).length, 0);
  await call("PUT", `/api/${DESK}/pricing`, { ...PRICING, cap: 0 }); assert.match((await send({ pay: "상품권", voucher: "10만" })).t, /사용할 수 없습니다/); assert.equal((await unpaid()).length, 0); });
test("챗봇 접수: 같은 신청은 1건, 상품권 금액만 달라도 상담원 안내", async () => { const { send, unpaid } = kakao();
  const a = await send({ pay: "상품권", voucher: "30만" }), code = a.t.match(/EP-\d{4}-\w{4}/)[0];
  assert.ok((await send({ pay: "상품권", voucher: "30만" })).t.includes(`접수번호 ${code}`)); assert.match((await send({ pay: "상품권", voucher: "50만" })).t, /상담원에게 문의/);
  const rows = await unpaid(); assert.equal(rows.length, 1); assert.equal(rows[0].quoted_price, 281000); });
test("신청방법 메뉴 4개 화면, MVP혜택·QnA 문구 저장", async () => { const { call } = setup();
  for (const p of ["/apply", "/mvp", "/pricing", "/qna"]) { const r = await call("GET", p); assert.equal(r.s, 200); for (const h of ["/apply", "/mvp", "/pricing", "/qna"]) assert.ok(r.t.includes(`href="${h}"`)); }
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { mvp_text: "혜택", qna_text: "질문\n답변" })).s, 200);
  const s = (await call("GET", "/api/site")).j.settings; assert.equal(s.mvp_text, "혜택"); assert.equal(s.qna_text, "질문\n답변"); });
test("신청서: 빠진 항목·상품권 한도 검사, 개인정보는 빈칸으로만", () => { const now = Date.parse("2026-12-23T12:00:00+09:00"), items = agreeItems("가\n\n나");
  assert.deepEqual(months(now).map(([v]) => v), ["2026-12", "2027-01", "2027-02", "2027-03"]);
  assert.equal(months(now).at(-1)[0], lastDate(now).slice(0, 7));   // 예약 달력의 마지막 달도 고를 수 있어야 한다
  const q = splitForm(TIERS, 600000, { tier: "블랙", total: "100", voucher: "50", cash: "50" });
  const f = { month: "2027-01", server: "s3", login: "naver", route: "r1", used: { culture: "5", happy: "", nexon: "5" }, agreed: ["가", "나"] };
  const check = (x) => checkApply({ ...f, ...x }, q, 600000, items, now);
  for (const [x, field] of [[{ month: "2026-11" }, "month"], [{ server: "" }, "server"], [{ login: "구글" }, "login"], [{ route: "" }, "route"], [{ used: { happy: "1.5" } }, "happy"], [{ used: { culture: "11" } }, "culture"], [{ agreed: ["가"] }, "agree1"]]) assert.equal(check(x).field, field);
  assert.equal(checkApply(null, q, 600000, items, now).field, "month");
  const t = applyText(q, check({}), "01/02(토) 20:00");
  for (const s of ["희망 일시: 01/02(토) 20:00", "예상 금액: 275,000원", "신청 월: 2027년 1월", "컬처 5만 원, 넥슨카드 5만 원", "- 나", "바코드"]) assert.ok(t.includes(s), s);
  for (const s of ["입금자명(카카오톡 프로필명)", "연락처", "계정 아이디", "계정 비밀번호", "ARS 본인확인(성함/생년월일/통신사/휴대폰번호)"]) assert.ok(t.includes(`\n${s}: \n`), s);
  const small = applyText(splitForm(TIERS, 600000, { tier: "골드", total: "60", voucher: "0", cash: "60" }), check({ login: "apple", used: {} }));
  assert.ok(!/바코드|ARS|희망 일시/.test(small)); assert.match(small, /이미 쓴 상품권: 없음/);
  assert.ok(agreeItems().length); assert.deepEqual(agreeItems(""), []); });
test("신청서: 신청 월을 희망 일시의 달로 고치면 이미 쓴 상품권을 다시 받는다", () => { const now = Date.parse("2026-12-23T12:00:00+09:00");
  const q = splitForm(TIERS, 600000, { tier: "블랙", total: "100", voucher: "50", cash: "50" });
  const f = { month: "2027-01", server: "s3", login: "apple", route: "r1", used: { culture: "5", happy: "", nexon: "5" }, agreed: [] };
  const move = (used, date = "2026-12-23") => moveMonth(f, date, used, q, 600000, [], now);
  assert.equal(move({}).field, "culture"); assert.equal(move({ culture: "0", happy: " ", nexon: "0" }).field, "happy");
  assert.match(move({ culture: "11", happy: "0", nexon: "0" }).error, /49만 원까지/);
  const a = move({ culture: "0", happy: "3", nexon: "0" }); assert.equal(a.month, "2026년 12월"); assert.equal(a.used, "해피 3만 원");
  assert.equal(move({ culture: "0", happy: "0", nexon: "0" }, "2027-03-31").month, "2027년 3월"); assert.equal(f.month, "2027-01"); });
test("신청서 확인 항목은 관리자에서 바꾼다", async () => { const { call } = setup();
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { agree_text: "가\n나" })).s, 200); assert.equal((await call("GET", "/api/site")).j.settings.agree_text, "가\n나"); });

test("모든 손님 페이지 헤더·푸터가 메인과 같다", async () => { const { call } = setup();
  const norm = (x) => x.replace(/\s*aria-current="page"/g, "").replace(/\s+/g, " ").trim();
  const part = (html, tag) => html.match(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`))[0];
  const main = (await call("GET", "/")).t, mh = norm(part(main, "header")), mf = norm(part(main, "footer"));
  const cur = { "/notice": "/notice", "/reservation": "/reservation", "/contact": "/contact", "/apply": "/apply", "/mvp": "/mvp", "/pricing": "/pricing", "/qna": "/qna" };
  for (const p of ["/notice", "/apply", "/mvp", "/pricing", "/qna", "/reservation", "/contact", "/privacy", "/terms"]) {
    const r = await call("GET", p); assert.equal(r.s, 200, p);
    const h = part(r.t, "header"), f = part(r.t, "footer");
    assert.equal(norm(h), mh, p + " 헤더");
    assert.equal(norm(f), mf, p + " 푸터");
    assert.ok(r.t.includes('href="/css/home.css"') && !r.t.includes("header-brand-row"), p);
    assert.ok(h.includes(`<a href="${cur[p] ?? "/none"}" aria-current="page"`) === !!cur[p], p + " 현재 메뉴");
    assert.ok(h.includes(`<a href="/apply"`) && h.includes(`<a href="/mvp"`) && h.includes(`<a href="/pricing"`) && h.includes(`<a href="/qna"`), p + " 드롭다운 4개");
    assert.ok(!/이용 ?안내|id="guide"|id="rules"/.test(f), p + " 푸터에 이용 안내 없음");
    assert.equal(r.t.includes('id="guide"'), p === "/contact", p + " 이용 안내는 문의 화면에만");
  }
  assert.ok(!/id="guide"|id="rules"/.test((await call("GET", "/")).t), "메인에 이용 안내 없음");
  for (const p of ["/js/common.js", "/js/home.js"]) assert.ok(!/#rules|#guide/.test((await call("GET", p)).t), p);
  const cj = (await call("GET", "/js/contact.js")).t;
  for (const k of ["hoursLines", "contact_text", "pay_text", "unpaid_text", "risk_text"]) assert.ok(cj.includes(k), "문의 화면 " + k);
});

test("푸터와 빠른 견적·문의 버튼(#T-21, #T-22): 모든 손님 화면 푸터에 견적 상자·하트 치비가 없고, 카드는 버튼에서 열린다", async () => { const { call } = setup();
  for (const p of ["/", "/notice", "/apply", "/mvp", "/pricing", "/qna", "/reservation", "/contact", "/privacy", "/terms", "/404"]) {
    const { t } = await call("GET", p), f = t.match(/<footer class="ep-footer">[\s\S]*?<\/footer>/)?.[0];
    assert.ok(f && t.includes('href="/css/footer.css"'), p);
    for (const x of ['id="biz"', 'href="/terms"', 'href="/privacy"', "chibi_orca_v2_profile"]) assert.ok(f.includes(x), `${p} ${x}`);
    assert.ok(!/ep-cta|ep-chibi-point|footer-avatar/.test(t), p);
    for (const [, src] of f.matchAll(/src="([^"]+)"/g)) assert.equal((await call("GET", src)).s, 200, src);
  }
  const js = (await call("GET", "/js/common.js")).t, css = (await call("GET", "/css/footer.css")).t;
  for (const x of ["ep-chat", "epPop", 'href="/#quote"', "data-kakao", "chat.${k}", "chibi_orca_v2_profile"]) assert.ok(js.includes(x), x);
  assert.ok(!css.includes("ep-chibi-point")); assert.ok( !/TALK_ICON|"talk"/.test(js)); assert.ok(!css.includes("url(\"data:"), "CSP가 data: 그림을 막는다"); });

test("MVP혜택 기본 템플릿: 등급 카드를 뺀 나머지 글, 금지 문구 없음·저장 상한 이내", () => {
  const t = MVP_TEMPLATE;
  assert.ok(!/mvp-tier-card|mvp-rec-card/.test(t), "등급별 내용은 mvp-tiers.js가 맡는다");
  for (const s of ["모든 등급 공통", "꼭 확인해 주세요", "2026년 12월 24일 넥슨 공식 가이드 기준 · 혜택은 넥슨 정책에 따라 바뀔 수 있습니다.", "내 등급 견적 보기 →", "카카오톡으로 문의하기"]) assert.ok(t.includes(s), s);
  assert.ok(t.includes(`href="${MVP_QUOTE_HREF}"`) && t.includes(`href="${MVP_CONTACT_HREF}"`));
  assert.ok(!/공식\s*서비스가\s*아닙니다/.test(t), "제휴 공식 서비스 아님 문구는 넣지 않는다");
  assert.ok(t.length <= MVP_MAX, `템플릿 길이 ${t.length} > ${MVP_MAX}`);
  assert.equal(sanitizeMvpHtml(t), t.trim(), "템플릿은 정화 과정에서 손상되지 않는다");
});

test("MVP혜택 예전 텍스트 형식 → 등급은 이어받고 나머지는 HTML로 렌더, 금지 문구·HTML은 걷어낸다", () => {
  const text = ["나에게 맞는 MVP 등급, 한눈에 확인하세요.", "", "[실버] 30만 캐시", "처음 시작하는 MVP", "· 매주 경험치 3배 쿠폰 5개", "· 스타포스 비용 3% 할인",
    "", "[다이아] 90만 캐시 · 강화하는 분께 추천", "스타포스 최대 할인 10%를 받는 첫 등급", "## 매주 혜택", "· 경험치 3배 쿠폰 10개", "· 스타포스 10% <할인>",
    "", "[레드] 150만 캐시 · 매일 숙제하는 분께 추천", "무료 퀵패스가 시작되는 등급", "· 몬파 매일 7회",
    "", "[블랙] 250만 캐시 · 사냥을 많이 하는 분께 추천", "최고 등급", "· 경험치 5배 쿠폰 2개",
    "", "[모든 등급 공통]", "· 프리미엄 텔레포트 상시 제공", "", "[꼭 확인해 주세요]", "· 주간 혜택 수량은 매주 목요일 0시에 초기화됩니다.",
    "2026년 12월 24일 넥슨 공식 가이드 기준입니다. 혜택은 넥슨 정책에 따라 바뀔 수 있습니다.", "악녀페이는 넥슨과 제휴한 공식 서비스가 아닙니다.",
    "어떤 등급이 맞을지 고민되면 카카오톡으로 편하게 문의해 주세요."].join("\n");
  assert.ok(!isMvpHtml(text));
  const d = parseMvp(text);
  assert.deepEqual(d.tiers.map((t) => [t.name, t.cash, t.pill]), [["실버", "30만 캐시", "입문"], ["다이아", "90만 캐시", "강화 추천"], ["레드", "150만 캐시", "숙제 추천"], ["블랙", "250만 캐시", "최고 등급 · 사냥 추천"]]);
  assert.equal(d.tiers[1].blocks[0].title, "매주 혜택");
  assert.equal(d.common.items.length, 1); assert.equal(d.notice.items.length, 1);
  const html = mvpToHtml(d);
  assert.equal((html.match(/class="mvp-info-box"/g) || []).length, 2);
  const page = renderMvpPage({ mvp_text: text });
  assert.equal((page.match(/class="mvp-tier-card/g) || []).length, 5); assert.ok(page.includes("mvp-tier-card is-black"));
  assert.ok(page.includes("<li>스타포스 10% &lt;할인&gt;</li>"), "텍스트는 HTML로 해석하지 않고 이스케이프한다");
  assert.ok(!/공식\s*서비스가\s*아닙니다/.test(html));
  assert.ok(html.includes("mvp-note-foot") && html.includes("mvp-cta-row") && html.includes("내 등급 견적 보기 →") && html.includes("카카오톡으로 문의하기"));
  assert.ok(html.includes(`href="${MVP_QUOTE_HREF}"`) && html.includes(`href="${MVP_CONTACT_HREF}"`));
});

test("MVP혜택 관리자 직접 HTML: 허용한 태그·속성만 남기고 style·script·이벤트·바깥 주소는 걷어낸다", () => {
  const html = sanitizeMvpHtml('<style>.mine{color:#f0f}</style><div class="mine mvp-tier-card"><ul><li>직접 작성</li></ul></div><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">링크</a>');
  assert.ok(isMvpHtml(html));
  assert.ok(!html.includes("<style") && html.includes('<div class="mine mvp-tier-card">'));
  assert.ok(!/<script|onerror|javascript:/i.test(html), html);
  assert.ok(html.includes("<a>링크</a>") && html.includes("<img>"));
  const banned = sanitizeMvpHtml("<div>안내 문구\n악녀페이는 넥슨과 제휴한 공식 서비스가 아닙니다.\n다음 줄</div>");
  assert.ok(!/공식\s*서비스가\s*아닙니다/.test(banned) && banned.includes("안내 문구") && banned.includes("다음 줄"), banned);
});

test("MVP혜택 저장: HTML 템플릿·CSS도 PUT settings로 저장되고 /mvp·관리자가 mvp.js·mvp.css를 쓴다", async () => {
  const { call } = setup();
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { mvp_text: MVP_TEMPLATE })).s, 200);
  const saved = (await call("GET", "/api/site")).j.settings.mvp_text;
  assert.equal(saved, MVP_TEMPLATE.trim());
  assert.ok(!/공식\s*서비스가\s*아닙니다/.test(saved));
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { mvp_text: "x".repeat(MVP_MAX + 1) })).s, 400); // 상한 초과는 저장되지 않는다
  assert.equal((await call("GET", "/api/site")).j.settings.mvp_text, MVP_TEMPLATE.trim());
  const legacy = "[실버] 30만 캐시\n처음 시작하는 MVP\n· 혜택";
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { mvp_text: legacy })).s, 200);
  assert.equal((await call("GET", "/api/site")).j.settings.mvp_text, legacy);
  const page = (await call("GET", "/mvp")).t;
  assert.ok(page.includes('href="/css/mvp.css"') && page.includes('class="mvp-body" id="mvpText"'), "mvp.html은 mvp.css와 mvp-body를 쓴다");
  const guide = (await call("GET", "/js/guide.js")).t, admin = (await call("GET", "/js/admin/editors.js")).t, adminPage = (await call("GET", `/${DESK}`)).t;
  assert.ok(guide.includes('./mvp-tiers.js') && guide.includes("renderMvpPage") && guide.includes("mountStage"), "guide.js는 mvp-tiers.js로 렌더한다");
  assert.ok(admin.includes('../mvp.js') && admin.includes("MVP_TEMPLATE") && admin.includes("mvpRest") && admin.includes("mvpTierPreview"), "admin.js에 템플릿·미리보기");
  assert.ok(adminPage.includes('href="/css/mvp.css"'));
  assert.equal((await call("GET", "/js/mvp.js")).s, 200); assert.equal((await call("GET", "/css/mvp.css")).s, 200);
});

test("MVP 5등급(#T-22): 치비·이름·설명·대표 아이템이 모두 다르고, 스테이지와 상세 카드에 나온다", async () => { const { call } = setup();
  assert.equal(checkMvp(MVP_DEFAULT), null);
  for (const k of ["who", "line", "item", "desc", "icon"]) assert.equal(new Set(MVP_DEFAULT.map((t) => t[k])).size, 5, k);
  assert.equal(new Set(MVP_TIERS.map((t) => t.img)).size, 5);
  const html = renderMvpPage({}, TIERS);
  for (const t of MVP_TIERS) { assert.equal(html.split(`src="${t.img}"`).length - 1, 2, `${t.name}: 스테이지와 카드`); assert.equal((await call("GET", t.img)).s, 200, t.img); }
  assert.deepEqual([...html.matchAll(/<b>(실버|골드|다이아|레드|블랙)<\/b><span>([^<]+)</g)].map((m) => m[1] + m[2]), ["실버30만", "골드60만", "다이아90만", "레드150만", "블랙250만"]);
  assert.ok(/is-warn[\s\S]*꼭 확인해 주세요[\s\S]*sd_think_qna/.test(html) && html.split("sd_think_qna").length === 2);
  assert.ok(renderMvpPage({}, TIERS.map((t) => (t.name === "실버" ? { ...t, target_amount: 350000 } : t))).includes("35만 캐시"), "구간 금액은 단가 탭을 따른다"); });
test("MVP 등급 저장(#T-22): 전 항목이 저장·공개되고 HTML은 글자로 나오며, 잘못된 값은 거부하고 바꾼 사진은 지운다", async () => { const { call, env } = setup();
  const put = (l) => call("PUT", `/api/${DESK}/settings`, { mvp_json: typeof l === "string" ? l : JSON.stringify(l) }), copy = () => structuredClone(MVP_DEFAULT);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), up = async () => (await call("POST", `/api/${DESK}/images`, png)).j.key;
  const key = await up(), l = copy(); l[1] = { img: key, who: "새 이름", line: "<b>새 설명</b>", pill: "새 표시", sub: "새 소개", icon: "🍀", item: "새 아이템", desc: "새 아이템 설명", chips: ["새 칩", " "], groups: [{ title: "새 묶음", items: ["새 혜택", ""] }] };
  assert.equal((await put(l)).s, 200);
  const s = (await call("GET", "/api/site")).j.settings, html = renderMvpPage(s, TIERS);
  for (const x of [`src="/img/${key}"`, "새 이름", "&lt;b&gt;새 설명&lt;/b&gt;", "새 표시", "새 소개", "🍀", "새 아이템", "새 아이템 설명", "<span>새 칩</span>", "새 묶음", "<li>새 혜택</li>"]) assert.ok(html.includes(x), x);
  assert.deepEqual(mvpTiersOf(s)[1].chips, ["새 칩"]); assert.ok(!html.includes("tier_gold"));
  const bad = (f) => { const x = copy(); f(x); return x; };
  for (const x of ["{", "[]", "null", bad((x) => x.pop()), bad((x) => { x[0].who = " "; }), bad((x) => { x[0].line = "가".repeat(201); }), bad((x) => { x[0].img = "https://a.b/c.png"; }), bad((x) => { x[0].chips = Array(5).fill("칩"); }), bad((x) => { x[0].groups[0].items = []; }), bad((x) => { x[0] = null; })]) assert.equal((await put(x)).s, 400);
  assert.equal((await call("GET", "/api/site")).j.settings.mvp_json, s.mvp_json);
  const key2 = await up(); l[1].img = key2; assert.equal((await put(l)).s, 200);
  assert.deepEqual([...env.IMAGES.files.keys()], [key, key2], "되돌릴 수 있게 예전 사진을 남긴다(#T-26)");
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { biz_text: "사업자" })).s, 200); assert.ok(env.IMAGES.files.has(key2), "다른 문구를 저장해도 사진은 남는다");
  assert.equal((await put("")).s, 200); assert.equal(env.IMAGES.files.size, 2); });
test("MVP 등급 이어받기(#T-22): 예전 글에서 고쳐 둔 등급 혜택이 새 카드에 남고, 옛 카드는 두 번 나오지 않는다", () => {
  const card = '<article class="mvp-tier-card"><div class="mvp-tier-head"><div class="mvp-tier-badge mvp-t-gold">골드 <span class="mvp-cash">· 60만 캐시</span></div><span class="mvp-pill">고친 표시</span></div><div class="mvp-tier-sub">고친 소개</div><div class="mvp-cols"><div class="mvp-grp"><div class="mvp-grp-title">고친 묶음</div><ul class="mvp-list"><li>쿠폰 <strong>99개</strong> &amp; 더</li></ul></div></div></article>';
  const mvp_text = `<p class="mvp-lead">머리말</p><section class="mvp-rec-grid" aria-label="추천 등급">추천</section><section class="mvp-tier-grid" aria-label="등급별 혜택">${card}</section><p>맺음말</p>`;
  const gold = mvpTiersOf({ mvp_text })[1], html = renderMvpPage({ mvp_text });
  assert.deepEqual([gold.pill, gold.sub, gold.groups], ["고친 표시", "고친 소개", [{ title: "고친 묶음", items: ["쿠폰 99개 & 더"] }]]); assert.equal(gold.who, MVP_DEFAULT[1].who);
  assert.equal((html.match(/class="mvp-tier-card/g) || []).length, 5); assert.ok(!html.includes("mvp-rec-grid"));
  assert.ok(html.indexOf("머리말") < html.indexOf("mvp-stage") && html.indexOf("mvp-stage") < html.indexOf("맺음말"));
  assert.deepEqual(mvpRest('<p class="mvp-lead">가</p><div>나</div>'), { head: '<p class="mvp-lead">가</p>', tail: "<div>나</div>" });
  const long = mvpTiersOf({ mvp_text: `[실버] 30만 캐시\n${"가".repeat(300)}\n· ${"나".repeat(300)}` }); assert.equal(checkMvp(long), null, "긴 예전 글도 저장할 수 있게 맞춘다"); });

test("정원 규칙: 영업일 묶기, 새벽 6시 전은 전날 영업일, 요약 문구, 0~50", () => {
  assert.equal(HOURS.length, 18); assert.equal(today(Date.parse("2026-12-25T05:59:00+09:00")), "2026-12-24"); assert.equal(today(Date.parse("2026-12-25T06:00:00+09:00")), "2026-12-25");
  assert.equal(slotDate("2026-12-31", 3), "2027-01-01"); assert.equal(slotDate("2026-12-31", 23), "2026-12-31"); assert.equal(businessDay("2027-01-01", 3), "2026-12-31");
  assert.deepEqual(byDay([{ date: "2026-12-25", hour: 1, capacity: 0 }, { date: "2026-12-24", hour: 12, capacity: 2 }]), { "2026-12-24": { 1: 0, 12: 2 } });
  assert.equal(summary(Object.fromEntries(HOURS.map((h) => [h, 0]))), "하루 전체 휴무");
  assert.equal(summary({ 12: 0, 13: 0, 15: 0, 20: 3, 23: 1, 0: 1, 1: 1 }), "휴무 낮 12시~오후 1시, 오후 3시 / 정원 3 오후 8시 / 정원 1 오후 11시, 새벽 12~1시");
  const base = { ...Object.fromEntries(HOURS.map((h) => [h, 1])), 5: 0 }, off = Object.fromEntries(HOURS.filter((h) => h !== 5).map((h) => [h, 0]));
  assert.deepEqual(dayChange(D, base, {}, off), { date: D, hour: null, capacity: 0 }, "하루 휴무는 기본이 0인 칸도 고정");
  assert.deepEqual(dayChange(D, base, { 12: 3 }, { 12: 1, 13: 2 }), { date: D, items: [{ hour: 12, capacity: null }, { hour: 13, capacity: 2 }] });
  assert.deepEqual([-1, 51, 2.4, "7", ""].map(clampCap), [0, 50, 2, 7, 0]);
});
test("날짜별 정원 여러 칸을 한 번에: 섞어서 저장·되돌리기, 하나라도 잘못되면 전부 거부", async () => { const { call } = setup(), N = day(3), put = (items) => call("PUT", `/api/${DESK}/overrides`, { date: D, items });
  const over = async () => (await call("GET", `/api/${DESK}/all`)).j.overrides;
  assert.equal((await put([{ hour: 12, capacity: 0 }, { hour: 20, capacity: 4 }, { hour: 1, capacity: 2 }])).s, 200);
  assert.deepEqual(await over(), [{ date: D, hour: 12, capacity: 0 }, { date: D, hour: 20, capacity: 4 }, { date: N, hour: 1, capacity: 2 }]);
  await put([{ hour: 12, capacity: null }, { hour: 20, capacity: 5 }]); assert.deepEqual(await over(), [{ date: D, hour: 20, capacity: 5 }, { date: N, hour: 1, capacity: 2 }]);
  for (const bad of [[], [null], "x", null, [{ hour: 8, capacity: 1 }], [{ hour: 13, capacity: 1 }, { hour: 14, capacity: 51 }], [{ hour: 13 }]]) assert.equal((await put(bad)).s, 400, JSON.stringify(bad));
  assert.equal((await over()).length, 2);
});
test("모바일 가로 스크롤 없음: 요금표·관리자 표는 칸 이름을 붙여 카드로 바꾼다", async () => { const { call } = setup(), t = async (p) => (await call("GET", p)).t;
  const css = await t("/css/site.css"); assert.ok(!/\.price-table\s*\{[^}]*min-width:\s*\d{3}/.test(css) && css.includes("content: attr(data-label)"));
  assert.ok((await t("/js/pricing.js")).includes("dataset.label") && (await t("/js/admin/pricing.js")).includes("dataset.label") && (await t("/css/admin.css")).includes("content:attr(data-label)"));
  for (const p of ["/contact", "/pricing", "/reservation", "/qna", "/notice"]) assert.ok(!(await t(p)).includes("/admin"), p + " 손님 화면에 관리자 안내 없음");
});
test("메인 숫자 실적(#T-24): 메인과 관리자 편집칸에서는 빠지고, 저장된 값과 저장 검사는 남아 있다", async () => { const { call } = setup(), put = (v) => call("PUT", `/api/${DESK}/settings`, { stats_json: typeof v === "string" ? v : JSON.stringify(v) });
  assert.ok(!/hero-stat|12,800/.test((await call("GET", "/")).t)); assert.ok(!/statsEditor|stats_json", /.test((await call("GET", "/js/admin.js")).t), "관리자가 저장해도 stats_json을 건드리지 않는다");
  assert.deepEqual(statsOf({}), STATS); assert.deepEqual(statsOf({ stats_json: "{깨진 값" }), STATS);
  const next = STATS.map((s, i) => (i ? s : { label: " 누적 건수 ", value: "15,000", unit: "건", extra: 1 }));
  assert.equal((await put(next)).s, 200);
  assert.ok(!("stats_json" in (await call("GET", "/api/site")).j.settings), "근거를 확인하지 않은 수치는 공개하지 않는다(#T-26)");
  const all = async () => (await call("GET", `/api/${DESK}/all`)).j.settings, saved = await all(); assert.deepEqual(statsOf(saved)[0], { label: "누적 건수", value: "15,000", unit: "건" });
  for (const bad of ["x", "null", [], next.slice(1), next.map((s) => ({ ...s, label: "" })), next.map((s) => ({ ...s, value: "", unit: " " })), next.map((s) => ({ ...s, value: "1".repeat(13) })), [null, null, null, null]]) assert.equal((await put(bad)).s, 400, JSON.stringify(bad));
  assert.deepEqual(await all(), saved);
  assert.equal((await put("")).s, 200); assert.deepEqual(statsOf(await all()), STATS);
});
test("QnA: 추가·수정·순서·삭제 저장, 전부 지우면 빈 목록, 예전 문구는 그대로 읽는다", async () => { const { call } = setup(), put = (v) => call("PUT", `/api/${DESK}/settings`, { qna_json: JSON.stringify(v) });
  const shown = async () => { const { settings, cap } = (await call("GET", "/api/site")).j; return qnaOf(settings, cap); };
  const first = await shown(); assert.equal(first.length, 5); assert.ok(first[4].a.includes("600,000원"));
  await call("PUT", `/api/${DESK}/settings`, { qna_text: "질문1\n답1\n답2\n\n질문2\n답" }); assert.deepEqual(await shown(), [{ q: "질문1", a: "답1\n답2" }, { q: "질문2", a: "답" }]);
  const list = [{ q: "새 질문", a: "첫 문단\n\n둘째 문단 <b>" }, { q: "질문1", a: "고친 답" }];
  assert.equal((await put(list)).s, 200); assert.deepEqual(await shown(), list);
  await put([...list].reverse()); assert.equal((await shown())[0].q, "질문1");
  for (const bad of [{}, null, [{ q: "", a: "답" }], [{ q: "질문", a: " " }], [null], Array(51).fill(list[0]), Array(30).fill({ q: "q", a: "가".repeat(2000) }), [{ q: "q", a: "가".repeat(2001) }]]) assert.equal((await put(bad)).s, 400);
  assert.equal((await shown()).length, 2);
  assert.equal((await put(Array(20).fill({ q: "q", a: "가".repeat(1500) }))).s, 200, "2만 자가 넘어도 저장된다");
  await put([]); assert.deepEqual(await shown(), []);
});
test("문구·연결 저장: 가까운 엣지의 /api/site 캐시를 지운다", async () => { const { call } = setup(), gone = [];
  const had = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: { delete: async (r) => gone.push(r.url) } } });
  try { await call("PUT", `/api/${DESK}/settings`, { hours_text: "12시" }); assert.deepEqual(gone, [O + "/api/site", O + "/api/_meta"]); }
  finally { if (had) Object.defineProperty(globalThis, "caches", had); else delete globalThis.caches; }
});
test("이용 요금 화면에는 운영시간이 없고 문의 화면에는 남아 있다", async () => { const { call } = setup();
  assert.ok(!(await call("GET", "/pricing")).t.includes("운영시간")); assert.ok(!(await call("GET", "/js/pricing.js")).t.includes("#hours")); assert.ok((await call("GET", "/js/contact.js")).t.includes("hoursLines"));
});

test("관리자 주소(#T-20): 관리자은 없고, 누구나 받는 파일에 새 주소가 없다", async () => { const { call } = setup();
  assert.equal((await call("GET", "/admin")).s, 404); assert.equal((await call("GET", "/api/admin/all")).s, 404); assert.equal((await call("GET", `/${DESK}`)).s, 200);
  const root = new URL("../public/", import.meta.url), files = readdirSync(root, { recursive: true }).filter((f) => /\.(html|js|css|svg|json)$/.test(f) && f !== `${DESK}.html`);
  assert.ok(files.length > 25);
  for (const f of files) { const t = readFileSync(new URL(f, root), "utf8"); assert.ok(!t.includes(DESK), f); assert.ok(!/["'`/ ]\/admin\b/.test(t), f); }
  const lost = await call("GET", "/no-such-page"); assert.equal(lost.s, 404); assert.ok(lost.t.includes("없는 주소입니다") && lost.t.includes('href="/terms"')); });
test("약관(#T-20): 관리자에서 고친 글이 나가고, 기존 DB에는 임시 글을 넣되 직접 쓴 글은 지킨다", async () => { const { call, env } = setup(), S = async () => (await call("GET", "/api/site")).j.settings;
  const sql = readFileSync(new URL("../migrations/2026-12-26-t20.sql", import.meta.url), "utf8"), fresh = await S();
  assert.match(fresh.terms_text, /^\[임시\][\s\S]+제2조/); assert.match(fresh.privacy_text, /^\[임시\][\s\S]+보관 기간/);
  env.DB.raw.exec("UPDATE settings SET value='[테스트] 예전' WHERE key='terms_text'; DELETE FROM settings WHERE key='privacy_text'; INSERT INTO notices(title,body) VALUES('t','a\\nb /admin에서')"); env.DB.raw.exec(sql);
  assert.equal((await S()).terms_text, fresh.terms_text); assert.equal((await S()).privacy_text, fresh.privacy_text);
  assert.equal(env.DB.raw.prepare("SELECT body FROM notices").get().body, "a\nb 관리자 화면에서");
  assert.equal((await call("PUT", `/api/${DESK}/settings`, { terms_text: "직접 쓴 약관" })).s, 200); env.DB.raw.exec(sql); assert.equal((await S()).terms_text, "직접 쓴 약관"); });
test("변경 기록(#T-20): 바뀐 값만 전후로 남고, 로그인 없이는 볼 수 없다", async () => { const { call, env } = setup(), log = async () => (await call("GET", `/api/${DESK}/audit`)).j;
  const s = (await call("GET", "/api/site")).j.settings;
  await call("PUT", `/api/${DESK}/settings`, { hours_text: s.hours_text, kakao_url: "https://pf.kakao.com/other" });
  let l = await log(); assert.equal(l.length, 1); assert.deepEqual([l[0].code, l[0].before, l[0].after], ["문구·연결 kakao_url", s.kakao_url, "https://pf.kakao.com/other"]);
  await call("PUT", `/api/${DESK}/pricing`, PRICING); assert.equal((await log()).length, 1, "같은 단가를 다시 저장하면 기록하지 않는다");
  await call("PUT", `/api/${DESK}/pricing`, { ...PRICING, cap: 500000 }); await call("PUT", `/api/${DESK}/slots`, [{ hour: 20, capacity: 3 }]); await call("POST", `/api/${DESK}/orders`, order());
  l = await log(); assert.equal(l.length, 4); assert.ok(l[2].before.endsWith("한도 600000") && l[2].after.endsWith("한도 500000")); assert.equal(l[1].code, "기본 정원");
  env.DEV_ADMIN = undefined; assert.equal((await call("GET", `/api/${DESK}/audit`)).s, 403); });
test("변경 기록(#T-20): 긴 글은 뒷부분만 고쳐도 바뀐 곳이 전후로 보인다", async () => { const { call } = setup(), long = "가".repeat(5000);
  const edit = async (from, to) => { for (const v of [from, to]) assert.equal((await call("PUT", `/api/${DESK}/settings`, { terms_text: v })).s, 200); const [r] = (await call("GET", `/api/${DESK}/audit`)).j; return [r.before, r.after]; };
  const [b, a] = await edit(`${long} 환불은 7일 이내 ${long}끝`, `${long} 환불은 3일 이내 ${long}끝`);
  assert.ok(b.includes("환불은 7일 이내") && a.includes("환불은 3일 이내")); assert.ok(b.length < 200 && b.startsWith("…") && b.endsWith("…"));
  const [b2, a2] = await edit(`${long}첫째${long}둘째`, `${long}하나${long}두울`);   // 떨어진 두 곳: 양끝은 남고 가운데는 줄였다고 적는다
  assert.ok(/첫째[^]*자 생략[^]*둘째$/.test(b2) && /하나[^]*자 생략[^]*두울$/.test(a2)); assert.ok(b2.length < 700);
  const [b3, a3] = await edit(`${long}끝`, `${long}추가 조항 끝`); assert.ok(a3.includes("추가 조항") && !b3.includes("추가") && b3 !== a3);
  const [b4, a4] = await edit(`${long}가`, long); assert.notEqual(b4, a4, "같은 글자가 이어지는 곳에서 지워도 전후가 다르다");
  const [b5, a5] = await edit(`${long}😀`, `${long}😁`); assert.ok(b5.endsWith("😀") && a5.endsWith("😁")); });
test("예외 처리(#T-20): 잘못된 관리자 입력은 500이 아니라 안내로 답한다", async () => { const { call } = setup();
  for (const [m, p, b, s] of [["PUT", "slots", [], 400], ["PUT", "slots", [null], 400], ["DELETE", "notices", {}, 404], ["DELETE", "notices", { id: "x" }, 404], ["PUT", "settings", { pay_due_hours: "1.5" }, 400], ["PUT", "overrides", { date: "2027-02-31", hour: 12, capacity: 1 }, 400], ["POST", "orders", null, 400]])
    assert.equal((await call(m, `/api/${DESK}/${p}`, b)).s, s, p + JSON.stringify(b));
  assert.equal((await call("GET", "/api/notices?id=x")).s, 404); assert.equal((await call("GET", "/api/notices?id=999")).s, 404); });
test("지난 날짜 미입금 건을 옮겨도 입금할 금액이 남는다(#T-20)", async () => { const { call, env } = setup(), { j } = await call("POST", `/api/${DESK}/orders`, order());
  env.DB.raw.exec("UPDATE orders SET slot_date='2026-01-01'"); const all = (await call("GET", `/api/${DESK}/all`)).j; assert.equal(all.orders.length, 0);
  const [o] = all.unpaid; assert.equal(o.pay_type, "voucher");
  await call("PUT", `/api/${DESK}/orders`, { code: j.code, date: D, time: "21:00", amount: o.amount, tier: o.tier, pay_type: o.pay_type });
  assert.equal((await call("GET", `/api/${DESK}/all`)).j.unpaid[0].quoted_price, 78000); });
test("공개 API: 주소 뒤에 아무 값이나 붙여도 같은 캐시를 쓴다(#T-20)", async () => { const { call } = setup(), keys = new Map(), had = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: { match: async (r) => keys.get(r.url)?.clone(), put: async (r, v) => { keys.set(r.url, v); }, delete: async () => {} } } });
  try { for (const q of ["1", "2", "3"]) { await call("GET", `/api/site?x=${q}`); await call("GET", `/api/status?date=${D}&x=${q}`); await call("GET", `/api/notices?x=${q}`); assert.equal((await call("GET", `/api/notices?id=9&x=${q}`)).s, 404); } assert.deepEqual([...keys.keys()].map((k) => k.replace(O, "")).sort(), ["/api/notices", "/api/notices?id=9", "/api/site", "/api/site/_backup", `/api/status?date=${D}`]); }
  finally { if (had) Object.defineProperty(globalThis, "caches", had); else delete globalThis.caches; } });
test("챗봇 반복 예약(#T-20): 한 사람은 미입금 2건까지, 10억 원 초과 금액 거부", async () => { const { send, unpaid } = kakao(), p = { pay: "현금" };
  assert.match((await send({ ...p, amount: "999999999만" })).t, /만원 단위/);
  await send(p); await send({ ...p, time: "21:00" }); assert.match((await send({ ...p, time: "22:00" })).t, /이미 2건/); assert.equal((await unpaid()).length, 2); });
test("동시에 몰려도 정원을 넘지 않는다(#T-20)", async () => { const { send, unpaid } = kakao();
  await Promise.all(Array.from({ length: 30 }, (_, i) => send({ pay: "현금" }, `u${i}`))); assert.equal((await unpaid()).length, 1); });
test("메인 예약 위젯(#T-24): 탭마다 최대 6개, 내일은 새벽·낮·저녁에서 고르게, 오늘이 모자라면 새벽으로 채우고 시작한 시간은 뺀다", () => {
  const board = (date, hours) => ({ date, slots: hours.map((h) => ({ date, time: `${String(h).padStart(2, "0")}:00`, state: "open" })) }), T = "2026-12-26", N = "2026-12-27", H = [0, 1, 2, 3, 4, 5, ...Array.from({ length: 12 }, (_, i) => i + 12)];
  const near = (time, today = H, next = H) => { const now = Date.parse(`${T}T${time}:00+09:00`), r = nearSlots(openSlots(board(T, today), now), openSlots(board(N, next), now)); return { today: r.today.map((s) => +s.time.slice(0, 2) + (s.date === N ? 24 : 0)), tomorrow: r.tomorrow.map((s) => +s.time.slice(0, 2)) }; };
  assert.deepEqual(near("14:59"), { today: [15, 16, 17, 18, 19, 20], tomorrow: [0, 1, 12, 13, 18, 19] });
  assert.deepEqual(near("15:00").today, [16, 17, 18, 19, 20, 21]);
  assert.deepEqual(near("22:30"), { today: [23, 24, 25], tomorrow: [0, 1, 12, 13, 18, 19] });
  assert.deepEqual(near("23:00"), { today: [], tomorrow: [0, 1, 12, 13, 18, 19] });
  assert.deepEqual(near("23:00", H, [18]), { today: [], tomorrow: [18] }); assert.deepEqual(near("23:00", H, []), { today: [], tomorrow: [] });
  const b = board(T, [20]); b.slots[0].state = "full"; assert.deepEqual(openSlots(b, 0), []); assert.deepEqual(openSlots(undefined), []);
  const talk = (t) => talkState(talkOf({ hours_text: "12:00 ~ 익일 06:00" }), Date.parse(`${T}T${t}:00+09:00`)).open; assert.deepEqual(["11:59", "12:00", "23:00", "05:59", "06:00"].map(talk), [false, true, true, true, false]); assert.equal(talkOf({ hours_text: "상담 문의" }).guessed, true);
});
test("페이지 말풍선(#T-24): 기본 문구는 HTML과 같고, 저장하면 공개되며 40자 초과·모르는 항목은 거부", async () => { const { call } = setup(), put = (v) => call("PUT", `/api/${DESK}/settings`, { guide_json: typeof v === "string" ? v : JSON.stringify(v) }), shown = async () => guideOf((await call("GET", "/api/site")).j.settings);
  for (const [k, line] of Object.entries(GUIDE_LINES)) { assert.ok(line.length <= GUIDE_MAX, k);
    const { t } = await call("GET", k === "home" ? "/" : `/${k}`), html = t.match(new RegExp(`data-guide="${k}"[^>]*>([\\s\\S]*?)</p>`))[1]; assert.equal(html.replace("<br>", " ").replace(/<[^>]+>/g, ""), line, k);
    if (k === "home") continue;
    const src = t.match(/class="cb-head-chibi"[^>]*src="([^"]+)"/)[1]; assert.equal((await call("GET", src)).s, 200, src); assert.ok(t.includes('href="/css/guide.css"'), k); }
  assert.deepEqual(await shown(), {});
  assert.equal((await put({ qna: " <b>안녕</b> ", apply: "", notice: GUIDE_LINES.notice })).s, 200); assert.deepEqual(await shown(), { qna: "<b>안녕</b>" });
  for (const bad of ["x", "null", [], { qna: "가".repeat(41) }, { other: "a" }, { qna: 1 }]) assert.equal((await put(bad)).s, 400, JSON.stringify(bad));
  assert.deepEqual(await shown(), { qna: "<b>안녕</b>" }); assert.equal((await put({ qna: "" })).s, 200); assert.deepEqual(await shown(), {});
  assert.ok((await call("GET", "/js/common.js")).t.includes("n.textContent = v")); assert.ok(!(await call("GET", "/css/guide.css")).t.includes("data:"), "CSP가 data: 그림을 막는다"); });
test("/mvp 재생 버튼(#T-24): HTML·JS·CSS에 남아 있지 않다", async () => { const { call } = setup();
  for (const p of ["/js/mvp-stage.js", "/js/mvp-tiers.js", "/js/admin.js", "/css/mvp.css", "/mvp"]) assert.ok(!/mvp-play|일시정지|자동재생/.test((await call("GET", p)).t), p); });
test("홈화면 아이콘·매니페스트 + 예약현황 시간 클릭 → 신청하기(/apply) 이동", async () => { const { call } = setup();
  const m = (await call("GET", "/site.webmanifest")).j;
  assert.equal(m.name, "악녀페이"); assert.equal(m.short_name, "악녀페이"); assert.equal(m.start_url, "/");
  assert.equal(m.display, "standalone"); assert.equal(m.theme_color, "#120722"); assert.equal(m.background_color, "#120722");
  assert.deepEqual(m.icons.map((x) => x.src), ["/icon-192.png", "/icon-512.png"]);
  for (const f of ["/apple-touch-icon.png", "/icon-192.png", "/icon-512.png"]) assert.equal((await call("GET", f)).s, 200, f);
  for (const p of ["/", "/pricing", "/qna", "/apply", "/reservation", "/notice", "/contact", "/mvp", "/terms", "/privacy", "/404"]) {
    const { t } = await call("GET", p);
    for (const x of ['name="apple-mobile-web-app-title" content="악녀페이"', 'rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"',
      'rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"', 'rel="manifest" href="/site.webmanifest"']) assert.ok(t.includes(x), `${p} ${x}`);
  }
  const rj = (await call("GET", "/js/reservation.js")).t;
  assert.ok(rj.includes("location.href = `/apply?${new URLSearchParams(picked)}`"), "예약현황 시간 클릭 → 신청하기 이동");
  assert.ok(!rj.includes("문의 문구가 복사돼요") && !rj.includes("navigator.clipboard"), "예약현황에서 문의 문구 복사 제거");
  assert.ok(rj.includes("reservation.live_4"), "예약 가능 칸 이름은 신청하기");
  assert.ok((await call("GET", "/apply")).t.includes('id="applyPick"'), "신청하기 고른 시간 안내");
  assert.ok((await call("GET", "/js/guide.js")).t.includes("applyPick") && (await call("GET", "/js/guide.js")).t.includes("evilpayPick"));
  const hj = (await call("GET", "/js/home.js")).t; assert.ok(hj.includes("evilpayPick") && hj.includes("slotLabel(pick.date, pick.time)"), "신청서에 희망 일시 연결");
  assert.equal((await call("GET", "/apply?date=2026-12-27&time=18%3A00")).s, 200);
});

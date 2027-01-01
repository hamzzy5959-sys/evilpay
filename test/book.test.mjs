// #T-32: 손님 직접 예약, 도배 방지, 연동 삭제 마이그레이션, 관리자 3탭 API, 카톡 ID
import test from "node:test"; import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { makeEnv, handle, DESK } from "../dev.mjs";
import { ipKey, LIMIT } from "../functions/_lib/book.js";
import { kst, lastDate } from "../public/js/rules.js";
import { kakaoIdOf } from "../public/js/kakao-id.js";

const O = "http://localhost", root = new URL("../", import.meta.url), read = (f) => readFileSync(new URL(f, root), "utf8");
const day = (n) => kst(Date.now() + n * 864e5).slice(0, 10), D = day(2); let n = 0;
const key = () => `key-${String(++n).padStart(20, "0")}`, req = (o = {}) => ({ key: key(), tier: "실버", total: 300000, voucher: 300000, price: 78000, date: D, time: "20:00", ...o });
function setup(env = makeEnv({ DEV_ADMIN: "1", WAITS: [] })) {
  const call = async (m, p, b, h = {}) => { const r = await handle(new Request(O + p, { method: m, headers: { origin: O, "content-type": "application/json", ...h }, body: b === undefined ? undefined : typeof b === "string" ? b : JSON.stringify(b) }), env); const x = await r.clone().text(); let j = null; try { j = JSON.parse(x); } catch { /* HTML */ } return { s: r.status, j, t: x, r }; };
  // 손님 한 명: 쿠키를 이어 쓰는 브라우저. ip를 주지 않으면 사람마다 다르다
  const guest = (ip = `10.0.${n++ % 250}.${n % 250}`) => { let cookie = ""; return async (o, h = {}) => { const r = await call("POST", "/api/book", o && typeof o === "object" ? req(o) : o, { "cf-connecting-ip": ip, ...(cookie ? { cookie } : {}), ...h }); cookie = r.r.headers.get("set-cookie")?.split(";")[0] ?? cookie; return r; }; };
  return { env, call, guest, adm: (m, p, b) => call(m, `/api/${DESK}/${p}`, b), sql: (q) => env.DB.raw.prepare(q).all().map((x) => ({ ...x })), run: (q) => env.DB.raw.exec(q) };
}
const H = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((h) => `${h}:00`);

/* ---------- 손님 예약 ---------- */
test("손님 예약: 바로 확정으로 저장되고, 응답에 접수번호·계좌·이름이 없으며, 예약현황에서 그 시간이 마감된다", async () => { const k = setup(), r = await k.guest()({ total: 1000000, tier: "블랙", voucher: 600000, price: 272000 });
  assert.equal(r.s, 200, r.t); assert.deepEqual(r.j, { ok: true, booking: { tier: "블랙", amount: 1000000, price: 272000, date: D, time: "20:00" } });
  const [o] = k.sql("SELECT status,source,name,tier,pay_type,amount,quoted_price,voucher_amount,done_at,user_key,pay_due_at,updated_by FROM orders");
  assert.deepEqual(o, { status: "confirmed", source: "web", name: "웹 예약", tier: "블랙", pay_type: "voucher", amount: 1000000, quoted_price: 272000, voucher_amount: 600000, done_at: null, user_key: null, pay_due_at: null, updated_by: "web" });
  assert.equal((await k.call("GET", `/api/status?date=${D}`)).j.slots.find((s) => s.time === "20:00").state, "full"); });
test("동시 예약: 정원 1에 30명이 한꺼번에 눌러도 1건, 정원 3이면 3건. 나머지는 '방금 마감'", async () => { for (const cap of [1, 3]) { const k = setup(); k.run(`UPDATE time_slots SET capacity=${cap} WHERE hour=20`);
  const rs = await Promise.all(Array.from({ length: 30 }, () => k.guest()({}))); assert.equal(rs.filter((r) => r.s === 200).length, cap); assert.ok(rs.filter((r) => r.s !== 200).every((r) => r.s === 409 && r.j.code === "full"));
  assert.equal(k.sql("SELECT COUNT(*) n FROM orders")[0].n, cap); assert.equal(k.sql("SELECT COUNT(*) n FROM booking_limits")[0].n, cap, "실패한 예약은 횟수에 세지 않는다"); } });
test("두 번 누름·다시 보냄: 같은 번호는 한 건만 만들고 처음 결과를 돌려준다. 내용이 다르거나 취소한 번호는 거부", async () => { const k = setup(), g = k.guest(), id = key();
  const [a, b] = await Promise.all([g({ key: id }), g({ key: id })]); assert.deepEqual([a.s, b.s], [200, 200]); assert.deepEqual(a.j, b.j); assert.equal(k.sql("SELECT COUNT(*) n FROM orders")[0].n, 1);
  assert.equal((await k.guest()({ key: id })).s, 200, "쿠키를 받기 전에 끊겨도 이어진다"); assert.equal((await g({ key: id, time: "21:00" })).j.code, "used");
  await k.adm("POST", "orders/cancel", { code: k.sql("SELECT code FROM orders")[0].code }); assert.equal((await g({ key: id })).j.code, "used"); });
test("브라우저당 진행 중 2건: 완료·취소·지난 예약은 세지 않고, 동시에 눌러도 2건을 넘지 않는다", async () => { const k = setup(), g = k.guest();
  assert.equal((await g({ time: H[0] })).s, 200); assert.equal((await g({ time: H[1] })).s, 200); let r = await g({ time: H[2] }); assert.equal(r.s, 429); assert.equal(r.j.code, "limit_browser");
  const code = (t) => k.sql(`SELECT code FROM orders WHERE reserve_time='${t}'`)[0].code;
  await k.adm("POST", "orders/done", { code: code(H[0]) }); assert.equal((await g({ time: H[2] })).s, 200); assert.equal((await g({ time: H[3] })).s, 429);
  await k.adm("POST", "orders/cancel", { code: code(H[1]) }); assert.equal((await g({ time: H[3] })).s, 200);
  k.run(`UPDATE orders SET slot_date='${day(-1)}'; UPDATE booking_limits SET ip='x'`); assert.equal((await g({ time: H[4] })).s, 200, "지난 예약");
  const q = setup(), h = q.guest(); await h({ time: H[0] }); const rs = await Promise.all(H.slice(1, 9).map((time) => h({ time }))); assert.equal(rs.filter((x) => x.s === 200).length, LIMIT.browser - 1); });
test("IP당 하루 5건: 쿠키를 지워도 막고, 다음 날 다시 된다. 동시에 눌러도 넘지 않는다", async () => { const k = setup(), ip = "203.0.113.7";
  const rs = await Promise.all(H.slice(0, 9).map((time) => k.guest(ip)({ time }))); assert.equal(rs.filter((r) => r.s === 200).length, LIMIT.ip); assert.ok(rs.filter((r) => r.s !== 200).every((r) => r.s === 429 && r.j.code === "limit_ip"));
  assert.equal((await k.guest("203.0.113.8")({ time: H[10] })).s, 200, "다른 IP는 된다"); k.run(`UPDATE booking_limits SET day='${day(-1)}'`); assert.equal((await k.guest(ip)({ time: H[11] })).s, 200); });
test("전체 1시간 20건이면 손님 예약만 멈춘다. 관리자 예약은 세지 않고 계속 넣을 수 있다", async () => { const k = setup(); k.run("UPDATE time_slots SET capacity=50");
  assert.equal((await k.adm("POST", "orders", { date: D, time: "12:00", tier: "실버", amount: 300000 })).s, 200);
  const rs = await Promise.all(Array.from({ length: 26 }, () => k.guest()({}))); assert.equal(rs.filter((r) => r.s === 200).length, LIMIT.hour); assert.ok(rs.filter((r) => r.s !== 200).every((r) => r.s === 429 && r.j.code === "limit_all"));
  assert.equal((await k.adm("POST", "orders", { date: D, time: "13:00", tier: "실버", amount: 300000 })).s, 200); k.run("UPDATE orders SET created_at=datetime('now','-61 minutes')"); assert.equal((await k.guest()({})).s, 200); });
test("서버 재검사: 금액은 다시 계산하고, 정각·시작 전·14일 안·운영 시간만 받는다", async () => { const k = setup(), g = k.guest(), code = async (o) => { const r = await g(o); return [r.s, r.j?.code]; };
  assert.deepEqual((await g({ price: 1000 })).j.price, 78000); assert.deepEqual(await code({ price: 1000 }), [409, "price_changed"]);
  for (const o of [{ total: 305000 }, { total: 0 }, { total: -10000 }, { total: "300000" }, { total: 1e12, voucher: 0 }, { voucher: 310000 }, { voucher: 700000, total: 900000 }, { voucher: -10000 }, { tier: "없음" }, { total: null }]) assert.deepEqual(await code(o), [400, "amount"], JSON.stringify(o));
  for (const o of [{ time: "20:30" }, { time: "24:00" }, { time: "8시" }, { time: null }, { date: "2027-02-31" }, { date: ["2027-01-02"] }]) assert.deepEqual(await code(o), [400, "bad_time"], JSON.stringify(o));
  assert.deepEqual(await code({ date: day(-1) }), [409, "past"]); const now = kst(); assert.deepEqual(await code({ date: now.slice(0, 10), time: `${now.slice(11, 13)}:00` }), [409, "past"], "방금 시작한 시간");
  assert.equal(lastDate(), day(14)); assert.deepEqual(await code({ date: day(15) }), [400, "too_far"]); assert.deepEqual(await code({ time: "08:00" }), [409, "full"]); assert.equal(k.sql("SELECT COUNT(*) n FROM orders")[0].n, 0); assert.equal((await g({ date: day(14) })).s, 200);
  await k.adm("PUT", "overrides", { date: D, hour: 21, capacity: 0 }); assert.deepEqual(await code({ time: "21:00" }), [409, "full"], "막은 시간"); });
test("요청 검사: 다른 사이트, 잘못된 형식, 큰 요청, GET을 거부하고 오류에 내용을 남기지 않는다", async (t) => { const k = setup(), g = k.guest(), logs = []; t.mock.method(console, "error", (...a) => logs.push(a.join(" ")));
  assert.equal((await g({}, { origin: "https://evil.example" })).s, 403); assert.equal((await g({}, { "content-type": "text/plain" })).s, 415); for (const b of ["{", "[]", "null", "1"]) assert.equal((await g(b)).s, 400, b);
  assert.equal((await g({ key: "짧음" })).s, 400); assert.equal((await g({ memo: "가".repeat(2000) })).s, 413); assert.equal((await k.call("GET", "/api/book")).s, 405); assert.equal(k.sql("SELECT COUNT(*) n FROM orders")[0].n, 0);
  const db = k.env.DB; k.env.DB = { prepare: () => { throw new Error("D1_ERROR"); } }; const r = await g({}); k.env.DB = db; assert.equal(r.s, 500); assert.ok(!/D1_ERROR/.test(r.t)); assert.deepEqual(logs, ["book D1_ERROR"]); });
test("개인정보: IP와 쿠키 원문을 저장하지 않고, IP 값은 2일 뒤, 브라우저 값은 30일 뒤 지운다", async () => { const k = setup(), r = await k.guest("198.51.100.23")({}), set = r.r.headers.get("set-cookie");
  assert.match(set, /^ep_b=[0-9a-f]{32}; Path=\/api\/book; Max-Age=2592000; HttpOnly; SameSite=Strict$/); const secure = await handle(new Request("https://evilpay.example/api/book", { method: "POST", headers: { origin: "https://evilpay.example", "content-type": "application/json" }, body: JSON.stringify(req({ time: "19:00" })) }), k.env); assert.match(secure.headers.get("set-cookie"), /; Secure$/);
  const dump = JSON.stringify(["orders", "audit_log", "booking_limits", "booking_salts"].map((x) => k.sql(`SELECT * FROM ${x}`))); assert.ok(!dump.includes("198.51.100.23") && !dump.includes(set.slice(5, 37)));
  k.run(`UPDATE booking_limits SET day='${day(-2)}' WHERE rowid=1; UPDATE booking_limits SET day='${day(-30)}' WHERE rowid=2; INSERT INTO booking_salts VALUES('${day(-2)}','x')`); await k.guest()({ time: "21:00" });
  const rows = k.sql("SELECT day,ip FROM booking_limits ORDER BY day"); assert.equal(rows.length, 2); assert.equal(rows[0].ip, null); assert.deepEqual(k.sql("SELECT day FROM booking_salts"), [{ day: day(0) }]);
  assert.equal(ipKey("2001:db8:1:2:aaaa::1"), ipKey("2001:0db8:0001:0002:ffff:1:2:3")); assert.notEqual(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:3::1")); assert.equal(ipKey("2001:db8::1"), "2001:db8:0:0"); assert.equal(ipKey("::ffff:1.2.3.4"), "1.2.3.4"); assert.equal(ipKey(null), "none"); });

/* ---------- 연동 삭제와 마이그레이션 ---------- */
// T-27까지 적용된 예전 DB: git에 남은 예전 구조를 그대로 만든다
const OLD = `CREATE TABLE integration_health(name TEXT PRIMARY KEY, last_ok_at TEXT, last_fail_at TEXT, last_error TEXT, requested_at TEXT);
CREATE TABLE notify_targets(code TEXT PRIMARY KEY, bot_user_key_enc TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE outbox(id INTEGER PRIMARY KEY, code TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', error TEXT, UNIQUE(code,kind));
CREATE TABLE pay_requests(ref TEXT PRIMARY KEY, code TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL);
CREATE TABLE deposits(id INTEGER PRIMARY KEY, provider TEXT NOT NULL, ref TEXT NOT NULL, code TEXT, result TEXT NOT NULL DEFAULT 'received', UNIQUE(provider,ref));
CREATE TRIGGER orders_notify AFTER UPDATE OF status ON orders WHEN NEW.status='confirmed' AND OLD.status='pending_payment' AND NEW.source='kakao' BEGIN INSERT OR IGNORE INTO outbox(code,kind) VALUES(NEW.code,'confirmed'); END;
CREATE TRIGGER orders_untarget AFTER UPDATE OF status ON orders WHEN NEW.status='canceled' BEGIN DELETE FROM notify_targets WHERE code=NEW.code; UPDATE outbox SET status='failed',error='canceled' WHERE code=NEW.code AND status='queued'; END;
CREATE TRIGGER orders_refund AFTER UPDATE OF status ON orders WHEN NEW.status='canceled' AND OLD.status='confirmed' BEGIN INSERT OR IGNORE INTO deposits(provider,ref,code,result) VALUES('manual',NEW.code,NEW.code,'canceled'); END;`;
function oldDb() {
  const s = read("schema.sql"), db = new DatabaseSync(":memory:"); db.exec(s.slice(0, s.indexOf("-- 손님 예약 도배 방지")).replace(/,\n  done_at TEXT,[^\n]*\n  voucher_amount INTEGER[^\n]*/, ""));
  db.exec(OLD); db.exec(`DELETE FROM settings WHERE key IN('kakao_id','home_notice'); UPDATE settings SET value='상담 문의를 통해 접수할 수 있습니다.' WHERE key='contact_text'; UPDATE settings SET value='[임시] 예전 약관: 입금이 확인된 때 확정됩니다.' WHERE key='terms_text'; UPDATE settings SET value='사장님이 쓴 처리방침' WHERE key='privacy_text';
    INSERT INTO settings(key,value) VALUES('pay_bank','은행'),('pay_account','110-123'),('pay_holder','예금주'),('release_overdue','1'),('kakao_url','https://pf.kakao.com/_old');
    INSERT INTO orders(code,status,name,slot_date,reserve_time,tier,pay_type,amount,quoted_price,pay_due_at,updated_by,source,user_key) VALUES('EP-OLD-1','confirmed','루나','${D}','14:00','골드','voucher',600000,156000,NULL,'a','admin',NULL),('EP-OLD-2','pending_payment','악**','${D}','15:00','실버','normal',300000,87000,datetime('now','-1 hour'),'kakao','kakao','hash');
    INSERT INTO outbox(code,kind) VALUES('EP-OLD-2','confirmed'); INSERT INTO deposits(provider,ref) VALUES('payaction','x'); INSERT INTO integration_health(name) VALUES('cron')`);
  return db;
}
test("마이그레이션: 트리거 3개와 테이블 5개가 사라지고, 구조가 새 스키마와 같으며, 예약과 직접 쓴 글은 그대로다", () => { const db = oldDb(), before = db.prepare("SELECT id,code,status,slot_date,reserve_time,amount,quoted_price FROM orders").all(); db.exec(read("migrations/2027-01-01-t32.sql"));
  const fresh = new DatabaseSync(":memory:"); fresh.exec(read("schema.sql")); const shape = (x) => x.prepare("SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all().map((o) => ({ ...o, cols: o.type === "table" ? x.prepare(`PRAGMA table_info(${o.name})`).all().map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`) : [] })); assert.deepEqual(shape(db), shape(fresh));
  for (const x of ["deposits", "outbox", "notify_targets", "pay_requests", "integration_health", "orders_refund", "orders_notify", "orders_untarget"]) assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name=? OR sql LIKE ?").get(x, `%${x}%`).n, 0, x);
  assert.deepEqual(db.prepare("SELECT id,code,status,slot_date,reserve_time,amount,quoted_price FROM orders").all(), before); assert.equal(db.prepare("SELECT COUNT(*) n FROM orders WHERE user_key IS NOT NULL").get().n, 0);
  const s = Object.fromEntries(db.prepare("SELECT key,value FROM settings").all().map((x) => [x.key, x.value])), f = Object.fromEntries(fresh.prepare("SELECT key,value FROM settings").all().map((x) => [x.key, x.value]));
  for (const k of ["kakao_id", "contact_text", "terms_text"]) assert.equal(s[k], f[k], k); assert.equal(s.privacy_text, "사장님이 쓴 처리방침"); assert.equal(read("migrations/2027-01-01-t32.sql").includes(f.privacy_text), true); });
test("테이블을 지운 DB에서 예약 저장·취소·완료·시간 변경·예약현황·관리자 조회가 모두 된다. 예전 계좌와 설정은 손님에게 나가지 않는다", async () => { const db = oldDb(); db.exec(read("migrations/2027-01-01-t32.sql")); const env = makeEnv({ DEV_ADMIN: "1", WAITS: [] }, { raw: db }), k = setup(env);
  assert.equal((await k.guest()({})).s, 200); const code = k.sql("SELECT code FROM orders WHERE source='web'")[0].code; const state = async (t) => (await k.call("GET", `/api/status?date=${D}`)).j.slots.find((s) => s.time === t).state; assert.equal(await state("20:00"), "full"); assert.equal(await state("15:00"), "full", "예전 미입금 예약도 직접 처리할 때까지 자리를 지킨다");
  assert.equal((await k.adm("PUT", "orders", { code, date: D, time: "21:00" })).s, 200); assert.equal((await k.adm("POST", "orders/done", { code })).s, 200); assert.equal((await k.adm("POST", "orders/done", { code: "EP-OLD-2" })).s, 200); assert.equal((await k.adm("POST", "orders/cancel", { code: "EP-OLD-1" })).s, 200); assert.equal(await state("14:00"), "open");
  const a = await k.adm("GET", "all"); assert.equal(a.s, 200); assert.ok(!/110-123|pf\.kakao|release_overdue/.test(a.t)); const site = await k.call("GET", "/api/site"); assert.ok(!/110-123|예금주|pf\.kakao|"pay_/.test(site.t)); });
test("연동 코드와 주소가 남아 있지 않다", async () => { const k = setup(), files = ["functions", "public/js", "scripts"].flatMap((d) => readdirSync(new URL(`${d}/`, root), { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`)); assert.ok(files.length > 40);
  for (const f of [...files, "dev.mjs", "schema.sql", "package.json"]) { const s = read(f).replace(/\/\/.*$/gm, "").replace(/--.*$/gm, ""); for (const bad of [/discord/i, /payaction/i, /deposits|outbox|notify_targets|pay_requests|integration_health/, /KAKAO_(SKILL|USER|REST|BOT)/, /pay_(bank|account|holder|due_hours)/, /kakaotalk:\/\//]) assert.ok(!bad.test(s), `${f} ${bad}`); }
  for (const p of ["/api/discord", "/api/kakao-skill", "/api/deposit-hook"]) assert.equal((await k.call("POST", p, {})).s, 404, p); for (const p of ["orders/confirm", "outbox/retry", "deposits/resolve", "webhook-test"]) assert.equal((await k.adm("POST", p, {})).s, 404, p); });

/* ---------- 관리자 3탭 ---------- */
test("진행완료: 한 번만 되고, 되돌릴 수 있고, 완료한 예약은 취소·변경되지 않는다. 기록에 남는다", async () => { const k = setup(), { j } = await k.adm("POST", "orders", { date: D, time: "20:00", tier: "골드", amount: 600000, voucher: 200000, name: "루나" }), { code } = j; assert.equal(k.sql("SELECT voucher_amount v,quoted_price q,name FROM orders")[0].q, 20 * 2600 + 40 * 2900);
  const post = async (p) => (await k.adm("POST", `orders/${p}`, { code })).s; assert.deepEqual([await post("done"), await post("done"), await post("cancel"), (await k.adm("PUT", "orders", { code, date: D, time: "21:00" })).s], [200, 409, 409, 404]); assert.ok((await k.adm("GET", "all")).j.orders[0].done_at);
  assert.equal((await k.guest()({})).j.code, "full", "완료한 예약도 그 시간의 자리를 쓴다"); assert.deepEqual([await post("undone"), await post("undone"), await post("cancel"), await post("cancel"), await post("done")], [200, 409, 200, 409, 409]); assert.equal((await k.guest()({})).s, 200);
  const log = (await k.adm("GET", "audit")).j.filter((x) => x.code === code).map((x) => x.after); assert.deepEqual(log.slice(0, 3).map((x) => x.split(" ")[0]), ["canceled", "진행완료", "진행완료"]); });
test("수동 예약·시간 변경: 자리를 넘지 않고, 정각과 90일 안만 받으며, 14일 뒤도 넣을 수 있다", async () => { const k = setup(), add = (o) => k.adm("POST", "orders", { date: D, time: "20:00", tier: "실버", amount: 300000, ...o }), a = await add(); assert.equal(a.s, 200); assert.equal((await add()).s, 409); assert.equal((await add({ date: day(20) })).s, 200);
  for (const o of [{ time: "21:30" }, { date: day(91) }, { date: day(-1) }, { amount: 5 }, { voucher: 310000 }, { voucher: 5 }, { tier: "" }]) assert.equal((await add({ time: "21:00", ...o })).s, 400, JSON.stringify(o));
  const b = await add({ time: "21:00" }); const r = await Promise.all([k.adm("PUT", "orders", { code: a.j.code, date: D, time: "22:00" }), k.adm("PUT", "orders", { code: b.j.code, date: D, time: "22:00" })]); assert.deepEqual(r.map((x) => x.s).sort(), [200, 409]); });
test("영업 시간: 예약 칸과 손님 화면 시간이 함께 바뀌고, 한 번에 되돌아간다. 켜져 있던 칸의 자리 수는 지킨다", async () => { const k = setup(); await k.adm("PUT", "slots", [{ hour: 20, capacity: 4 }]); const snap = async () => { const a = (await k.adm("GET", "all")).j; return [a.slots, a.settings.talk_json || ""]; }, before = await snap();
  const r = await k.adm("PUT", "hours", { start: 14, end: 2 }); assert.equal(r.s, 200, r.t); const [slots, talk] = await snap(), cap = Object.fromEntries(slots.map((s) => [s.hour, s.capacity])); assert.deepEqual([cap[13], cap[14], cap[20], cap[1], cap[2], cap[5]], [0, 1, 4, 1, 0, 0]); assert.deepEqual(JSON.parse(talk).talk, { start: "14:00", end: "02:00" });
  assert.equal((await k.adm("POST", "restore", { items: r.j.undo })).s, 200); assert.deepEqual(await snap(), before); for (const b of [{ start: 14, end: 14 }, { start: 2, end: 14 }, { start: 8, end: 20 }, { start: 12, end: 7 }, {}]) assert.equal((await k.adm("PUT", "hours", b)).s, 400, JSON.stringify(b));
  assert.equal((await k.adm("PUT", "hours", { start: 12, end: 6, prev: 0 })).s, 409, "늦게 저장한 쪽"); });
test("카톡 ID와 한 줄 공지: 한 곳에서 바꾸면 공개되고, 형식이 틀리면 저장하지 않는다", async () => { const k = setup(), put = async (o) => (await k.adm("PUT", "settings", o)).s, S = async () => (await k.call("GET", "/api/site")).j.settings;
  assert.equal(await put({ kakao_id: " @New.owner_1 ", home_notice: " 새해에도\n운영 " }), 200); let s = await S(); assert.equal(s.kakao_id, "New.owner_1"); assert.equal(s.home_notice, "새해에도 운영"); for (const v of ["", "ab", "한글아이디", "a b c", "<b>abc", "https://x.y", "a".repeat(31)]) assert.equal(await put({ kakao_id: v }), 400, v);
  assert.equal(await put({ home_notice: "가".repeat(61) }), 400); assert.equal(await put({ home_notice: "" }), 200); for (const x of ["kakao_url", "pay_bank", "pay_account", "auto_confirm", "agree_text", "unpaid_text"]) assert.equal(await put({ [x]: "1" }), 400, x); assert.equal((await S()).kakao_id, "New.owner_1"); assert.equal(kakaoIdOf({}), ""); });
test("손님 화면 11개: 카톡 복사 버튼과 ID 자리가 모두 있고, ID를 직접 적은 곳과 예전 안내가 없다", () => { const pages = readdirSync(new URL("public/", root)).filter((f) => f.endsWith(".html") && !f.startsWith("desk-")); assert.equal(pages.length, 11);
  for (const f of pages) { const s = read(`public/${f}`), foot = s.match(/<footer[\s\S]*<\/footer>/)[0], head = s.match(/<header class="top[\s\S]*?<\/header>/)[0]; assert.ok(foot.includes("data-kakao-id") && foot.includes("data-kakao-copy") && head.includes("data-kakao-copy"), f); }
  const all = [...pages.map((f) => `public/${f}`), ...readdirSync(new URL("public/js/", root)).filter((f) => f.endsWith(".js")).map((f) => `public/js/${f}`), "schema.sql", "seed.sql"].map((f) => [f, read(f).replace(/^\s*\/\/.*$/gm, "").replace(/--.*$/gm, "")]);
  for (const [f, s] of all) { if (f !== "schema.sql") assert.ok(!s.includes("evilpay_help"), f); for (const bad of [/@evilpay/, /오픈\s?채팅/, /신분증(?!, 계정 정보, 계좌번호를 받지 않습니다)/, /비밀번호|비번/, /입금/, /pf\.kakao/, /챗봇/]) assert.ok(!bad.test(s), `${f} ${bad} ${s.match(bad)?.index}`); }
  const html = read("public/index.html"); for (const x of ["✓</span> 예약 확정 완료", "예약이 확정되었어요!", "진행 안내를 위해 카톡 부탁드립니다 !", "※ 복사가 안 되면 위 ID를 길게 눌러 복사해 주세요", "sd_star_cheer.webp", "sd_wand_board.webp"]) assert.ok(html.includes(x), x); assert.ok(!/14일 이내/.test(html)); });

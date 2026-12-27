// #T-26: 문구 편집, 상담 시간·스위치, 되돌리기·동시 저장, 창 제목·미리보기, 자동 예약·알림
import test from "node:test"; import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { makeEnv, handle, DESK } from "../dev.mjs";
import { COPY, SAME } from "../public/js/copy-data.js";
import { META } from "../public/js/copy-meta.js";
import { copyOf, groupOf, isList, isMetaKey, keyOf, linkParts, readCopy, setCopy, t, varsIn } from "../public/js/copy.js";
import { packCopy } from "../public/js/copy-check.js";
import { hoursLines, hoursText, nextOpen, packTalk, switchOf, talkOf, talkState } from "../public/js/talk.js";
import { hourName, hourShort, timeText } from "../public/js/rules.js";
import { keysOf } from "../public/js/admin/visual-keys.js";
import { anyDirty, changedTexts, clashes, draftOf } from "../public/js/admin/draft.js";
import { sanitizeMvpHtml, MVP_TEMPLATE } from "../public/js/mvp.js";
import { applyText, checkApply, months } from "../public/js/apply-form.js";
import { splitForm } from "../public/js/quote.js";
import { kst } from "../public/js/rules.js";
import { SECURITY, SHARE_IMAGE } from "../functions/_lib/pages.js";
import { checkSent, drain, open, seal, timing } from "../functions/_lib/notify.js";
import { run as cron } from "../cron/worker.js";
timing.waits = [0];

const O = "http://localhost", root = new URL("../", import.meta.url), read = (f) => readFileSync(new URL(f, root), "utf8");
const day = (n) => kst(Date.now() + n * 864e5).slice(0, 10), D = day(2), PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const TIERS = [["실버", 3e5], ["골드", 6e5], ["다이아", 9e5], ["레드", 15e5], ["블랙", 25e5]].map(([name, target_amount]) => ({ name, target_amount, voucher_per_10k: 2600, cash_per_10k: 2900 }));
function setup(more = {}) {
  const env = makeEnv({ DEV_ADMIN: "1", WAITS: [], ...more });
  const call = async (m, p, b, h = {}) => { const r = await handle(new Request(O + p, { method: m, headers: { origin: O, ...h }, body: b === undefined ? undefined : b instanceof Uint8Array ? b : JSON.stringify(b) }), env); await Promise.all(env.WAITS.splice(0)); const x = await r.clone().text(); let j = null; try { j = JSON.parse(x); } catch { /* HTML */ } return { r, s: r.status, t: x, j }; };
  const adm = (m, p, b) => call(m, `/api/${DESK}/${p}`, b), all = async () => (await adm("GET", "all")).j;
  return { env, call, adm, all, sql: (q) => env.DB.raw.prepare(q).all(), site: async () => (await call("GET", "/api/site")).j };
}
const PAGES = ["index", "notice", "apply", "mvp", "pricing", "qna", "reservation", "contact", "terms", "privacy", "404"];
const NEW = ["talk.label_both", "talk.label_talk", "talk.label_work", "talk.all_day", "talk.next_day", "chatbot.deposit", "chatbot.deposit_manual", "chatbot.check", "chatbot.nospace", "common.auto_note"];

/* ---------- 문구 목록 ---------- */
test("문구 전수 목록 404칸이 모두 편집 대상이고, 화면·챗봇이 실제로 쓴다", () => {
  const items = Object.entries(COPY).flatMap(([k, v]) => (isList(k) ? v : [k]));
  assert.equal(items.length - NEW.length + Object.keys(SAME).length, 404);
  assert.deepEqual(Object.keys(COPY).sort(), Object.keys(META).sort());
  assert.equal(Object.keys(COPY).filter(isMetaKey).length, 15);
  const files = [...PAGES.map((p) => `public/${p}.html`), ...readdirSync(new URL("public/js/", root)).filter((f) => f.endsWith(".js") && !/^(admin|copy-)/.test(f)).map((f) => `public/js/${f}`), ...readdirSync(new URL("functions/_lib/", root)).map((f) => `functions/_lib/${f}`), `functions/api/${DESK}/[[path]].js`].map(read).join("\n");
  const unused = [...Object.keys(COPY), ...Object.keys(SAME)].filter((k) => !new RegExp(`["'=,]${k.replaceAll(".", "\\.")}["',;]`).test(files) && !/^chat\.|\.head$/.test(k));
  assert.deepEqual(unused, ["common.footer_28"], "메인 설문의 예약현황 링크. home.survey5_4 안의 대괄호 글자로 바꾼다");
  for (const k of ["button", "kicker", "title", "desc", "quote", "kakao"]) assert.ok(files.includes(`data-chat="${k}"`), k);
  for (const [k, v] of Object.entries(COPY)) { assert.ok(["", undefined].includes(META[k][7]) || COPY[META[k][7]], k); if (!isList(k)) { assert.ok([...v].length <= META[k][2], `${k} 기본 글이 제한보다 길다`); assert.equal(v, v.trim(), k); } }
});
// HTML을 읽어 data-t 자리의 글자와 기본 글이 같은지 본다. 두 곳의 기본 글이 어긋나면 화면이 깜빡인다
function* spots(html) {
  const st = []; let at = 0; const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|[^">])*)>/g;
  for (const m of html.matchAll(re)) {
    const text = html.slice(at, m.index); at = m.index + m[0].length; if (st.length && text.trim()) st.at(-1).texts.push(text.trim().replace(/&nbsp;/g, "").trim());
    if (!m[2]) continue;
    if (m[1]) { let x; do { x = st.pop(); if (x) yield x; } while (x && x.tag !== m[2]); }
    else { const x = { tag: m[2], at: m[3], texts: [], inner: at }; if (/\/$/.test(m[3]) || ["meta", "link", "img", "br", "input"].includes(m[2])) yield x; else st.push(x); }
  }
}
test("HTML의 기본 글과 문구 목록의 기본 글이 같고, 표시하지 않은 한글이 없다", () => {
  const base = (k) => COPY[keyOf(k)];
  for (const p of PAGES) { const html = read(`public/${p}.html`); let n = 0;
    for (const x of spots(html)) {
      const attr = (name) => x.at.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1], keys = attr("data-t")?.split(",") ?? [];
      keys.forEach((k, i) => { if (k === "-") return; n++; const want = base(k), got = x.texts[i]; assert.ok(want, `${p} ${k}`); if (varsIn(want).length) assert.ok(["common.footer_2", "home.survey"].includes(k), k); else assert.equal(got, want, `${p} ${k}`); });
      for (const one of attr("data-ta")?.split(";") ?? []) { const [name, k] = one.split("="); assert.equal(attr(name), base(k), `${p} ${k}`); }
      if (attr("data-tl")) assert.ok(linkParts(base(attr("data-tl"))).some((y) => y.href));
      const free = x.texts.filter((s, i) => /[가-힣]/.test(s) && (!keys[i] || keys[i] === "-"));
      if (free.length && !["title", "script", "style"].includes(x.tag) && !attr("data-guide")) { const before = html.slice(0, x.inner), open = before.lastIndexOf("data-tl="), week = before.lastIndexOf("data-week"); assert.ok(open > before.lastIndexOf("</p>") || (week > 0 && week > before.lastIndexOf("</div>")), `${p}: 목록에 없는 글 '${free[0]}'`); }
      for (const a of ["aria-label", "alt", "placeholder"]) if (/[가-힣]/.test(attr(a) ?? "")) assert.ok(attr("data-ta")?.includes(`${a}=`), `${p}: ${a} '${attr(a)}'`);
    }
    assert.ok(n > 25, p);
  }
});
test("손님 화면 JS에 목록에 없는 한글 문구가 새로 생기면 실패한다", () => {
  // 편집 제외: 금액·날짜 형식, 입력을 읽는 규칙, 안쪽 이름, 채움 자리 이름, 관리자 입력 검사
  const skip = /^(copy-|admin|guide-lines|mvp-tiers|mvp\.|content|capacity|portrait|copy|talk\.js)/;
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const ok = /^(원|만 원|만|월|년|월 |일|오전|오후|낮|새벽|시|분|요금|\$\{.*\}(원|만 원|월|일).*|.*년 .*월|.*월 .*일.*|오늘·내일|열기·닫기|부족·초과)$/;
  for (const f of readdirSync(new URL("public/js/", root)).filter((x) => x.endsWith(".js") && !skip.test(x))) for (const [, a, b] of strip(read(`public/js/${f}`)).matchAll(/"((?:[^"\\\n]|\\.)*)"|`([^`]*)`/g)) {
    const s = (a ?? b).replace(/\$\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "").trim();
    if (!/[가-힣]/.test(s) || ok.test(s) || (f === "apply-form.js" && s.length > 25)) continue;
    assert.ok(/^(년 월|월 일\(\)|만 원)$/.test(s), `${f}: '${s}'`);
  }
});

/* ---------- 문구 저장 ---------- */
test("문구 저장: 바뀐 글만 묶음별로 저장되고, 빈칸은 기본 글로 돌아간다", async () => { const { adm, site, all, sql } = setup();
  assert.equal((await adm("PUT", "copy", { changes: { "talk.closed": "현재 상담 불가", "home.hero_10": "바로 신청", "common.nav_5": COPY["common.nav_5"] } })).s, 200);
  let c = readCopy((await site()).settings); assert.deepEqual(c, { "talk.closed": "현재 상담 불가", "home.hero_10": "바로 신청" });
  assert.deepEqual(sql("SELECT key FROM settings WHERE key LIKE 'copy_%' ORDER BY key").map((x) => x.key), ["copy_common", "copy_home"]);
  await adm("PUT", "copy", { changes: { "talk.closed": "  " } }); c = readCopy((await site()).settings); assert.deepEqual(c, { "home.hero_10": "바로 신청" });
  assert.equal(copyOf(c)("talk.closed"), "상담 준비 중");
  assert.equal((await adm("PUT", "settings", { copy_home: '{"home.hero_10":"x"}' })).s, 400, "문구는 검사를 거치는 주소로만 저장한다");
  await adm("PUT", "copy", { changes: { "chatbot.reply_12": "등급 다시" } }); assert.ok(!("copy_chatbot" in (await site()).settings)); assert.ok((await all()).settings.copy_chatbot);
});
test("문구 저장 검사: 자동 채움 자리가 든 모든 칸, 글자 제한, 링크, 목록. 하나라도 틀리면 전부 저장하지 않는다", async () => { const { adm, site } = setup(), before = (await site()).settings;
  const vars = Object.keys(COPY).filter((k) => !isList(k) && varsIn(COPY[k]).length); assert.ok(vars.length >= 51, String(vars.length));
  for (const k of vars) { const one = varsIn(COPY[k])[0], r = packCopy(k, COPY[k].replaceAll(one, "") + "가"); assert.ok(r.error && r.missing.includes(one), k); }
  for (const k of Object.keys(COPY).filter((x) => !isList(x))) assert.ok(packCopy(k, varsIn(COPY[k]).join("") + "가".repeat(META[k][2] + 1)).error, k);
  assert.ok(packCopy("home.hero_10", "신청 {모름}").error); assert.ok(packCopy("common.weekdays", "일,월,화").error);
  assert.ok(packCopy("home.survey5_4", "[예약](https://evil.example)에서").error); assert.ok(packCopy("home.survey5_4", "[예약](//evil.example)에서").error); assert.equal(packCopy("home.survey5_4", "[예약](/reservation)에서").value, "[예약](/reservation)에서");
  assert.equal(packCopy("home.hero_10", "두\n줄").value, "두 줄"); assert.match(packCopy("confirm.copy", "가\n{접수번호}\n{예약일시}").value, /\n/);
  const r = await adm("PUT", "copy", { changes: { "home.hero_10": "좋음", "confirm.copy": "{접수번호}만" } }); assert.equal(r.s, 400); assert.match(r.j.errors["confirm.copy"], /\{예약일시\} 자리가 빠졌어요/);
  assert.equal((await adm("PUT", "copy", { changes: { "constructor": "x" } })).s, 400); assert.deepEqual((await site()).settings, before);
});
test("문구에 HTML·스크립트·따옴표를 넣어도 글자로만 나온다", async () => { const { adm, call, site } = setup(), evil = `"><script>alert(1)</script>'&`;
  const keys = Object.keys(COPY).filter((k) => !isList(k) && META[k][2] >= evil.length && !varsIn(COPY[k]).length && !COPY[k].includes("](") && k !== "common.weekdays");
  assert.equal((await adm("PUT", "copy", { changes: Object.fromEntries(keys.map((k) => [k, evil])) })).s, 200);
  assert.equal(Object.keys(readCopy((await site()).settings)).length, keys.filter((k) => groupOf(k) !== "copy_chatbot").length);
  for (const p of ["/", "/notice", "/pricing"]) { const { t: html } = await call("GET", p); assert.ok(!html.includes("<script>alert"), p); assert.ok(html.includes("<title>&quot;&gt;&lt;script&gt;")); }
  // innerHTML은 고정 뼈대에만 쓴다: 문구 함수의 결과가 esc 없이 innerHTML 글에 들어가면 안 된다
  for (const f of ["common", "home", "home-live", "notice", "pricing", "reservation", "contact", "guide"]) for (const [, s] of read(`public/js/${f}.js`).matchAll(/innerHTML: `([^`]*)`/g)) assert.ok(!/\$\{t\(/.test(s), f);
  const tiers = read("public/js/mvp-tiers.js"); for (const m of tiers.matchAll(/\$\{(tt|tierName)\(/g)) assert.fail(tiers.slice(m.index, m.index + 60));
});
test("깨진 저장값: 그 칸·그 묶음만 기본 글로 나오고 화면은 열린다", async () => { const { env, site, call } = setup();
  const put = (k, v) => env.DB.raw.prepare("INSERT INTO settings(key,value) VALUES(?,?)").run(k, v);
  put("copy_common", "{깨짐"); put("copy_home", JSON.stringify({ "home.hero_10": 3, "home.hero_11": "정상", "home.survey_js_4": "자리 없음", "applyform.servers": [{ id: "s1" }], 모름: "x", "talk.open": "다른 묶음" })); put("copy_meta", "[1]");
  assert.deepEqual(readCopy((await site()).settings), { "home.hero_11": "정상" }); assert.equal((await call("GET", "/")).s, 200); });
test("글자를 바꿔도 동작은 그대로: 신청서 목록·네이버 ARS·등급 이름·'문의'", () => {
  const servers = [{ id: "x1", name: "새 서버" }, ...COPY["applyform.servers"].slice(0, 2)], logins = COPY["applyform.logins"].map((x) => (x.id === "naver" ? { ...x, name: "N 로그인" } : x));
  assert.deepEqual(packCopy("applyform.servers", servers).value, servers); for (const bad of [[], [{ id: "x1", name: "" }], [...servers, { id: "x1", name: "중복" }], [{ id: "x1", name: "가" }, { id: "x2", name: "가" }], [{ id: "total", name: "가" }]]) assert.ok(packCopy("applyform.servers", bad).error);
  try { setCopy({ "applyform.servers": servers, "applyform.logins": logins, "tier.name_5": "블랙(최고)", "common.word.ask_price": "전화 주세요" });
    const q = splitForm(TIERS.map((x) => ({ ...x, active: 1 })), 6e5, { tier: "블랙", total: "100", voucher: "0", cash: "100" }), a = checkApply({ month: months()[0][0], server: "x1", login: "naver", route: "r1", used: {}, agreed: [] }, q, 6e5, []);
    const text = applyText(q, a); for (const s of ["신청 서버: 새 서버", "로그인 방식: N 로그인", "ARS 본인확인", "목표 등급: 블랙(최고)"]) assert.ok(text.includes(s), s);
    const none = splitForm([{ name: "블랙", active: 1, target_amount: 1e6 }], 6e5, { tier: "블랙", total: "100", voucher: "0", cash: "100" }); assert.equal(none.code, "no_price"); assert.equal(none.error, "전화 주세요");
  } finally { setCopy({}); }
  for (const f of ["public/js/home.js", "public/js/pricing.js", "public/js/home-live.js", "functions/_lib/kakao.js"]) assert.ok(!/[=!]==? ?"(문의|꼭 확인하세요|오늘)"/.test(read(f)), f); assert.equal(t("common.nav_5"), "공지사항"); });
test("표기 통일: MVP작 / 예약현황 / 이용 요금", () => { const text = [...PAGES.map((p) => read(`public/${p}.html`)), JSON.stringify(COPY), read("seed.sql"), read("schema.sql").replace(/--.*$/gm, "")].join("\n"); for (const bad of ["메소작", "Meso Agency", "예약 현황", "이용요금"]) assert.ok(!text.includes(bad), bad); });

/* ---------- 상담 시간과 스위치 ---------- */
test("상담·작업 시간: 같으면 한 줄, 다르면 두 줄. 예전 글에서 시각을 이어받는다", () => {
  const v = talkOf({ hours_text: "14:00 ~ 익일 04:00" }); assert.deepEqual(v.talk, { start: "14:00", end: "04:00" }); assert.deepEqual(hoursLines(v), ["상담·작업 시간 오후 02:00 ~ 새벽 04:00"]);
  assert.deepEqual(talkOf({}).talk, { start: "12:00", end: "06:00" });
  const two = talkOf({ talk_json: packTalk(JSON.stringify({ talk: { start: "12:00", end: "06:00" }, work: { start: "13:00", end: "23:00" } })).value }); assert.deepEqual(hoursLines(two), ["상담 시간 낮 12:00 ~ 새벽 06:00", "작업 시간 오후 01:00 ~ 오후 11:00"]);
  assert.equal(hoursText({ start: "09:00", end: "09:00" }), "24시간"); assert.equal(JSON.parse(packTalk(JSON.stringify({ talk: v.talk, work: v.talk })).value).work, null); });
test("시각 표기: 낮 12:00·오후 01~11시·새벽 12~06시·오전 07~11시. 예전 24시간제 글과 새 글 모두에서 시각을 읽는다", () => {
  assert.equal(timeText("12:00"), "낮 12:00"); assert.equal(timeText("12:59"), "낮 12:59"); assert.equal(timeText("13:00"), "오후 01:00"); assert.equal(timeText("20:00"), "오후 08:00"); assert.equal(timeText("23:30"), "오후 11:30");
  assert.equal(timeText("00:00"), "새벽 12:00"); assert.equal(timeText("01:00"), "새벽 01:00"); assert.equal(timeText("06:00"), "새벽 06:00"); assert.equal(timeText("06:59"), "새벽 06:59"); assert.equal(timeText("07:00"), "오전 07:00"); assert.equal(timeText("11:59"), "오전 11:59");
  assert.equal(hoursText({ start: "12:00", end: "06:00" }), "낮 12:00 ~ 새벽 06:00"); assert.equal(hoursText({ start: "18:00", end: "09:00" }), "오후 06:00 ~ 익일 오전 09:00");
  assert.deepEqual(talkOf({ hours_text: "낮 12:00 ~ 새벽 06:00" }).talk, { start: "12:00", end: "06:00" }); assert.deepEqual(talkOf({ hours_text: "12:00 ~ 익일 06:00" }).talk, { start: "12:00", end: "06:00" });
  assert.equal(hourName(12), "낮 12시"); assert.equal(hourName(0), "새벽 12시"); assert.equal(hourName(1), "새벽 1시"); assert.equal(hourName(20), "오후 8시"); assert.equal(hourName(7), "오전 7시");
  assert.equal(hourShort(12), "낮12"); assert.equal(hourShort(0), "새벽12"); assert.equal(hourShort(1), "새벽1"); assert.equal(hourShort(23), "오후11");
  // 오늘 시간표·자리 수 칸은 새 표기를 쓰고, 손님 화면 스크립트에 24시간제 시각을 그대로 찍지 않는다
  for (const f of ["public/js/admin/more.js", "public/js/admin/orders.js", "public/js/admin/hours.js"]) { const s = read(f); assert.ok(!/textContent: (?:o\.reserve_time|x\.h|s\.time)\b/.test(s), f); }
  assert.ok(read("public/js/home-live.js").includes("timeText(s.time)") && read("public/js/reservation.js").includes("timeText(s.time)"));
  for (const f of ["public/js/admin/ui.js", "public/js/admin/more.js"]) assert.ok(read(f).includes("timeText("), `${f}: 관리자 날짜·시각 표시도 새 표기`);
  assert.ok(read("public/js/admin/ui.js").includes("timeText(k.slice(11, 16))") && read("public/js/admin/more.js").includes("timeText(now.slice(11, 16))"));
  assert.ok(read("public/js/admin/hours.js").includes("timeText(v.talk.end)") && read("public/js/admin/guide-text.js").includes("낮 12:00 ~ 새벽 06:00")); });
test("상담 스위치: 끝나는 시각이 꼭 있어야 하고(최대 24시간), 지나면 시간표로 돌아가며, 상담 불가에도 예약은 받는다", async () => { const { adm, site, call } = setup(), put = (x) => adm("PUT", "settings", { talk_json: JSON.stringify({ talk: { start: "00:00", end: "00:00" }, ...x }) }), at = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  for (const bad of [{ mode: "closed" }, { mode: "closed", until: at(-1) }, { mode: "open", until: at(25) }, { mode: "x", until: at(1) }, { talk: { start: "25:00", end: "1" } }]) assert.equal((await put(bad)).s, 400, JSON.stringify(bad));
  assert.equal((await put({ mode: "closed", until: at(2) })).s, 200); const v = talkOf((await site()).settings);
  assert.deepEqual([talkState(v).open, talkState(v).manual], [false, true]); assert.deepEqual([talkState(v, Date.now() + 2.1 * 3600e3).open, talkState(v, Date.now() + 2.1 * 3600e3).manual], [true, false]);
  assert.equal(nextOpen(v), kst(Date.parse(v.until)).slice(11));
  assert.equal((await adm("POST", "orders", { name: "손님", date: D, time: "20:00", amount: 3e5 })).s, 200); assert.equal((await call("GET", `/api/status?date=${D}`)).j.slots.filter((s) => s.state === "open").length, 17); });
test("상담 스위치의 끝나는 시각이 지난 뒤에도 상담 시간을 저장할 수 있고, 지나기 전이면 스위치를 지킨다", async () => { const { adm, all, env } = setup(), talk = { start: "12:00", end: "06:00" }, h = 3600e3, until = new Date(Date.now() - h).toISOString();
  env.DB.raw.prepare("INSERT INTO settings(key,value) VALUES('talk_json',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({ talk, work: null, mode: "closed", until }));
  const d = await all(), v = talkOf(d.settings), put = (sw) => adm("PUT", "settings", { talk_json: JSON.stringify({ talk: { ...talk, start: "13:00" }, work: null, ...sw }), _revs: d.revs });
  assert.equal((await put({ mode: v.mode, until: v.until })).s, 400, "예전 화면이 보내던 값"); assert.equal((await put(switchOf(v))).s, 200);
  const now = talkOf((await all()).settings); assert.deepEqual([now.talk.start, now.mode, now.until], ["13:00", "auto", null]);
  const on = { talk, work: null, mode: "closed", until: new Date(Date.now() + h).toISOString() }; assert.deepEqual(switchOf(on), { mode: "closed", until: on.until }); assert.deepEqual(switchOf(on, Date.now() + 2 * h), { mode: "auto", until: null });
  // 화면을 열어 둔 사이 시각이 지날 수 있어, 저장을 누르는 순간의 값으로 보낸다
  const page = read("public/js/admin/hours.js"); assert.equal(page.match(/\.\.\.switchOf\(v\)/g).length, 2); assert.ok(!page.includes("mode: v.mode")); });
test("안내 글의 {입금기한}은 설정한 시간으로 채워진다", async () => { const { adm, site } = setup(); assert.match((await site()).settings.unpaid_text, /3시간 안에/); await adm("PUT", "settings", { pay_due_hours: "6" }); assert.match((await site()).settings.unpaid_text, /6시간 안에/); });

/* ---------- 되돌리기와 동시 저장 ---------- */
test("동시 저장: 늦게 저장한 쪽은 409이고 함께 저장하던 것도 바뀌지 않는다", async () => { const { adm, all } = setup(), v = await all();
  const _revs = v.revs, prev = v.versions;
  assert.equal((await adm("PUT", "settings", { biz_text: "먼저", _revs })).s, 200); const late = await adm("PUT", "settings", { biz_text: "나중", pay_text: "같이", _revs }); assert.equal(late.s, 409); assert.equal(late.j.stale, true);
  assert.equal((await adm("PUT", "copy", { changes: { "talk.open": "가" }, _revs })).s, 200); assert.equal((await adm("PUT", "copy", { changes: { "talk.open": "나" }, _revs })).s, 409);
  const price = { tiers: TIERS.map((x) => ({ ...x, voucher_per_10k: 2500 })), cap: 6e5 }; assert.equal((await adm("PUT", `pricing?prev=${prev.price ?? 0}`, price)).s, 200); assert.equal((await adm("PUT", `pricing?prev=${prev.price ?? 0}`, { ...price, cap: 0 })).s, 409);
  for (const [p, b] of [["slots", [{ hour: 12, capacity: 3 }]], ["overrides", { date: D, hour: null, capacity: 0 }]]) { assert.equal((await adm("PUT", `${p}?prev=0`, b)).s, 200); assert.equal((await adm("PUT", `${p}?prev=0`, b)).s, 409, p); }
  const now = await all(); assert.equal(now.settings.biz_text, "먼저"); assert.equal(now.settings.pay_text, v.settings.pay_text); assert.equal(now.settings.voucher_monthly_cap, "600000"); assert.equal(now.tiers[0].voucher_per_10k, 2500); });
const RULES = ["contact_text", "pay_text", "unpaid_text", "risk_text"], rules = (d) => Object.fromEntries(RULES.map((k) => [k, d.settings[k] ?? ""]));
test("긴 글 임시본: 열어 둔 사이 다른 사람이 바꾼 글을 덮어쓰지 않는다", async () => { const { adm, all } = setup(), open = async () => { const d = await all(); return draftOf("t-late", rules(d), d); }, put = (d) => adm("PUT", "settings", { ...changedTexts(d.list, d.base), _revs: d.revs });
  let d = await open(); d.list.risk_text = "사장님 글"; assert.equal(anyDirty(), true);
  await adm("PUT", "settings", { pay_text: "직원 글" }); d = await open();   // 카톡 주소를 저장하면 목록을 새로 받는다
  assert.equal(d.late, true); assert.equal(d.list.risk_text, "사장님 글"); assert.deepEqual(changedTexts(d.list, d.base), { risk_text: "사장님 글" });
  assert.equal((await put(d)).s, 200); d.reset(); assert.equal(anyDirty(), false); d = await open(); assert.deepEqual([d.list.pay_text, d.list.risk_text, d.late], ["직원 글", "사장님 글", false]);
  // 같은 글을 둘 다 고치면 다시 불러온 뒤에도 409. 변경 취소를 누르면 새 글에서 다시 고칠 수 있다
  d.list.pay_text = "사장님 입금 글"; await adm("PUT", "settings", { pay_text: "직원 글 2" }); d = await open(); const r = await put(d); assert.equal(r.s, 409); assert.equal(r.j.stale, true); assert.equal((await all()).settings.pay_text, "직원 글 2");
  d.reset(); d = await open(); assert.equal(d.list.pay_text, "직원 글 2"); d.list.pay_text = "합친 글"; assert.equal((await put(d)).s, 200); d.reset();
  // QnA·MVP·말풍선처럼 통째로 저장하는 글과 단가도 같은 임시본의 번호를 보낸다
  const editors = read("public/js/admin/editors.js"), price = read("public/js/admin/pricing.js"); assert.ok(editors.includes("pack(d.list, d.base), undefined, d.reset, d.revs)")); assert.ok(price.includes('prev("price", d.versions)')); });
test("긴 글 임시본: 반영하고 [방금 수정 되돌리기]를 누르면 입력칸도 되돌린 글이 된다", async () => { const { adm, all } = setup(), open = async () => { const d = await all(); return draftOf("t-undo", rules(d), d); };
  let d = await open(); const first = d.list.contact_text; d.list.contact_text = "잘못 쓴 글"; const r = await adm("PUT", "settings", { ...changedTexts(d.list, d.base), _revs: d.revs }); assert.equal(r.s, 200); d.reset();
  d = await open(); assert.equal(d.list.contact_text, "잘못 쓴 글"); assert.equal((await adm("POST", "restore", { items: r.j.undo })).s, 200);
  d = await open(); assert.equal(d.list.contact_text, first); assert.equal(d.dirty(), false); assert.deepEqual(changedTexts(d.list, d.base), {}); });
test("문구 칸: 고치는 사이 다른 사람이 같은 칸을 바꿨으면 저장 전에 알린다", () => {
  assert.deepEqual(clashes({ a: "내 글" }, { a: null }, {}), []); assert.deepEqual(clashes({ a: "내 글" }, { a: "처음" }, { a: "처음", b: "직원" }), []);
  assert.deepEqual(clashes({ a: "내 글" }, { a: "처음" }, { a: "직원" }), ["a"]); assert.deepEqual(clashes({ a: "내 글" }, { a: null }, { a: "직원" }), ["a"]); assert.deepEqual(clashes({ a: "내 글" }, { a: "처음" }, {}), ["a"]); assert.deepEqual(clashes({ a: "직원" }, { a: "처음" }, { a: "직원" }), []); });
/* ---------- 문구 바꾸기: 화면 직접 편집 + 목록 [위치 보기] ---------- */
test("비주얼 에디터: 손님 화면 요소의 data-t·data-ta·data-tl에서 고칠 문구 칸을 읽는다", () => {
  const n = (dataset) => ({ dataset });
  assert.deepEqual(keysOf(n({ t: "home.hero_4,home.hero_5" }), META).map((x) => x.k), ["home.hero_4", "home.hero_5"]);
  assert.deepEqual(keysOf(n({ t: "common.nav_6" }), META), [{ k: "common.nav_6", how: "글자" }]);
  assert.deepEqual(keysOf(n({ ta: "aria-label=common.nav" }), META), [{ k: "common.nav", how: "aria-label" }]);
  assert.deepEqual(keysOf(n({ ta: "aria-label=common.nav;alt=common.nav_2" }), META).map((x) => x.k), ["common.nav", "common.nav_2"]);
  assert.deepEqual(keysOf(n({ tl: "home.survey5_4" }), META), [{ k: "home.survey5_4", how: "링크 글" }]);
  assert.deepEqual(keysOf(n({ t: "-,home.hero_5" }), META).map((x) => x.k), ["home.hero_5"], "빈 자리(-)와 모르는 칸은 뺸다");
  assert.deepEqual(keysOf(n({ t: "없는.칸" }), META), []); assert.equal(keysOf(n({ t: "common.nav_6,common.nav_6" }), META).length, 1, "같은 칸은 한 번만");
  // 손님 화면 HTML의 모든 편집 표시가 실제 문구 칸을 가리키고, 한 요소에 문구가 여러 개 붙은 자리가 있다(고를 수 있어야 한다)
  const html = PAGES.map((p) => read(`public/${p}.html`)).join("\n"); let multi = 0;
  for (const m of html.matchAll(/data-(t|ta|tl)="([^"]*)"/g)) { const d = m[1] === "t" ? { t: m[2] } : m[1] === "ta" ? { ta: m[2] } : { tl: m[2] }; const ks = keysOf(n(d), META); assert.ok(ks.length > 0, `${m[1]}=${m[2]}`); if (ks.length > 1) multi++; }
  assert.ok(multi >= 2, "여러 문구가 한 요소에 붙은 자리(예: hero 제목, pricing 안내)");
});
test("비주얼 에디터: 화면 직접 편집·목록 위치 보기·실시간 미리보기 연결이 남아 있다", async () => {
  const cp = read("public/js/admin/copy-page.js");
  for (const x of ["화면에서 직접 고치기", "목록으로 보기", "위치 보기", "적용", "빠진 자리 다시 넣기", "기본 문구로 되돌리기", "sessionStorage.copyDraft", "__epPreviewApply", "[data-t],[data-ta],[data-tl]", "clashes(", "twins(", "listField(", "EDITORS"]) assert.ok(cp.includes(x), x);
  assert.match(cp, /let at = "메인", view = "visual"/, "기본은 화면에서 직접 고치기"); assert.ok(cp.includes('const TABS = ["메인", "신청방법", "MVP혜택", "이용 요금", "QnA", "예약현황", "공지사항", "문의", "이용약관", "개인정보 처리방침", "없는 주소(404)"]'), "페이지 선택 탭 11개");
  assert.ok(cp.includes('save(b, "PUT", "copy"') && cp.includes("ep-sheet") && cp.includes("ep-loc"), "PUT copy 저장과 시트·위치 보기 창");
  const cj = read("public/js/common.js"); assert.ok(cj.includes("window.__epPreviewApply = previewApply") && cj.includes("sessionStorage.copyDraft = JSON.stringify(next)") && cj.includes("spots.length = 0; paint()"), "iframe이 저장 전 글을 새로고침 없이 다시 칠한다");
  const css = read("public/css/admin.css"); for (const x of [".ep-tabs", ".ep-stage .ep-frame", ".ep-sheet", ".ep-loc", ".ep-sheet::backdrop", "@media(max-width:760px){.ep-tabs", ".ep-sheet{width:100vw"]) assert.ok(css.includes(x), x);
  assert.ok(read("public/js/home.js").includes("onCopy(() => renderStep(step))"), "설문 단계 표시도 미리보기에서 다시 칠한다");
  const { call, adm } = setup(), p = await adm("GET", "preview?page=/"); assert.equal(p.s, 200); assert.ok(p.t.includes('data-t="home.hero_10"') && p.t.includes('data-ta="aria-label=home.hero"'), "미리보기 HTML에 편집 표시가 있다");
  assert.ok((await call("GET", "/js/admin/visual-keys.js")).t.includes("export function keysOf"));
});
test("되돌리기: 문구·설정·단가·정원·휴무·공지·팝업이 저장 전과 똑같이 돌아오고, 되돌린 것도 되돌린다", async () => { const { adm, all, env } = setup(), up = async () => (await adm("POST", "images", PNG)).j.key, back = async (r) => { const x = await adm("POST", "restore", { items: r.j.undo }); assert.equal(x.s, 200, x.t); return x; };
  const pick = (v) => JSON.stringify([v.settings, v.tiers, v.slots, v.overrides, v.notices.map(({ updated_at, ...n }) => n), v.popups]);
  const [a, b] = [await up(), await up()], n = (await adm("POST", "notices", { title: "공지", body: "글", published: true, pinned: true, images: [b, a] })).j.id, p = (await adm("POST", "popups", { title: "팝업", body: "글", visible: true, image: a })).j.id;
  const NY = "2026-12-31"; await adm("PUT", "overrides", { date: NY, items: [{ hour: 1, capacity: 4 }] }); env.DB.raw.exec("INSERT INTO slot_overrides VALUES('2027-01-01',14,9)");
  const before = pick(await all()), long = "가\n".repeat(3000);
  for (const [m, path, body] of [["PUT", "settings", { terms_text: long, pay_due_hours: "5" }], ["PUT", "copy", { changes: { "home.hero_10": "가", "talk.open": "나" } }], ["PUT", "settings", { agree_text: "" }],
    ["PUT", "pricing", { tiers: TIERS.map((x) => ({ ...x, voucher_per_10k: 260 })), cap: 0 }], ["PUT", "slots", [{ hour: 12, capacity: 9 }, { hour: 3, capacity: 0 }]], ["PUT", "overrides", { date: NY, hour: null, capacity: 0 }],
    ["PUT", "notices", { id: n, title: "바뀜", body: "", images: [a] }], ["DELETE", "notices", { id: n }], ["PUT", "popups", { id: p, title: "바뀜", visible: false }], ["DELETE", "popups", { id: p }]]) {
    const r = await adm(m, path, body); assert.equal(r.s, 200, path + r.t); const changed = pick(await all()); assert.notEqual(changed, before, path);
    const redo = await back(r); const got = pick(await all()); if (path === "settings" && "agree_text" in body) assert.ok(!("agree_text" in JSON.parse(got)[0])); assert.equal(JSON.stringify(JSON.parse(got)[0]).replace(/,"copy_\w+":""/g, ""), JSON.stringify(JSON.parse(before)[0]), path); assert.equal(JSON.stringify(JSON.parse(got).slice(1)), JSON.stringify(JSON.parse(before).slice(1)), `${m} ${path}`);
    await back(redo); assert.equal(JSON.stringify(JSON.parse(pick(await all())).slice(1)), JSON.stringify(JSON.parse(changed).slice(1)), `다시 되돌리기 ${path}`); await back({ j: { undo: (await adm("GET", "history")).j.filter((h) => r.j.undo.some((u) => u.source === h.source && u.id === h.id)) } });
  }
  assert.equal((await env.IMAGES.get(b)) !== null, true); assert.equal((await adm("POST", "restore", { items: [{ source: "settings", id: 99999 }] })).s, 404); assert.equal((await adm("POST", "restore", { items: [] })).s, 404); });
test("보관은 항목마다 20번까지, 어느 기록도 쓰지 않는 사진만 지운다. 지운 공지 번호는 다시 쓰지 않는다", async () => { const { adm, sql, env } = setup(), up = async () => (await adm("POST", "images", PNG)).j.key;
  for (let i = 0; i < 30; i++) await adm("PUT", "settings", { biz_text: `글 ${i}` }); assert.equal(sql("SELECT COUNT(*) n FROM settings_history WHERE key='biz_text'")[0].n, 20);
  const key = await up(), id = (await adm("POST", "notices", { title: "가", images: [key] })).j.id; await adm("PUT", "notices", { id, title: "나", images: [] }); assert.ok(env.IMAGES.files.has(key));
  for (let i = 0; i < 22; i++) await adm("PUT", "notices", { id, title: `글 ${i}`, images: [] }); assert.ok(!env.IMAGES.files.has(key), "보관본이 모두 밀려나면 지운다");
  await adm("DELETE", "notices", { id }); assert.equal((await adm("POST", "notices", { title: "새 공지" })).j.id, id + 1); });
test("마이그레이션: 예전 DB에 실행한 구조가 새 스키마와 같고 저장된 값을 지키며, 예전 코드의 저장도 동작한다", () => {
  const shape = (db) => db.prepare("SELECT type,name,replace(replace(sql,'\n',' '),'  ',' ') AS s FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name<>'settings' ORDER BY type,name").all().map((x) => ({ ...x }));
  const fresh = new DatabaseSync(":memory:"); fresh.exec(read("schema.sql"));
  const old = new DatabaseSync(":memory:"), s = read("schema.sql"); old.exec(s.slice(0, s.indexOf("-- 저장 직전 값을 보관하고")).replace(", rev INTEGER NOT NULL DEFAULT 0, updated_by TEXT);", ");"));
  old.exec("UPDATE settings SET value='직접 고친 글' WHERE key='unpaid_text'"); const rows = (db) => JSON.stringify(db.prepare("SELECT key,value FROM settings ORDER BY key").all()), before = rows(old);
  old.exec(read("migrations/2026-12-27-t26.sql")); old.exec("INSERT INTO deposits(provider,ref,result) VALUES('payaction','EP-1','no_seat'); INSERT INTO pay_requests(ref,code,amount,status) VALUES('EP-1','EP-1',5,'failed')");
  old.exec(read("migrations/2026-12-27-t27.sql")); assert.throws(() => old.exec(read("migrations/2026-12-27-t27.sql"))); assert.deepEqual({ ...old.prepare("SELECT ref,result,done_at=at AND told_at=at AS done,resolved_at FROM deposits").get() }, { ref: "EP-1", result: "no_seat", done: 1, resolved_at: null }); assert.equal(old.prepare("SELECT amount FROM pay_requests").get().amount, 5); assert.deepEqual(shape(old), shape(fresh)); assert.equal(rows(old), before); assert.deepEqual(old.prepare("PRAGMA table_info(settings)").all().map((x) => x.name), ["key", "value", "rev", "updated_by"]);
  old.exec("INSERT INTO settings(key,value) VALUES('pay_text','예전 코드') ON CONFLICT(key) DO UPDATE SET value=excluded.value"); assert.equal(old.prepare("SELECT value FROM settings WHERE key='pay_text'").get().value, "예전 코드"); });

/* ---------- 관리자 화면·설명서 ---------- */
test("관리자 메뉴 이름·도움말은 확정안과 같고, 휴대폰 탭은 5개다", () => { const a = read("public/js/admin.js");
  for (const x of ["오늘", "예약·입금", "자동 예약·알림", "문구 바꾸기", "상담·운영·휴무", "공지·팝업", "요금·단가", "연결·로그인", "변경 기록·되돌리기", "사용 설명서"]) assert.ok(a.includes(`"${x}", "`), x);
  assert.match(a, /TABS = \[\["home", "오늘"\], \["orders", "예약"\], \["copy", "문구"\], \["talk", "시간·휴무"\], \["more", "더보기"\]\]/); });
test("사용 설명서: 납품용 파일이 관리자 화면과 같은 글이고, 4번·5번 선택지와 비상 카드 4장이 있다. 본문에는 기술 이름이 없다", async () => {
  const { page } = await import("../scripts/build-guide.mjs"), { GUIDE } = await import("../public/js/admin/guide-text.js"), html = page(); assert.equal(read("docs/owner-guide.html"), html, "node scripts/build-guide.mjs 를 다시 실행하세요");
  assert.deepEqual(GUIDE.map(([id]) => id), ["g0", "g1", "g2", "g3", "choose4", "choose5", "g4", "g5", "g6", "g7"]); const body = GUIDE.filter(([id]) => id !== "g7").map(([, , h]) => h).join("");
  assert.ok(!/KAKAO_|DISCORD_|PAYACTION_|UNPAID_|register-commands|wrangler/.test(body)); assert.equal(GUIDE[3][2].match(/class="mini"/g).length, 4); assert.equal(body.match(/data-pick="4번/g).length, 1); assert.equal(body.match(/data-pick="5-/g).length, 7); assert.ok(!html.includes(DESK)); });

/* ---------- 창 제목·미리보기 ---------- */
test("창 제목·검색 소개·카톡 미리보기·앱 이름 15칸: 서버가 채우고, 바꾸면 재방문(304)도 새 제목을 받는다", async () => { const { call, adm, env } = setup();
  const url = { "home.seo": "/", "notice.head": "/notice", "apply.head": "/apply", "mvp.head": "/mvp", "pricing.head": "/pricing", "qna.head": "/qna", "reservation.head": "/reservation", "contact.head": "/contact", "terms.head": "/terms", "privacy.head": "/privacy" };
  const first = {}; for (const [k, p] of Object.entries(url)) { const r = await call("GET", p); assert.ok(r.t.includes(`<title>${COPY[k]}</title>`), p); first[p] = r.r.headers.get("etag"); assert.equal((await call("GET", p, undefined, { "if-none-match": first[p] })).s, 304);
    for (const [h, v] of Object.entries(SECURITY)) assert.equal(r.r.headers.get(h), v, `${p} ${h}`); for (const x of ["og:title", "og:description", "og:image", "og:url"]) assert.equal(r.t.split(`property="${x}"`).length, 2, x); assert.ok(r.t.includes(`${O}${SHARE_IMAGE}`)); }
  assert.equal((await call("GET", SHARE_IMAGE)).s, 200);
  const changes = Object.fromEntries(Object.keys(COPY).filter(isMetaKey).map((k, i) => [k, `새 글 ${i}`])); assert.equal(Object.keys(changes).length, 15); assert.equal((await adm("PUT", "copy", { changes })).s, 200);
  const key = (await adm("POST", "images", PNG)).j.key; assert.equal((await adm("PUT", "settings", { share_image: key })).s, 200);
  for (const [k, p] of Object.entries(url)) { const r = await call("GET", p, undefined, { "if-none-match": first[p] }); assert.equal(r.s, 200, p); for (const x of [`<title>${changes[k]}</title>`, `og:title" content="${changes["common.share_title"]}"`, `og:description" content="${changes["common.share_desc"]}"`, `/img/${key}`, `apple-mobile-web-app-title" content="${changes["app.name"]}"`]) assert.ok(r.t.includes(x), `${p} ${x}`); }
  assert.ok((await call("GET", "/")).t.includes(`name="description" content="${changes["home.seo_2"]}"`)); assert.equal((await call("GET", "/site.webmanifest")).j.short_name, changes["app.name"]); assert.ok(read("public/js/missing.js").includes('t("notfound.head")'));
  assert.equal((await call("HEAD", "/")).t, ""); assert.equal((await call("GET", "/js/common.js")).r.headers.get("x-frame-options"), null);
  // DB가 멈추거나 답이 늦어도 원래 제목으로 화면이 열린다
  const err = console.error; console.error = () => {}; const db = env.DB;
  try { env.DB = { prepare: () => { throw new Error("down"); } }; assert.ok((await call("GET", "/")).t.includes(`<title>${COPY["home.seo"]}</title>`));
    env.DB = { prepare: () => ({ all: () => new Promise(() => {}) }) }; const s = Date.now(); assert.equal((await call("GET", "/qna")).s, 200); assert.ok(Date.now() - s < 1000); } finally { env.DB = db; console.error = err; } });
test("보안 헤더와 주소 목록이 _headers·_routes.json과 같다. 미리보기만 관리자 안에서 끼워 넣을 수 있다", async () => { const { call, adm, env } = setup();
  const rules = Object.fromEntries(read("public/_headers").split(`/${DESK}`)[0].split("\n").slice(1).filter((l) => l.trim()).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })); assert.deepEqual(rules, SECURITY);
  const routes = JSON.parse(read("public/_routes.json")).include; assert.equal(routes.length, 13); assert.ok(!routes.some((r) => /^\/(js|css|assets|\*)/.test(r)));
  const p = await adm("GET", "preview?page=/notice"); assert.equal(p.r.headers.get("x-frame-options"), "SAMEORIGIN"); assert.match(p.r.headers.get("content-security-policy"), /frame-ancestors 'self'/); assert.ok(p.t.includes("noticeBody"));
  for (const x of ["/../wrangler.toml", "https://evil.example", "/js/admin.js", ""]) assert.equal((await adm("GET", `preview?page=${encodeURIComponent(x)}`)).s, 404, x);
  env.DEV_ADMIN = undefined; assert.equal((await adm("GET", "preview?page=/")).s, 403); assert.equal((await call("GET", "/")).r.headers.get("x-frame-options"), "DENY"); });
test("DB가 멈추면 /api/site는 하루짜리 예비본을 내보내고, 예약현황은 오래된 빈자리를 보여 주지 않는다", async () => { const { call, env } = setup(), kept = new Map(), had = Object.getOwnPropertyDescriptor(globalThis, "caches"), err = console.error, db = env.DB;
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, v) => { kept.set(r.url, v); }, delete: async () => {} } } }); console.error = () => {};
  try { await call("GET", "/api/site"); await call("GET", `/api/status?date=${D}`); for (const k of [...kept.keys()]) if (!k.endsWith("_backup")) kept.delete(k); const no = async () => { throw new Error("down"); }, stmt = { bind: () => stmt, all: no, first: no, run: no }; env.DB = { prepare: () => stmt };
    assert.equal((await call("GET", "/api/site")).j.tiers.length, 5); await assert.rejects(call("GET", `/api/status?date=${D}`)); }
  finally { env.DB = db; console.error = err; if (had) Object.defineProperty(globalThis, "caches", had); else delete globalThis.caches; } });

/* ---------- MVP 글 필터, 연결값 ---------- */
test("MVP 글 필터: 공격용 글을 모두 걸러 내고 기본 글은 그대로다", () => {
  assert.equal(sanitizeMvpHtml(MVP_TEMPLATE), MVP_TEMPLATE.trim());
  const bad = ["<style>body{display:none}</style>", "<style>body{display:none}", "<div style='position:fixed'>x</div>", "<img/onerror=alert(1) src=x>", "<div title='>'onclick=alert(1)>x</div>", "<a href='java&#115;cript:alert(1)'>x</a>", "<a href='java&Tab;script:alert(1)'>x</a>", "<a href='//evil.example'>x</a>", "<a href='/\\evil.example'>x</a>", "<a href='https://evil.example'>x</a>", "<svg/onload=alert(1)>", "<scr<script>ipt>alert(1)</script>", "<img src=//evil.example/x.png>", "<img src='/img/../api/site'>", "<iframe src=/x></iframe>", "<form action=/x><input name=a></form>", "<!--><img src=x onerror=alert(1)>-->", "<a href=\"javascript:alert(1)\">x</a>", "<p onclick=\"alert(1)\">x</p>", "<div class='a\" onclick=\"x'>x</div>", "<base href=//evil.example>", "<meta http-equiv=refresh content=0>", "<p", "<math><mi xlink:href=javascript:x>"];
  for (const b of bad) { const out = sanitizeMvpHtml(`<p>앞</p>${b}`); assert.ok(!/\son\w+=|javascript|evil\.example|<style|style=|<script|<svg|<iframe|<form|<input|<base|<meta|<math|\.\.\//i.test(out), `${b} → ${out}`); assert.ok(out.startsWith("<p>앞</p>")); assert.equal(sanitizeMvpHtml(out), out, b); }
  assert.equal(sanitizeMvpHtml('<a class="mvp-btn-g" href="https://pf.kakao.com/_abc/chat">톡</a><img src="/assets/a.webp" alt="그림" width="3">1 < 2'), '<a class="mvp-btn-g" href="https://pf.kakao.com/_abc/chat">톡</a><img src="/assets/a.webp" alt="그림" width="3">1 &lt; 2'); });
test("연결값: 카톡 주소는 pf.kakao.com만, 계좌·디스코드·챗봇 답장은 손님용 API에 없다", async () => { const { adm, site } = setup();
  for (const v of ["https://evil.example/x", "https://pf.kakao.com.evil.example/x", "http://pf.kakao.com/_a", "https://pf.kakao.com/", "https://pf.kakao.com/_a b"]) assert.equal((await adm("PUT", "settings", { kakao_url: v })).s, 400, v); assert.equal((await adm("PUT", "settings", { kakao_url: "https://pf.kakao.com/_abc" })).s, 200);
  assert.equal((await adm("PUT", "settings", { pay_bank: "시험은행", pay_account: "110-123-456789", pay_holder: "김민수" })).s, 200); assert.equal((await adm("PUT", "settings", { pay_account: "계좌" })).s, 400); assert.equal((await adm("PUT", "settings", { auto_confirm: "1" })).s, 400, "연결 전에는 켤 수 없다");
  assert.ok(!/110-123|김민수|pay_due|auto_confirm|copy_chatbot|discord/.test(JSON.stringify(await site()))); const a = await adm("GET", "all"); assert.equal(a.j.auto.secrets.kakao_event, false); });

/* ---------- 자동 예약·알림 ---------- */
const KEYS = { KAKAO_SKILL_KEY: "k", KAKAO_USER_SALT: "s", KAKAO_REST_API_KEY: "rest-secret", KAKAO_BOT_ID: "bot", NOTIFY_ENC_KEY: "enc-secret" }, PAY = { PAYACTION_API_KEY: "pa", PAYACTION_MALL_ID: "mall", PAYACTION_WEBHOOK_KEY: "hook" };
function auto(tc, keys = KEYS, reply = (u) => Response.json(u.includes("/v1/tasks/") ? { taskId: "T1", status: "ALL SUCCESS", successCount: 1, fail: { count: 0 } } : { taskId: "T1", status: "SUCCESS" })) {
  const k = setup(keys), calls = []; tc.mock.method(console, "error", () => {}); tc.mock.method(globalThis, "fetch", async (u, o) => { calls.push([String(u), o?.body ? JSON.parse(o.body) : null, o?.headers]); return reply(String(u)); });
  const send = async (p = {}, uid = "user-1") => (await k.call("POST", "/api/kakao-skill", { action: { params: { name: "악녀", tier: "실버", amount: "30만", pay: "현금", date: D, time: "20:00", ...p } }, userRequest: { user: { id: uid } } }, { "x-skill-key": "k" })).j.template.outputs[0].simpleText.text;
  const pay = async () => k.adm("PUT", "settings", { pay_bank: "시험은행", pay_account: "110-123", pay_holder: "홍길동", risk_text: "실제 유의사항" });
  const hook = (ref, h = {}) => k.call("POST", "/api/deposit-hook", { order_number: ref, order_status: "매칭완료" }, { "x-webhook-key": "hook", "x-mall-id": "mall", ...h });
  const kakao = () => calls.filter(([u]) => u.includes("bot-api.kakao.com/v2/"));
  return { ...k, calls, send, pay, hook, kakao, code: () => k.sql("SELECT code FROM orders ORDER BY id DESC LIMIT 1")[0].code };
}
test("챗봇 입금 안내: 계좌와 '끝 4자리만', 자동 확정이 꺼져 있으면 확인 뒤 확정으로 안내. 테스트 유의사항이 남아 있으면 계좌를 알리지 않는다", async (tc) => { const k = auto(tc, { ...KEYS, ...PAY });
  let s = await k.send(); assert.ok(!s.includes("110-123") && s.includes(`접수번호 끝 4글자(${k.code().slice(-4)})만`)); assert.ok(!s.includes("뒤에"));
  await k.adm("PUT", "settings", { pay_bank: "시험은행", pay_account: "110-123", pay_holder: "홍길동" }); assert.ok(!(await k.send({ time: "21:00" }, "u2")).includes("110-123"), "테스트 사이트 유의사항이 남아 있다");
  await k.pay(); s = await k.send({ time: "22:00" }, "u3"); for (const x of ["시험은행 110-123", "예금주: 홍길동", "87,000원", `입금자명: ${k.code().slice(-4)} (성함·띄어쓰기 빼고 접수번호 끝 4글자만`, "확인한 뒤 확정", "채널을 꼭 [추가]"]) assert.ok(s.includes(x), `${x}\n${s}`); assert.ok(!/자동으로 확정|1~5분/.test(s));
  await k.adm("PUT", "settings", { auto_confirm: "1" }); assert.match(await k.send({ time: "23:00" }, "u4"), /자동으로 확정[\s\S]*1~5분 내/);
  await k.adm("PUT", "copy", { changes: { "chatbot.reply_17": "번호는 {접수번호}", "chatbot.reply_12": "등급을 골라요" } }); assert.match(await k.send({ time: "19:00" }, "u5"), /^번호는 EP-/); assert.equal(await k.send({ tier: "없음" }, "u6"), "등급을 골라요"); });
test("확정 메시지: 누가 확정하든 한 번만 보내고, 사용자 키는 암호화해 두었다가 보낸 뒤 지운다", async (tc) => { const k = auto(tc); await k.send(); const code = k.code();
  const [x] = k.sql("SELECT * FROM notify_targets"); assert.ok(!x.bot_user_key_enc.includes("user-1")); assert.equal(await open("enc-secret", x.bot_user_key_enc), "user-1"); await assert.rejects(open("다른 키", x.bot_user_key_enc));
  await k.adm("POST", "orders/confirm", { code }); assert.equal(k.kakao().length, 1); const [, body] = k.kakao()[0]; assert.deepEqual(body.user, [{ type: "botUserKey", id: "user-1" }]); assert.ok(body.params.message.includes(code));
  assert.equal(k.sql("SELECT status FROM outbox")[0].status, "sent"); assert.equal(k.sql("SELECT COUNT(*) n FROM notify_targets")[0].n, 0); await k.adm("POST", "orders/confirm", { code }); await Promise.all([drain(k.env), drain(k.env)]); assert.equal(k.kakao().length, 1);
  assert.ok(!/rest-secret|enc-secret|user-1/.test((await k.adm("GET", "all")).t)); });
test("발송 실패: 확실한 실패는 3번까지만, 결과를 모르면 다시 보내지 않는다. 연결 전이면 복사할 문구를 남긴다", async (tc) => {
  let k = auto(tc, KEYS, () => new Response("{}", { status: 400 })); await k.send(); await k.adm("POST", "orders/confirm", { code: k.code() }); for (let i = 0; i < 4; i++) await drain(k.env); assert.equal(k.kakao().length, 3); let b = (await k.all()).auto.outbox[0]; assert.equal(b.status, "failed"); assert.ok(b.text.includes(k.code()) && (await k.all()).orders[0].status === "confirmed");
  k = auto(tc, KEYS, () => { throw new Error("끊김"); }); await k.send(); await k.adm("POST", "orders/confirm", { code: k.code() }); await drain(k.env); assert.equal(k.kakao().length, 1); assert.equal((await k.all()).auto.outbox[0].status, "unknown");
  k = auto(tc, { KAKAO_SKILL_KEY: "k", KAKAO_USER_SALT: "s" }); await k.send(); assert.equal(k.sql("SELECT COUNT(*) n FROM notify_targets")[0].n, 0); await k.adm("POST", "orders/confirm", { code: k.code() }); b = (await k.all()).auto.outbox[0]; assert.equal(b.status, "manual"); assert.equal((await k.adm("POST", "outbox/retry", { id: b.id })).s, 409); assert.equal((await k.adm("POST", "outbox/done", { id: b.id })).s, 200); assert.equal((await k.all()).auto.outbox[0].status, "sent"); });
test("입금 알림 주소: 비밀값이 없거나 틀리면 401, 자동 확정이 꺼져 있으면 기록과 알림만", async (tc) => { let k = auto(tc); assert.equal((await k.hook("x")).s, 401);
  k = auto(tc, { ...KEYS, ...PAY }); await k.send(); const code = k.code(); assert.equal((await k.hook(code, { "x-webhook-key": "틀림" }).catch(() => ({ s: 401 }))).s, 401); assert.equal((await k.hook(code, { "x-webhook-key": "bad" })).s, 401);
  const reg = k.calls.find(([u]) => u.endsWith("/order"))[1]; assert.deepEqual([reg.order_number, reg.order_amount, reg.billing_name], [code, 87000, code.slice(-4)]); assert.ok(!JSON.stringify(reg).includes("악"));
  assert.equal((await k.hook(code)).s, 200); assert.equal(k.sql("SELECT status FROM orders")[0].status, "pending_payment"); assert.equal(k.sql("SELECT result FROM deposits")[0].result, "received"); });
test("입금 자동 확정: 정상 1건, 같은 알림 2번, 취소 뒤, 자리 없음, 금액 변경, 없는 번호", async (tc) => { const k = auto(tc, { ...KEYS, ...PAY }); await k.adm("PUT", "settings", { auto_confirm: "1", release_overdue: "1" }); const st = (c) => k.sql(`SELECT status FROM orders WHERE code='${c}'`)[0].status, res = (c) => k.sql(`SELECT result FROM deposits WHERE ref='${c}'`)[0]?.result;
  await k.send(); const a = k.code(); await k.hook(a); await k.hook(a); assert.equal(st(a), "confirmed"); assert.equal(res(a), "confirmed"); assert.equal(k.kakao().length, 1);
  await k.send({ time: "21:00" }, "u2"); const b = k.code(); await k.adm("POST", "orders/cancel", { code: b }); await k.hook(b); assert.equal(st(b), "canceled"); assert.equal(res(b), "canceled"); assert.ok(k.calls.some(([u, x]) => u.endsWith("/order-exclude") && x.order_number === b));
  await k.send({ time: "22:00" }, "u3"); const c = k.code(); k.env.DB.raw.exec(`UPDATE orders SET pay_due_at=datetime('now','-1 minute') WHERE code='${c}'`); assert.equal((await k.adm("POST", "orders", { name: "다음", date: D, time: "22:00", amount: 3e5 })).s, 200); await k.hook(c); assert.equal(st(c), "pending_payment"); assert.equal(res(c), "no_seat");
  await k.send({ time: "23:00" }, "u4"); const d = k.code(); k.env.DB.raw.exec(`UPDATE orders SET quoted_price=1 WHERE code='${d}'`); await k.hook(d); assert.equal(st(d), "pending_payment"); assert.equal(res(d), "amount_changed"); await k.hook("EP-없음"); assert.equal(res("EP-없음"), "not_found");
  const open = (await k.all()).auto.deposits.filter((x) => !x.resolved_at); assert.equal(open.length, 4); assert.equal((await k.adm("POST", "deposits/resolve", { id: open[0].id })).s, 200); assert.equal((await k.adm("POST", "deposits/resolve", { id: open[0].id })).s, 409);
  await k.adm("POST", "orders/cancel", { code: a }); assert.ok((await k.all()).auto.deposits.some((x) => x.provider === "manual" && x.code === a && !x.resolved_at), "확정한 예약을 취소하면 환불 확인이 남는다"); });
test("금액을 바꾸면 예전 등록을 빼고 새 번호로 등록한다", async (tc) => { const k = auto(tc, { ...KEYS, ...PAY }, () => Response.json({ status: "success" })); await k.send(); const code = k.code();
  await k.adm("PUT", "orders", { code, date: D, time: "20:00", amount: 6e5, tier: "골드", pay_type: "normal" }); assert.deepEqual(k.sql("SELECT ref,amount,status FROM pay_requests ORDER BY ref").map((x) => ({ ...x })), [{ ref: code, amount: 87000, status: "excluded" }, { ref: `${code}-2`, amount: 174000, status: "registered" }]); });
test("자리 자동 풀기: 입금 자동 확인이 끊기면 멈춘다", async (tc) => { const k = auto(tc, { ...KEYS, ...PAY }); await k.adm("PUT", "settings", { auto_confirm: "1", release_overdue: "1" }); await k.send(); k.env.DB.raw.exec("UPDATE orders SET pay_due_at=datetime('now','-1 minute')"); const state = async () => (await k.call("GET", `/api/status?date=${D}`)).j.slots.find((s) => s.time === "20:00").state;
  assert.equal(await state(), "open"); k.env.DB.raw.exec("UPDATE integration_health SET last_fail_at=datetime('now','+1 second') WHERE name='payaction'"); assert.equal(await state(), "full"); });
/* ---------- #T-27: 사장님 알림, 이어서 처리, 등록 재시도, 도착 확인, 지난 예약 ---------- */
const BOT = { DISCORD_BOT_TOKEN: "bot-secret" }, taskReply = (d, talk = { taskId: "T1", status: "SUCCESS" }) => (u) => (u.includes("/v1/tasks/") ? (d ? Response.json(d) : new Response("{}", { status: 404 })) : u.includes("bot-api") ? Response.json(talk) : Response.json({ status: "success" }));
async function owner(tc, reply, more = {}) {
  const k = auto(tc, { ...KEYS, ...PAY, ...BOT, ...more }, reply); k.env.DB.raw.exec("INSERT INTO settings(key,value) VALUES('discord_admin_channel_id','123456789012345678') ON CONFLICT(key) DO UPDATE SET value=excluded.value"); await k.adm("PUT", "settings", { auto_confirm: "1" });
  return { ...k, told: () => k.calls.filter(([u, b]) => u.includes("discord.com") && /^[✅⚠🚨]/u.test(b?.content ?? "")).map(([, b]) => b.content), old: (sql) => k.env.DB.raw.exec(sql) };
}
test("사장님 알림: 정상 자동 확정은 ✅ 한 번, 가린 이름과 금액·카톡 결과가 있고 같은 웹훅이 또 와도 늘지 않는다", async (tc) => { const k = await owner(tc); await k.send(); const code = k.code(); await k.hook(code); await k.hook(code); await cron(k.env, fetch);
  const [a, ...rest] = k.told(); assert.equal(rest.length, 0); assert.ok(a.startsWith("✅ [자동 확정] 입금 확인 및 예약 확정 완료 (하실 일 없음)\n")); for (const x of [code, "악**", "87,000원", "손님 카톡: 발송 완료"]) assert.ok(a.includes(x), x); });
test("카톡이 도착하지 않으면 '보냄'이 아니라 실패로 적고 ⚠️와 복사할 문구를 보낸다. 다시 보낼 수 있게 키는 남긴다", async (tc) => { const k = await owner(tc, taskReply({ status: "SUCCESS", successCount: 0, fail: { count: 1 } })); await k.send(); const code = k.code(); await k.hook(code);
  const [b] = (await k.all()).auto.outbox; assert.deepEqual([b.status, b.error, b.sent_at], ["failed", "not_delivered", null]); assert.equal(k.sql("SELECT COUNT(*) n FROM notify_targets")[0].n, 1); const [a] = k.told(); assert.ok(a.startsWith("⚠️ [자동 확정 · 카톡 직접 안내 필요]") && a.includes("```\n입금이 확인되어") && a.includes(`접수번호: ${code}`));
  await drain(k.env); assert.equal(k.kakao().length, 1, "저절로 다시 보내지 않는다"); assert.equal((await k.adm("POST", "outbox/done", { id: b.id })).s, 200); assert.equal(k.sql("SELECT COUNT(*) n FROM notify_targets")[0].n, 0); });
test("도착 결과를 아직 모르면 기다렸다가 cron이 확인한 뒤 알리고, 60분이 지나면 '확인 필요'로 둔다", async (tc) => { let task = null; const k = await owner(tc, (u) => taskReply(task)(u)); await k.send(); await k.hook(k.code());
  assert.equal(k.sql("SELECT status FROM outbox")[0].status, "sending"); assert.equal(k.told().length, 0); task = { successCount: 1 }; await checkSent(k.env); await cron(k.env, fetch); assert.match(k.told()[0], /^✅/); assert.equal(k.told().length, 1);
  task = { status: "모르는 값" }; await k.send({ time: "21:00" }, "u2"); await k.hook(k.code()); k.old("UPDATE outbox SET claimed_at=datetime('now','-61 minutes') WHERE status='sending'"); await cron(k.env, fetch); assert.equal(k.sql("SELECT error FROM outbox ORDER BY id DESC")[0].error, "no_result"); assert.match(k.told()[1], /^⚠️ \[자동 확정 · 카톡 확인 필요\]/); assert.equal(k.kakao().length, 2); });
test("웹훅 처리 중 오류: 500을 돌려주고 재전송이 이어서 확정한다. 재전송이 없으면 cron이 끝낸다", async (tc) => { const k = await owner(tc), db = k.env.DB, real = db.prepare, broken = (re) => { db.prepare = (q) => { if (re.test(q)) throw new Error("DB 끊김"); return real(q); }; };
  await k.send(); const a = k.code(); broken(/^UPDATE orders SET status='confirmed'/); assert.equal((await k.hook(a)).s, 500); db.prepare = real; assert.equal(k.sql("SELECT status FROM orders")[0].status, "pending_payment"); assert.equal(k.told().length, 0); assert.equal((await k.hook(a)).s, 200); assert.equal(k.sql("SELECT result FROM deposits")[0].result, "confirmed"); assert.equal(k.told().length, 1);
  // 예약은 확정됐지만 결과를 적기 전에 멈춘 경우
  await k.send({ time: "21:00" }, "u2"); const b = k.code(); broken(/^UPDATE deposits SET code/); assert.equal((await k.hook(b)).s, 500); db.prepare = real; k.old("UPDATE deposits SET at=datetime('now','-2 minutes') WHERE done_at IS NULL"); await cron(k.env, fetch); assert.equal(k.sql("SELECT result FROM deposits ORDER BY id DESC")[0].result, "confirmed"); assert.equal(k.told().filter((x) => x.includes(b) && x.startsWith("✅")).length, 1); assert.equal(k.kakao().length, 2); });
test("주문 등록 실패: 바로 한 번 더, 그 뒤 cron이 같은 번호·처음 시각으로 6번까지. 알림은 한 번, 관리자 할 일에도 남는다", async (tc) => { let up = false; const k = await owner(tc, (u) => (u.includes("payaction.app") && !up ? new Response("{}", { status: 503 }) : taskReply({ successCount: 1 })(u))), orders = () => k.calls.filter(([u]) => u.endsWith("/order")).map(([, b]) => b);
  await k.send(); const code = k.code(); assert.equal(orders().length, 2); assert.equal(k.told().length, 1); assert.match(k.told()[0], /^🚨 \[입금 확인 필요\] 입금 자동 확인 등록에 실패/); assert.equal((await k.all()).auto.unregistered[0].code, code);
  k.old("UPDATE orders SET created_at=datetime('now','-5 minutes'); UPDATE pay_requests SET at=datetime('now','-5 minutes')"); for (let i = 0; i < 8; i++) await cron(k.env, fetch); assert.equal(orders().length, 7); assert.equal(k.told().length, 1);
  k.old("UPDATE pay_requests SET tries=1"); up = true; await cron(k.env, fetch); const last = orders().at(-1), [p] = k.sql("SELECT * FROM pay_requests"); assert.equal(last.order_number, code); assert.match(last.order_date, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/); assert.equal(Date.parse(last.order_date), Date.parse(`${p.at.replace(" ", "T")}Z`)); assert.equal(p.status, "registered"); assert.equal((await k.all()).auto.unregistered.length, 0); });
test("예약 시간이 지난 뒤 입금: 확정하지 않고 🚨. 시간 전에 받은 알림을 늦게 처리하면 확정한다", async (tc) => { const k = await owner(tc); await k.send(); const a = k.code(), past = kst(Date.now() - 36e5); k.old(`UPDATE orders SET slot_date='${past.slice(0, 10)}',reserve_time='${past.slice(11)}' WHERE code='${a}'`); await k.hook(a);
  assert.equal(k.sql("SELECT status FROM orders")[0].status, "pending_payment"); assert.equal(k.sql("SELECT result FROM deposits")[0].result, "past"); assert.equal(k.kakao().length, 0); assert.match(k.told()[0], /^🚨 \[입금 확인 필요\] 예약 시간이 지난 뒤/);
  k.old("DELETE FROM deposits; INSERT INTO deposits(provider,ref,at) VALUES('payaction','" + a + "',datetime('now','-2 hours'))"); await cron(k.env, fetch); assert.equal(k.sql("SELECT status FROM orders")[0].status, "confirmed"); });
test("디스코드 발송이 실패하면 다음 cron이 다시 보낸다. cron에 봇이 없으면 미입금 알림 채널로 보낸다", async (tc) => { let down = true; const k = await owner(tc, (u) => (u.includes("discord.com") && down ? new Response("{}", { status: 500 }) : taskReply({ successCount: 1 })(u))); await k.send(); await k.hook(k.code()); assert.equal(k.told().length, 1); down = false; await cron(k.env, fetch); assert.equal(k.told().length, 2); await cron(k.env, fetch); assert.equal(k.told().length, 2);
  await k.send({ time: "21:00" }, "u2"); down = true; await k.hook(k.code()); const sent = []; await cron({ DB: k.env.DB, UNPAID_WEBHOOK_URL: "https://hook" }, async (_u, o) => { sent.push(JSON.parse(o.body).content); return new Response("{}"); }); assert.equal(sent.filter((x) => x.startsWith("✅")).length, 1); });
test("같은 웹훅 2개가 동시에 와도 확정·카톡·사장님 알림은 한 번씩이다", async (tc) => { const k = await owner(tc); await k.send(); const code = k.code(); const r = await Promise.all([k.hook(code), k.hook(code)]); await cron(k.env, fetch); assert.deepEqual(r.map((x) => x.s), [200, 200]);
  assert.deepEqual(k.sql("SELECT result FROM deposits").map((x) => x.result), ["confirmed"]); assert.equal(k.kakao().length, 1); assert.equal(k.told().length, 1); assert.match(k.told()[0], /^✅/); });
test("시간 경과 판정은 한국시간 달력 날짜로 한다: 자정·새벽 2시·밤 11시 정각부터 지난 것으로 본다", async (tc) => { const k = await owner(tc), y = day(-1);
  for (const [i, time] of ["00:00", "02:00", "23:00"].entries()) for (const [sec, want] of [[-1, "confirmed"], [0, "past"]]) {
    await k.send({ time: "20:00", date: day(3 + i) }, `u${i}${sec}`); const c = k.code(), at = new Date(Date.parse(`${y}T${time}+09:00`) + sec * 1e3).toISOString().slice(0, 19).replace("T", " "); k.old(`UPDATE orders SET slot_date='${y}',reserve_time='${time}' WHERE code='${c}'; INSERT INTO deposits(provider,ref,at) VALUES('payaction','${c}','${at}')`);
    await cron(k.env, fetch); assert.equal(k.sql(`SELECT result FROM deposits WHERE ref='${c}'`)[0].result, want, `${time} ${sec}`); k.old("UPDATE orders SET status='canceled'"); } });
test("🚨는 이유마다 한 번씩. 자동 확정이 꺼져 있어도 지난 예약을 구분하고, 직원이 확정한 예약에는 [자동 확정] 알림이 없다", async (tc) => { const k = await owner(tc), n = (re) => k.told().filter((x) => x.startsWith("🚨 [입금 확인 필요]") && re.test(x)).length; await k.adm("PUT", "settings", { auto_confirm: "0" });
  const make = async (time, uid) => { await k.send({ time }, uid); return k.code(); }, twice = async (c) => { await k.hook(c); await k.hook(c); await cron(k.env, fetch); };
  await twice(await make("19:00", "a")); assert.equal(n(/자동 확정이 꺼져/), 1); const p = await make("20:00", "b"); k.old(`UPDATE orders SET slot_date='${day(-1)}' WHERE code='${p}'`); await twice(p); assert.equal(n(/시간이 지난/), 1);
  const c = await make("21:00", "c"); await k.adm("POST", "orders/cancel", { code: c }); await twice(c); assert.equal(n(/취소한 예약/), 1); const d = await make("22:00", "d"); k.old(`UPDATE orders SET quoted_price=1 WHERE code='${d}'`); await twice(d); assert.equal(n(/금액이 바뀐/), 1); await twice("EP-없음"); assert.equal(n(/찾을 수 없는/), 1);
  const e = await make("23:00", "e"); await k.adm("POST", "orders/confirm", { code: e }); await twice(e); assert.equal(k.told().filter((x) => x.includes("자동 확정]") || x.includes(e)).length, 0); assert.equal(k.told().length, 5); assert.ok(k.calls.filter(([u]) => u.includes("discord.com")).every(([, b]) => b.allowed_mentions.parse.length === 0)); });
test("비밀값이 없으면 웹훅은 401이고 밖으로 나가는 요청이 없다. 접수·수동 확정과 cron은 그대로 된다", async (tc) => { const k = auto(tc, { KAKAO_SKILL_KEY: "k", KAKAO_USER_SALT: "s" }); await k.send(); const code = k.code(); assert.equal((await k.hook(code)).s, 401); assert.equal((await k.adm("POST", "orders/confirm", { code })).s, 200); await cron(k.env, fetch); assert.equal(k.calls.length, 0); assert.equal(k.sql("SELECT status FROM outbox")[0].status, "manual"); assert.notEqual((await k.all()).settings.auto_confirm, "1"); });
test("발송 정보가 없거나 taskId가 없으면 ✅로 적지 않고 ⚠️로 알린다", async (tc) => { let k = await owner(tc); await k.send(); k.old("DELETE FROM notify_targets"); await k.hook(k.code()); assert.match(k.told()[0], /^⚠️ \[자동 확정 · 카톡 직접/); assert.equal(k.told().length, 1);
  k = await owner(tc, taskReply({ successCount: 1 }, { status: "SUCCESS" })); await k.send(); await k.hook(k.code()); assert.match(k.told()[0], /^⚠️ \[자동 확정 · 카톡 확인/); assert.equal(k.sql("SELECT status FROM outbox")[0].status, "unknown"); });
test("챗봇 접수 안내는 자동 확정과 카톡 발송이 모두 켜졌을 때만 보인다", async (tc) => { const k = auto(tc, { ...KEYS, ...PAY }); assert.equal((await k.site()).auto, false); await k.adm("PUT", "settings", { auto_confirm: "1" }); assert.equal((await k.site()).auto, true); k.env.KAKAO_BOT_ID = ""; assert.equal((await k.site()).auto, false);
  for (const p of ["apply", "reservation"]) assert.match(read(`public/${p}.html`), /data-auto data-t="common\.auto_note" hidden/); });
test("입금을 기다리는 예약끼리는 끝 4자리가 겹치지 않는다", async (tc) => { const k = auto(tc); let i = 0; const seq = [...Array(4).fill(0), ...Array(4).fill(0), ...Array(4).fill(1), ...Array(200).fill(2)]; tc.mock.method(crypto, "getRandomValues", (a) => { a.fill(seq[i++] ?? 3); return a; });
  await k.send(); const a = k.code(); i = 4; await k.send({ time: "21:00", date: day(3) }, "u2"); assert.notEqual(k.code().slice(-4), a.slice(-4)); });
test("cron: 할 일이 없어도 실행 시각을 남기고, 시험 요청을 한 번 보내며, 오래된 사용자 키를 지운다", async () => { const { env, adm, sql } = setup({ UNPAID_WEBHOOK_URL: "https://hook" }), sent = [], ok = async (u, o) => { sent.push(JSON.parse(o.body).content); return new Response("{}"); };
  env.DB.raw.prepare("INSERT INTO notify_targets VALUES('a',?,datetime('now','-1 minute'))").run(await seal("k", "u")); await cron(env, ok); assert.equal(sent.length, 0); assert.ok(sql("SELECT last_ok_at t FROM integration_health WHERE name='cron'")[0].t); assert.equal(sql("SELECT COUNT(*) n FROM notify_targets")[0].n, 0);
  await adm("POST", "webhook-test", {}); await cron(env, ok); await cron(env, ok); assert.equal(sent.length, 1); assert.match(sent[0], /연결 시험/); assert.ok(!/https:\/\/hook/.test((await adm("GET", "all")).t)); });

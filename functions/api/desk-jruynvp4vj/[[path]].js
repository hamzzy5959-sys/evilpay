import { json, fail, uncache } from "../../_lib/http.js";
import { cancel, create, finish, move } from "../../_lib/orders.js";
import { freshCode } from "../../_lib/codes.js";
import { BUSINESS_HOURS, isStale, keysIn, leaving, listHistory, nextId, noticeRows, popupRows, putSetting, restore, revsOf, saveChange, STALE, sweepImages, versions } from "../../_lib/history.js";
import { PAGES, PREVIEW_HEADERS } from "../../_lib/pages.js";
import { PUBLIC_KEYS } from "../../_lib/public.js";
import { kst, isDate } from "../../../public/js/rules.js";
import { packContent } from "../../../public/js/content.js";
import { packMvp } from "../../../public/js/mvp-tiers.js";
import { packGuide } from "../../../public/js/guide-lines.js";
import { COPY_GROUPS, groupOf, readCopy } from "../../../public/js/copy.js";
import { packCopy } from "../../../public/js/copy-check.js";
import { packTalk, switchOf, talkOf } from "../../../public/js/talk.js";
import { cleanKakaoId, KAKAO_ID, NOTICE_MAX } from "../../../public/js/kakao-id.js";
import { loadPricing } from "../../_lib/pricing-store.js";
import { split } from "../../_lib/quote.js";
import { changed } from "../../_lib/changed.js";

const all = async (s) => (await s.all()).results;
const PRIVATE = ["share_image", "stats_json"];
const READ_KEYS = [...PUBLIC_KEYS, ...PRIVATE, "voucher_monthly_cap"];
// 문구(copy_*)는 PUT copy로만 바꾼다
const KEYS = [...PUBLIC_KEYS.filter((k) => !COPY_GROUPS.includes(k)), ...PRIVATE];
const prevOf = (url) => { const v = url.searchParams.get("prev"); return v !== null && /^\d+$/.test(v) ? +v : undefined; };
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const routes = {
  "GET all": async ({ db, env, actor }) => {
    const from = (n) => kst(Date.now() - n * 864e5).slice(0, 10);
    const [tiers, settings, slots, overrides, orders, notices, images, popups, revs, marks] = await Promise.all([
      all(db.prepare("SELECT name,sort,active,target_amount,voucher_per_10k,cash_per_10k FROM tiers ORDER BY sort")),
      all(db.prepare("SELECT key,value,rev FROM settings")),
      all(db.prepare("SELECT * FROM time_slots")), all(db.prepare("SELECT * FROM slot_overrides WHERE date>=?1 ORDER BY date,hour").bind(kst(Date.now() - 6 * 3600e3).slice(0, 10))), // 새벽 6시까지는 전날 영업일
      // 지난 7일과 앞으로의 예약. 예전 미입금 건은 오래돼도 처리할 수 있게 함께 보낸다
      all(db.prepare("SELECT code,name,status,slot_date,reserve_time,tier,pay_type,amount,quoted_price,voucher_amount,source,done_at,created_at FROM orders WHERE status<>'canceled' AND (slot_date>=?1 OR status='pending_payment') ORDER BY slot_date,reserve_time LIMIT 1000").bind(from(7))),
      all(db.prepare("SELECT * FROM notices ORDER BY pinned DESC,id DESC")),
      all(db.prepare("SELECT * FROM notice_images ORDER BY sort,id")), all(db.prepare("SELECT * FROM popups ORDER BY id DESC")), revsOf(db), versions(db)]);
    return json({ tiers, slots, overrides, orders, popups,
      revs: Object.fromEntries(Object.values(revs).filter((s) => READ_KEYS.includes(s.key)).map((s) => [s.key, s.rev])), versions: marks, login: actor, test: env.TEST_ADMIN_OPEN === "1",
      settings: Object.fromEntries(settings.filter((s) => READ_KEYS.includes(s.key)).map((s) => [s.key, s.value])),
      notices: notices.map((n) => ({ ...n, images: images.filter((i) => i.notice_id === n.id).map((i) => i.r2_key) })) });
  },
  // 단가·목표 금액·월 한도 저장은 pricing.js
  "GET audit": async ({ db }) => json(await all(db.prepare("SELECT code,actor,before,after,at FROM audit_log ORDER BY id DESC LIMIT 100"))),
  // _revs: 화면을 열었을 때의 저장 번호. 그 사이 다른 사람이 바꾼 항목이 있으면 아무것도 저장하지 않는다
  "PUT settings": async ({ db, env, body, request, actor }) => {
    const { _revs, ...values } = body ?? {}, list = Object.entries(values);
    for (const row of list) {
      const [k, v] = row;
      if (["stats_json", "qna_json", "mvp_json", "guide_json"].includes(k) && typeof v === "string") {   // 숫자 실적·QnA·MVP 등급·말풍선은 형식을 검사하고 정리한 값만 저장한다
        const r = k === "mvp_json" ? packMvp(v) : k === "guide_json" ? packGuide(v) : packContent(k, v); if (r.error) return fail(r.error);
        row[1] = r.value; continue;
      }
      if (k === "talk_json") { const p = packTalk(String(v)); if (p.error) return fail(p.error); row[1] = p.value; continue; }
      if (!KEYS.includes(k) || typeof v !== "string" || v.length > 20000) return fail(`저장할 수 없는 항목입니다: ${k}`);
      if (k === "kakao_id") { row[1] = cleanKakaoId(v); if (!KAKAO_ID.test(row[1])) return fail("카톡 ID는 영문·숫자와 . _ - 만 써서 3~30자로 입력해 주세요."); continue; }
      if (k === "home_notice") { row[1] = v.replace(/\s+/g, " ").trim(); if ([...row[1]].length > NOTICE_MAX) return fail(`한 줄 공지는 ${NOTICE_MAX}자까지 쓸 수 있습니다.`); continue; }
      if (k === "share_image" && v && !imageKey(v)) return fail("미리보기 사진을 다시 골라 주세요.");
    }
    // 실제로 바뀐 항목만 저장하고, 바꾸기 전후 값을 변경 기록에 남긴다(긴 글은 바뀐 부분만, changed.js)
    const now = await revsOf(db), old = Object.fromEntries(Object.values(now).map((s) => [s.key, s.value]));
    const diff = list.map(([k, v]) => [k, v.trim()]).filter(([k, v]) => old[k] !== v);
    const undo = await saveSettings({ db, env, actor, request }, diff, now, _revs);
    return json({ ok: true, undo });
  },
  // 문구: { changes: { 문구 이름: 글 또는 null(기본 글로) }, _revs }. 하나라도 잘못되면 아무것도 저장하지 않고, 어느 칸이 왜 틀렸는지 함께 답한다
  "PUT copy": async ({ db, env, body, request, actor }) => {
    const list = Object.entries(body.changes ?? {}), errors = {}, packed = [];
    if (!list.length || list.length > 500) return fail("바뀐 문구가 없습니다.");
    for (const [k, v] of list) { const r = packCopy(k, v); if (r.error) errors[k] = r.error; else packed.push([k, r.value]); }
    if (Object.keys(errors).length) return fail(Object.values(errors)[0], 400, { errors });
    const now = await revsOf(db), next = {};
    for (const [k, v] of packed) { const g = groupOf(k); next[g] ??= readCopy({ [g]: now[g]?.value }, [g]); if (v === null) delete next[g][k]; else next[g][k] = v; }
    const diff = Object.entries(next).map(([g, v]) => [g, Object.keys(v).length ? JSON.stringify(v) : ""]).filter(([g, v]) => (now[g]?.value ?? "") !== v);
    const undo = await saveSettings({ db, env, actor, request }, diff, now, body._revs);
    return json({ ok: true, undo });
  },
  "GET history": async ({ db }) => json((await listHistory(db)).filter((h) => h.source === "change" || (READ_KEYS.includes(h.key) && h.key !== "voucher_monthly_cap"))),
  "POST restore": async ({ db, env, body, request, actor }) => {
    const r = await restore(db, body.items, actor); if (r.error) return fail(r.error, 404);
    const NAMES = { price: "단가·한도", slots: "기본 정원", override: "날짜별 정원", notice: "공지", popup: "팝업" };
    await db.batch(r.done.map((d) => db.prepare("INSERT INTO audit_log(code,actor,before,after) VALUES(?1,?2,?3,?4)").bind(d.key ? `문구·연결 ${d.key}` : `${NAMES[d.kind]}${d.ref ? ` ${d.ref}` : ""}`, actor, ...(d.key ? changed(d.before, d.after) : [null, "이전 값으로 되돌림"]))));
    await clear(request, r.done.filter((d) => d.kind === "notice").map((d) => d.ref));
    return json({ ok: true, undo: r.undo });
  },
  // 관리자 화면 안에서만 손님 화면을 끼워 넣어 보여 준다. 손님 주소의 끼워 넣기 차단은 그대로다
  "GET preview": async ({ env, request, url }) => {
    const page = url.searchParams.get("page"); if (!PAGES.includes(page) && page !== "/404") return fail("없는 화면입니다.", 404);
    const res = await env.ASSETS.fetch(new Request(new URL(page, request.url)));
    return new Response(res.body, { headers: PREVIEW_HEADERS });
  },
  // 영업 시간: 예약 받는 칸과 손님 화면에 적는 시간을 한 묶음으로 바꾼다. 켜져 있던 칸의 자리 수는 지킨다
  "PUT hours": async ({ db, body, request, actor }) => {
    const a = BUSINESS_HOURS.indexOf(body.start), b = body.end === 6 ? 18 : BUSINESS_HOURS.indexOf(body.end);
    if (a < 0 || b <= a) return fail("시작과 끝 시간을 다시 골라 주세요.");
    const [now, slots] = await Promise.all([revsOf(db), all(db.prepare("SELECT hour,capacity FROM time_slots"))]), old = now.talk_json?.value ?? "";
    const talk = talkOf(Object.fromEntries(Object.values(now).map((s) => [s.key, s.value]))), hh = (h) => `${String(h).padStart(2, "0")}:00`;
    const { value, error } = packTalk(JSON.stringify({ talk: { start: hh(body.start), end: hh(body.end) }, work: null, ...switchOf(talk) })); if (error) return fail(error);
    const undo = [await saveChange(db, { kind: "slots", prev: Number.isInteger(body.prev) ? body.prev : undefined, actor }, [
      ...BUSINESS_HOURS.map((h, i) => db.prepare("INSERT INTO time_slots(hour,capacity) VALUES(?1,?2) ON CONFLICT(hour) DO UPDATE SET capacity=excluded.capacity").bind(h, i >= a && i < b ? Math.max(1, slots.find((s) => s.hour === h)?.capacity ?? 0) : 0)),
      ...(old === value ? [] : [putSetting(db, "talk_json", value, now.talk_json?.rev ?? 0, actor)]),
      db.prepare("INSERT INTO audit_log(code,actor,after) VALUES('영업 시간',?1,?2)").bind(actor, `${hh(body.start)} ~ ${hh(body.end)}`)])];
    if (old !== value) undo.push({ source: "settings", id: (await db.prepare("SELECT MAX(id) AS id FROM settings_history WHERE key='talk_json'").first()).id });
    await clear(request); return json({ ok: true, undo });
  },
  "PUT slots": async ({ db, body, actor, url }) => {
    if (!Array.isArray(body) || !body.length || body.length > 18 || !body.every((s) => s && int(s.hour, 0, 23) && (s.hour >= 12 || s.hour < 6) && int(s.capacity, 0, 50))) return fail("정원은 0에서 50 사이로 입력하세요.");
    const undo = await saveChange(db, { kind: "slots", prev: prevOf(url), actor }, body.map((s) => db.prepare("UPDATE time_slots SET capacity=?2 WHERE hour=?1").bind(s.hour, s.capacity)));
    return json({ ok: true, undo: [undo] });
  },
  // 특정 영업일 전체 또는 한 칸, 또는 items: [{ hour, capacity }]로 여러 칸을 한 번에. capacity null = 기본 정원으로 되돌리기
  "PUT overrides": async ({ db, body, actor, url }) => {
    const { date, hour, capacity, items } = body ?? {}, open = (h) => int(h, 12, 23) || int(h, 0, 5), cap = (c) => c === null || int(c, 0, 50);
    if (!isDate(date) || (items !== undefined ? !Array.isArray(items) || !items.length || items.length > 18 || !items.every((i) => i && open(i.hour) && cap(i.capacity)) : !cap(capacity) || (hour != null && !open(hour)))) return fail("날짜와 정원을 확인하세요.");
    const next = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
    const list = items ?? (hour != null ? [hour] : BUSINESS_HOURS).map((h) => ({ hour: h, capacity }));
    const undo = await saveChange(db, { kind: "override", ref: date, prev: prevOf(url), actor }, list.map(({ hour: h, capacity: c }) => { const d = h >= 12 ? date : next; return c === null
      ? db.prepare("DELETE FROM slot_overrides WHERE date=?1 AND hour=?2").bind(d, h)
      : db.prepare("INSERT INTO slot_overrides VALUES(?1,?2,?3) ON CONFLICT(date,hour) DO UPDATE SET capacity=?3").bind(d, h, c); }));
    return json({ ok: true, undo: [undo] });
  },
  "POST orders": async ({ db, body, actor }) => {
    const at = when(body); if (at.error) return fail(at.error);
    if (!int(body.amount, 10000, 1e9) || body.amount % 10000) return fail("금액은 만원 단위로 입력하세요.");
    const voucher = body.voucher ?? 0; if (!int(voucher, 0, body.amount) || voucher % 10000) return fail("상품권 금액은 충전 금액 안에서 만원 단위로 입력하세요.");
    const { tiers, cap } = await loadPricing(db), q = split(tiers, cap, { tier: body.tier, total: body.amount, voucher, cash: body.amount - voucher }); if (q.error) return fail(q.error);
    const code = await freshCode(db, at.date);
    return await create(db, { ...at, code, name: text(body.name, 20) || "직접 등록", tier: q.tier, payType: voucher ? "voucher" : "normal", amount: q.amount, quoted: q.total, voucher }, actor)
      ? json({ ok: true, code }) : fail("그 시간은 자리가 찼거나 운영하지 않습니다.", 409);
  },
  "POST orders/done": async ({ db, body, actor }) => (await finish(db, text(body.code, 30), actor, true) ? json({ ok: true }) : fail("이미 처리된 예약입니다.", 409)),
  "POST orders/undone": async ({ db, body, actor }) => (await finish(db, text(body.code, 30), actor, false) ? json({ ok: true }) : fail("이미 처리된 예약입니다.", 409)),
  "POST orders/cancel": async ({ db, body, actor }) => (await cancel(db, text(body.code, 30), actor) ? json({ ok: true }) : fail("이미 처리된 예약입니다.", 409)),
  "PUT orders": async ({ db, body, actor }) => {
    const before = await db.prepare("SELECT * FROM orders WHERE code=?1 AND status<>'canceled' AND done_at IS NULL").bind(text(body?.code, 30)).first();
    if (!before) return fail("없거나 이미 처리된 예약입니다.", 404);
    const at = when(body); if (at.error) return fail(at.error);
    return await move(db, before, at.date, at.time, actor) ? json({ ok: true }) : fail("그 시간은 자리가 찼거나, 그사이 다른 사람이 바꿨습니다.", 409);
  },
  "POST notices": async (c) => saveNotice(c),
  "PUT notices": async (c) => int(c.body?.id, 1, 1e9) ? saveNotice(c, c.body.id) : fail("없는 공지입니다.", 404),
  "DELETE notices": async (c) => int(c.body.id, 1, 1e9) ? drop(c, "notice", c.body.id) : fail("없는 공지입니다.", 404),
  "POST popups": async (c) => savePopup(c),
  "PUT popups": async (c) => int(c.body?.id, 1, 1e9) ? savePopup(c, c.body.id) : fail("없는 팝업입니다.", 404),
  "DELETE popups": async (c) => int(c.body.id, 1, 1e9) ? drop(c, "popup", c.body.id) : fail("없는 팝업입니다.", 404),
  "POST images": async ({ request, env }) => {
    if (+request.headers.get("content-length") > 5e6) return fail("사진은 5MB까지 올릴 수 있습니다.", 413);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.length > 5e6) return fail("사진은 5MB까지 올릴 수 있습니다.", 413);
    const s = String.fromCharCode(...buf.slice(0, 12));                 // 확장자가 아니라 실제 파일 앞부분으로 판별
    const ext = s.startsWith("\x89PNG") ? "png" : s.startsWith("\xff\xd8\xff") ? "jpg" : s.startsWith("RIFF") && s.slice(8) === "WEBP" ? "webp" : null;
    if (!ext) return fail("JPG, PNG, WEBP 사진만 올릴 수 있습니다.");
    const key = crypto.randomUUID().replaceAll("-", "") + "." + ext;
    await env.IMAGES.put(key, buf);
    return json({ ok: true, key });
  },
};

const imageKey = (k) => (/^[0-9a-f]{32}\.(webp|jpg|png)$/.test(k ?? "") ? k : null);

const clear = async (request, ids = []) => { for (const p of ["/api/site", "/api/_meta", ...(ids.length ? ["/api/notices", ...ids.map((id) => `/api/notices?id=${id}`)] : [])]) await uncache(request, p); };

// 바뀐 설정을 한 묶음으로 저장하고, 바꾸기 전후를 변경 기록에 남긴다. 결과: 방금 보관한 기록 번호들(되돌리기용)
async function saveSettings({ db, env, actor, request }, diff, now, revs) {
  if (!diff.length) return [];
  // MVP 캐릭터·미리보기 사진: 바꾸기 전 사진도 보관 기록이 쓰는 동안은 남긴다
  const old = [...diff.filter(([k]) => ["mvp_json", "share_image"].includes(k)).map(([k]) => k)], images = (await Promise.all(old.map(async (k) => [...keysIn(now[k]?.value), ...await leaving(db, "settings", k)]))).flat();
  await db.batch(diff.flatMap(([k, v]) => [putSetting(db, k, v, Number.isInteger(revs?.[k]) ? revs[k] : revs && !(k in revs) ? 0 : now[k]?.rev ?? 0, actor),
    ...((now[k]?.value ?? "") === v ? [] : [db.prepare("INSERT INTO audit_log(code,actor,before,after) VALUES(?1,?2,?3,?4)").bind(`문구·연결 ${k}`, actor, ...changed(now[k]?.value ?? "", v))])]));
  if (images.length) await sweepImages(env, images);
  await clear(request);
  return Promise.all(diff.map(async ([k]) => ({ source: "settings", id: (await db.prepare("SELECT MAX(id) AS id FROM settings_history WHERE key=?1").bind(k).first()).id })));
}

const TABLE = { notice: "notices", popup: "popups" };
const imagesOf = async (db, kind, id) => (kind === "notice" ? (await all(db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1").bind(id))).map((x) => x.r2_key) : [(await db.prepare("SELECT r2_key FROM popups WHERE id=?1").bind(id).first())?.r2_key]).filter(Boolean);
// 공지·팝업 저장과 삭제: 글과 사진을 한 묶음으로 바꾼다. 중간에 실패해 글만 바뀌는 일이 없다
async function commit({ db, env, actor, request, url }, kind, id, rows) {
  const images = id ? [...await imagesOf(db, kind, id), ...await leaving(db, "change", kind, id)] : [], ref = id ?? await nextId(db, kind);
  const undo = await saveChange(db, { kind, ref: String(ref), prev: id ? prevOf(url) : undefined, actor }, rows(ref));
  await sweepImages(env, images); await clear(request, kind === "notice" ? [ref] : []);
  return json({ ok: true, id: ref, undo: [undo] });
}
const exists = (db, kind, id) => db.prepare(`SELECT * FROM ${TABLE[kind]} WHERE id=?1`).bind(id).first();
async function drop(c, kind, id) {
  if (!(await exists(c.db, kind, id))) return fail(kind === "notice" ? "없는 공지입니다." : "없는 팝업입니다.", 404);
  return commit(c, kind, id, () => (kind === "notice" ? noticeRows : popupRows)(c.db, id, null));
}
async function saveNotice(c, id) {
  const { db, body } = c, title = text(body.title, 120); if (!title) return fail("공지 제목을 입력하세요.");
  if (id && !(await exists(db, "notice", id))) return fail("없는 공지입니다.", 404);
  const images = [...new Set((Array.isArray(body.images) ? body.images : []).map(imageKey).filter(Boolean))].slice(0, 10);
  return commit(c, "notice", id, (ref) => noticeRows(db, ref, { title, body: text(body.body, 20000), pinned: body.pinned ? 1 : 0, published: body.published ? 1 : 0, images }));
}
async function savePopup(c, id) {
  const { db, body } = c;
  if (id && !(await exists(db, "popup", id))) return fail("없는 팝업입니다.", 404);
  const title = text(body.title, 80); if (!title) return fail("팝업 제목을 입력하세요.");
  return commit(c, "popup", id, (ref) => popupRows(db, ref, { title, body: text(body.body, 2000), r2_key: imageKey(body.image), visible: body.visible ? 1 : 0 }));
}

// 관리자가 고른 날짜·시간. 손님과 달리 방금 시작한 시간(60분까지)과 14일 뒤도 90일까지 넣을 수 있다. 자리가 있는지는 저장 SQL이 검사한다
function when(b, now = Date.now()) {
  if (!isDate(b?.date) || !/^([01]\d|2[0-3]):00$/.test(b?.time ?? "")) return { error: "날짜와 시간을 확인하세요. 시간은 정각으로 고릅니다." };
  const at = Date.parse(`${b.date}T${b.time}+09:00`);
  return at <= now - 3600e3 ? { error: "이미 지난 시간입니다." } : at > now + 90 * 864e5 ? { error: "90일 안의 날짜를 골라 주세요." } : { date: b.date, time: b.time };
}

export async function onRequest({ request, env, params, data }) {
  const url = new URL(request.url), run = routes[`${request.method} ${[].concat(params.path ?? []).join("/")}`];
  if (!run) return fail("없는 주소입니다.", 404);
  let body = null;
  const upload = url.pathname.endsWith("/images");
  if (request.method !== "GET" && !upload) try { body = await request.json(); } catch { return fail("요청 형식이 올바르지 않습니다."); }
  if (request.method !== "GET" && !upload && (!body || typeof body !== "object")) return fail("요청 형식이 올바르지 않습니다.");
  try { return await run({ db: env.DB, env, request, url, body, actor: data.actor }); }
  catch (e) { if (isStale(e)) return fail(STALE, 409, { stale: true }); throw e; }
}

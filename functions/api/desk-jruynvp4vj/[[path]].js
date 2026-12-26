import { json, fail, uncache } from "../../_lib/http.js";
import { create, confirm, cancel, change, unpaid, csv } from "../../_lib/orders.js";
import { sendCard } from "../../_lib/discord.js";
import { newCode } from "../../_lib/kakao.js";
import { PUBLIC_KEYS } from "../../_lib/public.js";
import { toSchedule, kst, isDate } from "../../../public/js/rules.js";
import { packContent } from "../../../public/js/content.js";
import { mvpImages, packMvp } from "../../../public/js/mvp-tiers.js";
import { packGuide } from "../../../public/js/guide-lines.js";
import { quote, adminInt } from "../../_lib/quote.js";
import { changed } from "../../_lib/changed.js";

const all = async (s) => (await s.all()).results;
// 직원용 디스코드 연결값. 손님용 API에는 나가지 않는다
const IDS = ["discord_guild_id", "discord_admin_role_id", "discord_admin_channel_id"];
const READ_KEYS = [...PUBLIC_KEYS, ...IDS, "pay_due_hours", "release_overdue", "voucher_monthly_cap"];
const KEYS = [...PUBLIC_KEYS, ...IDS, "pay_due_hours", "release_overdue"];
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const routes = {
  "GET all": async ({ db }) => {
    const [tiers, settings, slots, overrides, orders, waiting, notices, images, popups] = await Promise.all([
      all(db.prepare("SELECT name,sort,active,target_amount,voucher_per_10k,cash_per_10k FROM tiers ORDER BY sort")),
      all(db.prepare("SELECT key,value FROM settings")),
      all(db.prepare("SELECT * FROM time_slots")), all(db.prepare("SELECT * FROM slot_overrides WHERE date>=?1 ORDER BY date,hour").bind(kst(Date.now() - 6 * 3600e3).slice(0, 10))), // 새벽 6시까지는 전날 영업일
      all(db.prepare("SELECT code,name,status,slot_date,reserve_time,tier,pay_type,amount,quoted_price,source FROM orders WHERE slot_date>=?1 ORDER BY slot_date,reserve_time LIMIT 500")
        .bind(kst(Date.now() - 864e5).slice(0, 10))),
      unpaid(db), all(db.prepare("SELECT * FROM notices ORDER BY pinned DESC,id DESC")),
      all(db.prepare("SELECT * FROM notice_images ORDER BY sort,id")), all(db.prepare("SELECT * FROM popups ORDER BY id DESC"))]);
    return json({ tiers, slots, overrides, orders, unpaid: waiting, popups,
      settings: Object.fromEntries(settings.filter((s) => READ_KEYS.includes(s.key)).map((s) => [s.key, s.value])),
      notices: notices.map((n) => ({ ...n, images: images.filter((i) => i.notice_id === n.id).map((i) => i.r2_key) })) });
  },
  // 단가·목표 금액·월 한도 저장은 pricing.js
  "GET audit": async ({ db }) => json(await all(db.prepare("SELECT code,actor,before,after,at FROM audit_log ORDER BY id DESC LIMIT 100"))),
  "PUT settings": async ({ db, env, body, request, actor }) => {
    const list = Object.entries(body ?? {});
    for (const row of list) {
      const [k, v] = row;
      if (["stats_json", "qna_json", "mvp_json", "guide_json"].includes(k) && typeof v === "string") {   // 숫자 실적·QnA·MVP 등급·말풍선은 형식을 검사하고 정리한 값만 저장한다
        const r = k === "mvp_json" ? packMvp(v) : k === "guide_json" ? packGuide(v) : packContent(k, v); if (r.error) return fail(r.error);
        row[1] = r.value; continue;
      }
      if (!KEYS.includes(k) || typeof v !== "string" || v.length > 20000) return fail(`저장할 수 없는 항목입니다: ${k}`);
      if (k.endsWith("_url") && v && !/^https:\/\/[^\s]+$/.test(v)) return fail("카톡 주소는 https://로 시작해야 합니다.");
      if (IDS.includes(k) && v.trim() && !/^\d{17,20}$/.test(v.trim())) return fail("디스코드 ID는 17~20자리 숫자로 입력하세요.");
      if (k === "pay_due_hours" && adminInt(v, { max: 72 }) === null) return fail("입금 기한은 1시간에서 72시간 사이로 입력하세요.");
      if (k === "release_overdue" && !["0", "1"].includes(v)) return fail("자리 처리 값이 올바르지 않습니다.");
    }
    // 실제로 바뀐 항목만 저장하고, 바꾸기 전후 값을 변경 기록에 남긴다(긴 글은 바뀐 부분만, changed.js)
    const old = Object.fromEntries((await all(db.prepare("SELECT key,value FROM settings"))).map((s) => [s.key, s.value]));
    const diff = list.map(([k, v]) => [k, v.trim()]).filter(([k, v]) => old[k] !== v);
    if (diff.length) await db.batch(diff.flatMap(([k, v]) => [
      db.prepare("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2").bind(k, v),
      ...((old[k] ?? "") === v ? [] : [db.prepare("INSERT INTO audit_log(code,actor,before,after) VALUES(?1,?2,?3,?4)").bind(`문구·연결 ${k}`, actor, ...changed(old[k] ?? "", v))])]));
    // 다른 사진으로 바꾼 MVP 캐릭터의 예전 파일을 지운다
    const mvp = diff.find(([k]) => k === "mvp_json"), keep = mvpImages(mvp?.[1]), gone = mvp ? mvpImages(old.mvp_json).filter((k) => !keep.includes(k)) : [];
    if (gone.length) await env.IMAGES.delete(gone);
    await uncache(request, "/api/site");
    return json({ ok: true });
  },
  "PUT slots": async ({ db, body }) => {
    if (!Array.isArray(body) || !body.length || body.length > 18 || !body.every((s) => s && int(s.hour, 0, 23) && (s.hour >= 12 || s.hour < 6) && int(s.capacity, 0, 50))) return fail("정원은 0에서 50 사이로 입력하세요.");
    await db.batch(body.map((s) => db.prepare("UPDATE time_slots SET capacity=?2 WHERE hour=?1").bind(s.hour, s.capacity)));
    return json({ ok: true });
  },
  // 특정 영업일 전체 또는 한 칸, 또는 items: [{ hour, capacity }]로 여러 칸을 한 번에. capacity null = 기본 정원으로 되돌리기
  "PUT overrides": async ({ db, body }) => {
    const { date, hour, capacity, items } = body ?? {}, open = (h) => int(h, 12, 23) || int(h, 0, 5), cap = (c) => c === null || int(c, 0, 50);
    if (!isDate(date) || (items !== undefined ? !Array.isArray(items) || !items.length || items.length > 18 || !items.every((i) => i && open(i.hour) && cap(i.capacity)) : !cap(capacity) || (hour != null && !open(hour)))) return fail("날짜와 정원을 확인하세요.");
    const next = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
    const list = items ?? (hour != null ? [hour] : [12,13,14,15,16,17,18,19,20,21,22,23,0,1,2,3,4,5]).map((h) => ({ hour: h, capacity }));
    await db.batch(list.map(({ hour: h, capacity: c }) => { const d = h >= 12 ? date : next; return c === null
      ? db.prepare("DELETE FROM slot_overrides WHERE date=?1 AND hour=?2").bind(d, h)
      : db.prepare("INSERT INTO slot_overrides VALUES(?1,?2,?3) ON CONFLICT(date,hour) DO UPDATE SET capacity=?3").bind(d, h, c); }));
    return json({ ok: true });
  },
  "POST orders": async ({ db, env, body, actor, waitUntil }) => {
    const v = await readOrder(db, body); if (v.error) return fail(v.error);
    const name = text(body.name, 20); if (!name) return fail("예약자명을 입력하세요.");
    const r = await create(db, { ...v, name, code: newCode(v.date), status: body.paid ? "confirmed" : "pending_payment", dueHours: v.dueHours,
      source: "admin", separate: !!body.separate, actor }, kst().slice(0, 10));
    if (r.result === "created") waitUntil(sendCard(env, r.code));
    if (r.result === "created") return json({ ok: true, code: r.code });
    if (r.result === "same_name") return fail(`같은 이름의 예약이 있습니다(${r.codes.join(", ")}). 별도 예약이면 '별도 건'을 체크하세요.`, 409);
    return fail("그 시간은 정원이 찼거나 운영하지 않습니다.", 409);
  },
  "POST orders/confirm": async ({ db, body, actor }) => {
    const r = await confirm(db, text(body.code, 30), actor);
    return r === "confirmed" ? json({ ok: true }) : fail(r === "full" ? "자리가 이미 찼습니다. 시간을 변경하거나 환불하세요." : "이미 처리된 예약입니다.", 409);
  },
  "POST orders/cancel": async ({ db, body, actor }) => (await cancel(db, text(body.code, 30), actor)) ? json({ ok: true }) : fail("이미 처리된 예약입니다.", 409),
  "PUT orders": async ({ db, body, actor }) => {
    const before = await db.prepare("SELECT * FROM orders WHERE code=?1 AND status<>'canceled'").bind(text(body?.code, 30)).first();
    if (!before) return fail("없거나 취소된 예약입니다.", 404);
    const v = await readOrder(db, body); if (v.error) return fail(v.error);
    // 견적 조건이 그대로면 접수 때 금액을 지킨다. 상품권·현금을 섞은 디스코드 건은 다시 계산하면 금액이 달라진다
    const same = v.amount === before.amount && v.tier === before.tier && v.payType === before.pay_type;
    const ok = await change(db, before, { slot_date: v.date, reserve_time: v.time, amount: v.amount, tier: v.tier, pay_type: v.payType, quoted_price: same ? before.quoted_price : v.quoted }, actor);
    return ok ? json({ ok: true }) : fail("그 시간은 정원이 찼거나, 그사이 다른 사람이 바꿨습니다.", 409);
  },
  "GET unpaid.csv": async ({ db }) => new Response(csv(await unpaid(db)), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="unpaid.csv"', "cache-control": "no-store" } }),
  "POST notices": async ({ db, body, env }) => saveNotice(db, { ...body, id: undefined }, env),
  "PUT notices": async ({ db, body, env }) => int(body?.id, 1, 1e9) ? saveNotice(db, body, env) : fail("없는 공지입니다.", 404),
  "DELETE notices": async ({ db, body, env }) => {
    if (!int(body.id, 1, 1e9)) return fail("없는 공지입니다.", 404);
    const keys = (await all(db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1").bind(body.id))).map((x) => x.r2_key);
    await db.batch([db.prepare("DELETE FROM notice_images WHERE notice_id=?1").bind(body.id), db.prepare("DELETE FROM notices WHERE id=?1").bind(body.id)]);
    if (keys.length) await env.IMAGES.delete(keys);
    return json({ ok: true });
  },
  "POST popups": async ({ db, body }) => {
    const title = text(body.title, 80); if (!title) return fail("팝업 제목을 입력하세요.");
    await db.prepare("INSERT INTO popups(title,body,r2_key,visible) VALUES(?1,?2,?3,?4)").bind(title, text(body.body, 2000), imageKey(body.image), body.visible ? 1 : 0).run();
    return json({ ok: true });
  },
  "PUT popups": async ({ db, body, env }) => {
    const old = await db.prepare("SELECT * FROM popups WHERE id=?1").bind(+body.id || 0).first(); if (!old) return fail("없는 팝업입니다.", 404);
    const title = text(body.title, 80); if (!title) return fail("팝업 제목을 입력하세요.");
    const key = imageKey(body.image);
    await db.prepare("UPDATE popups SET title=?2,body=?3,r2_key=?4,visible=?5 WHERE id=?1").bind(old.id, title, text(body.body, 2000), key, body.visible ? 1 : 0).run();
    if (old.r2_key && old.r2_key !== key) await env.IMAGES.delete([old.r2_key]);
    return json({ ok: true });
  },
  "DELETE popups": async ({ db, body, env }) => {
    const old = await db.prepare("SELECT r2_key FROM popups WHERE id=?1").bind(+body.id || 0).first();
    await db.prepare("DELETE FROM popups WHERE id=?1").bind(+body.id || 0).run();
    if (old?.r2_key) await env.IMAGES.delete([old.r2_key]);
    return json({ ok: true });
  },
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

async function saveNotice(db, body, env) {
  const title = text(body.title, 120); if (!title) return fail("공지 제목을 입력하세요.");
  const images = (Array.isArray(body.images) ? body.images : []).map(imageKey).filter(Boolean).slice(0, 10);
  const args = [title, text(body.body, 20000), body.pinned ? 1 : 0, body.published ? 1 : 0];
  let id = body.id, old = [];
  if (id) {
    const r = await db.prepare("UPDATE notices SET title=?1,body=?2,pinned=?3,published=?4,updated_at=datetime('now') WHERE id=?5").bind(...args, id).run();
    if (!r.meta.changes) return fail("없는 공지입니다.", 404);
    old = (await all(db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1").bind(id))).map((x) => x.r2_key);
  } else id = (await db.prepare("INSERT INTO notices(title,body,pinned,published) VALUES(?1,?2,?3,?4) RETURNING id").bind(...args).first()).id;
  await db.batch([db.prepare("DELETE FROM notice_images WHERE notice_id=?1").bind(id),
    ...images.map((k, i) => db.prepare("INSERT INTO notice_images(notice_id,r2_key,sort) VALUES(?1,?2,?3)").bind(id, k, i))]);
  const gone = old.filter((k) => !images.includes(k));
  if (gone.length) await env.IMAGES.delete(gone);
  return json({ ok: true, id });
}

async function readOrder(db, b) {
  const s = toSchedule(b?.date, b?.time); if (s.error) return s;
  if (!int(b.amount, 10000, 1e9) || b.amount % 10000) return { error: "금액은 만원 단위로 입력하세요." };
  const payType = ["voucher", "normal"].includes(b.pay_type) ? b.pay_type : null;
  const t = b.tier ? await db.prepare("SELECT voucher_per_10k, cash_per_10k FROM tiers WHERE name=?1 AND active=1").bind(b.tier).first() : null;
  if (b.tier && !t) return { error: "없는 등급입니다." };
  const set = Object.fromEntries((await all(db.prepare("SELECT key,value FROM settings"))).map((x) => [x.key, x.value]));
  const cap = adminInt(set.voucher_monthly_cap, { min: 0 });
  const q = t && payType && quote({ amount: b.amount, payType, cap, voucherRate: t.voucher_per_10k, cashRate: t.cash_per_10k });
  return { ...s, amount: b.amount, payType, tier: t ? b.tier : null, quoted: q?.total ?? null, dueHours: adminInt(set.pay_due_hours) ?? 3 };
}

export async function onRequest({ request, env, params, data, waitUntil }) {
  const run = routes[`${request.method} ${[].concat(params.path ?? []).join("/")}`];
  if (!run) return fail("없는 주소입니다.", 404);
  let body = null;
  if (request.method !== "GET" && !request.url.endsWith("/images")) try { body = await request.json(); } catch { return fail("요청 형식이 올바르지 않습니다."); }
  if (request.method !== "GET" && !request.url.endsWith("/images") && (!body || typeof body !== "object")) return fail("요청 형식이 올바르지 않습니다.");
  return run({ db: env.DB, env, request, body, actor: data.actor, waitUntil });
}

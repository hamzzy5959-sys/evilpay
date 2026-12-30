import { json, fail, uncache } from "../../_lib/http.js";
import { create, confirm, cancel, change, unpaid, csv } from "../../_lib/orders.js";
import { checkIds, sendCard, tell } from "../../_lib/discord.js";
import { account, freshCode } from "../../_lib/kakao.js";
import { confirmText, drain, EVENT_NAME } from "../../_lib/notify.js";
import { ready as payReady, syncPay } from "../../_lib/payaction.js";
import { secrets } from "../../_lib/health.js";
import { BUSINESS_HOURS, isStale, keysIn, leaving, listHistory, nextId, noticeRows, popupRows, putSetting, restore, revsOf, saveChange, STALE, sweepImages, versions } from "../../_lib/history.js";
import { PAGES, PREVIEW_HEADERS } from "../../_lib/pages.js";
import { PUBLIC_KEYS } from "../../_lib/public.js";
import { toSchedule, kst, isDate, parseTime } from "../../../public/js/rules.js";
import { packContent } from "../../../public/js/content.js";
import { packMvp } from "../../../public/js/mvp-tiers.js";
import { packGuide } from "../../../public/js/guide-lines.js";
import { copyOf, COPY_GROUPS, groupOf, readCopy } from "../../../public/js/copy.js";
import { packCopy } from "../../../public/js/copy-check.js";
import { packTalk } from "../../../public/js/talk.js";
import { label } from "../../../public/js/rules.js";
import { quote, adminInt } from "../../_lib/quote.js";
import { changed } from "../../_lib/changed.js";

const all = async (s) => (await s.all()).results;
// 직원용 디스코드 연결값. 손님용 API에는 나가지 않는다
const IDS = ["discord_guild_id", "discord_admin_role_id", "discord_admin_channel_id"];
const PRIVATE = ["pay_due_hours", "release_overdue", "auto_confirm", "pay_bank", "pay_account", "pay_holder", "share_image", "stats_json"];
const READ_KEYS = [...PUBLIC_KEYS, ...IDS, ...PRIVATE, "copy_chatbot", "voucher_monthly_cap"];
// 문구(copy_*)는 PUT copy로만, 디스코드 ID는 연결을 확인하는 PUT discord로만 바꾼다
const KEYS = [...PUBLIC_KEYS.filter((k) => !COPY_GROUPS.includes(k)), ...PRIVATE];
const KAKAO = /^https:\/\/pf\.kakao\.com\/[\w\-./?=&#%]+$/;
const prevOf = (url) => { const v = url.searchParams.get("prev"); return v !== null && /^\d+$/.test(v) ? +v : undefined; };
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const routes = {
  "GET all": async ({ db, env, actor }) => {
    const [tiers, settings, slots, overrides, orders, waiting, notices, images, popups, revs, marks, box, deposits, health, month, unregistered] = await Promise.all([
      all(db.prepare("SELECT name,sort,active,target_amount,voucher_per_10k,cash_per_10k FROM tiers ORDER BY sort")),
      all(db.prepare("SELECT key,value,rev FROM settings")),
      all(db.prepare("SELECT * FROM time_slots")), all(db.prepare("SELECT * FROM slot_overrides WHERE date>=?1 ORDER BY date,hour").bind(kst(Date.now() - 6 * 3600e3).slice(0, 10))), // 새벽 6시까지는 전날 영업일
      all(db.prepare("SELECT code,name,status,slot_date,reserve_time,tier,pay_type,amount,quoted_price,source FROM orders WHERE slot_date>=?1 ORDER BY slot_date,reserve_time LIMIT 500")
        .bind(kst(Date.now() - 864e5).slice(0, 10))),
      unpaid(db), all(db.prepare("SELECT * FROM notices ORDER BY pinned DESC,id DESC")),
      all(db.prepare("SELECT * FROM notice_images ORDER BY sort,id")), all(db.prepare("SELECT * FROM popups ORDER BY id DESC")), revsOf(db), versions(db),
      all(db.prepare("SELECT b.id,b.code,b.status,b.tries,b.error,b.created_at,b.sent_at,o.name,o.slot_date,o.reserve_time,o.status AS order_status FROM outbox b LEFT JOIN orders o ON o.code=b.code ORDER BY b.id DESC LIMIT 50")),
      all(db.prepare("SELECT d.id,d.provider,d.ref,d.code,d.result,d.at,d.resolved_at,o.name,o.slot_date,o.reserve_time,o.quoted_price,o.status AS order_status FROM deposits d LEFT JOIN orders o ON o.code=d.code ORDER BY d.id DESC LIMIT 50")),
      all(db.prepare("SELECT * FROM integration_health")),
      db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE status IN('sent','unknown') AND created_at>=datetime('now','+9 hours','start of month','-9 hours')").first(),
      all(db.prepare("SELECT o.code,o.name,o.slot_date,o.reserve_time,o.quoted_price,p.at FROM pay_requests p JOIN orders o ON o.code=p.code WHERE p.status='failed' AND p.tries>0 AND o.status='pending_payment' AND p.amount=o.quoted_price ORDER BY p.at LIMIT 20"))]);
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value])), tt = copyOf(readCopy(map));
    return json({ tiers, slots, overrides, orders, unpaid: waiting, popups,
      revs: Object.fromEntries(Object.values(revs).filter((s) => READ_KEYS.includes(s.key)).map((s) => [s.key, s.rev])), versions: marks,
      auto: { outbox: box.map((b) => ({ ...b, text: b.slot_date ? confirmText(b, tt) : "" })), deposits, unregistered, sent: month.n, account: !!account(map), event: EVENT_NAME, secrets: secrets(env) },
      health: Object.fromEntries(health.map((h) => [h.name, h])), login: actor, test: env.TEST_ADMIN_OPEN === "1", texts: { check: tt("chatbot.check"), nospace: tt("chatbot.nospace") },
      settings: Object.fromEntries(settings.filter((s) => READ_KEYS.includes(s.key)).map((s) => [s.key, s.value])),
      notices: notices.map((n) => ({ ...n, images: images.filter((i) => i.notice_id === n.id).map((i) => i.r2_key) })) });
  },
  // 단가·목표 금액·월 한도 저장은 pricing.js
  "GET audit": async ({ db }) => json(await all(db.prepare("SELECT code,actor,before,after,at FROM audit_log ORDER BY id DESC LIMIT 100"))),
  // _revs: 화면을 열었을 때의 저장 번호. 그 사이 다른 사람이 바꾼 항목이 있으면 아무것도 저장하지 않는다
  "PUT settings": async ({ db, env, body, request, actor, waitUntil }) => {
    const { _revs, ...values } = body ?? {}, list = Object.entries(values);
    for (const row of list) {
      const [k, v] = row;
      if (["stats_json", "qna_json", "mvp_json", "guide_json"].includes(k) && typeof v === "string") {   // 숫자 실적·QnA·MVP 등급·말풍선은 형식을 검사하고 정리한 값만 저장한다
        const r = k === "mvp_json" ? packMvp(v) : k === "guide_json" ? packGuide(v) : packContent(k, v); if (r.error) return fail(r.error);
        row[1] = r.value; continue;
      }
      if (k === "talk_json") { const p = packTalk(String(v)); if (p.error) return fail(p.error); row[1] = p.value; continue; }
      if (IDS.includes(k)) return fail("디스코드 ID는 연결·로그인 화면에서 연결을 확인한 뒤 저장합니다.");
      if (!KEYS.includes(k) || typeof v !== "string" || v.length > 20000) return fail(`저장할 수 없는 항목입니다: ${k}`);
      if (k === "kakao_url" && v.trim() && !KAKAO.test(v.trim())) return fail("카톡 채널 주소는 https://pf.kakao.com/ 으로 시작해야 합니다.");
      if (k === "share_image" && v && !imageKey(v)) return fail("미리보기 사진을 다시 골라 주세요.");
      if (["pay_bank", "pay_account", "pay_holder"].includes(k) && (v.length > 40 || /[<>{}\n]/.test(v) || (k === "pay_account" && v.trim() && !/^[\d-]{6,30}$/.test(v.trim())))) return fail(k === "pay_account" ? "계좌번호는 숫자와 -만 입력해 주세요." : "은행과 예금주는 40자 안으로 입력해 주세요.");
      if (k === "auto_confirm" && !["0", "1"].includes(v)) return fail("자동 확정 값이 올바르지 않습니다.");
      if (k === "auto_confirm" && v === "1" && !payReady(env)) return fail("입금 자동 확인이 아직 연결되지 않아 켤 수 없습니다. 담당자에게 연결을 요청해 주세요.");
      if (k === "pay_due_hours" && adminInt(v, { max: 72 }) === null) return fail("입금 기한은 1시간에서 72시간 사이로 입력하세요.");
      if (k === "release_overdue" && !["0", "1"].includes(v)) return fail("자리 처리 값이 올바르지 않습니다.");
    }
    // 실제로 바뀐 항목만 저장하고, 바꾸기 전후 값을 변경 기록에 남긴다(긴 글은 바뀐 부분만, changed.js)
    const now = await revsOf(db), old = Object.fromEntries(Object.values(now).map((s) => [s.key, s.value]));
    const diff = list.map(([k, v]) => [k, v.trim()]).filter(([k, v]) => old[k] !== v);
    const undo = await saveSettings({ db, env, actor, request }, diff, now, _revs);
    const pay = diff.filter(([k]) => ["pay_bank", "pay_account", "pay_holder"].includes(k));
    if (pay.length) waitUntil(tell(env, `입금 계좌 안내가 바뀌었습니다. (${actor})\n직접 바꾼 것이 아니면 바로 관리자 화면의 변경 기록에서 되돌려 주세요.`));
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
  // 서버·채널·역할을 한 번에 바꾼다. 봇으로 확인하고 시험 알림까지 성공해야 저장한다. 모두 비우면 연결을 끊는다
  "PUT discord": async ({ db, env, body, request, actor }) => {
    const v = { guild: text(body.guild, 30), channel: text(body.channel, 30), role: text(body.role, 30) }, off = !v.guild && !v.channel && !v.role;
    if (off && body.disconnect !== true) return fail("비우면 직원 명령과 예약 알림이 멈춥니다. 연결을 끊으려면 확인을 눌러 주세요.");
    const bad = off ? null : await checkIds(env, v); if (bad) return fail(bad);
    const now = await revsOf(db), diff = [["discord_guild_id", v.guild], ["discord_admin_channel_id", v.channel], ["discord_admin_role_id", v.role]].filter(([k, x]) => (now[k]?.value ?? "") !== x);
    return json({ ok: true, undo: await saveSettings({ db, env, actor, request }, diff, now, body._revs) });
  },
  // 미입금 알림 주소는 cron에만 있어 여기서 바로 보낼 수 없다. 요청만 남기면 다음 실행(최대 10분) 때 보낸다
  "POST webhook-test": async ({ db }) => { await db.prepare("INSERT INTO integration_health(name,requested_at) VALUES('unpaid_webhook',datetime('now')) ON CONFLICT(name) DO UPDATE SET requested_at=excluded.requested_at").run(); return json({ ok: true }); },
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
  "POST outbox/retry": async ({ db, env, body }) => {
    const r = await db.prepare("UPDATE outbox SET status='queued',tries=0,error=NULL,task_id=NULL WHERE id=?1 AND status IN('failed','manual','unknown') RETURNING code").bind(int(body.id, 1, 1e12) ? body.id : 0).first();
    if (!r) return fail("다시 보낼 수 없는 건입니다.", 409);
    await drain(env, { code: r.code });
    const { status } = await db.prepare("SELECT status FROM outbox WHERE id=?1").bind(body.id).first();
    return status === "sent" || status === "sending" ? json({ ok: true }) : fail(status === "manual" ? "이 예약은 카톡으로 자동 발송할 수 없습니다. 안내 문구를 복사해 직접 보내 주세요." : "보내지 못했습니다. 안내 문구를 복사해 직접 보내 주세요.", 409);
  },
  "POST outbox/done": async ({ db, body }) => {
    const r = await db.prepare("UPDATE outbox SET status='sent',error='by_hand',sent_at=datetime('now') WHERE id=?1 AND status IN('failed','manual','unknown') RETURNING code").bind(int(body.id, 1, 1e12) ? body.id : 0).first();
    if (r) await db.prepare("DELETE FROM notify_targets WHERE code=?1").bind(r.code).run();   // 더 보낼 일이 없으므로 발송용 키를 지운다
    return json({ ok: true }); },
  "POST deposits/resolve": async ({ db, body, actor }) => {
    const r = await db.prepare("UPDATE deposits SET resolved_at=datetime('now') WHERE id=?1 AND resolved_at IS NULL RETURNING ref").bind(int(body.id, 1, 1e12) ? body.id : 0).first(); if (!r) return fail("이미 처리한 건입니다.", 409);
    await db.prepare("INSERT INTO audit_log(code,actor,after) VALUES(?1,?2,'입금·환불 확인 처리함')").bind(r.ref, actor).run(); return json({ ok: true });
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
  "POST orders": async ({ db, env, body, actor, waitUntil }) => {
    const v = await readOrder(db, body); if (v.error) return fail(v.error);
    const name = text(body.name, 20); if (!name) return fail("예약자명을 입력하세요.");
    const r = await create(db, { ...v, name, code: await freshCode(db, v.date), status: body.paid ? "confirmed" : "pending_payment", dueHours: v.dueHours,
      source: "admin", separate: !!body.separate, actor }, kst().slice(0, 10));
    if (r.result === "created") waitUntil(sendCard(env, r.code));
    if (r.result === "created") return json({ ok: true, code: r.code });
    if (r.result === "same_name") return fail(`같은 이름의 예약이 있습니다(${r.codes.join(", ")}). 별도 예약이면 '별도 건'을 체크하세요.`, 409);
    return fail("그 시간은 정원이 찼거나 운영하지 않습니다.", 409);
  },
  "POST orders/confirm": async ({ db, env, body, actor, waitUntil }) => {
    const code = text(body.code, 30), r = await confirm(db, code, actor);
    if (r === "confirmed") waitUntil(drain(env, { code }));
    return r === "confirmed" ? json({ ok: true }) : fail(r === "full" ? "자리가 이미 찼습니다. 시간을 변경하거나 환불하세요." : "이미 처리된 예약입니다.", 409);
  },
  "POST orders/cancel": async ({ db, env, body, actor, waitUntil }) => { const code = text(body.code, 30); if (!(await cancel(db, code, actor))) return fail("이미 처리된 예약입니다.", 409); waitUntil(syncPay(env, code)); return json({ ok: true }); },
  "PUT orders": async ({ db, env, body, actor, waitUntil }) => {
    const before = await db.prepare("SELECT * FROM orders WHERE code=?1 AND status<>'canceled'").bind(text(body?.code, 30)).first();
    if (!before) return fail("없거나 취소된 예약입니다.", 404);
    const keepTime = body?.date === before.slot_date && parseTime(body?.time) === before.reserve_time;
    const v = await readOrder(db, body, { allowPast: keepTime }); if (v.error) return fail(v.error);
    // 견적 조건이 그대로면 접수 때 금액을 지킨다. 상품권·현금을 섞은 디스코드 건은 다시 계산하면 금액이 달라진다
    const same = v.amount === before.amount && v.tier === before.tier && v.payType === before.pay_type;
    const ok = await change(db, before, { slot_date: v.date, reserve_time: v.time, amount: v.amount, tier: v.tier, pay_type: v.payType, quoted_price: same ? before.quoted_price : v.quoted }, actor);
    if (ok) waitUntil(syncPay(env, before.code));
    return ok ? json({ ok: true }) : fail("그 시간은 정원이 찼거나, 그사이 다른 사람이 바꿨습니다.", 409);
  },
  "GET unpaid.csv": async ({ db }) => new Response(csv(await unpaid(db)), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="unpaid.csv"', "cache-control": "no-store" } }),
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

async function readOrder(db, b, { allowPast = false } = {}) {
  const at = allowPast ? parseTime(b?.time) : null;
  const s = allowPast && isDate(b?.date) && at ? { date: b.date, time: at } : toSchedule(b?.date, b?.time);
  if (s.error) return s;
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
  const url = new URL(request.url), run = routes[`${request.method} ${[].concat(params.path ?? []).join("/")}`];
  if (!run) return fail("없는 주소입니다.", 404);
  let body = null;
  const upload = url.pathname.endsWith("/images");
  if (request.method !== "GET" && !upload) try { body = await request.json(); } catch { return fail("요청 형식이 올바르지 않습니다."); }
  if (request.method !== "GET" && !upload && (!body || typeof body !== "object")) return fail("요청 형식이 올바르지 않습니다.");
  try { return await run({ db: env.DB, env, request, url, body, actor: data.actor, waitUntil }); }
  catch (e) { if (isStale(e)) return fail(STALE, 409, { stale: true }); throw e; }
}

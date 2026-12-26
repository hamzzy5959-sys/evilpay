// functions/_lib/history.js : 저장 직전 값 보관, 되돌리기, 동시 저장 막기 (#T-26). 규칙은 schema.sql의 트리거가 지킨다
const all = async (s) => (await s.all()).results;
export const KEEP = 20;
export const isStale = (e) => /\bstale\b/.test(String(e?.message ?? e));
export const STALE = "다른 사람이 먼저 바꿨어요. 적어 둔 내용은 그대로 있으니, 새로 불러온 값을 확인한 뒤 다시 저장해 주세요.";

/* ---------- settings ---------- */
export const revsOf = async (db) => Object.fromEntries((await all(db.prepare("SELECT key,value,rev FROM settings"))).map((r) => [r.key, r]));
export const putSetting = (db, key, value, rev, actor) => db.prepare(`INSERT INTO settings(key,value,rev,updated_by) VALUES(?1,?2,?3,?4)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,rev=excluded.rev,updated_by=excluded.updated_by`).bind(key, value, rev + 1, actor);

/* ---------- 단가·정원·공지·팝업 ---------- */
export const BUSINESS_HOURS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
const nextDay = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
const READ = {
  price: async (db) => ({ tiers: await all(db.prepare("SELECT name,target_amount,voucher_per_10k,cash_per_10k FROM tiers ORDER BY sort")), cap: (await db.prepare("SELECT value FROM settings WHERE key='voucher_monthly_cap'").first())?.value ?? "" }),
  slots: async (db) => all(db.prepare("SELECT hour,capacity FROM time_slots ORDER BY hour")),
  override: async (db, day) => all(db.prepare("SELECT date,hour,capacity FROM slot_overrides WHERE (date=?1 AND hour>=12) OR (date=?2 AND hour<6) ORDER BY date,hour").bind(day, nextDay(day))),
  notice: async (db, id) => { const n = await db.prepare("SELECT * FROM notices WHERE id=?1").bind(+id).first(); return n && { ...n, images: (await all(db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1 ORDER BY sort,id").bind(+id))).map((x) => x.r2_key) }; },
  popup: async (db, id) => db.prepare("SELECT * FROM popups WHERE id=?1").bind(+id).first(),
};
const WRITE = {
  price: (db, _, v, actor, rev) => [...v.tiers.map((t) => db.prepare("UPDATE tiers SET target_amount=?2,voucher_per_10k=?3,cash_per_10k=?4 WHERE name=?1").bind(t.name, t.target_amount, t.voucher_per_10k, t.cash_per_10k)), putSetting(db, "voucher_monthly_cap", String(v.cap), rev, actor)],
  slots: (db, _, v) => v.map((s) => db.prepare("UPDATE time_slots SET capacity=?2 WHERE hour=?1").bind(s.hour, s.capacity)),
  override: (db, day, v) => [db.prepare("DELETE FROM slot_overrides WHERE (date=?1 AND hour>=12) OR (date=?2 AND hour<6)").bind(day, nextDay(day)), ...(v ?? []).map((s) => db.prepare("INSERT INTO slot_overrides VALUES(?1,?2,?3)").bind(s.date, s.hour, s.capacity))],
  notice: (db, id, v) => noticeRows(db, +id, v),
  popup: (db, id, v) => popupRows(db, +id, v),
};
export const noticeRows = (db, id, n) => [db.prepare("DELETE FROM notice_images WHERE notice_id=?1").bind(id), ...(n ? [
  db.prepare(`INSERT INTO notices(id,title,body,pinned,published,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,COALESCE(?6,datetime('now')),?7)
    ON CONFLICT(id) DO UPDATE SET title=?2,body=?3,pinned=?4,published=?5,updated_at=datetime('now')`).bind(id, n.title, n.body, n.pinned, n.published, n.created_at ?? null, n.updated_at ?? null),
  ...n.images.map((k, i) => db.prepare("INSERT INTO notice_images(notice_id,r2_key,sort) VALUES(?1,?2,?3)").bind(id, k, i))] : [db.prepare("DELETE FROM notices WHERE id=?1").bind(id)])];
export const popupRows = (db, id, p) => [p ? db.prepare(`INSERT INTO popups(id,title,body,r2_key,visible,created_at) VALUES(?1,?2,?3,?4,?5,COALESCE(?6,datetime('now')))
    ON CONFLICT(id) DO UPDATE SET title=?2,body=?3,r2_key=?4,visible=?5`).bind(id, p.title, p.body, p.r2_key ?? null, p.visible, p.created_at ?? null) : db.prepare("DELETE FROM popups WHERE id=?1").bind(id)];
// 지운 공지의 번호를 다시 쓰면 남의 기록이 섞인다. 보관함에 남은 번호까지 보고 다음 번호를 정한다
export const nextId = async (db, kind) => (await db.prepare(`SELECT MAX(COALESCE((SELECT MAX(id) FROM ${kind === "notice" ? "notices" : "popups"}),0),COALESCE((SELECT MAX(CAST(ref AS INTEGER)) FROM change_history WHERE kind=?1),0))+1 AS id`).bind(kind).first()).id;

export const versions = async (db) => Object.fromEntries((await all(db.prepare("SELECT kind,ref,MAX(id) AS id FROM change_history GROUP BY kind,ref"))).map((r) => [r.ref ? `${r.kind}:${r.ref}` : r.kind, r.id]));
const last = async (db, kind, ref) => (await db.prepare("SELECT MAX(id) AS id FROM change_history WHERE kind=?1 AND ref=?2").bind(kind, ref).first())?.id ?? 0;

// 저장 묶음 맨 앞에 지금 값을 보관하고 statements를 함께 실행한다. prev는 화면을 열었을 때의 기록 번호(없으면 검사하지 않음)
// 결과: 방금 보관한 기록 번호(되돌리기에 쓴다). 늦게 저장했으면 'stale' 오류
export async function saveChange(db, { kind, ref = "", prev, actor, now, before }, statements) {
  const old = before === undefined ? await READ[kind](db, ref) : before, at = Number.isInteger(prev) ? prev : await last(db, kind, ref);
  await db.batch([db.prepare("INSERT INTO change_history(kind,ref,prev,value,actor) VALUES(?1,?2,?3,?4,?5)").bind(kind, String(ref), at, old ? JSON.stringify(old) : null, actor), ...statements]);
  return { source: "change", id: await last(db, kind, String(ref)) };
}

/* ---------- 되돌리기 ---------- */
const SETTING_NULL = { agree_text: null };   // '없었음'으로 돌아갈 때 줄을 지워야 하는 칸: 빈 글이 '항목 없음'이라는 뜻이라 기본 글과 다르다
export async function restore(db, items, actor) {
  if (!Array.isArray(items) || !items.length || items.length > 30) return { error: "되돌릴 기록을 찾지 못했습니다." };
  const now = await revsOf(db), stmts = [], done = [], undo = [];
  for (const x of items) {
    const id = Number.isInteger(x?.id) ? x.id : 0;
    if (x.source === "settings") {
      const h = await db.prepare("SELECT key,value FROM settings_history WHERE id=?1").bind(id).first();
      if (!h) return { error: "보관 기간이 지났거나 없는 기록입니다. (항목마다 최근 20번까지 보관합니다)" };
      const cur = now[h.key];
      if (h.value === null && h.key in SETTING_NULL) stmts.push(db.prepare("DELETE FROM settings WHERE key=?1").bind(h.key), db.prepare("INSERT INTO settings_history(key,value,replaced_by) VALUES(?1,?2,?3)").bind(h.key, cur?.value ?? null, actor));
      else if ((cur?.value ?? "") !== (h.value ?? "")) stmts.push(putSetting(db, h.key, h.value ?? "", cur?.rev ?? 0, actor));
      done.push({ key: h.key, before: cur?.value ?? "", after: h.value ?? "" });
    } else if (x.source === "change") {
      const h = await db.prepare("SELECT kind,ref,value FROM change_history WHERE id=?1").bind(id).first();
      if (!h || !WRITE[h.kind]) return { error: "보관 기간이 지났거나 없는 기록입니다. (항목마다 최근 20번까지 보관합니다)" };
      const cur = await READ[h.kind](db, h.ref), v = JSON.parse(h.value ?? "null");
      stmts.push(db.prepare("INSERT INTO change_history(kind,ref,prev,value,actor) VALUES(?1,?2,?3,?4,?5)").bind(h.kind, h.ref, await last(db, h.kind, h.ref), cur ? JSON.stringify(cur) : null, actor),
        ...WRITE[h.kind](db, h.ref, v, actor, now.voucher_monthly_cap?.rev ?? 0));
      done.push({ kind: h.kind, ref: h.ref });
    } else return { error: "되돌릴 기록을 찾지 못했습니다." };
  }
  if (stmts.length) await db.batch(stmts);
  for (const d of done) undo.push(d.key ? { source: "settings", id: (await db.prepare("SELECT MAX(id) AS id FROM settings_history WHERE key=?1").bind(d.key).first()).id } : { source: "change", id: await last(db, d.kind, d.ref) });
  return { ok: true, done, undo };
}
// 화면에 보일 목록. 값이 길면 앞부분만 보낸다. 되돌릴 때는 번호로 원문 전체를 쓴다
export async function listHistory(db) {
  const cut = (v) => (v && v.length > 400 ? `${v.slice(0, 400)}…` : v);
  const [s, c] = await Promise.all([all(db.prepare("SELECT id,key,value,replaced_by AS actor,at FROM settings_history WHERE replaced_by IS NOT NULL ORDER BY id DESC LIMIT 150")), all(db.prepare("SELECT id,kind,ref,value,actor,at FROM change_history ORDER BY id DESC LIMIT 150"))]);
  return [...s.map((r) => ({ source: "settings", ...r, value: r.key.startsWith("copy_") ? r.value : cut(r.value) })), ...c.map((r) => ({ source: "change", ...r }))].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 200);
}

/* ---------- 사진 ---------- */
// 저장 묶음에서 밀려날(20개를 넘는) 옛 기록의 사진까지 모은다. 저장하기 전에 부른다
export const KEYS = /[0-9a-f]{32}\.(?:webp|jpg|png)/g;
export const keysIn = (v) => (typeof v === "string" ? v : JSON.stringify(v ?? "")).match(KEYS) ?? [];
export const leaving = async (db, source, name, ref = "") => (source === "settings"
  ? await all(db.prepare(`SELECT value FROM settings_history WHERE key=?1 ORDER BY id DESC LIMIT -1 OFFSET ${KEEP - 1}`).bind(name))
  : await all(db.prepare(`SELECT value FROM change_history WHERE kind=?1 AND ref=?2 ORDER BY id DESC LIMIT -1 OFFSET ${KEEP - 1}`).bind(name, String(ref)))).flatMap((r) => keysIn(r.value));
// 지금 화면에도, 보관 중인 어느 기록에도 쓰이지 않는 사진만 지운다. 되돌렸을 때 사진이 깨지지 않게 한다
export async function sweepImages(env, keys) {
  const gone = [];
  for (const k of new Set(keys)) {
    const used = await env.DB.prepare(`SELECT 1 AS x WHERE EXISTS(SELECT 1 FROM notice_images WHERE r2_key=?1) OR EXISTS(SELECT 1 FROM popups WHERE r2_key=?1)
      OR EXISTS(SELECT 1 FROM settings WHERE key IN('mvp_json','share_image') AND instr(value,?1)>0) OR EXISTS(SELECT 1 FROM settings_history WHERE key IN('mvp_json','share_image') AND instr(value,?1)>0)
      OR EXISTS(SELECT 1 FROM change_history WHERE kind IN('notice','popup') AND instr(value,?1)>0)`).bind(k).first();
    if (!used) gone.push(k);
  }
  if (gone.length) await env.IMAGES.delete(gone);
}

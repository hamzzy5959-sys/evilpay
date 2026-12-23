import { cached, fail } from "../_lib/http.js";
export async function onRequestGet(ctx) {
  const db = ctx.env.DB, id = new URL(ctx.request.url).searchParams.get("id");
  if (!id) return cached(ctx, async () => (await db.prepare(
    "SELECT id,title,pinned,created_at FROM notices WHERE published=1 ORDER BY pinned DESC,id DESC LIMIT 100").all()).results);
  const n = await db.prepare("SELECT id,title,body,created_at FROM notices WHERE id=?1 AND published=1").bind(+id || 0).first();
  if (!n) return fail("없거나 내려간 공지입니다.", 404);
  const images = (await db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1 ORDER BY sort,id").bind(n.id).all()).results.map((x) => x.r2_key);
  return cached(ctx, async () => ({ ...n, images }));
}

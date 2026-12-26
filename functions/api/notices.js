import { cached, fail } from "../_lib/http.js";
export async function onRequestGet(ctx) {
  const db = ctx.env.DB, id = new URL(ctx.request.url).searchParams.get("id");
  if (!id) return cached(ctx, "/api/notices", async () => (await db.prepare(
    "SELECT id,title,pinned,created_at FROM notices WHERE published=1 ORDER BY pinned DESC,id DESC LIMIT 100").all()).results);
  const gone = () => fail("없거나 내려간 공지입니다.", 404, { code: "gone" });
  if (!/^[1-9]\d{0,8}$/.test(id)) return gone();
  const n = await cached(ctx, `/api/notices?id=${id}`, async () => {
    const row = await db.prepare("SELECT id,title,body,created_at FROM notices WHERE id=?1 AND published=1").bind(+id).first();
    return row && { ...row, images: (await db.prepare("SELECT r2_key FROM notice_images WHERE notice_id=?1 ORDER BY sort,id").bind(row.id).all()).results.map((x) => x.r2_key) };
  });
  return (await n.clone().json()) ? n : gone();   // 없는 공지도 30초 기억해 두고 404로 답한다
}

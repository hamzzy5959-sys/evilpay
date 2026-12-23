export async function onRequestGet({ params, env }) {
  const o = /^[0-9a-f]{32}\.(webp|jpg|png)$/.test(params.key) && await env.IMAGES.get(params.key);
  if (!o) return new Response("Not found", { status: 404 });
  const type = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" }[params.key.split(".")[1]];
  return new Response(o.body, { headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

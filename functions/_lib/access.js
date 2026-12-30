// Cloudflare Access가 붙여 주는 JWT를 직접 확인한다. 설정이 비었거나 하나라도 어긋나면 거부
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(b64(s)));
const JWKS_TTL = 3600e3, JWKS_COOLDOWN = 60e3;
let keys = { at: 0, list: [] };

export async function accessEmail(request, env, { fetcher = fetch, now = Date.now() } = {}) {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud } = env;            // 예: evilpay.cloudflareaccess.com
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!team || !aud || !token) return null;
  try {
    const [h, p, s] = token.split("."), head = part(h), body = part(p);
    if (head.alg !== "RS256" || body.iss !== `https://${team}` || ![].concat(body.aud).includes(aud)) return null;
    if (!(body.exp * 1000 > now) || (body.nbf && body.nbf * 1000 > now + 60e3)) return null;
    let jwk = keys.list.find((k) => k.kid === head.kid);
    if (!keys.at || now - keys.at > JWKS_TTL || (!jwk && now - keys.at > JWKS_COOLDOWN)) {
      keys = { at: now, list: (await (await fetcher(`https://${team}/cdn-cgi/access/certs`)).json()).keys };
      jwk = keys.list.find((k) => k.kid === head.kid);
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64(s), new TextEncoder().encode(`${h}.${p}`));
    return ok && typeof body.email === "string" ? body.email : null;
  } catch { return null; }
}

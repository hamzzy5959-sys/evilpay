import { cached } from "../_lib/http.js";
import { site } from "../_lib/public.js";
export const onRequestGet = (ctx) => cached(ctx, "/api/site", () => site(ctx.env.DB, ctx.env), { backup: true });

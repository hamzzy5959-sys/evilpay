import { cached } from "../_lib/http.js";
import { site } from "../_lib/public.js";
export const onRequestGet = (ctx) => cached(ctx, () => site(ctx.env.DB));

// 비주얼 에디터가 손님 화면 요소의 data-t / data-ta / data-tl 에서 고칠 문구 칸을 찾는 규칙 (#T-26). DOM 없이 시험할 수 있게 따로 둔다
// 결과: [{ k, how }] — how는 그 칸이 요소의 어디에 붙었는지(글자 · aria-label · alt · 링크 글). 같은 칸이 여러 번 나오면 한 번만 담는다
// SAME의 다른 이름(common.footer_7 → common.nav 등)은 원래 칸으로 바꾼다
import { keyOf } from "../copy.js";

export function keysOf(node, known) {
  const out = [], add = (raw, how) => { if (!raw || raw === "-") return; const k = keyOf(raw); if (known[k] && !out.some((x) => x.k === k)) out.push({ k, how }); };
  const d = node?.dataset ?? {};
  if (d.t) d.t.split(",").forEach((k) => add(k, "글자"));
  if (d.ta) d.ta.split(";").forEach((one) => { const [name, k] = one.split("="); add(k, name); });
  if (d.tl) add(d.tl, "링크 글");
  return out;
}

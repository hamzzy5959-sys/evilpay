// public/js/copy-check.js : 문구 저장 전 검사 (#T-26). 관리자 화면과 저장 API가 같은 규칙을 쓴다
import { COPY } from "./copy-data.js";
import { META } from "./copy-meta.js";
import { isList, linkParts, varsIn } from "./copy.js";

export const LIST_MAX = 40;
export const maxOf = (key) => META[key][2];
export const multiline = (key) => typeof COPY[key] === "string" && COPY[key].includes("\n");
const hrefs = (s) => linkParts(s).filter((p) => p.href).map((p) => p.href).sort().join(" ");
export const missingVars = (key, value) => varsIn(COPY[key]).filter((v) => !value.includes(v));
const clean = (s, lines) => { const x = s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " "); return (lines ? x : x.replace(/\s*\n\s*/g, " ")).trim(); };

// 결과: { value }(null이면 기본 글로 되돌리기) 또는 { error, missing? }
export function packCopy(key, input) {
  if (!Object.hasOwn(COPY, key)) return { error: `없는 문구입니다: ${String(key).slice(0, 40)}` };
  if (input === null || input === undefined) return { value: null };
  if (isList(key)) return packList(key, input);
  if (typeof input !== "string") return { error: "문구 형식이 올바르지 않습니다." };
  const value = clean(input, multiline(key)), def = COPY[key];
  if (!value || value === def) return { value: null };
  if ([...value].length > maxOf(key)) return { error: `${maxOf(key)}자까지 쓸 수 있습니다. (지금 ${[...value].length}자)` };
  const missing = missingVars(key, value);
  if (missing.length) return { error: `자동으로 채워지는 ${missing.join(", ")} 자리가 빠졌어요. 아래 버튼을 눌러 다시 넣어 주세요.`, missing };
  const extra = varsIn(value).filter((v) => !def.includes(v));
  if (extra.length) return { error: `${extra.join(", ")} 자리는 이 칸에서 채워지지 않아요. 중괄호를 지워 주세요.` };
  if (hrefs(value) !== hrefs(def)) return { error: `${linkParts(def).filter((p) => p.href).map((p) => `[${p.text}](${p.href})`).join(", ")} 링크의 주소는 그대로 두고 대괄호 안 글자만 바꿔 주세요.` };
  if (key === "common.weekdays" && (value.split(",").length !== 7 || value.split(",").some((x) => !x.trim()))) return { error: "요일 이름 7개를 쉼표로 나눠 적어 주세요. 예: 일,월,화,수,목,금,토" };
  return { value };
}
function packList(key, input) {
  if (!Array.isArray(input) || !input.length) return { error: "항목이 한 개 이상 있어야 합니다." };
  if (input.length > LIST_MAX) return { error: `항목은 ${LIST_MAX}개까지 넣을 수 있습니다.` };
  const value = [], names = new Set(), ids = new Set();
  for (const x of input) {
    const name = typeof x?.name === "string" ? clean(x.name) : "", id = x?.id;
    if (!name) return { error: "이름이 빈 항목이 있습니다. 지우거나 이름을 적어 주세요." };
    if ([...name].length > maxOf(key)) return { error: `'${name.slice(0, 12)}…'이 너무 깁니다. ${maxOf(key)}자까지 쓸 수 있습니다.` };
    if (!(COPY[key].some((d) => d.id === id) || /^x\d{1,4}$/.test(id ?? "")) || ids.has(id)) return { error: "목록 형식이 올바르지 않습니다. 새로고침한 뒤 다시 시도해 주세요." };
    if (names.has(name)) return { error: `'${name}'이 두 번 들어 있습니다.` };
    names.add(name); ids.add(id); value.push({ id, name });
  }
  return { value: JSON.stringify(value) === JSON.stringify(COPY[key]) ? null : value };
}

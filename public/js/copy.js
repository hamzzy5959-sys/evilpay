// public/js/copy.js : 사이트의 모든 문구를 읽는 곳 (#T-26). 손님 화면, 관리자 화면, 챗봇, 저장 API가 같이 쓴다
// 기본 글은 copy-data.js, 바꾼 글은 settings의 copy_* (화면 묶음별 JSON, 기본과 다른 것만). 잘못된 값은 그 칸만 기본 글로 나온다
import { COPY, SAME } from "./copy-data.js";

const VAR = /\{[^{}\n]+\}/g, own = Object.hasOwn;
export const keyOf = (key) => SAME[key] ?? key;
export const varsIn = (text) => [...new Set(String(text ?? "").match(VAR) ?? [])];
export const fill = (text, vars = {}) => text.replace(VAR, (m) => (own(vars, m.slice(1, -1)) ? String(vars[m.slice(1, -1)]) : m));

// 서버가 HTML을 보낼 때 채우는 칸. 이것만 따로 담아 화면을 열 때 조금만 읽는다
export const isMetaKey = (key) => /\.(head|seo)(_\d+)?$|^common\.share_|^app\.name$/.test(key);
const PART = { rules: "common", talk: "common", tier: "common", chat: "common", quote: "home", applyform: "home", confirm: "chatbot" };
export const groupOf = (key) => { if (isMetaKey(key)) return "copy_meta"; const p = key.split(".")[0]; return `copy_${PART[p] ?? p}`; };
export const COPY_GROUPS = [...new Set(Object.keys(COPY).map(groupOf))];

const LIST_ID = /^[a-z][a-z0-9]{0,11}$/;
export const isList = (key) => Array.isArray(COPY[key]);
const okList = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => x && LIST_ID.test(x.id) && typeof x.name === "string" && x.name.trim()) && new Set(v.map((x) => x.id)).size === v.length;
const okValue = (key, v) => (isList(key) ? okList(v) : typeof v === "string" && !!v.trim() && varsIn(COPY[key]).every((x) => v.includes(x)) && varsIn(v).every((x) => COPY[key].includes(x)) && (key !== "common.weekdays" || v.split(",").length === 7));

// settings → { 문구 이름: 바꾼 글 }. 한 묶음이 깨져도 나머지는 읽는다
export function readCopy(settings, groups = COPY_GROUPS) {
  const out = {};
  for (const g of groups) {
    let saved = null; try { saved = JSON.parse(settings?.[g] || "null"); } catch { /* 기본 글 */ }
    if (saved && typeof saved === "object") for (const [k, v] of Object.entries(saved)) if (own(COPY, k) && groupOf(k) === g && okValue(k, v)) out[k] = v;
  }
  return out;
}
// 바꾼 글 묶음 → 문구를 꺼내는 함수. 요청마다 따로 만들어 쓰는 서버(챗봇)용
export function copyOf(saved = {}) {
  const get = (key) => { const k = keyOf(key); if (!own(COPY, k)) throw new Error(`없는 문구: ${key}`); return own(saved, k) && okValue(k, saved[k]) ? saved[k] : COPY[k]; };
  const t = (key, vars) => { const v = get(key); return vars ? fill(v, vars) : v; };
  t.list = get;
  return t;
}
// 화면(브라우저)에서는 하나만 두고 같이 쓴다. 서버에서는 setCopy를 부르지 않으므로 늘 기본 글이다
let now = copyOf(), key = "{}";
export function setCopy(saved = {}) { const next = JSON.stringify(saved); if (next === key) return false; key = next; now = copyOf(saved); return true; }
export const t = (k, vars) => now(k, vars);
export const list = (k) => now.list(k);

// 등급의 안쪽 이름(실버…)은 단가·예약과 묶여 바뀌지 않는다. 화면에 보이는 이름만 바뀐다
const TIER_KEYS = { 실버: "tier.name", 골드: "tier.name_2", 다이아: "tier.name_3", 레드: "tier.name_4", 블랙: "tier.name_5" };
export const tierName = (name, tt = t) => (own(TIER_KEYS, name ?? "") ? tt(TIER_KEYS[name]) : name);
export const weekday = (date, tt = t) => tt("common.weekdays").split(",")[new Date(date).getUTCDay()].trim();

// "[예약현황](/reservation)에서"처럼 사이트 안 링크가 든 글 → 조각. 사이트 밖 주소는 글자로만 남긴다
export const LINK = /\[([^\]\n]+)\]\((\/(?!\/)[\w\-/#]*)\)/g;
export function linkParts(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(LINK)) { if (m.index > at) out.push({ text: text.slice(at, m.index) }); out.push({ text: m[1], href: m[2] }); at = m.index + m[0].length; }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

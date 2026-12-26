// MVP혜택 화면에서 등급 5개를 뺀 나머지 글(mvp_text)을 다룬다. 등급별 내용과 화면 조립은 mvp-tiers.js
// - 관리자가 저장한 문구가 HTML(<div>, <ul> 등 허용한 태그)이면 정화해서 그대로 쓰고,
// - 예전 텍스트 형식([실버] 30만 캐시 / · 항목 / [모든 등급 공통] ...)이면 읽어서 HTML로 바꾼다.
// 문서 객체를 쓰지 않는다 — node --test에서도 그대로 불러 쓸 수 있게 순수 함수만 둔다.
import { t as tt } from "./copy.js";
export const MVP_QUOTE_HREF = "/#quote";
export const MVP_CONTACT_HREF = "/contact";
export const MVP_MAX = 20000; // 설정 저장 글자 수 상한

// 등급 카드를 뺀 나머지 글의 기본 템플릿. 등급별 내용은 mvp-tiers.js가 맡는다(#T-22). 관리자 화면 '기본 템플릿 불러오기'가 이 값을 넣는다
export const MVP_TEMPLATE = `<p class="mvp-lead">나에게 맞는 MVP 등급, 한눈에 확인하세요. (최근 13주 동안 메이플ID에서 사용한 넥슨캐시 기준)</p>
<section class="mvp-info-grid">
  <div class="mvp-info-box">
    <h3>모든 등급 공통</h3>
    <ul class="mvp-list">
      <li>프리미엄 텔레포트 상시 제공</li>
      <li>사망 패널티 면제, 제자리 부활</li>
      <li>메이플 옥션 판매·구매 슬롯 20칸 추가</li>
      <li>MVP 무한 엘릭서, 등급별 칭호와 훈장</li>
    </ul>
  </div>
  <div class="mvp-info-box">
    <h3>꼭 확인해 주세요</h3>
    <ul class="mvp-list">
      <li>주간 혜택 수량은 매주 목요일 0시에 초기화됩니다.</li>
      <li>최근 13주 사용 금액이 기준보다 적어지면 등급이 내려갈 수 있습니다.</li>
      <li>청약철회 가능 아이템은 캐시보관함에서 인벤토리로 옮겨야 반영됩니다.</li>
      <li>스타포스 할인은 17성까지 적용되며, 슈페리얼 아이템은 제외됩니다.</li>
    </ul>
  </div>
</section>
<div class="mvp-note-foot"><span>2026년 12월 24일 넥슨 공식 가이드 기준 · 혜택은 넥슨 정책에 따라 바뀔 수 있습니다.</span></div>
<div class="mvp-cta-row">
  <a class="mvp-btn-p" href="${MVP_QUOTE_HREF}">내 등급 견적 보기 →</a>
  <a class="mvp-btn-g" href="${MVP_CONTACT_HREF}">카카오톡으로 문의하기</a>
</div>`;

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const TONES = { 실버: "silver", 골드: "gold", 다이아: "diamond", 레드: "red", 블랙: "black" };
const RECS = { 강화: "강화 추천", 숙제: "숙제 추천", 사냥: "사냥 추천" };
const DEFAULT_PILL = { 실버: "입문", 골드: "성장 편의" };
// 이 문구는 넣지 않는다 (2026-12-24 사용자 지시: 시안에서 삭제)
const BANNED = /(?:제휴한\s*)?공식\s*서비스가\s*아닙니다/;

const recKey = (rec) => (/강화/.test(rec) ? "강화" : /숙제/.test(rec) ? "숙제" : /사냥/.test(rec) ? "사냥" : "");

// 예전 텍스트 형식 → 카드 데이터
export function parseMvp(text) {
  const out = { lead: [], tiers: [], common: null, notice: null, foot: "", ctaLead: "" };
  let cur = null, kind = "", group = null;
  const bullet = /^\s*[·•\-*]\s+(.*)$/;
  for (const raw of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line || BANNED.test(line)) continue;
    const head = line.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (head) {
      const name = head[1].trim(), rest = head[2].trim(), flat = name.replace(/\s+/g, "");
      if (/공통/.test(flat)) { out.common = { title: name, items: [] }; cur = out.common; kind = "common"; }
      else if (/(확인|유의|주의)/.test(flat)) { out.notice = { title: name, items: [] }; cur = out.notice; kind = "notice"; }
      else {
        const parts = rest.split(/\s*[·•]\s*/).filter(Boolean);
        cur = { name, cash: parts.shift() ?? "", rec: parts.join(" · "), sub: "", blocks: [] };
        out.tiers.push(cur); kind = "tier";
      }
      group = null;
      continue;
    }
    // 기준일·정책 고지 줄
    if (/공식\s*가이드|넥슨\s*정책|바뀔\s*수\s*있습니다|기준입니다/.test(line) && !bullet.test(line)) {
      out.foot = out.foot ? `${out.foot} ${line}` : line; continue;
    }
    // 카카오톡 문의 안내 줄 (버튼 위 문장)
    if (/카카오톡/.test(line) && /문의/.test(line) && !bullet.test(line)) {
      out.ctaLead = out.ctaLead ? `${out.ctaLead} ${line}` : line; continue;
    }
    const g = line.match(/^#{1,3}\s*(.+)$/);
    if (g) { if (kind === "tier") { group = { title: g[1].trim(), items: [] }; cur.blocks.push(group); } continue; }
    const b = line.match(bullet);
    if (b) {
      const item = b[1].trim();
      if (kind === "tier") { if (!group) { group = { title: "", items: [] }; cur.blocks.push(group); } group.items.push(item); }
      else if (cur) cur.items.push(item);
      else out.lead.push(item);
      continue;
    }
    if (kind === "tier" && !cur.sub && !cur.blocks.length) { cur.sub = line; continue; }
    if (cur) { if (kind === "tier") { if (!group) { group = { title: "", items: [] }; cur.blocks.push(group); } group.items.push(line); } else cur.items.push(line); continue; }
    out.lead.push(line);
  }
  for (const t of out.tiers) {
    t.tone = TONES[t.name] ?? "soft";
    t.recKey = recKey(t.rec);
    t.pill = t.recKey ? RECS[t.recKey] : (DEFAULT_PILL[t.name] ?? "");
    if (t.tone === "black") t.pill = t.pill ? `최고 등급 · ${t.pill}` : "최고 등급";
  }
  return out;
}

const list = (items) => `<ul class="mvp-list">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

export function ctaHtml(lead = "") {
  return `${lead ? `<p class="mvp-cta-lead">${esc(lead)}</p>\n` : ""}<div class="mvp-cta-row">
  <a class="mvp-btn-p" href="${MVP_QUOTE_HREF}">${esc(tt("mvp.cta"))}</a>
  <a class="mvp-btn-g" href="${MVP_CONTACT_HREF}">${esc(tt("mvp.cta_2"))}</a>
</div>`;
}

// 파싱한 데이터 → 등급 카드를 뺀 나머지 HTML
export function mvpToHtml(d) {
  const h = [];
  if (d.lead.length) h.push(d.lead.map((l) => `<p class="mvp-lead">${esc(l)}</p>`).join("\n"));
  const boxes = [d.common, d.notice].filter((b) => b && b.items.length);
  if (boxes.length) h.push(`<section class="mvp-info-grid">\n${boxes.map((b) => `  <div class="mvp-info-box">
    <h3>${esc(b.title)}</h3>
    ${list(b.items)}
  </div>`).join("\n")}\n</section>`);
  if (d.foot) h.push(`<div class="mvp-note-foot"><span>${esc(d.foot)}</span></div>`);
  h.push(ctaHtml(d.ctaLead));
  return h.join("\n");
}

const HTML_TAG = /<(?:div|section|article|ul|ol|li|p|h[1-6]|span|strong|em|b|i|br|hr|a|img|style|table|thead|tbody|tr|td|th|dl|dt|dd|figure|figcaption)\b[^>]*>/i;
export const isMvpHtml = (text) => HTML_TAG.test(String(text ?? ""));

// 관리자가 쓴 HTML은 허용한 태그와 속성만 남긴다(#T-26). 나쁜 것을 찾아 지우는 방식은 새 수법을 놓치므로 쓰지 않는다. CSP와 이중 방어
const TAGS = new Set("div section article header footer ul ol li p h2 h3 h4 h5 h6 span strong em b i u s small br hr a img table thead tbody tr td th dl dt dd figure figcaption blockquote".split(" "));
const DROP = /<(script|style|iframe|object|embed|template|svg|math|noscript|textarea|select|title|xmp|noembed|noframes|plaintext)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const ATTRS = { class: /^[\w\- ]{0,200}$/, alt: /^[^<>]{0,200}$/, width: /^\d{1,4}$/, height: /^\d{1,4}$/ };
const HREF = /^(?:\/(?![/\\])[\w\-./?=&#%]*|#[\w-]*|https:\/\/pf\.kakao\.com\/[\w\-./?=&#%]*)$/, SRC = /^\/(?:assets|img)\/(?!.*\.\.)[\w\-./]+$/;
const decode = (v) => v.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|quot|lt|gt|apos|colon|tab|newline));?/gi, (m, h, d, n) => (n ? { amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", colon: ":", tab: "", newline: "" }[n.toLowerCase()] : (() => { try { return String.fromCodePoint(h ? parseInt(h, 16) : +d); } catch { return ""; } })()));
export function sanitizeMvpHtml(html) {
  let s = String(html ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "").replace(DROP, "");
  s = s.replace(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|<(?![a-zA-Z/])|<\/?[^>]*$|</g, (m, close, name, rest) => {
    if (!name) return m === "<" ? "&lt;" : "";
    const tag = name.toLowerCase(); if (!TAGS.has(tag)) return "";
    if (close) return ["br", "hr", "img"].includes(tag) ? "" : `</${tag}>`;
    const kept = [];
    for (const [, k, a, b, c] of rest.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g)) {
      const key = k.toLowerCase(), v = decode(a ?? b ?? c ?? "").trim(), rule = key === "href" && tag === "a" ? HREF : key === "src" && tag === "img" ? SRC : Object.hasOwn(ATTRS, key) ? ATTRS[key] : null;
      if (rule?.test(v) && !kept.some((x) => x.startsWith(` ${key}=`))) kept.push(` ${key}="${esc(v)}"`);
    }
    return `<${tag}${kept.join("")}>`;
  });
  // 어떤 형식으로 저장돼 있어도 이 문장은 화면에 내보내지 않는다 (줄 단위로 제거)
  return s.replace(/[^\n<>]*(?:제휴한\s*)?공식\s*서비스가\s*아닙니다\.?[^\n<>]*/g, "").trim();
}

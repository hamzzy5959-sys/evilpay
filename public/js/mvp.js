// /mvp 화면과 /admin 미리보기가 함께 쓰는 MVP혜택 렌더러.
// - 관리자가 저장한 문구가 HTML(<div>, <ul>, <style> 포함)이면 정화해서 그대로 그리고,
// - 예전 텍스트 형식([실버] 30만 캐시 / · 항목 / [모든 등급 공통] ...)이면 카드 HTML로 바꾼다.
// 문서 객체를 쓰지 않는다 — node --test에서도 그대로 불러 쓸 수 있게 순수 함수만 둔다.
export const MVP_QUOTE_HREF = "/#quote";
export const MVP_CONTACT_HREF = "/contact";
export const MVP_MAX = 20000; // PUT /api/admin/settings 글자 수 상한

// 시안(가독성 개선) 그대로의 기본 템플릿. /admin '시안 기본 템플릿 불러오기'가 이 값을 넣는다
export const MVP_TEMPLATE = `<p class="mvp-lead">나에게 맞는 MVP 등급, 한눈에 확인하세요. (최근 13주 동안 메이플ID에서 사용한 넥슨캐시 기준)</p>
<section class="mvp-rec-grid" aria-label="추천 등급">
  <article class="mvp-rec-card">
    <div class="mvp-rec-tag">강화하는 분 추천</div>
    <div class="mvp-rec-title mvp-t-diamond">다이아 · 90만 캐시</div>
    <div class="mvp-rec-desc">스타포스 최대 10% 할인이 여기서부터 시작돼요.</div>
  </article>
  <article class="mvp-rec-card">
    <div class="mvp-rec-tag">매일 숙제하는 분 추천</div>
    <div class="mvp-rec-title mvp-t-red">레드 · 150만 캐시</div>
    <div class="mvp-rec-desc">몬스터파크·심볼 일일 퀘스트 무료 퀵패스 시작!</div>
  </article>
  <article class="mvp-rec-card">
    <div class="mvp-rec-tag">사냥 많이 하는 분 추천</div>
    <div class="mvp-rec-title mvp-t-black">블랙 · 250만 캐시</div>
    <div class="mvp-rec-desc">경험치 5배 쿠폰과 블랙 전용 장신구 3종 제공</div>
  </article>
</section>
<section class="mvp-tier-grid" aria-label="등급별 혜택">
  <article class="mvp-tier-card">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-silver">실버 <span class="mvp-cash">· 30만 캐시</span></div>
      <span class="mvp-pill">입문</span>
    </div>
    <div class="mvp-tier-sub">처음 시작하는 MVP</div>
    <div class="mvp-cols">
      <div class="mvp-grp">
        <div class="mvp-grp-title">매주 받는 혜택</div>
        <ul class="mvp-list">
          <li>경험치 3배 쿠폰 5개 · 추가경험치 50% 쿠폰 5개</li>
          <li>슈퍼파워 버프 5개 · MVP 리조트 1시간 30분</li>
        </ul>
      </div>
      <div class="mvp-grp">
        <div class="mvp-grp-title">상시 혜택</div>
        <ul class="mvp-list">
          <li>스타포스 비용 3% 할인 · 옥션 판매 수수료 3%</li>
        </ul>
      </div>
    </div>
  </article>
  <article class="mvp-tier-card">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-gold">골드 <span class="mvp-cash">· 60만 캐시</span></div>
      <span class="mvp-pill">성장 편의</span>
    </div>
    <div class="mvp-tier-sub">성장 편의 기능이 열리는 등급</div>
    <div class="mvp-cols">
      <div class="mvp-grp">
        <div class="mvp-grp-title">매주 · 유지 혜택</div>
        <ul class="mvp-list">
          <li>경험치 3배 7개 · 추가 50% 7개 · 슈퍼파워 7개</li>
          <li>희미한 솔 에르다의 기운 250개 · 리조트 3시간</li>
          <li>혈맹의 반지 (등급 유지 중 사용)</li>
        </ul>
      </div>
      <div class="mvp-grp">
        <div class="mvp-grp-title">상시 혜택</div>
        <ul class="mvp-list">
          <li>스타포스 5% 할인 · 옥션 수수료 3% · 주흔 피버타임</li>
          <li>잠재·추옵 3회 재설정 · 어빌리티 3회 고급 재설정</li>
        </ul>
      </div>
    </div>
  </article>
  <article class="mvp-tier-card">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-diamond">다이아 <span class="mvp-cash">· 90만 캐시</span></div>
      <span class="mvp-pill">강화 추천</span>
    </div>
    <div class="mvp-tier-sub">스타포스 최대 할인 10%를 받는 첫 등급</div>
    <div class="mvp-cols">
      <div class="mvp-grp">
        <div class="mvp-grp-title">매주 · 유지 혜택</div>
        <ul class="mvp-list">
          <li>경험치 3배 10개 · 추가 50% 10개 · 슈퍼파워 10개</li>
          <li>희미한 솔 에르다의 기운 750개 · 리조트 6시간</li>
          <li>혈맹의 반지 · 경험치 부스트 링(15%)</li>
        </ul>
      </div>
      <div class="mvp-grp">
        <div class="mvp-grp-title">상시 혜택</div>
        <ul class="mvp-list">
          <li>스타포스 비용 10% 할인 (17성까지)</li>
          <li>골드 상시 혜택 모두 포함</li>
        </ul>
      </div>
    </div>
  </article>
  <article class="mvp-tier-card">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-red">레드 <span class="mvp-cash">· 150만 캐시</span></div>
      <span class="mvp-pill">숙제 추천</span>
    </div>
    <div class="mvp-tier-sub">무료 퀵패스가 시작되는 등급</div>
    <div class="mvp-cols">
      <div class="mvp-grp">
        <div class="mvp-grp-title">매주 · 무료 퀵패스</div>
        <ul class="mvp-list">
          <li>다이아 쿠폰 + 4배 쿠폰 14개 · 추가 70% 쿠폰 14개</li>
          <li>슈퍼파워 14개 · 솔 에르다 1,250개 · 리조트 12시간</li>
          <li>몬파 매일 7회 · 심볼 일퀘 매일 15회 · 에픽던전 주 1회</li>
        </ul>
      </div>
      <div class="mvp-grp">
        <div class="mvp-grp-title">유지 · 상시 혜택</div>
        <ul class="mvp-list">
          <li>혈맹의 반지 · 부스트 링(15%) · MVP 의자·명찰/말풍선</li>
          <li>스타포스 10% 할인 등 다이아 상시 혜택 포함</li>
        </ul>
      </div>
    </div>
  </article>
  <article class="mvp-tier-card is-black">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-black">블랙 <span class="mvp-cash">· 250만 캐시</span></div>
      <span class="mvp-pill">최고 등급 · 사냥 추천</span>
    </div>
    <div class="mvp-tier-sub">경험치 혜택을 가장 크게 받는 최고 등급 (250만 초과분 최대 1,000만 캐시 자동 이월)</div>
    <div class="mvp-cols">
      <div class="mvp-grp">
        <div class="mvp-grp-title">매주 받는 혜택</div>
        <ul class="mvp-list">
          <li>경험치 3배 10개 · 4배 14개 · <strong>5배 쿠폰 2개</strong></li>
          <li>추가경험치 50% 10개 · 70% 쿠폰 28개 · 70% 기상효과 10개</li>
          <li>슈퍼파워 버프 28개 · 몬파 핸즈 이용권(1시간) 1개</li>
          <li>희미한 솔 에르다의 기운 2,500개 · MVP 리조트 20시간</li>
        </ul>
      </div>
      <div class="mvp-grp">
        <div class="mvp-grp-title">전용 아이템 · 무료 퀵패스 · 상시</div>
        <ul class="mvp-list">
          <li>블랙 전용 혈맹의 반지 · 부스트링(30%) · 정령의 펜던트(60%)</li>
          <li>무료 퀵패스: 몬파 매일 14회 · 심볼 일퀘 매일 30회 · 에픽던전 주 3회</li>
          <li>MVP 리조트·VIP 사우나 2배속 · MVP 의자·명찰/말풍선</li>
          <li>다이아 상시 혜택 모두 포함 (스타포스 10% 할인 등)</li>
        </ul>
      </div>
    </div>
  </article>
</section>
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
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const TONES = { 실버: "silver", 골드: "gold", 다이아: "diamond", 레드: "red", 블랙: "black" };
const RECS = {
  강화: { tag: "강화하는 분 추천", pill: "강화 추천", desc: "스타포스 최대 10% 할인이 여기서부터 시작돼요." },
  숙제: { tag: "매일 숙제하는 분 추천", pill: "숙제 추천", desc: "몬스터파크·심볼 일일 퀘스트 무료 퀵패스 시작!" },
  사냥: { tag: "사냥 많이 하는 분 추천", pill: "사냥 추천", desc: "경험치 5배 쿠폰과 블랙 전용 장신구 3종 제공" },
};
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
    t.pill = t.recKey ? RECS[t.recKey].pill : (DEFAULT_PILL[t.name] ?? "");
    if (t.tone === "black") t.pill = t.pill ? `최고 등급 · ${t.pill}` : "최고 등급";
  }
  return out;
}

const list = (items) => `<ul class="mvp-list">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

function tierHtml(t) {
  const cols = t.blocks.filter((b) => b.items.length).map((b) => `      <div class="mvp-grp">
${b.title ? `        <div class="mvp-grp-title">${esc(b.title)}</div>\n` : ""}        ${list(b.items)}
      </div>`).join("\n");
  return `  <article class="mvp-tier-card${t.tone === "black" ? " is-black" : ""}">
    <div class="mvp-tier-head">
      <div class="mvp-tier-badge mvp-t-${t.tone}">${esc(t.name)}${t.cash ? ` <span class="mvp-cash">· ${esc(t.cash)}</span>` : ""}</div>
      ${t.pill ? `<span class="mvp-pill">${esc(t.pill)}</span>` : ""}
    </div>
    ${t.sub ? `<div class="mvp-tier-sub">${esc(t.sub)}</div>\n    ` : ""}${cols ? `<div class="mvp-cols">\n${cols}\n    </div>` : ""}
  </article>`;
}

export function ctaHtml(lead = "") {
  return `${lead ? `<p class="mvp-cta-lead">${esc(lead)}</p>\n` : ""}<div class="mvp-cta-row">
  <a class="mvp-btn-p" href="${MVP_QUOTE_HREF}">내 등급 견적 보기 →</a>
  <a class="mvp-btn-g" href="${MVP_CONTACT_HREF}">카카오톡으로 문의하기</a>
</div>`;
}

// 파싱한 데이터 → 시안과 같은 카드 HTML
export function mvpToHtml(d) {
  const h = [];
  if (d.lead.length) h.push(d.lead.map((l) => `<p class="mvp-lead">${esc(l)}</p>`).join("\n"));
  const recs = d.tiers.filter((t) => t.recKey);
  if (recs.length) h.push(`<section class="mvp-rec-grid" aria-label="추천 등급">\n${recs.map((t) => {
    const r = RECS[t.recKey];
    return `  <article class="mvp-rec-card">
    <div class="mvp-rec-tag">${esc(r.tag)}</div>
    <div class="mvp-rec-title mvp-t-${t.tone}">${esc(t.name)}${t.cash ? ` · ${esc(t.cash)}` : ""}</div>
    <div class="mvp-rec-desc">${esc(r.desc)}</div>
  </article>`;
  }).join("\n")}\n</section>`);
  if (d.tiers.length) h.push(`<section class="mvp-tier-grid" aria-label="등급별 혜택">\n${d.tiers.map(tierHtml).join("\n")}\n</section>`);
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

// 관리자가 직접 쓸 수 있는 HTML은 살리되 실행 코드는 걷어낸다 (CSP와 이중 방어)
export function sanitizeMvpHtml(html) {
  let s = String(html ?? "");
  s = s.replace(/<(script|iframe|object|embed|link|meta|base|form|template|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  s = s.replace(/<\/?(?:script|iframe|object|embed|link|meta|base|form|input|button|textarea|select|option|svg|math)\b[^>]*\/?>/gi, "");
  s = s.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s = s.replace(/\b(href|src|xlink:href|action|formaction|poster)\s*=\s*(["']?)\s*(?:javascript|vbscript|data)\s*:[^"'\s>]*\2/gi, (m, attr, q) => `${attr}=${q}#${q}`);
  s = s.replace(/@import\b[^;]*;?/gi, "");
  s = s.replace(/expression\s*\(/gi, "(");
  s = s.replace(/url\s*\(\s*["']?\s*(?:javascript|vbscript|data):[^)]*\)/gi, "none");
  // 어떤 형식으로 저장돼 있어도 이 문장은 화면에 내보내지 않는다 (줄 단위로 제거)
  s = s.replace(new RegExp(`[^\\n<>]*(?:제휴한\\s*)?공식\\s*서비스가\\s*아닙니다\\.?[^\\n<>]*`, "g"), "");
  return s.trim();
}

// 저장된 문구(HTML 또는 예전 텍스트) → 화면에 넣을 HTML
export function renderMvp(text) {
  const t = String(text ?? "").trim();
  if (!t) return "";
  return isMvpHtml(t) ? sanitizeMvpHtml(t) : mvpToHtml(parseMvp(t));
}

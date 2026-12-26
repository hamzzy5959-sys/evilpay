// /mvp 등급 5개의 캐릭터·말풍선·대표 아이템·상세 혜택. 손님 화면, 관리자 화면, 저장 API가 같이 쓴다 (#T-22)
// 저장 위치는 settings의 mvp_json(JSON 문자열). 등급 카드 말고 나머지 글(머리말·공통·유의사항·기준일·버튼)은 예전처럼 mvp_text가 맡는다
// 문서 객체를 쓰지 않는다. 화면 동작(구간 전환·자동 순환)은 mvp-stage.js
import { t as tt, tierName } from "./copy.js";
import { esc, isMvpHtml, parseMvp, sanitizeMvpHtml, mvpToHtml, MVP_TEMPLATE } from "./mvp.js";

export const MVP_LIMIT = { who: 20, line: 200, pill: 20, sub: 100, icon: 16, item: 30, desc: 120, chip: 30, chips: 4, title: 30, row: 120, rows: 12, groups: 4 };
// 등급 이름·순서·색은 고정이다. 구간 금액은 단가 탭의 필요 충전 금액을 따른다
export const MVP_TIERS = [
  { name: "실버", tone: "silver", cash: 300000, img: "/assets/tier_silver.webp" },
  { name: "골드", tone: "gold", cash: 600000, img: "/assets/tier_gold.webp" },
  { name: "다이아", tone: "diamond", cash: 900000, img: "/assets/tier_dia.webp" },
  { name: "레드", tone: "red", cash: 1500000, img: "/assets/tier_red.webp" },
  { name: "블랙", tone: "black", cash: 2500000, img: "/assets/tier_black.webp" },
];
// img가 빈 문자열이면 위의 기본 치비, 아니면 관리자가 올린 사진 이름(/img/…)
export const MVP_DEFAULT = [
  { img: "", who: "다정한 실버 메이드", line: "어서 오세요, MVP는 처음이시죠? 제가 하나씩 챙겨 드릴게요. 매주 경험치 3배 쿠폰 5개와 슈퍼파워 버프 5개, 리조트 1시간 30분부터 천천히 시작해요.",
    pill: "입문", sub: "처음 시작하는 MVP",
    icon: "🎫", item: "경험치 3배 쿠폰", desc: "매주 5개씩 받는 첫 성장 선물이에요. 시작 등급부터 바로 드려요.", chips: ["✨ 추가경험치 50% 쿠폰 5개", "🏝️ MVP 리조트 1시간 30분"],
    groups: [
      { title: "매주 받는 혜택", items: ["경험치 3배 쿠폰 5개 · 추가경험치 50% 쿠폰 5개", "슈퍼파워 버프 5개 · MVP 리조트 1시간 30분"] },
      { title: "상시 혜택", items: ["스타포스 비용 3% 할인 · 옥션 판매 수수료 3%"] }] },
  { img: "", who: "윙크 골드 냥이", line: "찡긋! 여기부터 성장이 확 편해진다냥. 솔 에르다의 기운 250개에 혈맹의 반지, 잠재·추옵 3회 재설정까지 몽땅 챙겨 가라냥~",
    pill: "성장 편의", sub: "성장 편의 기능이 열리는 등급",
    icon: "💍", item: "혈맹의 반지", desc: "등급을 유지하는 동안 쭉 끼는 반지다냥. 골드부터 열려요!", chips: ["🔮 솔 에르다의 기운 250개", "⭐ 스타포스 5% 할인"],
    groups: [
      { title: "매주 · 유지 혜택", items: ["경험치 3배 7개 · 추가 50% 7개 · 슈퍼파워 7개", "희미한 솔 에르다의 기운 250개 · 리조트 3시간", "혈맹의 반지 (등급 유지 중 사용)"] },
      { title: "상시 혜택", items: ["스타포스 5% 할인 · 옥션 수수료 3% · 주흔 피버타임", "잠재·추옵 3회 재설정 · 어빌리티 3회 고급 재설정"] }] },
  { img: "", who: "톡톡 오르카 토끼", line: "짠! 강화할 사람, 손! 스타포스 10% 할인(17성까지)이 여기서 딱 열려. 경험치 15% 부스트 링도 톡! 끼고 깡충 뛰어 보자!",
    pill: "강화 추천", sub: "스타포스 최대 할인 10%를 받는 첫 등급",
    icon: "💎", item: "경험치 부스트 링 (15%)", desc: "끼기만 하면 경험치가 톡톡! 강화 비용 10% 할인도 이 등급부터야.", chips: ["⭐ 스타포스 10% 할인 (17성까지)", "🔮 솔 에르다의 기운 750개"],
    groups: [
      { title: "매주 · 유지 혜택", items: ["경험치 3배 10개 · 추가 50% 10개 · 슈퍼파워 10개", "희미한 솔 에르다의 기운 750개 · 리조트 6시간", "혈맹의 반지 · 경험치 부스트 링(15%)"] },
      { title: "상시 혜택", items: ["스타포스 비용 10% 할인 (17성까지)", "골드 상시 혜택 모두 포함"] }] },
  { img: "", who: "도도한 로즈 악마", line: "흥, 아직도 숙제를 직접 해? 몬파 매일 7회, 심볼 일퀘 매일 15회는 무료 퀵패스로 넘겨. 스타포스 10% 할인도 당연히 네 몫이고.",
    pill: "숙제 추천", sub: "무료 퀵패스가 시작되는 등급",
    icon: "⚡", item: "무료 퀵패스", desc: "매일 하는 숙제는 퀵패스에 맡겨. 귀한 시간은 네가 쓰고 싶은 데 써.", chips: ["🔥 경험치 4배 쿠폰 14개", "🌹 스타포스 10% 할인"],
    groups: [
      { title: "매주 · 무료 퀵패스", items: ["다이아 쿠폰 + 4배 쿠폰 14개 · 추가 70% 쿠폰 14개", "슈퍼파워 14개 · 솔 에르다 1,250개 · 리조트 12시간", "몬파 매일 7회 · 심볼 일퀘 매일 15회 · 에픽던전 주 1회"] },
      { title: "유지 · 상시 혜택", items: ["혈맹의 반지 · 부스트 링(15%) · MVP 의자·명찰/말풍선", "스타포스 10% 할인 등 다이아 상시 혜택 포함"] }] },
  { img: "", who: "시크한 고스로리 블랙", line: "……끝까지 왔네. 5배 쿠폰 2개, 부스트링 30%, 정령의 펜던트 60%. 퀵패스는 몬파 14회, 심볼 30회. 고민할 것 없어. 전부 네 거야.",
    pill: "최고 등급 · 사냥 추천", sub: "경험치 혜택을 가장 크게 받는 최고 등급 (250만 초과분 최대 1,000만 캐시 자동 이월)",
    icon: "👑", item: "정령의 펜던트 (60%)", desc: "블랙에게만 허락된 장신구. 설명은 이걸로 충분해.", chips: ["🖤 경험치 5배 쿠폰 2개", "⚡ 몬파 퀵패스 매일 14회"],
    groups: [
      { title: "매주 받는 혜택", items: ["경험치 3배 10개 · 4배 14개 · 5배 쿠폰 2개", "추가경험치 50% 10개 · 70% 쿠폰 28개 · 70% 기상효과 10개", "슈퍼파워 버프 28개 · 몬파 핸즈 이용권(1시간) 1개", "희미한 솔 에르다의 기운 2,500개 · MVP 리조트 20시간"] },
      { title: "전용 아이템 · 무료 퀵패스 · 상시", items: ["블랙 전용 혈맹의 반지 · 부스트링(30%) · 정령의 펜던트(60%)", "무료 퀵패스: 몬파 매일 14회 · 심볼 일퀘 매일 30회 · 에픽던전 주 3회", "MVP 리조트·VIP 사우나 2배속 · MVP 의자·명찰/말풍선", "다이아 상시 혜택 모두 포함 (스타포스 10% 할인 등)"] }] },
];

const str = (v) => (typeof v === "string" ? v.trim() : "");
const lines = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const IMG = /^[0-9a-f]{32}\.(webp|jpg|png)$/;
const cleanOne = (t) => ({ ...Object.fromEntries(["img", "who", "line", "pill", "sub", "icon", "item", "desc"].map((k) => [k, str(t?.[k])])), chips: lines(t?.chips),
  groups: (Array.isArray(t?.groups) ? t.groups : []).map((g) => ({ title: str(g?.title), items: lines(g?.items) })).filter((g) => g.title || g.items.length) });
export const cleanMvp = (list) => list.map(cleanOne);

// 문제가 없으면 null, 있으면 { error, index }
export function checkMvp(list) {
  if (!Array.isArray(list) || list.length !== MVP_TIERS.length) return { error: "MVP 등급은 5개여야 합니다." };
  const L = MVP_LIMIT;
  for (const [index, raw] of list.entries()) {
    const t = cleanOne(raw), bad = (error) => ({ error: `MVP ${MVP_TIERS[index].name}: ${error}`, index });
    if (t.img && !IMG.test(t.img)) return bad("캐릭터 사진을 다시 올려 주세요.");
    for (const [k, name] of [["who", "말풍선 이름"], ["line", "말풍선 설명"], ["item", "대표 아이템 이름"]]) if (!t[k]) return bad(`${name}을 입력하세요.`);
    for (const [k, name] of [["who", "말풍선 이름"], ["line", "말풍선 설명"], ["pill", "추천 표시"], ["sub", "한 줄 소개"], ["icon", "아이콘"], ["item", "대표 아이템 이름"], ["desc", "대표 아이템 설명"]]) if (t[k].length > L[k]) return bad(`${name}은 ${L[k]}자까지 쓸 수 있습니다.`);
    if (t.chips.length > L.chips || t.chips.some((c) => c.length > L.chip)) return bad(`혜택 칩은 ${L.chips}개까지, 하나에 ${L.chip}자까지 쓸 수 있습니다.`);
    if (t.groups.length > L.groups) return bad(`상세 혜택 묶음은 ${L.groups}개까지 만들 수 있습니다.`);
    for (const g of t.groups) {
      if (!g.items.length) return bad(`'${g.title}' 묶음의 혜택을 한 줄 이상 입력하세요.`);
      if (g.title.length > L.title || g.items.length > L.rows || g.items.some((x) => x.length > L.row)) return bad(`상세 혜택은 제목 ${L.title}자, 묶음마다 ${L.rows}줄, 한 줄에 ${L.row}자까지 쓸 수 있습니다.`);
    }
  }
  return null;
}

const plain = (html) => html.replace(/<[^>]*>/g, "").replace(/&(lt|gt|quot|#39|amp);/g, (m, k) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" })[k]).replace(/\s+/g, " ").trim();
const pick = (html, cls) => plain(html.match(new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</(?:div|span)>`))?.[1] ?? "");
// mvp_json을 아직 저장하지 않았으면, 관리자가 예전 편집기(mvp_text)에서 고쳐 둔 등급별 혜택을 이어받는다
function carried(text) {
  if (!isMvpHtml(text)) return parseMvp(text).tiers.map((t) => ({ name: t.name, pill: t.pill, sub: t.sub, groups: t.blocks }));
  return [...text.matchAll(/<article\b[^>]*\bmvp-tier-card\b[^>]*>([\s\S]*?)<\/article>/g)].map(([, card]) => ({
    name: pick(card, "mvp-tier-badge").split(/[\s·]/)[0], pill: pick(card, "mvp-pill"), sub: pick(card, "mvp-tier-sub"),
    groups: card.split(/<div class="mvp-grp">/).slice(1).map((g) => ({ title: pick(g, "mvp-grp-title"), items: [...g.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => plain(m[1])) })) }));
}
export function mvpTiersOf(s) {
  let list = null; try { list = JSON.parse(s.mvp_json || "null"); } catch { /* 기본값 */ }
  if (!checkMvp(list)) return cleanMvp(list);
  const old = carried(s.mvp_text ?? "");
  return cleanMvp(MVP_DEFAULT.map((d, i) => { const o = old.find((x) => x.name === MVP_TIERS[i].name); if (!o) return d;
    // 이어받은 글이 새 편집기의 글자 수 제한을 넘으면 저장이 막히므로 제한에 맞춘다
    const L = MVP_LIMIT, groups = o.groups.filter((g) => g.items.length).slice(0, L.groups).map((g) => ({ title: g.title.slice(0, L.title), items: g.items.slice(0, L.rows).map((x) => x.slice(0, L.row)) }));
    return { ...d, pill: (o.pill || d.pill).slice(0, L.pill), sub: (o.sub || d.sub).slice(0, L.sub), groups: groups.length ? groups : d.groups }; }));
}
// 저장 API용: JSON 문자열을 검사해 { value } 또는 { error }. 빈 문자열은 기본값으로 되돌리기
export function packMvp(json) {
  if (!json.trim()) return { value: "" };
  let list = null; try { list = JSON.parse(json); } catch { /* 아래에서 오류로 답한다 */ }
  const bad = checkMvp(list);
  return bad ? { error: bad.error } : { value: JSON.stringify(cleanMvp(list)) };
}
// 올린 사진 이름만 모은다(바꾼 사진을 저장소에서 지울 때 쓴다)
export const mvpImages = (json) => { try { const l = JSON.parse(json || "null"); return checkMvp(l) ? [] : cleanMvp(l).map((t) => t.img).filter(Boolean); } catch { return []; } };

// 화면에 그릴 값: 고정 정보 + 저장값 + 단가 탭의 구간 금액
export function mvpView(list, pricing = []) {
  return list.map((t, i) => { const base = MVP_TIERS[i], won = pricing.find((p) => p.name === base.name)?.target_amount || base.cash;
    return { ...t, name: base.name, shown: tierName(base.name), tone: base.tone, src: t.img ? `/img/${t.img}` : base.img, cash: `${(won / 1e4).toLocaleString("ko-KR")}만` }; });
}
const chibi = (t, more = "") => `<img src="${esc(t.src)}" alt=""${more}>`;

// 5등급의 말풍선·치비·아이템 카드를 모두 겹쳐 그리고 하나만 보인다. 등급이 바뀌어도 높이가 그대로라 아래 글이 밀리지 않는다
export function stageHtml(view, on = 0) {
  const cls = (i, name) => `${name}${i === on ? " is-on" : ""}`, each = (f) => view.map(f).join("");
  return `<section class="mvp-stage mvp-tone-${view[on].tone}" aria-label="${esc(tt("mvp.frame_8"))}">
<div class="mvp-steps" role="group" aria-label="${esc(tt("mvp.frame_7"))}">${each((t, i) => `<button type="button" class="mvp-step" data-step="${i}" aria-pressed="${i === on}"><b>${esc(t.shown)}</b><span>${esc(t.cash)}</span></button>`)}</div>
<div class="mvp-gauge" aria-hidden="true"><i style="width:${(on + 1) * 20}%"></i></div>
<div class="mvp-scene">
<div class="mvp-says">${each((t, i) => `<div class="${cls(i, "mvp-say")}" data-at="${i}"><b>${esc(t.who)}</b><p>${esc(t.line)}</p></div>`)}</div>
<div class="mvp-chibis" aria-hidden="true">${each((t, i) => `<div class="${cls(i, "mvp-chibi")}" data-at="${i}">${chibi(t)}</div>`)}</div>
<div class="mvp-items">${each((t, i) => `<div class="${cls(i, "mvp-item")}" data-at="${i}"><span class="mvp-tok" aria-hidden="true">${esc(tt("mvp.frame_4"))}</span>
<div class="mvp-item-head"><span>${esc(tt("mvp.frame_5", { 등급: t.shown }))}</span><span class="mvp-item-cash">${esc(tt("mvp.frame_6", { 금액: t.cash }))}</span></div>
<div class="mvp-item-main">${t.icon ? `<span class="mvp-item-icon" aria-hidden="true">${esc(t.icon)}</span>` : ""}<div><b>${esc(t.item)}</b>${t.desc ? `<p>${esc(t.desc)}</p>` : ""}</div></div>
${t.chips.length ? `<div class="mvp-chips">${t.chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>` : ""}</div>`)}</div>
</div>
<div class="mvp-stage-foot"><span class="mvp-hint">${esc(tt("mvp.frame_3"))}</span></div>
</section>`;
}
export const tierCardHtml = (t) => `<article class="mvp-tier-card${t.tone === "black" ? " is-black" : ""}">
<div class="mvp-tier-head"><h3 class="mvp-tier-badge mvp-t-${t.tone}">${esc(t.shown)} <span class="mvp-cash">· ${esc(tt("mvp.frame_6", { 금액: t.cash }))}</span></h3>${t.pill ? `<span class="mvp-pill">${esc(t.pill)}</span>` : ""}</div>
<div class="mvp-guide mvp-tone-${t.tone}">${chibi(t, ' loading="lazy"')}<div class="mvp-guide-say"><b>${esc(t.who)}</b><p>${esc(t.line)}</p></div></div>
${t.sub ? `<div class="mvp-tier-sub">${esc(t.sub)}</div>` : ""}
<div class="mvp-cols">${t.groups.map((g) => `<div class="mvp-grp">${g.title ? `<div class="mvp-grp-title">${esc(g.title)}</div>` : ""}<ul class="mvp-list">${g.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div>
</article>`;

// mvp_text에서 등급 카드·추천 카드를 뺀 나머지 글. 등급 카드가 있던 자리에 새 스테이지와 카드가 들어간다
// 나머지 글을 따로 쓰지 않았을 때의 맨 아래 버튼 두 개는 문구 칸(mvp.cta)을 따른다
const defaultRest = () => MVP_TEMPLATE.replace("내 등급 견적 보기 →", () => esc(tt("mvp.cta"))).replace("카카오톡으로 문의하기", () => esc(tt("mvp.cta_2")));
const block = (name) => new RegExp(`<section\\b[^>]*\\b${name}\\b[^>]*>[\\s\\S]*?</section>`, "i");
export function mvpRest(text) {
  const raw = String(text ?? "").trim() || defaultRest();
  const html = (isMvpHtml(raw) ? sanitizeMvpHtml(raw) : mvpToHtml({ ...parseMvp(raw), tiers: [] })).replace(block("mvp-rec-grid"), "")
    .replace(/<div class="mvp-info-box">(\s*<h3>[^<]*(?:확인|유의|주의)[^<]*<\/h3>[\s\S]*?<\/ul>)\s*<\/div>/, '<div class="mvp-info-box is-warn"><div>$1</div><img src="/assets/sd_think_qna.webp" alt="" width="330" height="408" loading="lazy"></div>');
  const grid = html.match(block("mvp-tier-grid")), at = grid ? grid.index : html.match(/^(?:\s*<p class="mvp-lead">[\s\S]*?<\/p>)*/)[0].length;
  return { head: html.slice(0, at), tail: html.slice(at + (grid?.[0].length ?? 0)) };
}
export function renderMvpPage(s, pricing) {
  const view = mvpView(mvpTiersOf(s), pricing), { head, tail } = mvpRest(s.mvp_text);
  return `${head}<h2 class="mvp-h2">${esc(tt("mvp.frame"))}</h2>${stageHtml(view)}<h2 class="mvp-h2">${esc(tt("mvp.frame_2"))}</h2><section class="mvp-tier-grid" aria-label="${esc(tt("mvp.frame_2"))}">${view.map(tierCardHtml).join("")}</section>${tail}`;
}

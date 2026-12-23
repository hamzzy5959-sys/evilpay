import { $, el, get, toast, ask, channels, frame } from "./common.js";
import { label } from "./rules.js";
import { splitForm, quoteLines } from "./quote.js";
import { agreeItems, checkApply, applyText } from "./apply-form.js";

let site, pricing, board, date = "", month = "", request = 0;

// 메인에서 쓴 신청서가 있으면 희망 일시를 넣은 신청서를, 견적만 있으면 견적을 붙인 문의 문구를 만든다
function slotText(when) {
  const plain = `${when} 예약 문의드립니다.`;
  if (!pricing) return plain;
  try {
    const saved = JSON.parse(sessionStorage.quote ?? "null");
    const q = saved && splitForm(pricing.tiers, pricing.cap, saved);
    if (!q || q.error) return plain;
    const a = checkApply(JSON.parse(sessionStorage.apply ?? "null"), q, pricing.cap, agreeItems(site.settings.agree_text));
    return a.error ? [plain, ...quoteLines(q)].join("\n") : applyText(q, a, when);
  } catch {
    return plain;
  }
}

const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const korean = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일(${"일월화수목금토"[new Date(d).getUTCDay()]})`;

// 이번 달부터 예약 가능한 마지막 달까지 월 버튼으로 열어 둔다
function drawCalendar() {
  const list = [], [y, m] = board.first.split("-").map(Number);
  for (let i = 0; iso(y, m - 1 + i, 1) <= board.last; i++) list.push(iso(y, m - 1 + i, 1).slice(0, 7));
  if (!list.includes(month)) month = date.slice(0, 7);
  $("#months").replaceChildren(...list.map((v) => {
    const b = el("button", { type: "button", textContent: `${+v.slice(5)}월`, onclick: () => { month = v; drawCalendar(); $("#months [aria-pressed=true]").focus(); } });
    b.setAttribute("aria-label", `${v.slice(0, 4)}년 ${+v.slice(5)}월`);
    b.setAttribute("aria-pressed", v === month);
    return b;
  }));
  const [cy, cm] = month.split("-").map(Number), count = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  $("#days").replaceChildren(...Array.from({ length: count }, (_, i) => {
    const d = iso(cy, cm - 1, i + 1);
    const b = el("button", { type: "button", textContent: i + 1, disabled: d < board.first || d > board.last,
      onclick: () => loadBoard(d).then(() => $("#days [aria-pressed=true]")?.focus()).catch((e) => toast(e.message)) });
    if (!i) b.style.gridColumnStart = new Date(d).getUTCDay() + 1;
    b.setAttribute("aria-label", korean(d));
    b.setAttribute("aria-pressed", d === date);
    return b;
  }));
}

// 예약 가능한 시간만 보여 준다. 잔여 수와 예약자는 서버에서도 내보내지 않는다
function drawSlots() {
  const open = board.slots.filter((s) => s.state === "open");
  $("#slotTitle").textContent = `${korean(date)} 예약 가능한 시간`;
  $("#inv").replaceChildren(...(open.length ? open.map((s) => el("button", {
    type: "button",
    className: "cell open",
    onclick: () => {
      const c = channels(site?.settings ?? {})[0];
      ask(slotText(label(s.date, s.time)), c?.url, c?.name);
    }
  }, el("b", { textContent: s.time }), el("span", { textContent: s.date === date ? "예약 가능" : `새벽 ${+s.date.slice(5, 7)}/${+s.date.slice(8)}` })))
    : [el("p", { className: "empty", textContent: "이 날짜에는 예약 가능한 시간이 없습니다. 다른 날짜를 골라 주세요." })]));
}

async function loadBoard(d = date) {
  const id = ++request, next = await get(`/api/status${d ? `?date=${d}` : ""}`);
  if (id !== request || JSON.stringify(next) === JSON.stringify(board)) return; // 늦게 온 응답, 바뀐 것 없는 새로고침은 건너뛴다
  const moved = next.date !== date || next.first !== board?.first || next.last !== board?.last;
  board = next;
  date = next.date;
  if (moved) drawCalendar();
  drawSlots();
}

Promise.all([get("/api/site"), get("/api/pricing")]).then(([s, p]) => {
  site = s; pricing = p;
  frame(s.settings);
}).catch(() => {});

loadBoard().catch(() => {
  $("#inv").replaceChildren(el("p", { className: "empty", textContent: "예약 현황을 불러오지 못했습니다. 새로고침해 주세요." }));
});

setInterval(() => { if (!document.hidden) loadBoard().catch(() => {}); }, 30e3);

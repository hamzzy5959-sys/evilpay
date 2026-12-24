import { $, el, get, toast, ask, channels, frame } from "./common.js";
import { kst, isDawn, slotLabel } from "./rules.js";
import { splitForm, quoteLines } from "./quote.js";
import { GIFTS, months, agreeItems, checkApply, moveMonth, applyText } from "./apply-form.js";

let site, pricing, board, date = "", month = "", request = 0;

// 시간을 누르면 문의 문구를 복사한다. 메인에서 쓴 신청서가 있으면 희망 일시를 넣은 신청서, 견적만 있으면 견적을 붙인 문구다.
// 신청 월과 고른 날짜의 달이 다르면 복사하지 않고 신청 월부터 고치게 한다
function pick(slot) {
  const when = slotLabel(slot.date, slot.time), plain = `${when} 예약 문의드립니다.`;
  let text = plain;
  try {
    const saved = pricing && JSON.parse(sessionStorage.quote ?? "null");
    const q = saved && splitForm(pricing.tiers, pricing.cap, saved);
    if (q && !q.error) {
      const f = JSON.parse(sessionStorage.apply ?? "null"), a = checkApply(f, q, pricing.cap, agreeItems(site.settings.agree_text));
      if (!a.error && f.month !== slot.date.slice(0, 7)) return askMonth(slot, when, f, q, a.month);
      text = a.error ? [plain, ...quoteLines(q)].join("\n") : applyText(q, a, when);
    }
  } catch { /* 저장이 막혔거나 값이 깨졌으면 시간만 넣어 문의한다 */ }
  send(text);
}

// 복사가 막힌 브라우저에서는 문구를 화면에 띄워 직접 복사하게 한다
async function send(text) {
  const c = channels(site?.settings ?? {})[0];
  if (await ask(text, c?.url, c?.name, "복사하지 못했어요. 화면의 문구를 직접 복사해 주세요.")) return;
  const box = el("textarea", { className: "apply-text", readOnly: true, rows: 12, value: text });
  box.setAttribute("aria-label", "복사할 문의 문구");
  popup("직접 복사해 주세요", el("p", { textContent: "자동으로 복사하지 못했습니다. 아래 문구를 길게 눌러 모두 복사한 뒤 카카오톡에 붙여 넣어 주세요." }), box,
    c ? el("a", { className: "btn", href: c.url, target: "_blank", rel: "noopener", textContent: `${c.name} 열기` }) : null);
  box.focus();
  box.select();
}

function askMonth(slot, when, f, q, before) {
  const after = months().find(([v]) => v === slot.date.slice(0, 7))[1];
  const inputs = GIFTS.map(([id, name]) => [id, name, el("input", { id, inputMode: "numeric", autocomplete: "off", maxLength: 5 })]);
  const note = el("p", { className: "split-note bad" });
  note.setAttribute("role", "alert");
  const form = el("form", { noValidate: true }, el("p", { textContent: `희망 일시는 ${when}인데 신청서의 신청 월은 ${before}입니다. 신청 월을 ${after}로 고치려면 그달에 이미 쓴 상품권을 다시 입력해 주세요.` }),
    el("fieldset", { className: "gifts" }, el("legend", { className: "fine", textContent: `${after}에 이미 쓴 상품권 (만 원, 없으면 0)` }),
      el("div", { className: "gift-row" }, ...inputs.map(([, name, input]) => el("label", {}, el("span", { textContent: name }), input)))),
    note, el("button", { className: "btn", textContent: "신청 월 고치고 복사" }));
  const close = popup("신청 월이 희망 일시와 다릅니다", form, el("a", { className: "btn alt", href: "/#quote", textContent: "견적 다시 쓰기" }));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const used = Object.fromEntries(inputs.map(([id, , input]) => [id, input.value]));
    const a = moveMonth(f, slot.date, used, q, pricing.cap, agreeItems(site.settings.agree_text));
    note.textContent = a.error ?? "";
    inputs.forEach(([id, , input]) => input.setAttribute("aria-invalid", a.field === id));
    if (a.error) return inputs.find(([id]) => id === a.field)?.[2].focus();
    try { sessionStorage.apply = JSON.stringify({ ...f, month: slot.date.slice(0, 7), used }); } catch { /* 저장이 막힌 브라우저 */ }
    close();
    send(applyText(q, a, when));
  });
}

// 제목과 닫기 버튼이 있는 팝업. 닫는 함수를 돌려준다
function popup(title, ...kids) {
  const d = el("dialog", { className: "slot-dialog" }), close = () => d.close();
  const h = el("h2", { id: "slotDialogTitle", textContent: title });
  d.setAttribute("aria-labelledby", h.id);
  d.append(el("div", {}, h, ...kids.filter(Boolean), el("button", { type: "button", className: "btn alt", textContent: "닫기", onclick: close })));
  d.addEventListener("close", () => d.remove());
  $("#pops").append(d);
  d.showModal();
  return close;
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
    onclick: () => pick(s)
  }, el("b", { textContent: s.time }), el("span", { textContent: isDawn(s.time) ? "새벽" : "예약 가능" })))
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

// 자정이 지나 고른 날짜가 어제가 되면 오늘로 넘어간다
setInterval(() => { if (!document.hidden) loadBoard(date < kst().slice(0, 10) ? "" : date).catch(() => {}); }, 30e3);

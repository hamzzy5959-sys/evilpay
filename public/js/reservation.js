import { $, el, won, get, toast, ask, channels, frame } from "./common.js";
import { label } from "./rules.js";
import { estimate } from "./quote.js";

let site, pricing, board, date = "";
const STATE = { full: "마감", closed: "휴무", past: "지난 시간" };

function savedQuoteText() {
  if (!pricing) return "";
  try {
    const q = JSON.parse(sessionStorage.quote ?? "null");
    if (!q) return "";
    const pay = q.pay || "voucher";
    const input = q.mode === "amount"
      ? { amount: (+String(q.amount || "").replace(/\D/g, "") || 0) * 1e4, payType: pay }
      : { target: q.tier, current: q.current || undefined, payType: pay };
    const r = estimate(pricing.tiers, pricing.cap, input);
    if (!r || r.error) return "";
    return `적용 등급: ${r.tier}\n필요 충전 금액: ${won(r.amount)}\n결제 방법: ${pay === "voucher" ? "상품권" : "현금"}\n예상 금액: ${won(r.total)}`;
  } catch {
    return "";
  }
}

function drawBoard() {
  $("#date").min = board.first;
  $("#date").max = board.last;
  $("#date").value = date = board.date;
  $("#prev").disabled = date <= board.first;
  $("#next").disabled = date >= board.last;

  $("#inv").replaceChildren(...board.slots.map((s) => {
    const open = s.state === "open";
    return el(open ? "button" : "div", {
      className: `cell ${s.state}`,
      ...(open && {
        type: "button",
        onclick: () => {
          const c = channels(site?.settings ?? {})[0];
          const extra = savedQuoteText();
          const text = extra ? `${label(s.date, s.time)} 예약 문의드립니다.\n${extra}` : `${label(s.date, s.time)} 예약 문의드립니다.`;
          ask(text, c?.url, c?.name);
        }
      })
    }, el("b", { textContent: s.time }), el("span", { textContent: open ? `잔여 ${s.left}` : STATE[s.state] }));
  }));

  $("#booked").replaceChildren(...(board.orders.length
    ? board.orders.map((o) => el("li", {},
      el("time", { textContent: `${+o.date.slice(5, 7)}/${+o.date.slice(8)} ${o.time}` }),
      o.name,
      el("em", { className: o.status, textContent: o.status === "confirmed" ? "예약확정" : "입금확인중" })))
    : [el("li", { className: "empty", textContent: "이 날짜에는 아직 예약이 없습니다." })]));
}

async function loadBoard(d = date) {
  board = await get(`/api/status${d ? `?date=${d}` : ""}`);
  drawBoard();
}

const move = (n) => loadBoard(new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10)).catch((e) => toast(e.message));
$("#prev").onclick = () => move(-1);
$("#next").onclick = () => move(1);
$("#date").onchange = (e) => e.target.value && loadBoard(e.target.value).catch((x) => { toast(x.message); $("#date").value = date; });

Promise.all([get("/api/site"), get("/api/pricing")]).then(([s, p]) => {
  site = s; pricing = p;
  frame(s.settings);
}).catch(() => {});

loadBoard().catch(() => {
  $("#inv").replaceChildren(el("p", { className: "empty", textContent: "예약 현황을 불러오지 못했습니다. 새로고침해 주세요." }));
});

setInterval(() => { if (!document.hidden) loadBoard().catch(() => {}); }, 30e3);

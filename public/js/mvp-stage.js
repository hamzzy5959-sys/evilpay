// /mvp 성장 스테이지 동작: 구간을 누르거나 자동으로 돌면서 말풍선·치비·대표 아이템 카드를 바꾼다 (#T-22)
const EVERY = 4500;
export function mountStage(root, { index = 0, play = true, onSelect } = {}) {
  const stage = root.querySelector(".mvp-stage"); if (!stage) return;
  const steps = [...stage.querySelectorAll(".mvp-step")], toggle = stage.querySelector(".mvp-play"), bar = stage.querySelector(".mvp-gauge i");
  const tones = ["silver", "gold", "diamond", "red", "black"];
  let at = index, timer = null, held = false;
  const show = (i) => {
    at = i;
    stage.classList.remove(...tones.map((t) => `mvp-tone-${t}`)); stage.classList.add(`mvp-tone-${tones[i]}`);
    steps.forEach((b, n) => { b.setAttribute("aria-pressed", n === i); b.classList.toggle("is-passed", n < i); });
    bar.style.width = `${(i + 1) * 20}%`;
    stage.querySelectorAll("[data-at]").forEach((n) => n.classList.toggle("is-on", +n.dataset.at === i));
  };
  // 자동으로 도는 동안에는 화면 낭독기가 계속 읽지 않게 하고, 멈춘 뒤 직접 고른 등급만 읽는다
  const run = (on) => {
    clearInterval(timer); timer = on ? setInterval(() => { if (!held && !document.hidden) show((at + 1) % steps.length); }, EVERY) : null;
    toggle.textContent = on ? "일시정지" : "자동재생";
    for (const c of [".mvp-says", ".mvp-items"]) stage.querySelector(c).setAttribute("aria-live", on ? "off" : "polite");
  };
  steps.forEach((b, i) => b.addEventListener("click", () => { run(false); show(i); onSelect?.(i); }));   // 직접 고르면 읽는 동안 넘어가지 않게 멈춘다
  toggle.addEventListener("click", () => run(!timer));
  stage.addEventListener("pointerenter", (e) => { held = e.pointerType === "mouse"; });
  stage.addEventListener("pointerleave", () => { held = false; });
  toggle.hidden = !play;
  show(index); run(play && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

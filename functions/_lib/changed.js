// functions/_lib/changed.js : 변경 기록에 남길 전후 글. 짧으면 그대로, 길면 처음 바뀐 곳부터 마지막 바뀐 곳까지만 남긴다
const FULL = 200, AROUND = 30, EDGE = 300;   // 그대로 남길 길이, 바뀐 곳 앞뒤로 붙일 글자, 바뀐 범위가 길 때 양끝에서 남길 글자

export function changed(before, after) {
  if (before.length <= FULL && after.length <= FULL) return [before, after];
  const a = [...before], b = [...after], min = Math.min(a.length, b.length);   // 이모지가 반으로 잘리지 않게 글자 단위로 나눈다
  let head = 0, tail = 0;
  while (head < min && a[head] === b[head]) head++;
  while (tail < min - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return [a, b].map((s) => {
    if (!s.length) return "";
    const from = Math.max(0, head - AROUND), to = Math.min(s.length, s.length - tail + AROUND), part = s.slice(from, to), skip = part.length - EDGE * 2;
    const text = skip > 0 ? `${part.slice(0, EDGE).join("")} …(${skip}자 생략)… ${part.slice(-EDGE).join("")}` : part.join("");
    return `${from ? "…" : ""}${text}${to < s.length ? "…" : ""}`;
  });
}

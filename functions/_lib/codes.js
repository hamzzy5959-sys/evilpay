// functions/_lib/codes.js : 접수번호. 관리자 화면과 변경 기록에서만 쓰고 손님에게는 보이지 않는다
export function newCode(date) {                             // EP-1224-A7K2. 헷갈리는 0 O 1 I L 제외
  const A = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";              // 31자
  let s = "";
  while (s.length < 4) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += A[b % 31]; }
  return `EP-${date.slice(5, 7)}${date.slice(8)}-${s}`;
}
export async function freshCode(db, date) {
  let code = newCode(date);
  for (let i = 0; i < 8 && await db.prepare("SELECT 1 AS x FROM orders WHERE code=?1").bind(code).first(); i++) code = newCode(date);
  return code;
}

// 직접 그린 도트 초상. 왼쪽 절반만 적고 좌우로 뒤집는다. 게임사 이미지는 쓰지 않는다
const HALF = `
........G....G
........GG..GG
........GGGGGG
........GRGGRG
......HHHHHHHH
....HHHHppHHHH
...HHHpppHHHHH
..HHHHpHHHHHHH
..HHHHHHHHHHhH
..HHHHHHHHHhhh
.HHHHHHhHHhSSS
.HHHHhhhhhSSSS
.HHHhSEEESSSSS
.HHHhSSEEEESSS
.HHHhSSWRESSSS
.HHHhSSSRRSSSS
.HHHhSSSSSSSSS
.HHHhSkkSSSSSs
HHHHHhSSSSSSSS
HHHHHhSSSSSLLL
HHpHHhhSSSSSSS
HHpHHHhhsSSSSS
HHHHHHHhhsSSSS
HHpHHHHhKKssSS
HHHHHHKKKkSSSS
.HHHHKKKKKkSSS
.HHHKKKKKKKkSS
..HHKKKKKKKKkG
..HKKKKKKKKKKR`.trim().split("\n");
// 5가지 브랜드 컬러(#000000, #EFA8C1, #F2CEDC, #F7EEE7, #FFFFFF)에 맞춘 소프트 톤 팔레트
const C = { G: "#EFA8C1", R: "#000000", H: "#2B2428", h: "#000000", p: "#EFA8C1", S: "#F7EEE7", s: "#F2CEDC", E: "#000000", W: "#FFFFFF", k: "#EFA8C1", L: "#000000", K: "#1A1A1A" };
const FIX = { "17,17": "L", "19,17": "S", "16,19": "L", "17,18": "L", "12,19": "S", "11,19": "S" }; // 한쪽만 올라간 입꼬리
export function portrait() {
  let out = "";
  HALF.forEach((row, y) => [...row, ...[...row].reverse()].forEach((c, x) => {
    c = FIX[`${x},${y}`] ?? c;
    if (C[c]) out += `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${C[c]}"/>`;
  }));
  return `<svg viewBox="0 0 28 29" shape-rendering="crispEdges" aria-hidden="true">${out}</svg>`;
}

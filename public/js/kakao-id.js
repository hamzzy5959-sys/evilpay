// public/js/kakao-id.js : 사장님 카톡 ID와 메인 한 줄 공지의 규칙 (#T-32). 저장 위치는 settings의 kakao_id, home_notice 한 곳뿐이다
export const KAKAO_ID = /^[A-Za-z0-9._-]{3,30}$/, NOTICE_MAX = 60;
export const cleanKakaoId = (v) => String(v ?? "").trim().replace(/^@/, "");
export const kakaoIdOf = (s) => (KAKAO_ID.test(s?.kakao_id ?? "") ? s.kakao_id : "");

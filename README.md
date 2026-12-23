# 악녀페이 사이트 v1 (v5.3 견적 기준 반영) — evilpay-test

젤리 코드(`evilpay-site-v1.zip`)를 바탕으로 `evilpay-quote-v5.3.md`·`evilpay-quote-v5.3-admin-api.md` 기준(단가 2,600/2,900, 한도 60만, 5등급 목표 금액)과 확정 메뉴 4종을 반영한 테스트 배포판입니다.

## 구성
- `public/index.html`(+`js/home.js`): **메인** — 견적받기 버튼, 견적 설문(목표 등급 → 총 충전 금액·상품권·현금, 만 원 단위 → 예상 금액), 신청방법 4단계(스크롤에 따라 나타남), 푸터에 이용 안내
- `public/notice.html`(+`js/notice.js`): **공지사항** — 목록·상세 사진·팝업('오늘 그만 보기')
- `public/reservation.html`(+`js/reservation.js`): **예약 현황** — 캘린더(이번 달 + 3개월 말일까지)에서 날짜를 고르면 예약 가능한 시간만 표시. 잔여 수·예약자는 API에서도 내보내지 않음
- `public/apply.html`, `mvp.html`, `qna.html`(+`js/guide.js`): **신청방법** 드롭다운의 신청방법·MVP혜택·QnA. MVP혜택·QnA는 `/admin` 문구·연결에서 입력
- `public/pricing.html`(+`js/pricing.js`): 신청방법 드롭다운의 **이용 요금** — `/api/pricing` 값으로 등급별 표·한도·운영시간(12:00~익일 06:00) 표시
- `public/contact.html`(+`js/contact.js`): **문의** — 카카오톡 링크(비어 있으면 버튼 숨김)
- `public/admin.html`(+`js/admin.js`): **/admin** — 예약, 미입금(전용 탭: 필터 없음·목록 복사·CSV·확정/취소), 단가·한도, 시간·정원, 공지·사진, 팝업, 문구·연결
- `public/privacy.html`, `public/terms.html`: 하단 링크용(관리자 문구 입력)
- `public/js/quote.js`: v5.3 견적 규칙(`quote`, `need`, `estimate`, `split`, `splitForm`, `quoteLines`, `adminInt`) — 화면·관리자·챗봇 공용
- `public/js/rules.js`: 날짜·시간·이름 가림
- `functions/api/pricing.js`: 공개 `GET /api/pricing` → `{ tiers, cap }`
- `functions/api/admin/pricing.js`: `GET·PUT /api/admin/pricing` (5등급+한도 한 번에 저장, 하나라도 잘못되면 전부 거부)
- `functions/_lib/pricing-store.js`: 단가 조회·저장
- `functions/api/admin/_middleware.js`: 관리자 보호 — 운영은 `Cf-Access-Jwt-Assertion` 검증(`functions/_lib/access.js`), 테스트는 `TEST_ADMIN_OPEN=1` + `evilpay-test.pages.dev` 호스트에서만 로그인 없이 허용
- `functions/api/admin/[[path]].js`: 예약·미입금·설정·시간대·정원·공지·팝업·이미지 API
- `functions/api/status.js`: 공개 현황판(시간별 상태만, 예약자·잔여 수·금액·접수번호 없음)
- `functions/api/kakao-skill.js` (+`functions/_lib/kakao.js`): 카톡 챗봇 접수(키 없으면 401)
- `functions/img/[key].js`: R2 이미지 서빙
- `schema.sql`: v5.3 스키마 + 기본값(단가 2,600/2,900, 목표 30/60/90/150/250만, 한도 600,000)
- `seed.sql`: 샘플 공지 3건·팝업 1건·예약 4건(미입금 2건)

## 내 컴퓨터에서 보기
Node 22 이상이면 설치할 패키지 없이 `node dev.mjs` → http://localhost:8788 , 관리자 http://localhost:8788/admin (로컬은 `DEV_ADMIN=1`, seed 포함). 테스트는 `npm test`.

## 이 테스트 배포(evilpay-test) 설정
- Pages 프로젝트: `evilpay-test` → https://evilpay-test.pages.dev
- D1: `evilpay-test-db` (binding `DB`, id `33fdb6af-9539-4dc6-a654-bdcc8ee29b00`)
- R2: `evilpay-test-files` (binding `IMAGES`)
- 환경 변수: `TEST_ADMIN_OPEN=1` (테스트용 — 운영 배포 시 반드시 제거)
- `compatibility_date`: `2026-12-01`

## 운영 배포 시 (보안)
1. `wrangler.toml`의 `[vars] TEST_ADMIN_OPEN`을 **넣지 않는다**. (넣지 않으면 `/api/admin/*`는 Access JWT가 없으면 전부 403)
2. Cloudflare Access 앱을 만들어 `/admin`, `/api/admin/*`를 허용 이메일(1회용 코드)로 보호한다. `{프로젝트}.pages.dev`와 운영 도메인은 Access 설정을 각각 따로 만들어야 한다.
3. Pages 환경 변수에 `ACCESS_TEAM_DOMAIN`(예: `팀이름.cloudflareaccess.com`), `ACCESS_AUD`를 넣고 재배포한다. (`functions/_lib/access.js`가 서명·aud·iss·만료를 직접 검증)
4. `schema.sql`의 시드 대신 실제 값(단가·한도·문구·카톡/디스코드 주소)을 `/admin`에서 입력한다.

## 알려진 동작
- 공개 API(`/api/site`, `/api/notices`, `/api/status`)는 엣지 캐시 30초 → 변경 반영까지 최대 약 1분.
- D1의 `meta.changes`는 `audit_log` 트리거 행까지 세므로 `orders.js`의 변경 확인은 `> 0`으로 판정한다.

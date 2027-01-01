# 악녀페이 사이트 v1 (v5.3 견적 기준 반영) — evilpay-test

젤리 코드(`evilpay-site-v1.zip`)를 바탕으로 `evilpay-quote-v5.3.md`·`evilpay-quote-v5.3-admin-api.md` 기준(단가 2,600/2,900, 한도 60만, 5등급 목표 금액)과 확정 메뉴 4종을 반영한 테스트 배포판입니다.

## 예약 흐름 (#T-32)
손님이 등급·금액과 날짜·시간을 고르고 예약하기를 누르면 바로 확정되고, 사장님 카톡 ID를 보여 준다. 디스코드·카카오 챗봇·페이액션 연동, cron, 입금·계좌 안내는 모두 지웠다. 적용 순서는 `docs/T-32_적용안내서.md`.

- `POST /api/book`(`functions/_lib/book.js`): `{ key, tier, total, voucher, price, date, time }`(금액은 원). 서버가 금액을 다시 계산하고, 정각·시작 전·오늘부터 14일 안만 받는다. 이름·연락처·계좌는 받지 않고 응답에 접수번호도 없다
- 도배 방지: 브라우저당 진행 중 2건, IP당 하루 5건, 전체 1시간 20건(`LIMIT`). 제한·자리 검사와 저장이 SQL 한 문장이고 제한 기록도 같은 묶음이라 동시에 몰려도 넘지 않는다. IP는 날마다 바뀌는 값과 섞은 해시로만 두고, 2일(IP)·30일(브라우저)이 지난 값은 다음 예약 요청 때 지운다
- `key`는 화면이 만드는 임의 번호다. 같은 번호가 다시 오면 처음 결과를 돌려준다(두 번 누름, 연결 끊김)
- 예약 상태: `status`는 `confirmed`·`canceled`, 진행완료는 `orders.done_at`. `pending_payment`는 예전 예약에만 있다. 완료한 예약도 그 시간의 자리를 쓴다
- **사장님 카톡 ID는 `settings.kakao_id` 한 곳**이다. 화면에는 `data-kakao-id`(글자)와 `data-kakao-copy`(복사 버튼)만 붙이고 `js/common.js`가 채운다. 복사는 클립보드 API → `execCommand` → 글자 선택과 "길게 눌러" 안내 순서다

## 구성
- `public/index.html`(+`js/home.js`): **메인** — 첫 화면, 카톡 ID 카드, 3단계 안내, 예약 창(`#quote`), 예약 완료 화면(`#done`). 그 아래는 `js/home-live.js`+`css/home-live.css`: 상태 바 3칸, 가까운 예약 가능 시간(누르면 예약 창), 5등급 예상 금액
- `public/notice.html`(+`js/notice.js`): **공지사항** — 목록·상세 사진·팝업('오늘 그만 보기')
- `public/reservation.html`(+`js/reservation.js`): **예약 현황** — 캘린더(오늘부터 14일 뒤까지)에서 날짜를 고르면 예약 가능한 시간만 표시. `?date=2026-12-27&time=18:00`으로 열면 그 시간을 강조하고, 날짜 없이 열었는데 오늘 남은 시간이 없으면 내일을 연다. 잔여 수·예약자는 API에서도 내보내지 않음
- `public/apply.html`, `mvp.html`, `qna.html`(+`js/guide.js`): **신청방법** 드롭다운의 신청방법·MVP혜택·QnA. MVP혜택·QnA는 관리자 화면 문구·연결에서 입력(QnA는 질문별 추가·수정·삭제·순서 변경)
- `public/pricing.html`(+`js/pricing.js`): 신청방법 드롭다운의 **이용 요금** — `/api/pricing` 값으로 등급별 표·한도·안내 표시(운영시간은 문의 화면에만)
- `public/contact.html`(+`js/contact.js`): **문의** — 카톡 ID 복사, 이용 안내(운영시간·상담·유의사항)
- `public/css/footer.css`: 모든 손님 화면의 푸터. 푸터 HTML은 페이지 11개에 똑같이 들어 있으니 고칠 때 전부 같이 고친다. 노란 카톡 버튼과 카드는 `css/home.css`, 떠 있는 버튼은 `js/common.js`가 만든다
- `public/js/mvp-tiers.js`: MVP 5등급의 캐릭터·말풍선·대표 아이템·상세 혜택(`mvp_json`)의 기본값·검사·화면 조립. 비어 있으면 예전 `mvp_text`의 등급 혜택을 이어받는다. 등급 밖의 글은 `mvp_text`(`js/mvp.js`), 구간 금액은 단가 탭의 필요 충전 금액, 화면 동작은 `js/mvp-stage.js`
- `public/desk-jruynvp4vj.html`(+`js/admin.js`, `js/admin/*`): **관리자 화면** — 탭 3개(예약 · 시간·휴무 · 설정). 단가, 문구, 공지·팝업, 변경 기록, 설명서는 설정에서 들어간다
- `public/privacy.html`, `public/terms.html`: 하단 링크용(관리자 문구 입력)
- `public/js/quote.js`: v5.3 견적 규칙(`quote`, `need`, `estimate`, `split`, `splitForm`, `adminInt`) — 화면·관리자·예약 API 공용
- `public/css/guide.css`: 메인 밖 손님 화면 6개의 치비 안내 머리와 카드·목록 모양
- `public/js/guide-lines.js`: 치비 말풍선 문구(`guide_json`, 40자)의 기본값·검사. 기본 문구는 HTML에도 같은 글로 있으니 함께 고친다
- `public/js/open-slots.js`: 예약 시간 고르기 규칙(메인·예약현황 공용). 이미 시작한 시간은 서버와 화면에서 모두 뺀다(15:00 정각부터 16:00이 첫 시간)
- `public/js/content.js`: QnA(`qna_json`)의 기본값·검사. 메인 숫자 실적(`stats_json`)은 #T-24에서 화면과 관리자 편집칸을 뺐고 저장된 값만 남겨 둔다. `PUT /api/desk-jruynvp4vj/settings`로 저장하고 `/api/site`로 내보낸다. `qna_json`이 없으면 예전 `qna_text`, 그것도 없으면 안내 문구로 채운다. 빈 목록(`[]`)은 질문 없음
- `public/js/rules.js`: 날짜·시간·이름 가림
- `public/js/capacity.js`: 정원 편집 규칙(영업일 묶기·요약). `PUT /api/desk-jruynvp4vj/overrides`는 `items: [{hour, capacity}]`로 여러 칸을 한 번에 받는다(`capacity: null` = 기본 정원)
- `functions/api/pricing.js`: 공개 `GET /api/pricing` → `{ tiers, cap }`
- `functions/api/desk-jruynvp4vj/pricing.js`: `GET·PUT /api/desk-jruynvp4vj/pricing` (5등급+한도 한 번에 저장, 하나라도 잘못되면 전부 거부)
- `functions/_lib/pricing-store.js`: 단가 조회·저장
- `functions/api/desk-jruynvp4vj/_middleware.js`: 관리자 보호 — 운영은 `Cf-Access-Jwt-Assertion` 검증(`functions/_lib/access.js`), 테스트는 `TEST_ADMIN_OPEN=1` + `evilpay-test.pages.dev` 호스트에서만 로그인 없이 허용
- `functions/api/desk-jruynvp4vj/[[path]].js`: 예약·설정·영업 시간·정원·공지·팝업·이미지 API
- `functions/api/status.js`: 공개 현황판(시간별 상태만, 예약자·잔여 수·금액·접수번호 없음)
- `functions/img/[key].js`: R2 이미지 서빙
- `schema.sql`: v5.3 스키마 + 기본값(단가 2,600/2,900, 목표 30/60/90/150/250만, 한도 600,000)
- `seed.sql`: 샘플 공지 3건·팝업 1건·예약 3건

## 문구 편집·관리자 개편 (#T-26)
- 문구: `public/js/copy-data.js`(기본 글), `copy-meta.js`(글자 제한·찾는 말·관리자에 보일 이름), `copy.js`(읽기), `copy-check.js`(저장 전 검사). 바꾼 글은 `settings`의 `copy_common`, `copy_home` … 에 기본과 다른 것만 저장한다. HTML에는 `data-t`(글자), `data-ta`(낭독·입력 예시), `data-tl`(링크가 든 글)로 자리를 표시한다. 새 문구를 넣으면 목록과 HTML을 함께 고친다(`test/cms.test.mjs`가 검사)
- 오류 판단은 글자가 아니라 `code`(`no_price`, `gone`, `bad_date`)로 한다. 서버·로그인·유입 경로·등급도 `id`로 판단한다
- 상담·작업 시간: `talk.js`, `settings.talk_json`. `hours_text`는 한 번도 저장하지 않았을 때만 읽는다
- 창 제목·검색 소개·카톡 미리보기·홈 화면 이름: `functions/_middleware.js` → `_lib/pages.js`. 이 주소들은 `_routes.json`에도 있어야 한다. 보안 헤더는 `_headers`와 `pages.js`를 함께 고친다. Pages 설정은 'Fail open'으로 둔다
- 되돌리기·동시 저장: `functions/_lib/history.js`와 `schema.sql`의 트리거. 항목마다 최근 20번. 보관 기록이 쓰는 사진은 지우지 않는다
- 관리자 화면: `public/js/admin.js`(메뉴) + `public/js/admin/*`. 미리보기는 관리자 API 아래 `preview`에서만 끼워 넣을 수 있다
- 사장님 설명서: `public/js/admin/guide-text.js` → `node scripts/build-guide.mjs` → `docs/owner-guide.html`(납품본)

## 내 컴퓨터에서 보기
Node 22 이상이면 설치할 패키지 없이 `node dev.mjs` → http://localhost:8788 , 관리자 http://localhost:8788/desk-jruynvp4vj (로컬은 `DEV_ADMIN=1`, seed 포함). 테스트는 `npm test`.

## 이 테스트 배포(evilpay-test) 설정
- Pages 프로젝트: `evilpay-test` → https://evilpay-test.pages.dev
- D1: `evilpay-test-db` (binding `DB`, id `33fdb6af-9539-4dc6-a654-bdcc8ee29b00`)
- R2: `evilpay-test-files` (binding `IMAGES`)
- 환경 변수: `TEST_ADMIN_OPEN=1` (테스트용 — 운영 배포 시 반드시 제거)
- `compatibility_date`: `2026-12-01`

## 운영 배포 시 (보안)
1. `wrangler.toml`의 `[vars] TEST_ADMIN_OPEN`을 **넣지 않는다**. (넣지 않으면 `/api/desk-jruynvp4vj/*`는 Access JWT가 없으면 전부 403)
2. Cloudflare Access 앱을 만들어 `/desk-jruynvp4vj`, `/api/desk-jruynvp4vj/*`를 허용 이메일(1회용 코드)로 보호한다. `{프로젝트}.pages.dev`와 운영 도메인은 Access 설정을 각각 따로 만들어야 한다.
3. Pages 환경 변수에 `ACCESS_TEAM_DOMAIN`(예: `팀이름.cloudflareaccess.com`), `ACCESS_AUD`를 넣고 재배포한다. (`functions/_lib/access.js`가 서명·aud·iss·만료를 직접 검증)
4. `schema.sql`의 시드 대신 실제 값(단가·한도·문구·카톡 ID)을 관리자 화면에서 입력한다.

## 관리자 주소 (#T-20)
- 주소: `/desk-jruynvp4vj`. 예전 `/admin`과 `/api/admin/*`는 없는 주소(404)다. 손님이 받을 수 있는 HTML·JS·CSS에는 이 주소를 적지 않는다(테스트가 검사).
- 주소를 숨기는 것은 자동 스캔을 줄이는 보조 수단일 뿐이고, 실제 보호는 Cloudflare Access 로그인이다. 주소를 아는 사람에게도 로그인이 필요해야 한다.
- 바꾸는 방법: `public/desk-….html`과 `functions/api/desk-…/`의 이름, `public/_headers`의 경로, `desk-….html` 안의 링크, `dev.mjs`의 `DESK`, 이 문서를 같은 새 이름으로 바꾸고 `npm test` → 배포 → Access 앱의 경로도 함께 바꾼다.
- 변경 기록 탭: 문구·단가는 바꾸기 전후 값(200자가 넘는 글은 바뀐 부분만), 정원·공지·팝업은 한 일, 예약은 상태·일시·금액을 남긴다. 운영에서는 로그인한 이메일이 함께 남는다.
- 이미 배포된 DB에는 `migrations/2026-12-26-t20.sql`을 한 번 실행한다(임시 약관, 샘플 공지의 예전 주소 제거).

## 알려진 동작
- 공개 API(`/api/site`, `/api/notices`, `/api/status`)는 엣지 캐시 30초 → 변경 반영까지 최대 약 1분. 문구·연결을 저장하면 관리자와 가까운 엣지의 `/api/site` 캐시는 바로 지운다.
- D1의 `meta.changes`는 `audit_log` 트리거 행까지 세므로 `orders.js`의 변경 확인은 `> 0`으로 판정한다.

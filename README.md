# 악녀페이 사이트 v1 (v5.3 견적 기준 반영) — evilpay-test

젤리 코드(`evilpay-site-v1.zip`)를 바탕으로 `evilpay-quote-v5.3.md`·`evilpay-quote-v5.3-admin-api.md` 기준(단가 2,600/2,900, 한도 60만, 5등급 목표 금액)과 확정 메뉴 4종을 반영한 테스트 배포판입니다.

## 구성
- `public/index.html`(+`js/home.js`): **메인** — 견적받기 버튼, 견적 설문(목표 등급 → 총 충전 금액·상품권·현금, 만 원 단위 → 예상 금액 → 신청서 항목 → 신청서 복사). 히어로 아래는 `js/home-live.js`+`css/home-live.css`: 상태 바 3칸(가장 빠른 예약·상담 상태·중요 공지), 가까운 예약 가능 시간, 5등급 예상 금액
- `public/notice.html`(+`js/notice.js`): **공지사항** — 목록·상세 사진·팝업('오늘 그만 보기')
- `public/reservation.html`(+`js/reservation.js`): **예약 현황** — 캘린더(이번 달 + 3개월 말일까지)에서 날짜를 고르면 예약 가능한 시간만 표시. `?date=2026-12-27&time=18:00`으로 열면 그 시간을 강조하고, 날짜 없이 열었는데 오늘 남은 시간이 없으면 내일을 연다. 잔여 수·예약자는 API에서도 내보내지 않음
- `public/apply.html`, `mvp.html`, `qna.html`(+`js/guide.js`): **신청방법** 드롭다운의 신청방법·MVP혜택·QnA. MVP혜택·QnA는 관리자 화면 문구·연결에서 입력(QnA는 질문별 추가·수정·삭제·순서 변경)
- `public/pricing.html`(+`js/pricing.js`): 신청방법 드롭다운의 **이용 요금** — `/api/pricing` 값으로 등급별 표·한도·안내 표시(운영시간은 문의 화면에만)
- `public/contact.html`(+`js/contact.js`): **문의** — 카카오톡 링크(비어 있으면 버튼 숨김), 이용 안내(운영시간·상담·입금·미입금·유의사항)
- `public/css/footer.css`: 모든 손님 화면의 푸터와 오른쪽 아래 `✦ 빠른 견적 · 문의` 버튼·카드(버튼과 카드는 `js/common.js`가 만든다). 푸터 HTML은 페이지마다 똑같이 들어 있으니 고칠 때 전부 같이 고친다
- `public/js/mvp-tiers.js`: MVP 5등급의 캐릭터·말풍선·대표 아이템·상세 혜택(`mvp_json`)의 기본값·검사·화면 조립. 비어 있으면 예전 `mvp_text`의 등급 혜택을 이어받는다. 등급 밖의 글은 `mvp_text`(`js/mvp.js`), 구간 금액은 단가 탭의 필요 충전 금액, 화면 동작은 `js/mvp-stage.js`
- `public/desk-jruynvp4vj.html`(+`js/admin.js`, `js/admin/*`): **관리자 화면** — 메뉴 10개. 아래 #T-26 참고
- `public/privacy.html`, `public/terms.html`: 하단 링크용(관리자 문구 입력)
- `public/js/quote.js`: v5.3 견적 규칙(`quote`, `need`, `estimate`, `split`, `splitForm`, `quoteLines`, `adminInt`) — 화면·관리자·챗봇 공용
- `public/js/apply-form.js`: 신청서 항목·검사·복사 문구. 이름·연락처·계정·신분증·바코드는 받지 않고 복사 문구에 빈칸으로만 넣는다. 예약현황에서 고른 날짜의 달이 신청 월과 다르면 신청 월과 이미 쓴 상품권을 다시 확인받은 뒤 복사한다. 확인 항목은 관리자 화면 문구·연결의 `agree_text`(한 줄에 하나)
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
- `functions/api/desk-jruynvp4vj/[[path]].js`: 예약·미입금·설정·시간대·정원·공지·팝업·이미지 API
- `functions/api/status.js`: 공개 현황판(시간별 상태만, 예약자·잔여 수·금액·접수번호 없음)
- `functions/api/kakao-skill.js` (+`functions/_lib/kakao.js`): 카톡 챗봇 접수(키 없으면 401)
- `functions/img/[key].js`: R2 이미지 서빙
- `schema.sql`: v5.3 스키마 + 기본값(단가 2,600/2,900, 목표 30/60/90/150/250만, 한도 600,000)
- `seed.sql`: 샘플 공지 3건·팝업 1건·예약 4건(미입금 2건)

## 문구 편집·관리자 개편 (#T-26)
**배포 순서: ① `migrations/2026-12-27-t26.sql`을 D1에 한 번 실행 → ② 코드 배포 → ③ `cron` 배포.** 순서가 바뀌면 관리자 저장과 예약현황이 동작하지 않는다. 예전 코드는 새 표 구조에서도 동작하므로 ①을 먼저 해도 된다.

- 문구: `public/js/copy-data.js`(기본 글), `copy-meta.js`(글자 제한·찾는 말·관리자에 보일 이름), `copy.js`(읽기), `copy-check.js`(저장 전 검사). 바꾼 글은 `settings`의 `copy_common`, `copy_home` … 에 기본과 다른 것만 저장한다. HTML에는 `data-t`(글자), `data-ta`(낭독·입력 예시), `data-tl`(링크가 든 글)로 자리를 표시한다. 새 문구를 넣으면 목록과 HTML을 함께 고친다(`test/cms.test.mjs`가 검사)
- 오류 판단은 글자가 아니라 `code`(`no_price`, `gone`, `bad_date`)로 한다. 서버·로그인·유입 경로·등급도 `id`로 판단한다
- 상담·작업 시간: `talk.js`, `settings.talk_json`. `hours_text`는 한 번도 저장하지 않았을 때만 읽는다
- 창 제목·검색 소개·카톡 미리보기·홈 화면 이름: `functions/_middleware.js` → `_lib/pages.js`. 이 주소들은 `_routes.json`에도 있어야 한다. 보안 헤더는 `_headers`와 `pages.js`를 함께 고친다. Pages 설정은 'Fail open'으로 둔다
- 되돌리기·동시 저장: `functions/_lib/history.js`와 `schema.sql`의 트리거. 항목마다 최근 20번. 보관 기록이 쓰는 사진은 지우지 않는다
- 관리자 화면: `public/js/admin.js`(메뉴) + `public/js/admin/*`. 미리보기는 관리자 API 아래 `preview`에서만 끼워 넣을 수 있다
- 디스코드 ID는 `PUT …/discord`에서 봇으로 확인하고 시험 알림까지 성공해야 저장된다
- 사장님 설명서: `public/js/admin/guide-text.js` → `node scripts/build-guide.mjs` → `docs/owner-guide.html`(납품본)

### 자동 예약·알림 (비밀값이 없으면 꺼져 있다)
- 카톡 확정 메시지(챗봇 Event API): `KAKAO_REST_API_KEY`, `KAKAO_BOT_ID`, `NOTIFY_ENC_KEY`(긴 임의 값). 이벤트 이름 `reservation_confirmed`, 전달값 `code`·`when`·`message`. 없으면 관리자에 '직접 보내기'로 남는다. 카카오가 접수한 뒤 `GET /v1/tasks/{taskId}`로 도착을 확인해야 '보냄'이 된다. 바로 확인되지 않은 건은 cron이 이어서 보고, 60분이 지나면 '확인 필요'로 둔다. **cron 워커에도 같은 값을 넣는다**
- 입금 자동 확인(페이액션): `PAYACTION_API_KEY`, `PAYACTION_MALL_ID`, `PAYACTION_WEBHOOK_KEY`, 웹훅 `POST /api/deposit-hook`. 연결 뒤에도 자동 확정은 관리자에서 따로 켠다. 등록 실패는 cron이 6번까지 다시 시도하므로 **cron 워커에도 같은 값을 넣는다**
- 사장님 알림(`functions/_lib/alerts.js`): ✅ 자동 확정과 카톡 도착 · ⚠️ 확정됐지만 카톡을 직접 보내야 함 · 🚨 입금 확인 필요. cron에 `DISCORD_BOT_TOKEN`이 있으면 관리자 채널로, 없으면 `UNPAID_WEBHOOK_URL`로 보낸다. 보냄 여부는 `told_at`에 남고 실패하면 하루 동안 다시 보낸다
- 입금 알림은 처리를 끝내야 `deposits.done_at`이 남는다. 도중에 오류가 나면 500을 돌려주고, 재전송이나 cron이 이어서 처리한다. 예약 시간이 지난 뒤 들어온 입금은 자동 확정하지 않는다(`past`)
- cron 워커 비밀값: `UNPAID_WEBHOOK_URL`(필수), 자동 예약을 쓸 때 `KAKAO_REST_API_KEY`·`KAKAO_BOT_ID`·`NOTIFY_ENC_KEY`·`PAYACTION_API_KEY`·`PAYACTION_MALL_ID`·`PAYACTION_WEBHOOK_KEY`·`DISCORD_BOT_TOKEN`. 없어도 미입금 알림은 그대로 동작한다
- **#T-27 배포 순서: ① `migrations/2026-12-27-t27.sql` 한 번 실행 → ② 코드 배포 → ③ `cron` 배포.** t26을 먼저 실행한 DB여야 한다
- **두 서비스의 요청 형식은 실제로 연결해 시험하지 못했다.** 켜기 전에 공식 문서와 대조하고 시험 1건으로 확인한다
- 입금 계좌는 `risk_text`에 '테스트 사이트'가 남아 있으면 손님에게 안내하지 않는다. 로그인 없는 테스트 배포에는 실제 계좌와 키를 넣지 않는다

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
4. `schema.sql`의 시드 대신 실제 값(단가·한도·문구·카톡 주소)을 관리자 화면에서 입력한다.

## 관리자 주소 (#T-20)
- 주소: `/desk-jruynvp4vj`. 예전 `/admin`과 `/api/admin/*`는 없는 주소(404)다. 손님이 받을 수 있는 HTML·JS·CSS에는 이 주소를 적지 않는다(테스트가 검사).
- 주소를 숨기는 것은 자동 스캔을 줄이는 보조 수단일 뿐이고, 실제 보호는 Cloudflare Access 로그인이다. 주소를 아는 사람에게도 로그인이 필요해야 한다.
- 바꾸는 방법: `public/desk-….html`과 `functions/api/desk-…/`의 이름, `public/_headers`의 경로, `desk-….html` 안의 링크, `dev.mjs`의 `DESK`, 이 문서를 같은 새 이름으로 바꾸고 `npm test` → 배포 → Access 앱의 경로도 함께 바꾼다.
- 변경 기록 탭: 문구·단가는 바꾸기 전후 값(200자가 넘는 글은 바뀐 부분만), 정원·공지·팝업은 한 일, 예약은 상태·일시·금액을 남긴다. 운영에서는 로그인한 이메일이 함께 남는다.
- 이미 배포된 DB에는 `migrations/2026-12-26-t20.sql`을 한 번 실행한다(임시 약관, 샘플 공지의 예전 주소 제거).

## 디스코드 (직원 전용)
손님 문의 창구는 카카오톡뿐이다. 디스코드는 예약·미입금 알림과, 카톡으로 받은 문의를 직원이 등록·관리하는 데만 쓴다.
- `/예약 접수`(입금 전 등록) · `확정` · `변경` · `취소`, `/미입금`. 등록 즉시 현황판과 같은 DB에 저장된다(공개 화면은 캐시 때문에 최대 약 1분).
- 견적은 `상품권`에 상품권으로 낼 금액을 넣으면 나머지를 현금으로 계산한다. 전액 현금이면 0. 나눈 금액 자체는 저장하지 않으므로 금액·등급을 바꿀 때 다시 입력한다.
- 알림: 관리자 화면·챗봇으로 들어온 새 예약은 관리자 채널에 카드 1건, 입금 기한이 지난 예약은 `cron`이 10분마다 확인해 건당 1회(오전 6~12시는 보류).
- 서버·채널·역할 ID가 모두 맞는 사람만 쓸 수 있다. 하나라도 비어 있으면 전부 거부한다.

설정 순서
1. 디스코드 앱과 봇을 만들어 서버에 초대하고, 비공개 관리자 채널에 봇의 메시지 보내기 권한을 준다.
2. Pages 비밀값 `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`을 넣고 재배포한다.
3. 디스코드 앱의 Interactions Endpoint URL에 `https://도메인/api/discord`를 등록한다.
4. 관리자 화면 > 연결·로그인에 서버 ID, 관리자 채널 ID, 직원 역할 ID를 넣고 '확인하고 저장'을 누른다.
5. `DISCORD_APP_ID`, `DISCORD_GUILD_ID`, `DISCORD_BOT_TOKEN` 환경변수로 `node scripts/register-commands.mjs`를 1회 실행한다.
6. 서버 설정 > 연동에서 직원 역할에 `/예약`, `/미입금` 사용을 허용한다(기본은 서버 관리자만 보임).
7. `cron` 폴더에서 `wrangler secret put UNPAID_WEBHOOK_URL`(미입금 알림 채널 웹훅) 후 `wrangler deploy`. 운영 DB로 바꾸면 `cron/wrangler.toml`의 D1 ID도 바꾼다.

## 카카오톡 챗봇 접수 (`POST /api/kakao-skill`)
비밀값 `KAKAO_SKILL_KEY`(요청 헤더 `x-skill-key`와 같은 값), `KAKAO_USER_SALT`가 없으면 전부 401. 챗봇 블록의 파라미터 이름은 아래와 같게 만든다.
- `name` 예약자명, `tier` 등급명, `amount` 총 충전 금액(`100만`), `date`, `time`
- `pay` 결제 방법: `상품권` / `상품권+현금` / `현금`(`일반`도 현금). 다른 값이면 접수하지 않고 다시 묻는다.
- `voucher` 상품권으로 낼 금액(`30만`). 나머지는 현금으로 계산한다. `pay`가 `현금`이면 생략할 수 있고, `상품권`이면 꼭 필요하다.
- 금액 계산은 메인 견적 설문과 같은 `split`을 쓴다. 새 접수는 관리자 채널에 카드 1건으로 알린다.

## 알려진 동작
- 공개 API(`/api/site`, `/api/notices`, `/api/status`)는 엣지 캐시 30초 → 변경 반영까지 최대 약 1분. 문구·연결을 저장하면 관리자와 가까운 엣지의 `/api/site` 캐시는 바로 지운다.
- D1의 `meta.changes`는 `audit_log` 트리거 행까지 세므로 `orders.js`의 변경 확인은 `> 0`으로 판정한다.

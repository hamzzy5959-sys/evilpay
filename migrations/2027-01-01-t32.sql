-- #T-32 악녀페이 초간단 개편: 디스코드·카카오·페이액션 연동 완전 삭제 + 손님 직접 예약
-- 한 번만 실행한다. 자세한 순서는 docs/T-32_적용안내서.md
--
-- [1] 먼저 백업한다. 아래 DROP은 되돌릴 수 없다. <DB이름>은 운영 D1 이름으로 바꾼다
--     npx wrangler d1 export <DB이름> --remote --output=evilpay-backup-t32.sql
-- [2] 그다음 실행한다
--     npx wrangler d1 execute <DB이름> --remote --file=migrations/2027-01-01-t32.sql
-- 실행한 뒤에는 예전 코드의 예약·예약현황이 오류가 나므로 바로 새 코드를 배포한다

-- 1. 연동용 트리거 3개. 테이블보다 먼저 지워야 예약 취소·확정이 멈추지 않는다
DROP TRIGGER IF EXISTS orders_refund;
DROP TRIGGER IF EXISTS orders_notify;
DROP TRIGGER IF EXISTS orders_untarget;

-- 2. 연동용 테이블 5개
DROP TABLE IF EXISTS deposits;
DROP TABLE IF EXISTS outbox;
DROP TABLE IF EXISTS notify_targets;
DROP TABLE IF EXISTS pay_requests;
DROP TABLE IF EXISTS integration_health;

-- 3. 진행완료 시각과 상품권 금액
ALTER TABLE orders ADD COLUMN done_at TEXT;
ALTER TABLE orders ADD COLUMN voucher_amount INTEGER;

-- 4. 손님 예약 도배 방지
CREATE TABLE booking_limits(code TEXT PRIMARY KEY, browser TEXT NOT NULL, ip TEXT, day TEXT NOT NULL);
CREATE INDEX idx_booking_browser ON booking_limits(browser);
CREATE INDEX idx_booking_ip ON booking_limits(ip,day);
CREATE TABLE booking_salts(day TEXT PRIMARY KEY, salt TEXT NOT NULL);

-- 5. 챗봇이 남긴 카카오 사용자 값(해시)을 비운다. 예약 자체는 그대로 둔다
UPDATE orders SET user_key=NULL WHERE user_key IS NOT NULL;

-- 6. 사장님 카톡 ID. 승인 시안의 값이다. 실제 ID와 다르면 관리자 > 설정에서 바로 고친다
INSERT INTO settings(key,value,updated_by) VALUES('kakao_id','evilpay_help','T-32') ON CONFLICT(key) DO NOTHING;
INSERT INTO settings(key,value,updated_by) VALUES('home_notice','','T-32') ON CONFLICT(key) DO NOTHING;

-- 7. 예전 기본 글이 그대로 남아 있을 때만 새 기본 글로 바꾼다. 사장님이 직접 쓴 글은 건드리지 않는다
UPDATE settings SET value='진행 안내를 위해 카톡 부탁드립니다 !',rev=rev+1,updated_by='T-32' WHERE key='contact_text' AND value='상담 문의를 통해 접수할 수 있습니다.';
UPDATE settings SET value='[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 약관입니다.

제1조 (목적)
이 약관은 악녀페이(이하 "회사")가 제공하는 견적 안내·예약 서비스의 이용 조건을 정합니다.

제2조 (예약과 확정)
1. 사이트에서 등급·금액과 날짜·시간을 고르고 예약하기를 누르면 예약이 확정됩니다.
2. 예약한 뒤 진행 안내를 위해 카톡 부탁드립니다 !
3. 한 사람이 예약을 반복하거나 예약이 짧은 시간에 몰리면 새 예약을 제한할 수 있습니다.

제3조 (금액)
화면의 예상 금액은 참고용입니다. 이번 달 상품권 사용액에 따라 달라질 수 있으며 최종 금액은 카카오톡으로 안내합니다.

제4조 (변경·취소·환불)
예약 시간 변경과 취소는 카카오톡으로만 받습니다. 환불 기준: [확정 필요]

제5조 (책임)
회사와 이용자의 책임 범위: [확정 필요]

사업자 정보와 시행일: [확정 필요]',rev=rev+1,updated_by='T-32' WHERE key='terms_text' AND value LIKE '[임시]%';
UPDATE settings SET value='[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 처리방침입니다.

1. 처리하는 정보
- 예약: 등급, 금액(상품권 금액 포함), 예약 일시, 예약한 시각
- 반복 예약 방지: 브라우저를 구분하는 임의 번호(쿠키), 접속 주소(IP)를 알아볼 수 없게 바꾼 값
- 카카오톡 상담에서 받는 정보: [확정 필요]
사이트는 이름, 연락처, 신분증, 계정 정보, 계좌번호를 받지 않습니다.

2. 이용 목적
예약 관리, 진행 안내, 반복 예약 방지

3. 보관 기간
- 접속 주소를 바꾼 값: 2일이 지나면 다음 예약이 들어올 때 삭제
- 브라우저를 구분하는 값: 30일이 지나면 다음 예약이 들어올 때 삭제
- 예약 내역과 카카오톡 상담 내용: [확정 필요]

4. 제3자 제공과 처리 위탁
[확정 필요]

5. 이용자의 권리
본인 정보의 열람·정정·삭제를 카카오톡으로 요청할 수 있습니다.

6. 개인정보 보호책임자와 시행일
[확정 필요]',rev=rev+1,updated_by='T-32' WHERE key='privacy_text' AND value LIKE '[임시]%';

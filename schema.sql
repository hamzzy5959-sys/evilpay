-- 악녀페이 v5.3 스키마 (테스트 배포 evilpay-test)
-- 견적 기준: evilpay-quote-v5.3.md / evilpay-quote-v5.3-admin-api.md

CREATE TABLE tiers(
  name TEXT PRIMARY KEY, sort INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  target_amount INTEGER NOT NULL CHECK(target_amount>0),      -- 필요 충전 금액(원)
  voucher_per_10k INTEGER NOT NULL CHECK(voucher_per_10k>0),  -- 상품권 1만원당 단가
  cash_per_10k INTEGER NOT NULL CHECK(cash_per_10k>0)         -- 현금 1만원당 단가
);
INSERT INTO tiers(name,sort,target_amount,voucher_per_10k,cash_per_10k) VALUES
  ('실버',1,300000,2600,2900),
  ('골드',2,600000,2600,2900),
  ('다이아',3,900000,2600,2900),
  ('레드',4,1500000,2600,2900),
  ('블랙',5,2500000,2600,2900);

CREATE TABLE time_slots(hour INTEGER PRIMARY KEY CHECK(hour BETWEEN 0 AND 23), capacity INTEGER NOT NULL CHECK(capacity>=0));
INSERT INTO time_slots VALUES(12,1),(13,1),(14,1),(15,1),(16,1),(17,1),(18,1),(19,1),(20,1),(21,1),(22,1),(23,1),
  (0,1),(1,1),(2,1),(3,1),(4,1),(5,1);                      -- 운영시간 12:00 ~ 익일 06:00, 정원 1은 테스트 기본값
CREATE TABLE slot_overrides(date TEXT, hour INTEGER, capacity INTEGER NOT NULL CHECK(capacity>=0), PRIMARY KEY(date,hour)); -- 0 = 휴무

CREATE TABLE orders(
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN('pending_payment','confirmed','canceled')),
  name TEXT NOT NULL,                                       -- 예약자명(게임 닉네임 권장)
  slot_date TEXT NOT NULL, reserve_time TEXT NOT NULL,      -- 한국시간 달력 날짜, HH:MM
  tier TEXT, pay_type TEXT CHECK(pay_type IN('voucher','normal')),
  amount INTEGER NOT NULL, quoted_price INTEGER,            -- 신청금액, 입금할 금액(접수 시점 단가)
  pay_due_at TEXT, unpaid_alerted_at TEXT,                  -- UTC
  interaction_id TEXT UNIQUE, updated_by TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'admin',                     -- discord | admin | kakao
  user_key TEXT,                                            -- 카카오 사용자 ID의 HMAC. 미입금 동안만 보관
  created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX idx_orders_slot ON orders(slot_date);
CREATE UNIQUE INDEX idx_kakao_once ON orders(user_key,slot_date,reserve_time)
  WHERE status='pending_payment' AND user_key IS NOT NULL;

CREATE TABLE audit_log(id INTEGER PRIMARY KEY, code TEXT, actor TEXT, before TEXT, after TEXT, at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TRIGGER orders_ins AFTER INSERT ON orders BEGIN
  INSERT INTO audit_log(code,actor,after) VALUES(NEW.code,NEW.updated_by,
    NEW.status||' '||NEW.slot_date||' '||NEW.reserve_time||' '||NEW.amount);
END;
CREATE TRIGGER orders_upd AFTER UPDATE OF status,slot_date,reserve_time,amount ON orders BEGIN
  INSERT INTO audit_log(code,actor,before,after) VALUES(NEW.code,NEW.updated_by,
    OLD.status||' '||OLD.slot_date||' '||OLD.reserve_time||' '||OLD.amount,
    NEW.status||' '||NEW.slot_date||' '||NEW.reserve_time||' '||NEW.amount);
END;
CREATE TRIGGER orders_forget AFTER UPDATE OF status ON orders WHEN NEW.status<>'pending_payment' AND NEW.user_key IS NOT NULL BEGIN
  UPDATE orders SET user_key=NULL WHERE id=NEW.id;
END;

CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings(key,value) VALUES
 ('release_overdue','0'),
 ('pay_due_hours','3'),
 ('voucher_monthly_cap','600000'),
 ('hours_text','12:00 ~ 익일 06:00'),
 ('contact_text','상담 문의를 통해 접수할 수 있습니다.'),
 ('pay_text','입금 확인 후 작업이 진행됩니다.'),
 ('unpaid_text','미입금 주문의 자동 취소 여부 및 만료 시간은 별도 안내 예정입니다. (3시간 내 입금 주셔야 예약완료가 됩니다)'),
 ('kakao_url','https://pf.kakao.com/_evilpay_test'),
 ('service_text','[테스트 사이트] 견적 계산과 예약 현황을 확인할 수 있는 검증용 화면입니다.'),
 ('risk_text','테스트 사이트입니다. 실제 결제·입금을 받지 않습니다.'),
 ('biz_text','[테스트] 악녀페이 테스트 사이트'),
 ('terms_text','[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 약관입니다.

제1조 (목적)
이 약관은 악녀페이(이하 "회사")가 제공하는 견적 안내·예약 서비스의 이용 조건을 정합니다.

제2조 (예약과 확정)
1. 예약은 카카오톡 상담으로 접수하고, 입금이 확인된 때 확정됩니다.
2. 안내한 기한 안에 입금이 확인되지 않으면 예약이 취소될 수 있습니다.
3. 같은 사람이 입금 없이 예약을 반복하면 접수를 제한할 수 있습니다.

제3조 (금액)
화면의 예상 금액은 참고용이며, 접수할 때 안내한 금액이 최종 금액입니다.

제4조 (변경·취소·환불)
작업 전 변경과 취소는 카카오톡으로 문의해 주세요. 환불 기준: [확정 필요]

제5조 (책임)
회사와 이용자의 책임 범위: [확정 필요]

사업자 정보와 시행일: [확정 필요]'),
 ('privacy_text','[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 처리방침입니다.

1. 처리하는 정보
- 예약 관리: 예약자명(게임 닉네임), 예약 일시, 등급, 금액
- 카카오톡 상담에서 받는 정보: [확정 필요]
사이트의 견적·신청서 화면에 입력한 값은 이용자의 브라우저에만 임시로 저장되며 회사 서버로 보내지 않습니다.

2. 이용 목적
예약 접수와 확인, 입금 확인, 문의 응대

3. 보관 기간
[확정 필요]

4. 제3자 제공과 처리 위탁
[확정 필요]

5. 이용자의 권리
본인 정보의 열람·정정·삭제를 카카오톡으로 요청할 수 있습니다.

6. 개인정보 보호책임자와 시행일
[확정 필요]');

CREATE TABLE notices(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT(datetime('now')), updated_at TEXT);
CREATE TABLE notice_images(id INTEGER PRIMARY KEY, notice_id INTEGER NOT NULL, r2_key TEXT NOT NULL UNIQUE, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE popups(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', r2_key TEXT, visible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT(datetime('now')));

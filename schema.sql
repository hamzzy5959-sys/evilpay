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
  pay_due_at TEXT, unpaid_alerted_at TEXT,                  -- 예전 미입금 기능이 쓰던 열. 새 예약은 비워 둔다
  interaction_id TEXT UNIQUE, updated_by TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'admin',                     -- web(손님) | admin | 예전 discord·kakao
  user_key TEXT,                                            -- 예전 챗봇 열. 새 예약은 비워 둔다
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  done_at TEXT,                                             -- 진행완료를 누른 시각(UTC). 비어 있으면 진행 전
  voucher_amount INTEGER                                    -- 신청금액 중 상품권으로 낼 금액(원). NULL = 모름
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

CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, updated_by TEXT);
INSERT INTO settings(key,value) VALUES
 ('voucher_monthly_cap','600000'),
 ('hours_text','12:00 ~ 익일 06:00'),
 ('contact_text','진행 안내를 위해 카톡 부탁드립니다 !'),
 ('kakao_id','evilpay_help'),
 ('home_notice',''),
 ('service_text','[테스트 사이트] 견적 계산과 예약현황을 확인할 수 있는 검증용 화면입니다.'),
 ('risk_text','테스트 사이트입니다. 실제 예약을 받지 않습니다.'),
 ('biz_text','[테스트] 악녀페이 테스트 사이트'),
 ('terms_text','[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 약관입니다.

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

사업자 정보와 시행일: [확정 필요]'),
 ('privacy_text','[임시] 정식 오픈 전에 실제 운영 내용으로 바꿔야 하는 임시 처리방침입니다.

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
[확정 필요]');

CREATE TABLE notices(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT(datetime('now')), updated_at TEXT);
CREATE TABLE notice_images(id INTEGER PRIMARY KEY, notice_id INTEGER NOT NULL, r2_key TEXT NOT NULL UNIQUE, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE popups(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', r2_key TEXT, visible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT(datetime('now')));

-- 저장 직전 값을 보관하고, 늦게 저장한 쪽을 막는다 (#T-26). 되돌리기도 새 저장으로 처리한다. value가 NULL이면 '그때는 없었음'
CREATE TABLE settings_history(id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, value TEXT, replaced_by TEXT, at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE INDEX idx_settings_history ON settings_history(key,id);
CREATE TRIGGER settings_rev BEFORE UPDATE OF rev ON settings WHEN NEW.rev<>OLD.rev+1 BEGIN SELECT RAISE(ABORT,'stale'); END;
CREATE TRIGGER settings_first AFTER INSERT ON settings BEGIN
  INSERT INTO settings_history(key,value,replaced_by) VALUES(NEW.key,NULL,NEW.updated_by);
END;
CREATE TRIGGER settings_keep AFTER UPDATE OF value ON settings WHEN OLD.value<>NEW.value BEGIN
  INSERT INTO settings_history(key,value,replaced_by) VALUES(OLD.key,OLD.value,NEW.updated_by);
  DELETE FROM settings_history WHERE key=OLD.key AND id NOT IN(SELECT id FROM settings_history WHERE key=OLD.key ORDER BY id DESC LIMIT 20);
END;
-- 단가(price)·기본 정원(slots)·날짜별 정원(override)·공지(notice)·팝업(popup)의 저장 직전 전체 값(JSON)
CREATE TABLE change_history(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '',
  prev INTEGER NOT NULL, value TEXT, actor TEXT, at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE INDEX idx_change_history ON change_history(kind,ref,id);
CREATE TRIGGER change_stale BEFORE INSERT ON change_history
WHEN NEW.prev<>COALESCE((SELECT MAX(id) FROM change_history WHERE kind=NEW.kind AND ref=NEW.ref),0) BEGIN SELECT RAISE(ABORT,'stale'); END;
CREATE TRIGGER change_trim AFTER INSERT ON change_history BEGIN
  DELETE FROM change_history WHERE kind=NEW.kind AND ref=NEW.ref AND id NOT IN
    (SELECT id FROM change_history WHERE kind=NEW.kind AND ref=NEW.ref ORDER BY id DESC LIMIT 20);
END;

-- 손님 예약 도배 방지 (#T-32). 쿠키와 IP 원문은 두지 않고 되돌릴 수 없는 값만 둔다. 지우는 일은 예약 요청 때 함께 한다(book.js)
CREATE TABLE booking_limits(code TEXT PRIMARY KEY, browser TEXT NOT NULL, ip TEXT, day TEXT NOT NULL);
CREATE INDEX idx_booking_browser ON booking_limits(browser);
CREATE INDEX idx_booking_ip ON booking_limits(ip,day);
CREATE TABLE booking_salts(day TEXT PRIMARY KEY, salt TEXT NOT NULL);

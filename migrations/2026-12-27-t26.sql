-- #T-26: 새 코드를 배포하기 '전에' 한 번만 실행한다(ALTER TABLE이 있어 두 번 실행하면 멈춘다)
-- npx wrangler d1 execute evilpay-test-db --remote --file migrations/2026-12-27-t26.sql
-- 기존 값은 지우지 않는다. 예전 코드도 이 표 구조에서 그대로 동작하므로, 먼저 실행해도 사이트는 멈추지 않는다
ALTER TABLE settings ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settings ADD COLUMN updated_by TEXT;
-- 입금 기한을 바꾸면 안내도 함께 바뀌게 한다. 사장님이 직접 고친 글은 그대로 둔다
UPDATE settings SET value='접수 후 {입금기한} 안에 입금이 확인되어야 예약이 확정됩니다.' WHERE key='unpaid_text' AND value='미입금 주문의 자동 취소 여부 및 만료 시간은 별도 안내 예정입니다. (3시간 내 입금 주셔야 예약완료가 됩니다)';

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

-- 연결 상태. 키와 주소는 적지 않고 시각과 오류 코드만 남긴다
CREATE TABLE integration_health(name TEXT PRIMARY KEY, last_ok_at TEXT, last_fail_at TEXT, last_error TEXT, requested_at TEXT);

-- 자동 예약·알림: 발송용 카카오 사용자 키(암호화, 최대 7일), 발송 대기함, 입금 확인 등록, 입금 처리 결과
CREATE TABLE notify_targets(code TEXT PRIMARY KEY, bot_user_key_enc TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE outbox(id INTEGER PRIMARY KEY, code TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','sending','sent','failed','unknown','manual')),
  tries INTEGER NOT NULL DEFAULT 0, task_id TEXT, error TEXT, created_at TEXT NOT NULL DEFAULT(datetime('now')), claimed_at TEXT, sent_at TEXT,
  UNIQUE(code,kind));                                       -- 같은 예약에 두 번 보내지(과금하지) 않는다
CREATE TABLE pay_requests(ref TEXT PRIMARY KEY, code TEXT NOT NULL, amount INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN('registered','failed','excluded')), at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE deposits(id INTEGER PRIMARY KEY, provider TEXT NOT NULL, ref TEXT NOT NULL, code TEXT,
  result TEXT NOT NULL CHECK(result IN('received','confirmed','already','no_seat','canceled','amount_changed','not_found')),
  at TEXT NOT NULL DEFAULT(datetime('now')), resolved_at TEXT, UNIQUE(provider,ref));   -- 같은 입금 알림이 여러 번 와도 한 줄
CREATE TRIGGER orders_notify AFTER UPDATE OF status ON orders
WHEN NEW.status='confirmed' AND OLD.status='pending_payment' AND NEW.source='kakao' BEGIN
  INSERT OR IGNORE INTO outbox(code,kind) VALUES(NEW.code,'confirmed');
END;
CREATE TRIGGER orders_untarget AFTER UPDATE OF status ON orders WHEN NEW.status='canceled' BEGIN
  DELETE FROM notify_targets WHERE code=NEW.code;
  UPDATE outbox SET status='failed',error='canceled' WHERE code=NEW.code AND status='queued';
END;
-- 확정(입금 확인)한 예약을 취소하면 환불을 확인할 일로 남긴다. 송금은 직원이 직접 한다
CREATE TRIGGER orders_refund AFTER UPDATE OF status ON orders WHEN NEW.status='canceled' AND OLD.status='confirmed' BEGIN
  INSERT OR IGNORE INTO deposits(provider,ref,code,result) VALUES('manual',NEW.code,NEW.code,'canceled');
END;

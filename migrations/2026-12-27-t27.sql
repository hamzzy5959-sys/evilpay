-- #T-27: t26을 실행한 DB에, 새 코드를 배포하기 '전에' 한 번만 실행한다(두 번째에는 첫 줄에서 멈춘다)
-- npx wrangler d1 execute evilpay-test-db --remote --file migrations/2026-12-27-t27.sql
-- 이미 기록된 입금은 처리와 알림이 끝난 것으로 옮긴다. 페이액션 비밀값을 넣기 전에 실행한다
ALTER TABLE deposits ADD COLUMN done_at TEXT;
DROP TRIGGER orders_refund;
ALTER TABLE deposits RENAME TO deposits_t26;
ALTER TABLE pay_requests RENAME TO pay_requests_t26;
CREATE TABLE pay_requests(ref TEXT PRIMARY KEY, code TEXT NOT NULL, amount INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN('registered','failed','excluded')), at TEXT NOT NULL DEFAULT(datetime('now')),
  tries INTEGER NOT NULL DEFAULT 0, tell_at TEXT, told_at TEXT);   -- 실패 횟수, 사장님께 알리는 중, 알림을 보낸 시각
CREATE TABLE deposits(id INTEGER PRIMARY KEY, provider TEXT NOT NULL, ref TEXT NOT NULL, code TEXT,
  result TEXT NOT NULL DEFAULT 'received' CHECK(result IN('received','confirmed','already','no_seat','canceled','amount_changed','not_found','past')),
  at TEXT NOT NULL DEFAULT(datetime('now')), resolved_at TEXT,
  done_at TEXT, tell_at TEXT, told_at TEXT,                 -- 처리를 끝낸 시각(비어 있으면 이어서 처리), 사장님께 알리는 중, 알림을 보낸 시각
  UNIQUE(provider,ref));                                    -- 같은 입금 알림이 여러 번 와도 한 줄
INSERT INTO pay_requests(ref,code,amount,status,at,told_at) SELECT ref,code,amount,status,at,at FROM pay_requests_t26;
INSERT INTO deposits(id,provider,ref,code,result,at,resolved_at,done_at,told_at) SELECT id,provider,ref,code,result,at,resolved_at,at,at FROM deposits_t26;
DROP TABLE pay_requests_t26;
DROP TABLE deposits_t26;
CREATE TRIGGER orders_refund AFTER UPDATE OF status ON orders WHEN NEW.status='canceled' AND OLD.status='confirmed' BEGIN
  INSERT OR IGNORE INTO deposits(provider,ref,code,result) VALUES('manual',NEW.code,NEW.code,'canceled');
END;

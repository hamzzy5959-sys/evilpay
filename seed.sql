-- evilpay-test 샘플 데이터 (테스트 확인용)
INSERT INTO notices(title,body,pinned,published) VALUES
 ('악녀페이 테스트 사이트 오픈 안내',
  '디자인·기능 검수를 위한 테스트 사이트입니다.

- 메인: 견적받기(견적 계산기) · 실시간 예약현황
- 공지사항: 목록 · 사진 · 팝업
- 요금 안내: /api/pricing 값으로 표시
- 문의: 사장님 카톡 ID 복사
- 관리자 화면: 예약 · 시간·휴무 · 설정

실제 예약은 받지 않습니다.', 1, 1),
 ('요금 안내 — 등급별 단가와 상품권 월 한도',
  '상품권(문상·넥슨카드·도서 등) 사용 시 1만원당 2,600원, 상품권 외(현금) 결제 시 1만원당 2,900원입니다.

상품권은 월 60만 원까지 적용되고, 60만 원을 넘는 금액은 현금 단가로 계산됩니다.
등급별 필요 충전 금액: 실버 30만 · 골드 60만 · 다이아 90만 · 레드 150만 · 블랙 250만

이번 달 상품권 사용액에 따라 달라질 수 있어요.', 0, 1),
 ('운영시간 안내',
  '운영시간은 12:00 ~ 익일 06:00입니다.
시간당 예약 정원은 1건이며, 관리자 화면에서 시간대별로 바꿀 수 있습니다.', 0, 1);

INSERT INTO popups(title,body,visible) VALUES
 ('테스트 사이트 안내', '이 사이트는 악녀페이 테스트 배포(evilpay-test)입니다.
단가·공지·예약 등은 관리자 화면에서 자유롭게 수정해 확인할 수 있습니다.

정식 오픈 전까지 디자인과 문구는 변경될 수 있습니다.', 1);

INSERT INTO orders(code,status,name,slot_date,reserve_time,tier,pay_type,amount,quoted_price,voucher_amount,updated_by,source,done_at) VALUES
 ('EP-SEED-7K2M','confirmed','웹 예약',date('now','+9 hours'),'22:00','실버','voucher',300000,78000,300000,'seed','web',NULL),
 ('EP-SEED-Q9WS','confirmed','웹 예약',date('now','+9 hours'),'23:00','골드','normal',600000,174000,0,'seed','web',NULL),
 ('EP-SEED-X3PD','confirmed','루나',date('now','+9 hours','+1 day'),'14:00','다이아','normal',900000,261000,0,'seed','admin',datetime('now'));

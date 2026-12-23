-- evilpay-test 샘플 데이터 (테스트 확인용)
INSERT INTO notices(title,body,pinned,published) VALUES
 ('악녀페이 테스트 사이트 오픈 안내',
  '디자인·기능 검수를 위한 테스트 사이트입니다.\n\n- 메인: 견적받기(견적 계산기) · 실시간 예약 현황\n- 공지사항: 목록 · 사진 · 팝업\n- 요금 안내: /api/pricing 값으로 표시\n- 문의: 카카오톡 · 디스코드 연결\n- /admin: 단가·한도·시간대·정원·공지·팝업·문구·미입금 탭\n\n실제 결제·입금은 받지 않습니다.', 1, 1),
 ('요금 안내 — 등급별 단가와 상품권 월 한도',
  '상품권(문상·넥슨카드·도서 등) 사용 시 1만원당 2,600원, 상품권 외(현금) 결제 시 1만원당 2,900원입니다.\n\n상품권은 월 60만 원까지 적용되고, 60만 원을 넘는 금액은 현금 단가로 계산됩니다.\n등급별 필요 충전 금액: 실버 30만 · 골드 60만 · 다이아 90만 · 레드 150만 · 블랙 250만\n\n이번 달 상품권 사용액에 따라 달라질 수 있어요.', 0, 1),
 ('운영시간 안내',
  '운영시간은 12:00 ~ 익일 06:00입니다.\n시간당 예약 정원은 1건이며, /admin에서 시간대별로 바꿀 수 있습니다.', 0, 1);

INSERT INTO popups(title,body,visible) VALUES
 ('테스트 사이트 안내', '이 사이트는 악녀페이 테스트 배포(evilpay-test)입니다.
단가·공지·예약 등은 /admin에서 자유롭게 수정해 확인할 수 있습니다.

정식 오픈 전까지 디자인과 문구는 변경될 수 있습니다.', 1);

INSERT INTO orders(code,status,name,slot_date,reserve_time,tier,pay_type,amount,quoted_price,pay_due_at,updated_by,source) VALUES
 ('EP-1224-7K2M','pending_payment','악녀','2026-12-24','20:00','실버','voucher',300000,78000,datetime('now','+2 hours'),'seed','admin'),
 ('EP-1224-Q9WS','confirmed','루나','2026-12-24','14:00','골드','voucher',600000,156000,NULL,'seed','admin'),
 ('EP-1224-X3PD','confirmed','별이','2026-12-25','01:00','다이아','normal',900000,261000,NULL,'seed','admin'),
 ('EP-1223-H8TR','pending_payment','미소','2026-12-23','23:00','레드','voucher',1500000,417000,datetime('now','-1 hours'),'seed','admin');

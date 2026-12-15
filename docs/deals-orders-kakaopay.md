# 타임딜·주문·점주 처리 / 카카오페이 연결 준비

## 구현 범위
- 점주가 본인 매장의 판매 중인 메뉴 옵션으로 타임딜을 생성·수정·종료한다. 이벤트 피드는 공개된 판매 기간 내 타임딜에서 생성한다.
- 한국 시간 입력(예: 2026-11-30 19:45)을 UTC로 변환해 전송한다. DB는 기존 프로젝트와 같은 한국 시간 DATETIME 규칙이다.
- 정가·할인가·메뉴 옵션은 타임딜에 저장하고, 실제 결제 금액은 서버가 계산한다. 클라이언트가 보낸 total은 사용하지 않는다.
- 주문 생성 시 트랜잭션으로 재고를 확보한다. 같은 회원/요청 키는 동일한 주문을 반환하고 다른 내용이면 409다. 종료·실패 시 stock_reserved를 확인해 한 번만 복원한다.
- 타임딜 재고·내용 수정은 revision을 확인한다. 주문으로 재고가 바뀐 뒤 오래된 편집 화면으로 덮어쓰는 요청은 409로 막는다.
- 주문 상태: PENDING_PAYMENT → PAID → ACCEPTED → READY → PICKED_UP. 취소·실패는 CANCELLED/FAILED다. 점주 화면에 취소 이력을 분리한다.
- 결제 대기 15분 만료 시 일반 미결제 주문은 실패/재고 복원. 승인 요청의 결과가 미확정(APPROVING/거래번호가 있는 UNKNOWN)이면 종료하지 않고 계속 결제사 조회로 대사한다. 뒤늦은 승인 성공은 전액 환불하고, 최종 실패 또는 환불 확인 후에만 재고를 복원한다. 결제 완료 뒤 3분 동안 미수락이면 환불한다. 서버 작업자가 15초마다 최대 50건을 처리하고, 단건 조회·처리에서도 만료를 확인한다.
- 주문별 MySQL GET_LOCK으로 서버가 여러 개여도 동일 주문의 승인·취소·수락을 직렬화한다. 외부 요청 전에 결제 진행 상태를 DB에 기록하고, 재시작/응답 유실 시 결제사 조회로 복구한다.
- 승인 결과의 거래번호·회원·주문번호·금액을 검증한다. 환불 확인 전에는 재고를 복원하거나 취소 완료로 표시하지 않는다.
- 점주 대시보드: 선택 매장의 타임딜, 오늘 결제 주문 수, 오늘 순매출(환불 완료 제외), 신규 대기 주문 수. 실제 정산·수수료 계산은 범위 밖이다.

## API
| 구분 | 경로 |
| --- | --- |
| 점주 이벤트 | GET/POST /api/owner/deals, PATCH/DELETE /api/owner/deals/:id |
| 공개 타임딜·이벤트 | GET /api/deals, GET /api/deals/:id, GET /api/events |
| 주문 | POST /api/orders/quote, POST /api/orders, GET /api/orders, GET /api/orders/:id |
| 결제 준비·취소 | POST /api/orders/:id/pay, POST /api/orders/:id/cancel |
| 점주 주문 | GET /api/owner/orders?cafeId=..., POST /api/owner/orders/:id/{accept,reject,ready,complete} |
| 결제 복귀 | GET /api/payments/kakaopay/{approve,cancel,fail} |

타임딜 생성: 기존 DealInput에 idempotencyKey(8~100자의 영문/숫자/_/-)를 추가한다. 수정은 revision이 필요하다. DELETE는 이력 삭제 없이 비공개로 종료한다.
주문 생성: dealId, quantity(1~20), expectedTotal(확인한 견적 총액), idempotencyKey, termsAccepted:true, privacyAccepted:true, pickupMinutes(10/20/30), requestNote(최대300자). 쿠폰 연동은 별도이므로 couponId 요청은 거절한다.
주문 생성은 재고 예약 전에 expectedTotal과 서버 계산 금액을 비교하고 다르면 409를 반환한다. 앱은 새 견적을 조회하고 주문 확인·개인정보 제공 동의를 다시 받는다. 기존 요청 키는 가격 변경 후에도 원래 주문을 복구하며, 응답 유실 재시도는 확인한 금액과 원래 요청을 그대로 유지한다.
결제 준비: idempotencyKey(최대120자). 프런트는 주문 키에 -payment를 붙이고 재시도에서도 같은 키를 유지한다.

## 시연용 임시 결제 (PAYMENT_MODE=mock)
실제 결제를 하지 않는 시연 서버는 서버 .env에 `PAYMENT_MODE=mock`만 넣는다. `KAKAOPAY_*` 값은 필요 없다.

- 결제 요청을 받으면 카카오페이를 호출하지 않고 바로 `PAID`로 처리한다. 거래번호는 `MOCK-…`로 저장하고, 응답의 paymentUrl은 결제창이 아니라 앱 복귀 주소(`coffeestation://payment-return?orderId=…`)다. 앱은 이 주소를 열지 않고 결제 대기 화면에서 주문 상태를 확인한다.
- 카카오 준비 단계에서 실패해 거래번호가 없는 주문은 다시 결제하면 모의 결제로 이어진다.
- 모의 주문의 취소·환불·만료·자동 미수락 환불은 결제사 조회 없이 DB에서 처리한다. 판단 기준은 `MOCK-` 거래번호라서 모드를 꺼도 기존 모의 주문은 그대로 처리된다.
- 이 모드에서는 누구나 실제 결제 없이 주문할 수 있다. 실제 주문을 받는 서버에서는 켜지 않는다.
- 이 기능이 들어간 앱 빌드가 필요하다. 이전 빌드는 앱 복귀 주소를 거절해서, 서버에서는 결제가 끝났는데 화면에는 실패로 표시된다.
- 값을 비우면 아래 카카오페이 테스트 결제를 사용한다.

## 카카오페이 키를 받으면 할 일
HTTPS 주소가 없는 로컬/팀원 기기 시연 절차와 설정 점검 명령은 [테스트 결제 준비](kakaopay-demo-setup.md)를 참고한다. 콜백 전용 중계는 기존 승인·취소 로직을 그대로 호출하며 결제 성공을 대신 만들지 않는다.

서버의 .env에만 아래 값을 설정한다. 실제 키를 Git이나 프런트에 넣지 않는다.

~~~dotenv
KAKAOPAY_SECRET_KEY=발급받은_서버_Secret_Key
KAKAOPAY_CID=발급받은_CID
KAKAOPAY_CALLBACK_BASE_URL=https://결제복귀용_등록도메인
~~~

콜백 기본 주소는 경로·쿼리 없는 origin이다. 테스트 CID는 카카오페이에서 발급/안내한 테스트 환경과 맞춰야 한다. 운영은 운영용 키/CID와 HTTPS가 필요하다.
등록한 도메인의 아래 서버 경로가 결제 브라우저에서 접근 가능해야 한다. API 키만 넣고 도메인을 등록하지 않으면 전체 결제는 동작하지 않는다.

- /api/payments/kakaopay/approve
- /api/payments/kakaopay/cancel
- /api/payments/kakaopay/fail

서버가 orderId와 난수 state를 URL에 추가한다. 승인 복귀에서 pg_token을 받아 서버에서 approve를 호출한다. state를 검증하고, 앱에는 coffeestation://payment-return?orderId=... 로 복귀한다. Android 딥링크는 기존 Manifest를 사용한다.
서버 재시작 후 테스트 가맹점으로 준비→인증→승인→점주 수락→픽업, 고객 취소·점주 거절·자동 미수락 환불을 실제로 검증해야 한다. 현재 키가 없어 실제 카카오페이 인증·승인·환불은 실행하지 않았다.

## 픽업 준비 알림
- 점주가 `ready`(ACCEPTED → READY)를 처리하면, READY로 바꾸는 같은 트랜잭션 안에서 주문한 손님(`commerce_orders.user_id`)에게 앱 안 알림을 저장한다. 이미 같은 알림이 있는 경우만 건너뛴다. `type=ORDER_READY`, 제목 "픽업 준비가 끝났어요", 본문은 `카페 이름 · 메뉴[ N잔] · 픽업 번호 코드`(255자에서 자름), `target_id=NULL`, `dedupe_key=ORDER_READY:<주문 id>`.
- 알림 저장이 실패하면 READY 변경도 롤백되고 점주 요청은 실패한다. 손님이 준비 완료를 놓치지 않도록 상태와 알림을 함께 남기기 위해서다.
- 이미 READY인 주문에 `ready`를 다시 보내면 상태도 알림도 바꾸지 않는다. `UNIQUE(user_id, dedupe_key)`라 같은 주문의 알림은 하나뿐이다.
- 커밋과 주문 잠금 해제 뒤 `push.sender.send`를 한 번 부른다. 실패는 무시하고, 실제로 보냈을 때만 `pushed_at`을 기록한다(FCM 미연결 상태에서는 로그만 남는다).
- `target_id`는 BIGINT라 주문 UUID를 담을 수 없어서, `GET /api/notifications`가 `dedupe_key`에서 `orderId`를 읽어 준다. 앱은 이 알림을 누르면 주문 완료 화면(`OrderComplete`)으로 간다. 주문 알림은 그만 받기 대상이 아니다(400).
- 점주 체험(DEVOWN 미리보기)의 주문은 앱 안에만 있는 가짜 주문이라 서버 알림이 생기지 않는다.

## 안전한 실패와 남겨둔 범위
- 설정 전 quote.paymentAvailable=false로 결제 버튼을 막는다. 성공 결제를 만들어 내는 경로는 시연용 PAYMENT_MODE=mock 하나뿐이고, 그 외 개발용 공개 API는 없다.
- 준비 응답 자체를 잃어 TID를 알 수 없는 요청은 자동으로 새 결제를 만들지 않는다. 기존 미결제 주문을 취소하거나 만료 후 새 주문을 시작한다.
- 승인/환불 응답 유실은 저장된 TID를 조회해 복구한다. 금액 불일치, 부분 환불, 모르는 제공자 상태는 성공 처리하지 않으며 운영 확인이 필요하다.
- 환불은 전액만 지원한다. 부분 환불·쿠폰 발급/사용/복원·영수증 인증/구매 캘린더 자동 적립·실제 푸시(FCM)·실제 정산은 별도 작업이다. 지금 손님에게 가는 주문 알림은 픽업 준비 완료 앱 안 알림 하나다.
- 목록 응답은 공개 타임딜/점주 이벤트 200개, 점주 주문 200개(진행 주문 우선), 회원 주문 100개로 제한한다. 장기 이력 전체 탐색용 페이지 화면은 추가하지 않았다.

## DB와 검증
011_commerce.sql이 commerce_deals/orders/payments/order_history를 생성한다. 로컬 npm run dev는 기존 DB 백업 후 누락된 migration을 적용한다. 운영에서는 승인된 배포 절차로 먼저 적용한다.
테스트는 운영 데이터와 분리된 DB_NAME=coffee_commerce_test_숫자, COMMERCE_TEST_DB=1 환경에서 backend 빌드 후 node --test tests/commerceMysql.cjs로 실행한다. 결제사는 테스트 프로세스 안에서만 대체하여 실제 과금하지 않는다. GitHub Actions에 별도 MySQL 통합 테스트 작업을 추가했다.
검증: 권한·중복 생성·마지막 재고 경쟁·금액 변조·승인/환불 응답 유실·자동 만료·미수락 환불·금액 불일치·취소/수락 동시 요청. 기존 점주 초대·메뉴·통계 MySQL 회귀 테스트도 별도 DB에서 검증한다.

공식 규격: [온라인 결제](https://developers.kakaopay.com/docs/payment/online/common), [단건 결제](https://developers.kakaopay.com/docs/payment/online/single-payment), [주문 조회](https://developers.kakaopay.com/docs/payment/online/payment-detail), [결제 취소](https://developers.kakaopay.com/docs/payment/online/cancellation).

최종 확인: 프런트 56 suites / 324 tests 통과, 백엔드 기본 131 tests 통과(환경 의존 11개 제외), 별도 MySQL 주문·결제 테스트 14개 통과, 기존 점주 관리·초대 통합 검사 통과. Android debug 빌드·설치 성공. 에뮬레이터 화면 확인은 사용자가 직접 진행한다.

## PR #63 리뷰 반영
- 승인 응답 유실 → 만료 시 AUTH_PASSWORD → 늦은 SUCCESS_PAYMENT 순서를 통합 검증했다. 미확정 상태는 계속 추적하고 최종 성공은 전액 환불하며, 반복 작업자·콜백에서 환불과 재고 복원이 중복되지 않는다. 최종 실패도 한 번만 재고를 복원한다.
- 견적 2,500원 → 판매가 2,900원 변경 → 기존 견적으로 주문 시 재고 예약·주문 생성 없이 409를 반환한다. 새 금액 확인·재동의 후 주문하며, 이후 가격이 다시 바뀌어도 기존 요청 키는 원래 주문을 복구한다. 앱의 주문 생성 응답 유실 재시도도 원래 견적과 요청 키를 유지한다.
- 검증: 프런트 타입 검사 및 56 suites / 324 tests, 백엔드 기본 131 tests(환경 의존 11개 제외), 별도 임시 MySQL 통합 14 tests 통과. 실제 결제사 호출은 하지 않았다.

## 주문 복구 화면 리뷰 반영
주문 생성 응답이 불확실한 동안 최초 견적과 매장 정보를 화면에 고정하고 수량·픽업·요청사항·쿠폰 편집을 막는다. 결제 버튼은 최초 금액과 기존 주문 재확인임을 표시한다. 조회 캐시가 갱신돼도 화면과 요청은 원래 주문을 유지한다. 생성이 명확히 거절된 400/409일 때만 고정을 해제하고 새 금액 확인·재동의 흐름으로 돌아간다.
회귀 검증: 생성 응답 유실 전후 편집 차단, 2개로 변경 시도, 견적 캐시 5,000원 갱신 시 최초 1개·2,500원 표시 유지, 같은 요청·키로 주문 복구 및 결제 준비. 백엔드 변경은 없다.

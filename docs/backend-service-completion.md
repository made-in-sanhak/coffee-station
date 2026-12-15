# 영수증·주문·알림 서버 연결

## 공용 서버 적용

로컬 전용 분기 없이 공용 MySQL과 서비스 로그인 계정을 사용한다. 앱의 기존 공용 HTTPS 서버 주소는 유지한다. 개발 점주 로그인은 운영에 공개하지 않는다.

**머지 전에 015를 적용해야 한다.** `deploy-backend.yml`은 develop 머지 후 테스트가 성공하면 EC2에 새 코드를 자동 배포하지만 DB 마이그레이션은 실행하지 않는다. `/health`의 `db: ok`는 연결 확인이며 015 적용 확인이 아니다. 스키마가 없는 상태에서도 배포가 성공으로 표시되고 주문·쿠폰·리뷰 API가 실패할 수 있다.

1. RDS 스냅샷을 만들고 모든 백엔드 인스턴스와 주문 유지보수 작업을 중지한다. 아직 PR을 머지하지 않는다.
2. 서비스 코드 배포와 분리한 작업 디렉터리에 이 PR의 검증된 커밋을 체크아웃하고, 서버의 기존 환경변수·TLS CA로 `cd backend` 후 `npm run db:production`을 실행해 계획을 확인한다(서버 `.env`에 `DB_PASSWORD`가 없으면 [운영 DB 관리 명령](secrets-manager.md#운영-db-관리-명령)을 따른다). 실행 중인 서버의 체크아웃을 변경하지 않는다. 행신 시드 갱신은 필요하지 않다.
3. 대상·백업 확인 후 `npm run db:production -- --apply --confirm-db coffee_station --backup-id 실제_스냅샷_ID --maintenance-confirmed`를 실행한다.
4. `app_migrations`, `deployment_schema_steps`의 `015_service_completion` 완료를 확인한 뒤 PR을 머지하고 자동 배포를 진행한다. DB 적용에 실패하면 머지·배포를 진행하지 말고 기존 운영 도구의 미완료 단계 복구 절차를 따른다. 015는 기존 주문에 할인 0을 적용하므로 기존 코드와 호환되지만, 새 코드는 015 없이 실행할 수 없다.
5. 아래 계약을 연결한 APK로 공용 서버에서 검증한다. 이 PR 자체는 EC2 배포나 운영 RDS 변경을 수행하지 않는다.

015는 주문에 `coupon_discount`를 추가하고 기존 금액 제약을 `total=quantity*unit_price-coupon_discount`로 교체한다. 영수증 매장 연결·리뷰 영수증·주문 할인·쿠폰 예약·알림 설정 테이블을 추가하고 인증 시각을 밀리초 정밀도로 보존한다. 기존 주문 할인은 0이며 기존 데이터를 삭제하지 않는다. 기존 영수증은 매장명이 정확히 일치하는 매장이 한 곳일 때만 자동 연결한다.

## 프런트 연결 계약

| 기능 | 서버 계약 | 프런트 작업 |
| --- | --- | --- |
| 점주 인증 집계 | `/api/owner/statistics?cafeId=...`, `/api/owner/dashboard`: `verifiedReceipts`, `verifiedReceiptsChange`, `dailyVerifiedReceipts[{date,count}]` | 인증 저장 후 갱신. 인증 완료일 기준 한국 시간 집계, 메뉴 개수·재시도는 중복 집계하지 않음 |
| 리뷰 자격 | `GET /api/reviews/eligibility?cafeId=...` → `{canReview,receipts:[{receiptId,purchasedAt,total}]}` | 사용 가능한 영수증 선택 |
| 리뷰 작성 | `POST /api/reviews`의 기존 본문에 `receiptId`(선택). 보내면 인증 리뷰로 저장하고, 형식 오류 400, 다른 계정·매장 403, 재사용 409. 보내지 않으면 미인증 리뷰(`verified: false`)로 저장 | 앱이 영수증 선택을 붙이기 전까지의 호환 경로. `verified`는 서버가 판단 |
| 쿠폰 결제 | `/api/orders/quote`에 `couponId` 전달. 서버가 `subtotal`, `couponDiscount`, `discount`, `total` 계산 | 선택마다 재견적. 주문 생성에도 같은 `couponId`, 견적 `expectedTotal` 전달. 응답 유실 시 같은 요청 키 유지 |
| 쿠폰함 | `/api/coupons`: `reserved:boolean`, `benefit:string` 추가 | ACTIVE여도 reserved이면 선택 차단. '영수증 인증 쿠폰'은 이름, benefit은 혜택 |
| 픽업 알림 | READY 전환과 함께 `ORDER_READY` 한 건 저장. `/api/notifications`의 `targetId`와 `orderId`는 **주문 UUID 문자열** | 앱 활성화·주문 화면 복귀 시 알림 갱신, 주문 상세 이동. 운영체제 푸시 전송은 포함하지 않음 |
| 미확인 배지 | `/api/notifications.unreadCount`는 목록 50개 밖까지 포함 | 홈 배지 표시, 읽기·닫기 후 갱신 |
| 알림 설정 | `GET/PATCH /api/notifications/settings`: `orderAlert`, `couponAlert` (부분 PATCH) | 설정 토글 연결. 코치 4종은 기존 `/api/caffeine/coach/settings` 사용. 팝업 '그만 받기' 제거는 UI 작업 |
| 코치 시각 | 채팅 POST 응답에 `createdAt`, 목록에도 기존 `createdAt` | 한국 시간 날짜·시간 표시 |

일반 메뉴 주문 API는 새로 추가하지 않는다. 쿠폰은 현재 타임딜 주문 경로에 연결한다. 일반 주문 추가 시에도 같은 금액 계산·예약 계약을 재사용해야 한다.

## 정책

- 서버 OCR 매칭의 `matchedCafeId`를 인증에 연결한다. 사용자가 구매 저장의 매장 ID/이름을 바꾸어도 인증 매장은 바뀌지 않는다. 매장 미확인 영수증은 기존 개인 인증 보상을 유지하되 점주 집계·인증 리뷰에 임의 연결하지 않는다.
- Made_In_Sanhak도 같은 이름·도로명 주소 규칙을 적용한다. 다른 매장에서 발급한 영수증을 위치가 행신역 근처라는 이유로 인증하지 않는다. 시연 영수증의 실제 이름/주소와 DB를 확인한다.
- 영수증 한 장당 리뷰 한 개다. 과거 리뷰는 보존하며 인증 연결이 없는 리뷰에는 인증 배지를 붙이지 않는다.
- OCR의 일회용 컵·컵보증금·포장용품·합계·할인 등 명확한 비메뉴 이름을 제외한다. 컵빙수·컵케이크는 보존한다. 모든 잡문을 완벽히 분류하는 것은 아니므로 최종 수정 화면은 유지한다.
- 온라인 주문은 고정액/정률 쿠폰만 지원한다. 소유자·매장·만료·최소금액·사용/예약 상태를 검증하며 할인 후 최소 결제액 1원을 남긴다. 상품 교환 쿠폰은 422다.
- 주문 생성 시 예약, 결제 확인 시 사용 처리한다. 미결제 취소·실패 또는 **전액 환불 확인 후** 복구한다. 승인/환불 응답 유실 중에는 재사용을 막는다. 복구해도 만료일은 연장하지 않는다.
- 순위는 기존처럼 가격순이며, 인증 리뷰의 보정 평점은 같은 가격 후보 사이의 보조 기준으로만 쓴다. 최근 별점 4점 이상 인증 리뷰 본문 일부를 추천 근거로 표시한다. 적은 리뷰의 영향은 3점·5건 중립값으로 보정하며, 가격과 리뷰 점수가 같으면 거리 순이다. 본문 의미로 '조용함' 같은 새 조건을 추론하는 기능은 추가하지 않는다. 기존 Claude 조건 추출·확인·한도·운영 가드는 유지한다.
- 알림 설정은 이후 생성에 적용하고 기존 알림은 보존한다. 가격 확인 요청도 UI에서 진입점을 제거할 수 있으나 기존 기록과 API는 호환성을 위해 보존한다.
- 주문·쿠폰 알림의 `POST /api/notifications/:id/mute`는 상태 변경 없이 400으로 거절한다. 이후 수신을 끄려면 `/api/notifications/settings`의 `orderAlert`·`couponAlert`를 변경한다. 코치 알림의 기존 mute 동작은 유지한다.
- 추천 근거는 기존 공개 인증 리뷰 원문 일부이므로 시연 전 표시할 리뷰 문구를 확인한다. 리뷰 원문을 AI 지시나 검색 조건으로 실행하지 않는다.

## 검증

`npm test`는 운영 DB·외부 서비스 없이 기본 회귀 검사를 수행한다. 격리 MySQL 8.4의 `SERVICE_COMPLETION_TEST_PORT`, `SERVICE_COMPLETION_TEST_PASSWORD`(기본 `completion-test-only`)를 지정하고 `node --test tests/serviceCompletionMysql.cjs`로 통합 검사를 실행한다. 테스트는 `coffee_completion_test_<PID>` DB만 생성·삭제한다.

빈 DB 배포·재적용, 매장 ID 변조 방지·집계, 리뷰 권한·중복 경쟁, 추천 근거, 쿠폰 경쟁·수동 사용 차단·환불 복구, 승인/환불 응답 유실, 픽업 알림 중복 방지·설정·50개 초과 미확인 집계를 검증한다. 결제는 모의 결제/테스트 내 대체 결제사만 사용하며 실제 KakaoPay·CLOVA·Claude를 호출하지 않는다.

배포 후 공용 서버에서 실제 계정으로 영수증→점주 집계→리뷰→추천, 쿠폰→결제→픽업 준비→앱 내 알림, 수락 전 취소→쿠폰 복구를 검증해야 한다. 실기기·운영 서버 검증은 별도다.

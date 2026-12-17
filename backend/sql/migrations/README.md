# 스키마 변경 이력

## 리뷰 삭제 (018)

`018_review_deletion.sql`은 기존 리뷰에 삭제 시각 열을 추가한다. 삭제한 리뷰의 작성일과 영수증 연결은 재작성 제한에 사용한다. 공개 본문과 첨부는 제거하고 목록·매장 평점·추천에서 제외한다. 새 백엔드를 배포하기 전에 운영 DB에 적용한다.

## 일반 주문 (017)

`017_regular_orders.sql`은 016 다음에 적용한다. 일반 주문은 기존 주문 테이블에 매장·메뉴 옵션 ID와 주문 당시 표시 정보를 보존한다. 기존 타임딜 주문과 호환되며 개발·운영 manifest에 등록했다. develop 머지로 새 백엔드가 자동 배포되기 전에 운영 DB에 적용해야 한다.

## 타임딜 종료 (016)

`016_commerce_deal_closure.sql`은 015 다음에 적용한다. 기존 타임딜과 주문을 보존하면서 `commerce_deals.closed_at`을 추가한다. 개발·운영 manifest에서 적용하며, 새 백엔드를 배포하기 전에 운영 DB에 적용해야 한다. 이전 버전에서 비공개 처리와 종료를 같은 값으로 저장한 타임딜은 자동 분류하지 않는다. 이전에 종료한 항목이 목록에 남으면 이벤트 종료를 다시 누르면 된다.

## 영수증·주문·알림 연결 (015)

`015_service_completion.sql`은 014 다음에 적용한다. 주문 할인 열과 금액 제약을 변경하고 영수증 매장 연결, 리뷰 영수증(한 장당 한 리뷰), 주문 할인 이력, 쿠폰 주문 예약, 주문/쿠폰 알림 설정을 추가한다. 기존 주문·인증·리뷰·쿠폰은 보존한다. 개발/운영 manifest에 등록했으며 기존 DB 기본 collation과 커뮤니티 테이블이 다른 경우도 처리한다. 운영은 백업과 전체 백엔드 중지 후 적용한다. 상세 계약·검증은 [서버 연결 보완](../../../docs/backend-service-completion.md)을 참조한다.

운영 적용은 [운영 시연 절차](../../../docs/production-demo.md)와 `scripts/production-db.cjs`를 사용한다. 개발용 자동 준비 도구의 원격 DB 제한은 유지한다.

## OCR 공통 월 예산 (012)

`012_ocr_budget.sql`은 여러 서버의 영수증/메뉴판 OCR 시도 수를 한 RDS에서 합산한다. `ocr_monthly_budget`의 한국 시간 월별 행을 배타 잠금으로 직렬화하고, 전송 전에 사진 수만큼 차감한다. 실패 시도도 유지하며 서로 다른 한도 설정은 503으로 차단한다. 로컬 준비 manifest 및 운영 적용 순서에 등록했다. 기본 제공자 설정과 기능은 비활성이다. 실제 RDS가 아닌 격리 MySQL에서 빈 DB/초기 네 테이블/재실행/두 프로세스 공유 예산을 검증한다.

기존 DB의 구조 변경을 001_설명.sql부터 추가한다. 이미 적용한 파일은 수정하지 않는다. 대상 DB·선행 조건·실행 순서·백업·검증 방법을 기록한다.

| 순서 | 파일 | 내용 |
| --- | --- | --- |
| 001 | `001_recommendation_quota.sql` | 추천 호출 제한 테이블 두 개 (아래 설명) |
| 002 | `002_auth_users.sql` | 회원(`users`)·refresh 토큰(`refresh_tokens`) 테이블. 카카오 로그인 후 서비스 JWT 발급에 필요하다. 새 테이블만 만들며 기존 데이터는 바꾸지 않는다. 001과 서로 의존하지 않는다. |
| 008 | `008_menu_option_caffeine.sql` | 메뉴 옵션별 1잔 카페인 함량, 용량, 출처, 확인일 |

## 메뉴 옵션별 카페인 (008, 010)

기존 DB는 적용 전에 백업한다. `menu_prices`를 생성한 뒤 `008_menu_option_caffeine.sql`과 `010_owner_option_caffeine.sql`을 순서대로 적용한다. 행신 메뉴 시드 실행 후 [카페인 시드](../seeds/haengsin_caffeine.sql)를 실행한다. 로컬 개발 DB는 `npm.cmd run dev`에서 이 순서로 자동 적용한다.

`019_menu_caffeine_presence.sql`은 판매 옵션의 `menu_option_caffeine.caffeine_present`에 포함(1), 없음(0), 미확인(NULL)을 저장한다. 기존 함량과 출처는 그대로 유지한다. 포함 여부가 확인되지 않은 기존 옵션은 숫자 함량이 있는 경우에만 그 값을 표시한다. 개발 초기화와 운영 마이그레이션에 등록되어 있다.

`price_id`로 매장·메뉴·사이즈·온도가 확정된 옵션에 함량을 연결한다. 공식 함량에는 출처 URL을 저장하고, 점주가 변경한 옵션의 출처 URL은 비워 둔다. 점주가 함량 없이 이름·디카페인·사이즈·온도를 바꾸면 해당 옵션을 미확인으로 기록한다. 기존 DB에서 원래 메뉴 옵션을 찾을 수 없는 시드 항목은 건너뛴다. 나머지 옵션에는 공식 함량을 적재하고 출처 URL이 없는 점주 입력은 보존한다. 확인된 0mg은 0으로 저장한다. `SHOW CREATE TABLE menu_option_caffeine;`으로 소수점 타입과 외래 키를 확인한다.

## 001 추천 호출 제한

`001_recommendation_quota.sql`은 추천 호출 제한을 위한 InnoDB 테이블 두 개를 추가한다. 현재 검증 대상은 로컬 테스트 DB다. 운영 적용 전에는 대상 DB 백업과 JWT 연동, 오래된 이력의 정리 정책을 확정한다.

일일 한도는 한국 시간(Asia/Seoul, UTC+9) 자정에 초기화한다. 분당 한도와 활성 호출 슬롯은 자정에도 유지한다. GitHub Actions의 `Backend tests`는 MySQL 8.4 서비스와 `QUOTA_TEST_PORT`를 설정해 통합 테스트를 실행한다.

현재 `MysqlQuotaStore`는 테스트에만 연결되어 있다. 앱의 JWT 인증·추천 라우터 연결과 회원 BIGINT ID에 맞춘 호출 제한 `user_id` 변환·마이그레이션은 #29에서 다룬다. 그 전까지 문자열 ID를 받는 저장소 계약과 `VARBINARY(800)` 스키마를 유지한다.

비활성 사용자까지 포함한 이력 보존·배치 정리는 #46에서 다룬다. 운영 적용 전에 완료해야 한다.

로컬 MySQL 8.4에서 독립 연결 두 개로 검증하려면 아래 명령을 실행한다. MySQL 초기화가 끝나면 `backend` 폴더에서 테스트를 실행한다. 테스트가 빈 DB에 스키마를 적용한다.

```powershell
docker run -d --rm --name coffee-quota-test -p 127.0.0.1:33313:3306 -e MYSQL_DATABASE=coffee_quota_test -e MYSQL_USER=quota_test -e MYSQL_PASSWORD=quota-test-local -e MYSQL_RANDOM_ROOT_PASSWORD=yes mysql:8.4
$env:QUOTA_TEST_PORT = '33313'
npm test
Remove-Item Env:QUOTA_TEST_PORT
docker stop coffee-quota-test
```

## 커뮤니티·로그인 통합 (005)

005_unified_auth는 scripts/apply-community.cjs를 통해 적용한다. SQL만 실행하면 작성자 매핑이 완료되지 않는다.
백엔드를 중지하고 백업한 뒤 `npm run db:community`를 사용한다. 운영 환경은 승인된 배포 migration 절차에서
동일한 migrateAuth(connection)를 실행한다. community 전용 스크립트는 production에서 실행을 거부한다.

팀 users/refresh_tokens와 로컬 로그인 보안 검증을 하나로 통합한다. 기존 로컬 ID는 카카오 ID로 매칭하고,
작성자 관계를 users FK로 바꾼다. 이전 계정/세션 테이블은 legacy_ 접두사로 보관한다. 삭제하지 않는다.
004는 이전 구조 기록이며 새 설치에서는 실행하지 않는다. 이전 access/refresh는 재로그인이 필요하다.
프론트는 /auth/kakao/start의 state/flowToken을 사용해야 한다. 새 프론트/백엔드를 함께 반영한다.

실행 순서, 백업·재실행·검증은 docs/local-login-integration.md를 참조한다.
CI의 Community and auth (features/migration)는 각각 독립 MySQL 8.4 DB에서 기능/이전 테스트를 수행한다.

## 구매 기록 (010)

010_user_purchases.sql은 직접 입력한 미인증 구매 기록과 계정별 중복 요청 키를 저장한다.
로컬 npm run dev는 기존 DB를 백업하고 누락된 migration을 적용한다. 운영에서는 승인된 DB 배포 절차로 적용한다.
API 계약과 범위는 docs/screen-flows-purchases.md를 참조한다.

## 타임딜·주문·결제 (011)

011_commerce.sql은 타임딜, 재고 예약 주문, 결제 진행 상태와 주문 이력을 추가한다. 기존 메뉴/회원/구매 기록은 변경하지 않는다.
로컬 개발 시 기존 DB 백업 후 자동 적용한다. 운영에서는 API 배포 전 승인된 migration 절차로 적용한다.
키·CID·콜백 도메인 설정과 검증 범위는 docs/deals-orders-kakaopay.md를 참조한다.

## 카페인 코치 (013)

013_caffeine_coach.sql은 (develop의 012_ocr_budget과 번호가 겹치지 않도록 013을 쓴다) 카페인 코치 설정, 코치 대화, 주간·월간 리포트, 알림(중복 방지 키 포함), 푸시 토큰 테이블을 추가한다. 정의는 docs/erd/coffee_station_erd.sql을 따르며 기존 섭취 기록(caffeine_intakes)은 변경하지 않는다.
로컬 개발 시 기존 DB 백업 후 자동 적용한다. 운영에서는 API 배포 전 승인된 migration 절차로 적용한다.
설정 행이 없는 사용자는 서버 기본값(400mg, 방해 금지 22:00~08:00, 하루 최대 알림 3회)으로 동작한다. API는 docs/api.md의 카페인 코치 절을 참조한다.

## 영수증 인증과 쿠폰 (014)

`014_receipt_coupons.sql`은 영수증 인증(`receipts`)과 쿠폰(`coupons`) 테이블을 추가한다. 정의는 `docs/erd/coffee_station_erd.sql`을 따르고 기존 테이블은 변경하지 않는다. 구매 기록과는 `(user_id, request_key)`로 연결한다.

- 영수증 OCR 직후 서버가 읽은 매장·결제 일시·합계·승인번호로 `dedupe_hash`를 만들어 `PENDING` 행을 남긴다. 사용자가 고친 값은 인증 판단에 쓰지 않는다.
- 구매 기록 저장 트랜잭션에서 `CONFIRMED`로 바꾸며 `confirmed_hash` UNIQUE로 같은 영수증의 두 번째 인증(다른 계정 포함)을 막는다. ERD의 NULL 허용 UNIQUE 대신 이 열을 쓴다.
- 인증 3장째마다 `issue_key=RECEIPT:{user_id}:{n}` UNIQUE로 1,000원 쿠폰을 한 번만 발급한다. 만료는 스케줄 작업 없이 조회할 때 `valid_until`로 계산한다.
- 로컬 준비 manifest와 운영 적용 순서(`production-db.cjs`)에 등록했다.

## 테스트 매장 함량 일회 등록 (020)

`020_test_store_caffeine.sql`은 사용자가 지정한 Made_In_Sanhak 테스트 매장의 기존 네 옵션에 카페인 126/126/126/63mg을 등록한다. 매장 ID·이름과 옵션 ID·정의를 함께 제한하고 기존 수치(0 포함)·명시적 카페인 유무·출처를 보존한다. 개발·운영 manifest의 019 이후에 등록되어 빈 DB에서도 안전하게 적용된다. 이력 기반으로 한 번만 실행하며, 점주의 이후 삭제를 다시 채우지 않는다. 옵션 영양 행은 NULL도 보존하고, 옵션 행이 없더라도 메뉴 기본 함량(0 포함)이 있으면 등록하지 않는다. 직접 SQL을 재실행해도 기존 옵션 행은 변경하지 않는다.

운영 적용·검증 절차: [테스트 매장 함량 등록](../../../docs/test-store-caffeine-registration.md). 코드 자동 배포만으로 운영 DB가 갱신되지 않으므로 운영 DB 도구 적용이 필요하다.

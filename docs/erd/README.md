# 커피 주유소 ERD (목표 설계)

[`coffee_station_erd.sql`](coffee_station_erd.sql)은 2026-11-30 통합본(제약 복원판)이다. **목표 설계를 공유하는 문서이며 실행용 스키마가 아니다.** 현재 DB와 이름·타입이 다른 테이블이 많다.

## 사용 규칙

- 개발·운영 DB에 이 파일을 실행하지 않는다. `CREATE TABLE IF NOT EXISTS`는 이름이 같은 기존 테이블을 바꾸지 않고 건너뛰므로 두 설계가 섞인다. 외래키 추가 구문은 다시 실행할 수도 없다.
- `backend/scripts/prepare-development-db.cjs`에 이 파일을 등록하지 않는다.
- 실제 DB 변경은 기능 PR마다 `backend/sql/migrations/0NN_*.sql`로 추가하고, [`migrations/README.md`](../../backend/sql/migrations/README.md) 표와 준비 스크립트에 등록한다. 이미 적용한 파일은 수정하지 않는다.
- 실제 스키마의 기준은 `backend/sql/schema.sql`, `backend/sql/migrations/`, 준비 스크립트다.

## 이번 수정 요약

- UNIQUE·FK·CHECK·INDEX·AUTO_INCREMENT를 복원했다.
- 차량 등급을 없애면서 `users.total_cups`, `users.receipt_verify_count`를 삭제했다. 쿠폰 진행도는 `receipts`에서 `status='CONFIRMED'`인 행을 COUNT하고, 쿠폰 중복 발급은 `coupons.issue_key` UNIQUE로 막는다.
- `purchases.cafe_id`에 NULL을 허용하고 온도·옵션·단가·저장 요청·삭제일시 컬럼을 추가했다.
- `price_reports.receipt_id`에 NULL을 허용했다. 영수증이 없으면 메모가 필요하다.
- 새 테이블 7개: `purchase_requests`, `api_budgets`, `api_call_attempts`, `menu_option_caffeine`, `owner_menu_changes`, `order_status_histories`, `auth_login_flows`
- `reviews.source`, `orders` 멱등키·재고 선점, `payments` 승인 정보, `refresh_tokens.session_id`를 추가했다.

- 카페인 섭취·구매 기록의 함량을 옵션(`menu_option_caffeine`)과 같은 DECIMAL(8, 3)으로 맞추고 합계는 DECIMAL(12, 3)으로 했다. 함량과 합계 중 한쪽만 NULL인 기록은 CHECK로 거부한다.

"새 테이블"과 "복원"은 이전 ERD와 비교한 것이다. 실제 DB에 이미 있는지는 아래 표를 본다.

## ERD ↔ 실제 테이블 대응표

`develop` `19b7e3d`의 `schema.sql`, `migrations/*.sql`과 백엔드 코드를 읽어 확인했다.

- **구현됨**: 이름과 주요 컬럼이 같다. 세부 제약은 다를 수 있다.
- **이름·구조 다름**: 같은 역할의 테이블이 있으나 이름, 키, 컬럼이 다르다.
- **미구현**: 대응하는 테이블이 없다.

### 회원·인증·알림

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `users` | `users` | 이름·구조 다름 | 실제는 `active`, `last_login_at`이 있고 `terms_agreed_at`, `deleted_at`이 없다. `nickname`은 실제 100자, ERD 30자 |
| `user_preferences` | 없음 | 미구현 | 취향은 앱 기기에만 저장한다 |
| `auth_login_flows` | `auth_login_flows` | 구현됨 | 005. 실제 `expires_at`은 TIMESTAMP(3)이며 만료 인덱스가 없다 |
| `refresh_tokens` | `refresh_tokens` | 구현됨 | 실제 `session_id`는 NULL 허용(이전 토큰), 회원 삭제 시 CASCADE |
| `push_tokens` | 없음 | 미구현 | |
| `notifications` | 없음 | 미구현 | |

### 외부 API 사용량

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `api_usage` | 없음 | 미구현 | 일일 호출 수는 `recommendation_quota_attempts`의 시각으로 계산한다 |
| `api_budgets` | 없음 | 미구현 | merge된 PR #45의 OCR 월 한도는 DB가 아니라 파일(`CLOVA_OCR_USAGE_DIR`)로 센다. 이 테이블로 옮기는 것은 후속 작업 |
| `api_call_attempts` | `recommendation_quota_users`, `recommendation_quota_attempts` | 이름·구조 다름 | 001. 실제 `user_id`는 VARBINARY(800), 시각은 ms 정수, `api_type`이 없다. 현재 카페인 자연어 미리보기에서 사용하고 추천 라우터에는 연결되지 않았다 |

### 매장·메뉴·가격

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `brands` | `brands` | 이름·구조 다름 | 컬럼은 같으나 실제에는 AUTO_INCREMENT와 이름 UNIQUE가 없다 |
| `cafes` | `cafes` | 이름·구조 다름 | 컬럼은 같으나 실제에는 AUTO_INCREMENT, UNIQUE, FK, 인덱스가 없다 |
| `cafe_business_hours` | 없음 | 미구현 | |
| `tags` | 없음 | 미구현 | |
| `cafe_tags` | 없음 | 미구현 | |
| `favorite_cafes` | 없음 | 미구현 | 앱의 즐겨찾기는 기기에 저장한다 |
| `view_logs` | `cafe_interactions` | 이름·구조 다름 | 006. 실제는 `interaction_key` PK로 중복을 막고 `user_id`가 없다. 유형은 DETAIL_VIEW/DIRECTIONS(ERD는 DETAIL/ROUTE) |
| `menus` | `menus` | 이름·구조 다름 | 컬럼은 같으나 실제에는 AUTO_INCREMENT, UNIQUE, FK가 없다 |
| `menu_prices` | `menu_prices` | 이름·구조 다름 | 실제에는 `temperature`, `collected_at`이 없고 온도를 `option_name`에 저장한다. `size`는 실제 10자, ERD 20자. `verified_at`은 실제 NOT NULL. 실제에는 UNIQUE, FK, CHECK가 없다 |
| `menu_option_caffeine` | `menu_option_caffeine` | 구현됨 | 008, 010. 실제는 용량 CHECK와 CASCADE가 있고 ERD는 함량 상한(3000) CHECK가 있다 |
| `menu_price_histories` | 없음 | 미구현 | 점주 변경은 `owner_menu_changes`에 남는다 |
| `owner_menu_changes` | `owner_menu_changes` | 이름·구조 다름 | 008. 실제 id는 CHAR(36), `price_id` NOT NULL, `via` 없음 |

### 점주 인증

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `owner_invite_codes` | `owner_invites` | 이름·구조 다름 | 007. 실제는 `status` 대신 `used_at`, `revoked_at`, `expires_at`으로 판단한다. `issued_by`는 실제 `created_by`(NOT NULL) |
| `owner_invite_attempts` | `owner_invite_attempts` | 이름·구조 다름 | 007. 실제는 15분 구간에 실패 5회(`failures`, `window_until`), ERD는 5회 실패 시 1시간 잠금 |
| `owner_verifications` | 없음 | 미구현 | 초대 코드 사용 시 `cafes.owner_id`와 회원 권한을 바로 바꾼다 |

### 이벤트·타임딜·광고

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `time_deals` | `commerce_deals` | 이름·구조 다름 | 011. 실제 id는 CHAR(36), `status` 대신 `active`, `revision`·생성 멱등키가 있다. 메뉴명·사이즈·온도를 복사해 저장하고 `created_by`가 없다 |
| `events` | 없음 | 미구현 | `/api/events`는 있으나 `commerce_deals`에서 만들어 응답한다 |
| `ad_requests` | 없음 | 미구현 | |

### 영수증·구매·쿠폰

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `receipts` | 없음 | 미구현 | OCR 인식 API는 있으나 영수증을 저장하지 않는다 |
| `purchase_requests` | `purchase_batches` | 이름·구조 다름 | 010. 실제 PK는 (`user_id`, `request_key`) |
| `purchases` | `user_purchases` | 이름·구조 다름 | 010. 실제 id는 CHAR(36), `cafe_id` NULL + `cafe_name`. 직접 입력한 미인증 기록만 저장한다. `caffeine_mg`는 실제 INT, ERD DECIMAL(8, 3). ERD는 `receipt_id`나 `order_id`가 필요해 수기 입력도 `receipts` 행이 있어야 한다 |
| `price_reports` | `cafe_price_requests`, `owner_price_request_resolutions` | 이름·구조 다름 | 006, 008. 실제 id는 CHAR(36)이고 `receipt_id`가 없으며 `note`가 필수다. 처리 결과는 별도 테이블 |
| `coupons` | 없음 | 미구현 | 앱 화면은 있으나 API가 없다 |

### 주문·결제

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `orders` | `commerce_orders` | 이름·구조 다름 | 011. 실제 id는 CHAR(36), 쿠폰·`cafe_id` 없음, `deal_id` 필수. 실제 상태에는 REJECTED/EXPIRED가 없고 거절은 CANCELLED, 만료는 FAILED |
| `order_items` | 없음 | 미구현 | 주문 1건에 타임딜 1개라 수량·단가를 `commerce_orders`에 저장한다 |
| `order_status_histories` | `commerce_order_history` | 이름·구조 다름 | 011. 컬럼 구성은 같고 `order_id`가 CHAR(36) |
| `payments` | `commerce_payments` | 이름·구조 다름 | 011. 실제 PK는 `order_id`(주문당 1건). `tid`는 실제 NULL 허용 40자, ERD는 NOT NULL 30자. 금액·승인/취소일시 컬럼이 없고 `state`로 복구 상태를 관리한다 |

### 리뷰·커뮤니티·모임

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `reviews` | `community_reviews` (생성 리뷰 원본: `generated_reviews`) | 이름·구조 다름 | 006. `category`로 리뷰/신메뉴/질문을 통합하고 별점이 항상 필수다. `source`에 USER/GENERATED 저장. `receipt_id`, 인증 여부, 집계 컬럼, 숨김·삭제가 없다. 개발 준비 시 001의 생성 리뷰를 003이 가져온다 |
| `review_photos` | `community_review_images` | 이름·구조 다름 | 006. 실제는 S3 경로가 아니라 MEDIUMBLOB으로 DB에 저장한다 |
| `review_tags` | 없음 | 미구현 | |
| `review_summaries` | 없음 | 미구현 | 개발용 조회는 JSON 파일을 읽고 운영에서는 503 |
| `posts` | `community_reviews` | 이름·구조 다름 | `category`가 신메뉴/질문인 행. 실제는 `cafe_id`와 별점이 필수 |
| `post_photos` | `community_review_images` | 이름·구조 다름 | 리뷰와 같은 테이블을 쓴다 |
| `comments` | `community_review_comments` | 이름·구조 다름 | 006. 실제 id는 CHAR(36), 대상은 `review_id` 하나, 최대 1000자, `deleted_at` 없음 |
| `likes` | `community_review_likes` | 이름·구조 다름 | 006. 실제 PK는 (`review_id`, `user_id`), 대상은 `review_id` 하나 |
| `meetups` | `meetups` | 이름·구조 다름 | 009. 실제 PK는 `id`, 좌표·`member_count`·`status`·`deleted_at`이 없고 `cancelled`를 쓴다 |
| `meetup_members` | `meetup_members` | 구현됨 | 009 |
| `meetup_messages` | `meetup_messages` | 이름·구조 다름 | 009. 실제 컬럼은 `id`, `author_id`, `text`(1000자). ERD는 `message_id`, `user_id`, `content`(500자) |

### 카페인

| ERD 테이블 | 실제 테이블 | 상태 | 비고 |
| --- | --- | --- | --- |
| `caffeine_intake_requests` | `caffeine_intake_batches` | 이름·구조 다름 | 007. 실제 PK는 (`user_id`, `idempotency_key`), 저장 결과 id 목록을 JSON으로 둔다 |
| `caffeine_intakes` | `caffeine_intakes` | 이름·구조 다름 | 007. 실제는 CHAR(36) id, `consumed_on`, `intake` JSON. `deleted_at`이 없다 |
| `caffeine_coach_settings` | 없음 | 미구현 | 기준 400mg은 코드 상수 |
| `caffeine_reports` | 없음 | 미구현 | |
| `caffeine_coach_messages` | 없음 | 미구현 | |

### 실제 DB에만 있는 테이블

| 실제 테이블 | 용도 |
| --- | --- |
| `app_migrations` | 개발 DB 적용 이력 |
| `legacy_community_user_map` | 005 회원 통합의 이전 ID 매핑. 이전 DB에는 `legacy_` 보관 테이블이 더 있을 수 있다 |

## 미결정 사항

- **리뷰와 글의 통합**: 리뷰(`reviews`)와 신메뉴·질문 글(`posts`)을 ERD처럼 나눌지, 코드처럼 `category` 하나로 합칠지 팀 결정이 필요하다. 이 결정에 따라 `comments`, `likes`, 사진 테이블의 구조도 달라진다.

## 알려진 한계

- `receipts`의 중복 UNIQUE는 `cafe_id`나 `transaction_ref`가 NULL이면 MySQL이 중복으로 보지 않는다. `image_hash` 검사와 `REVIEW_REQUIRED` 상태로 보완한다.
- MySQL 8.4 실행 시 `TINYINT(1)` 표시 폭 사용 중단 경고(1681)가 12건 나온다. 실행 결과에는 영향이 없다.

## SQL 검증

빈 MySQL 8.4 DB에서 전체 실행을 확인했다(52개 테이블). `docs/erd/`의 SQL이 바뀌면 GitHub Actions의 `ERD check`가 임시 DB에서 다시 확인한다. 카페인의 소수 함량 보존, 양쪽 NULL 허용, 한쪽만 NULL·합계 불일치 거부도 확인한다. 이 검사는 실제 스키마와의 일치나 배포와는 관련이 없다. 해당 파일이 바뀔 때만 실행되므로 merge 필수 검사로 지정하지 않는다.

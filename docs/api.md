# 앱 ↔ Express API 안내

영수증 인증 리뷰·점주 집계, 주문 쿠폰, 픽업 알림·설정의 계약과 운영 적용 순서는 [서버 연결 보완](backend-service-completion.md)을 따른다.

`ORDER_READY`·`COUPON_ISSUED`의 `POST /api/notifications/:id/mute`는 400이며 알림 상태를 바꾸지 않는다. 수신 설정은 `PATCH /api/notifications/settings`의 `orderAlert`·`couponAlert`로 변경한다. 코치 알림의 mute 계약은 유지한다.

운영 시연의 명시적 활성화·DB 적용·로그인·공유 OCR 예산 계약은 [운영 시연 절차](production-demo.md)를 따른다. 지도 가격 조회와 제품 추천은 기능별 설정으로 열 수 있으며 개발용 추천 경로는 계속 차단한다. 운영 영수증 OCR도 서비스 로그인이 필요하다. 아래 과거의 production 일괄 차단 설명은 기본 비활성 상태를 뜻한다.

> 현재 구현 안내. 제품 목표 API 초안은 `산학프로젝트/최신 문서/커피 주유소 · API 명세서`에 있다. 추천 탭 구현과 검증 범위는 [추천 MVP 구현 기준](recommendation-mvp-implementation.md) 참조.

현재 구현된 AI 경로와 요청·응답은 [실시간 추천](ai-recommendation.md)을 따른다. 공통 성공 응답은 `{"success":true,"data":{},"message":null}`이다. `/health`는 서버·DB 상태를 보고한다.

카페인 섭취 기록은 [카페인 섭취 기록](caffeine-intake-api.md), 카페인 코치(`/api/caffeine/coach/*`)와 앱 안 알림(`/api/notifications`)은 [카페인 코치](caffeine-coach.md)를 따른다.

앱 안 알림에는 주문 알림 `ORDER_READY`도 들어온다. 점주가 픽업 준비 완료(`POST /api/owner/orders/:id/ready`)를 누르면 주문한 손님에게 한 번 생긴다. `GET /api/notifications`에서 주문 알림 항목은 `orderId`(= `targetId`, 주문 UUID)를 함께 내려 주고, 다른 알림에는 이 필드가 없다. 생성 규칙과 알림 설정은 [서버 연결 보완](backend-service-completion.md)을 따른다.

인증, 카페·메뉴, 구매, OCR 등 전체 제품 API 명세는 팀 계약 확정 후 추가한다. 구현되지 않은 경로를 현재 API로 표시하지 않는다.

## 영수증 메뉴 매칭

앱의 영수증 확인 폼은 메뉴명 앞의 `[포장]` 표시만 제거한다. 예를 들어 `[포장](HOT)아메리카노`는 읽은 내용 확인·구매 메뉴 수정 화면과 구매 저장값에 모두 `(HOT)아메리카노`로 반영한다. 온도·메뉴 옵션·수량·가격·매칭 정보와 서버의 OCR 원문은 유지한다.

OCR이 이름·수량·금액을 서로 다른 항목으로 반환한 경우의 복원 기준과 기존 APK 호환은 [영수증 품목 필드 분리 복원](receipt-item-grouping.md)을 따른다. 기존 `items` 응답 필드는 유지한다.

`POST /api/receipts/scan`은 OCR 매장명을 먼저 대조하고, 이름으로 매장을 확정할 수 없으면 도로명과 건물번호가 일치하는 매장을 찾는다. 후보가 하나로 좁혀지면 해당 매장의 판매 중인 메뉴만 조회한다. 표준명과 매장 별칭을 우선 비교하며, 일치하지 않으면 품목명 앞뒤의 온도·사이즈 표기나 끝의 `T/O`를 한쪽씩 또는 양쪽에서 제외한 후보를 비교한다. 예를 들어 `아메리카노(H) T/O`는 `아메리카노`에 연결되고, `아이스 퓨어 말차 Tall`은 `아이스 퓨어 말차`를 후보로 유지한다. 후보가 서로 다른 메뉴 ID를 가리키면 매칭하지 않는다. 행신 시드에서 추출한 별칭은 `backend/src/modules/receipts/haengsinAliases.json`에서 관리한다.

매장은 다음 순서로 확정한다. 확정한 매장 ID는 `matchedCafeId`로 응답한다. 매장 판정과 관계없이 `storeCandidates`(`{cafeId,name,address}` 최대 5곳: 확정 매장, 이름 일치, 주소 일치, 브랜드 일치 순)를 함께 준다. 인증할 수 있는 영수증(`id`가 있음)이면 그중 인증 매장으로 고를 수 있는 후보 ID에만 서버가 서명한 `storeCandidatesProof`(`<cafeId,...>.<HMAC>`)도 준다(`JWT_SECRET`에서 용도별 키를 만듦). 인증 후보는 매장을 확정했으면 그 매장 하나, 확정하지 못했으면 OCR 도로명 주소가 맞는 매장과 전체 매장명이 정확히 한 곳과 맞는 매장뿐이다. 브랜드만 같은 다른 지점은 확인용 후보로만 보이고 서명하지 않는다. 앱은 이 후보와 전체 매장 검색으로 "방문한 매장이 맞나요?" 확인을 받는다. 리뷰 작성과 점주 인증 집계에는 서버가 확정한 `matchedCafeId`, 또는 서명된 인증 후보 중 사용자가 고른 매장만 쓴다. 서명되지 않은 후보나 전체 검색으로 고른 매장은 구매 기록의 매장명으로만 남는다.

1. 매장명이 정확히 일치하는 매장이 주소 후보에 하나 있으면, 같은 주소에 다른 매장이 있어도 그 매장으로 확정한다(`storeMatch` 없음).
2. 이름과 주소가 모두 있는데 서로 다른 매장을 가리키면 `storeMatch: "conflict"`다.
3. 매장명이 정확하지 않고 같은 주소의 후보가 여러 곳이면, 영수증 매장명이 브랜드명(`brands.name`)으로 시작하는 후보가 정확히 하나일 때만 확정한다. 예: 매장명 `빽다방` + 주소 `충경로 52` → `빽다방 행신역점`. 이때는 `storeMatch: "address"`로 앱에서 사용자 확인을 받는다.
4. 주소 후보가 하나뿐이면 지금처럼 `storeMatch: "address"`로 확정한다.
5. 끝까지 하나로 좁혀지지 않으면 `storeMatch: "ambiguous"`다. 주소 없이 브랜드명만 있는 영수증은 지점을 추측하지 않는다.

`(ICE Tall)`, `(ICE/Tall)`, `[ICE,Tall]`처럼 여러 옵션이 괄호 안에 있으면 공백·슬래시·쉼표로 나눈 모든 항목이 알려진 옵션일 때만 그룹 전체를 제외한다. `(착즙)`이나 `(ICE/특별)`처럼 알려진 옵션만으로 이루어지지 않은 표기는 비교할 때 유지한다.

표준 메뉴가 하나로 확인된 품목에 `matchedMenuId`(`menus.menu_id` 문자열)와 `standardMenuName`을 추가한다. 원래 OCR 이름은 `menuName`으로 유지한다. 가격 옵션이 여러 개여도 메뉴 ID가 하나라면 메뉴는 매칭되며, 이 값은 개별 가격 옵션이나 영수증 인증을 의미하지 않는다. 판매 옵션이 하나로 확인되고 등록된 함량이 있으면 한 잔 기준 `matchedCaffeineMg`를 추가한다. 판매 옵션이 모호하거나 함량이 없으면 이 필드를 생략한다. 매장 조회가 실패하거나 전체 조회 제한인 1.5초를 넘기면 OCR 결과를 반환한다. 이미 매장을 찾았고 메뉴 조회만 실패하거나 제한 시간을 넘겼다면 매장 결과는 유지하고 품목은 미매칭 상태로 반환한다.

## 영수증 인증과 쿠폰 (`/api/coupons`)

서버 OCR로 읽은 영수증을 저장하고 인증하면 인증 3회마다(3·6·9번째 인증) 1,000원 쿠폰 한 장을 발급한다(키 `RECEIPT:<userId>:<n>`, 발급일부터 30일째 날 23:59:59 KST까지). 같은 영수증은 계정과 관계없이 한 번만 인증된다. 기존 인증에 쿠폰을 소급 발급하지 않는다. 결제 후 30일이 지났거나 매장·결제 일시·합계를 읽지 못한 영수증은 인증하지 않는다. 쿠폰은 일반 메뉴 주문(`cafeId`+`menuId`)에만 쓴다. 타임딜 견적·주문에 `couponId`를 보내면 422다. 일반 견적·주문에 `couponId`를 전달하면 서버가 할인·예약하며 결제 확정 시 사용, 미결제 종료 또는 전액 환불 확인 후 복구한다.

- `POST /api/receipts/scan` 응답에 다음 중 하나가 더해진다. 로그인한 사용자이고 인증할 수 있으면 `id`(영수증 UUID, 24시간 유효), 아니면 `verificationNote`(인증할 수 없는 이유). 인증 판단은 사용자가 고치기 전의 OCR 값으로 한다.
- `POST /api/purchases/batch`: 항목이 `source: "ocr"`, `receiptId: <id>`이면 같은 트랜잭션에서 영수증을 인증하고 쿠폰을 발급한다. 한 요청에는 영수증 한 장만 담는다. 선택 필드 `receiptCafeId`(숫자 문자열 또는 `null`)는 사용자가 확인한 방문 매장이다. 매장 ID를 보낼 때는 스캔 응답의 `storeCandidatesProof`를 `receiptCafeProof`로 함께 보내야 하며, 서명이 맞고 그 후보 안의 매장일 때만 첫 인증에서 그 매장을 인증 매장으로 연결해 리뷰 작성과 점주 인증 집계에 반영한다. 후보 밖 매장·서명 없음·위조·다른 영수증의 서명은 인증 전에 400이다(다른 매장의 리뷰 자격·점주 집계를 얻지 못하게 함). `null`은 매장 연결을 해제하고 항목의 매장명만 개인 구매 기록에 남긴다. 이 경우에도 영수증 도장과 쿠폰 적립은 유지된다. 없는 매장 400, 영수증 없는 저장에 보내면 400이다. 생략하면 OCR 매칭을 그대로 쓴다. 같은 영수증의 두 번째 인증은 409, 만료되거나 다른 사람의 `receiptId`는 409/404이며, 이 인증 거절에는 응답에 `code: "RECEIPT_REJECTED"`가 붙는다(저장 전체가 롤백됨). 앱은 이 코드일 때만 요청 키를 버리고 재촬영 또는 인증 없는 저장을 허용한다. 영수증 인증이 있는 저장은 회원 행 잠금을 트랜잭션의 첫 작업으로 잡아 같은 회원의 동시 저장을 직렬화한다. 같은 `idempotencyKey` 재시도는 인증·발급 없이 저장 결과만 돌려준다. 응답과 `GET /api/purchases`의 `verified`는 영수증 인증 여부이며, `true`여도 방문 매장이 확인되지 않으면 `cafeId`가 없다.
- `GET /api/users/me/statistics` → `{ reviewCount, stamps, receiptReward: { total, progress: 0, target: 1 } }`. `stamps`와 `total`은 누적 인증 수다.
- `GET /api/coupons?status=ACTIVE|USED|EXPIRED`(USER) → `Coupon[]`: `id, title, type(FIXED), value, minSpend, expiresAt, status, code(14자리 바코드), issuedAt, usedAt?, cafeId?, cafeName?`. 만료는 조회 시 `expiresAt`으로 계산한다.
- `POST /api/coupons/{couponId}/use`(USER) `{ cafeId? }` → 사용 처리된 `Coupon`. 매장 직원이 확인한 뒤 앱에서 누른다. 이미 사용 409, 만료 409, 다른 사람의 쿠폰 404.

## 휴게소 리뷰 (`/api/reviews`)

- 리뷰 응답의 `mine`은 로그인한 조회자가 글의 작성자일 때만 `true`다.
- 영수증 등록과 도장 적립은 구매 캘린더의 `POST /api/purchases/batch`에서 처리한다. 리뷰 화면에서는 이미 인증한 영수증의 방문 지점을 확인할 수 있다.
- `GET /api/reviews/eligible-cafes?includeUnlinked=true`는 `{ cafes, unlinked }`를 반환한다. `cafes`는 기존 목록이다. `unlinked`는 본인의 구매 내역이 남아 있고 매장 연결이 빠진 미사용 인증 영수증을 최근 결제순으로 최대 200장까지 반환한다. 각 항목은 `receiptId, storeName, purchasedAt, total, candidates, receiptCafeProof?`이다. 저장된 OCR 상호와 지점명이 한 곳으로 일치할 때만 후보와 서명을 발급한다. 메가커피·메가MGC커피의 브랜드 표기는 통일하고 지점 전체 이름은 구분한다.
- 후보가 없으면 `POST /api/receipts/scan`에 `reviewReceiptId`와 처음 등록한 사진의 `type, base64`를 보낸다. 본인의 미연결 영수증과 사진 해시가 일치해야만 OCR을 다시 요청한다. 응답은 `{ candidates: [{ cafeId, name, address }], receiptCafeProof? }`이며 새 구매·영수증을 만들지 않는다. 지점 근거가 없으면 후보는 빈 배열이다.
- `POST /api/reviews/confirm-visit`(회원) 요청은 `{ receiptId, cafeId, receiptCafeProof }`이다. 사용자가 확인한 서명 후보를 영수증과 구매 항목 전체에 연결하고 `{ receiptId, cafeId }`를 반환한다. 같은 확인을 재시도해도 도장·쿠폰은 늘지 않는다. 서명 불일치 400, 타인 영수증·구매 내역 없음 404, 이미 리뷰에 사용했거나 다른 매장에 연결된 건 409. 리뷰 등록은 기존 제한을 그대로 적용한다.
- `GET /api/reviews/eligible-cafes`(로그인 필수, 비로그인 401, `Cache-Control: no-store`) → `[{ cafeId, cafeName, address, reviewedToday, receipts: [{ receiptId, purchasedAt, total }] }]`. 본인 영수증 중 `status='CONFIRMED'`이고 `receipt_cafes`로 매장이 연결됐으며 `review_receipts`에 아직 쓰이지 않은 것만 매장별로 묶는다. 영수증과 매장 모두 최근 결제순이다. `reviewedToday`는 한국 시간 기준 오늘 그 매장에 쓴 리뷰가 있는지이며 삭제한 리뷰도 포함한다. 앱은 이 목록의 매장만 선택지로 보여 주고, 매장을 고르면 가장 최근 미사용 영수증을 쓴다.
- `GET /api/reviews/eligibility?cafeId=...` → `{ canReview, reviewedToday, message, receipts }`는 배포된 APK 호환을 위해 유지한다.
- `POST /api/reviews`는 `receiptId`가 필수다. 본인의 인증 영수증이 그 매장에 연결돼 있어야 하며(아니면 403), 이미 쓴 영수증과 같은 매장 당일 중복은 409다. 영수증 한 장당 리뷰 하나다.
- `PATCH /api/reviews/:id`는 본인 리뷰의 `rating`(1~5), `text`, `category`를 수정해 리뷰를 반환한다. 매장·사진·영수증 인증은 유지한다.
- `DELETE /api/reviews/:id`는 본인 리뷰의 공개 본문과 연결된 댓글·좋아요·사진을 삭제하고 `{ deleted: true }`를 반환한다. 작성일과 영수증 사용 이력은 보존해 삭제 후에도 하루 한 번·영수증당 한 번 제한을 적용한다. 수정과 삭제는 매장 평점을 갱신한다. 다른 작성자의 리뷰는 403, 없거나 삭제된 리뷰는 404다.

## 매장 (`/api/cafes`)

매장 API는 `backend/src/modules/cafes/router.ts` 한 곳에서만 정의한다. 리뷰 요약(`/:cafeId/review-summary`)만 `modules/reviewSummaries/router.ts`에 있다. 같은 접두사에 라우터를 새로 붙이지 않는다.

| 경로 | 요청 | 처리 |
| --- | --- | --- |
| `GET /api/cafes` (`menu` 있음) | `latitude`, `longitude`, `radius`, `menu`, `temperature`, 선택 `size`·`sort` | 지도 가격 조회. `MVP_CATALOG_MODE=mysql-seed`가 필요하며 운영 시연은 `PRODUCTION_DEMO_MAP_ENABLED`도 켜야 한다. 비활성 시 503 |
| `GET /api/cafes` (`menu` 없음) | 선택 `query`(이름·주소 검색), 선택 `latitude`·`longitude`·`radius` | 매장 목록·검색. 위치가 있으면 반경(기본 1000m) 안을 가까운 순으로 반환 |
| `GET /api/cafes/options` | 선택 `includeMenus=true` 또는 `false` | 생략·false면 기존 사이즈 배열, true면 `{ sizes: string[], menus: string[] }`. 지도 가격과 같은 활성화 조건을 사용한다. |
| `GET /api/cafes/:id` | 숫자 매장 ID | 매장 상세. `canOrder`는 일반 주문 가능 옵션이 있는지 나타낸다. 없는 ID는 404 |
| `GET /api/cafes/:id/menus` | 숫자 매장 ID | 매장 메뉴·가격 목록. 각 메뉴의 `canOrder`는 해당 옵션의 일반 주문 가능 여부다. 상세 응답의 메뉴에도 같은 필드를 제공한다. 없는 ID는 404 |

### 지도 가격 비교

- `menus`는 API가 지원하는 아메리카노, 카페라떼, 바닐라라떼, 콜드브루, 카푸치노, 디카페인 아메리카노, 카라멜 마키아또, 아인슈페너 8종이다. 해당 반경에서 판매 중인 메뉴는 실제 가격 조회 결과로 확인한다. `sizes`는 구버전과 같은 기본 2종의 사이즈 목록이다. 나머지 메뉴는 가격 응답의 판매 옵션에서 사이즈를 구한다.
- `temperature`는 `HOT` 또는 `ICE`다. 메뉴명의 공백과 카라멜 마끼아또 표기를 허용한다. 아이스 접두어는 `ICE`에만 허용한다. 디카페인 아메리카노는 `is_decaf=1`이고 표준명이 아메리카노 또는 디카페인 아메리카노인 경우만 조회한다. 공용 메뉴와 해당 매장 브랜드의 판매 중인 옵션만 비교한다.
- `size`는 생략하면 전체, 지정하면 DB 옵션의 원문과 정확히 비교한다. `sort`는 `price`(기본) 또는 `distance`다. 미지원 조건과 1,000개를 넘는 가격 옵션은 422, 판매점이 없으면 200과 빈 배열을 반환한다.
- 매장 `tags`의 `DT`는 DB의 드라이브스루 등록을 뜻한다. `menus[].id`는 가격 옵션 ID다. `caffeineMg`는 매장 상세와 같은 기준으로 한 잔 함량을 반환한다. 미확인은 `null`로 유지하며 0mg과 구분한다. 시연 가격의 `checkedAt`에는 함량 확인일을 사용하지 않는다.

## 로그인·회원

카카오 로그인만 앱 호출 경로에 맞춰 접두사 없이 `/auth`를 쓰고, 나머지는 `/api/auth`·`/api/users`를 쓴다. 카카오 토큰 교환은 서버가 `.env`의 `KAKAO_REST_API_KEY`·`KAKAO_CLIENT_SECRET`·`KAKAO_REDIRECT_URI`로 한다. 클라이언트 시크릿은 서버에서만 사용하며 앱에 넣지 않는다. 토큰 서명에는 `JWT_SECRET`이 필요하다(비어 있으면 로그인 500).

| 경로 | 요청 | 처리 |
| --- | --- | --- |
| `POST /auth/kakao` | `{ "code": "카카오 인가 코드", "redirectUri": "http://localhost:8080/auth/kakao/callback" }` | 카카오 토큰 교환 → 사용자 정보 조회 → 카카오 회원번호로 회원 저장(없으면 생성, 있으면 닉네임·사진 갱신) → `{ accessToken, refreshToken, user: { id, nickname, profileImageUrl } }` 반환 |
| `POST /api/auth/refresh` | `{ "refreshToken": "..." }` | 새 access·refresh 토큰 발급. 사용한 refresh 토큰은 폐기되어 다시 쓸 수 없음 |
| `POST /api/auth/logout` | `{ "refreshToken": "..." }` | refresh 토큰 폐기. 이미 폐기된 토큰이어도 200, `data: null` |
| `GET /api/users/me` | `Authorization: Bearer <accessToken>` | 내 정보 `{ id, nickname, profileImageUrl, role }` |

- **토큰**: access 토큰은 HS256 JWT(1시간, `sub`=회원 ID, `role`). refresh 토큰은 무작위 값(14일)이며 DB에는 SHA-256 해시만 저장한다(`users`, `refresh_tokens` 테이블).
- **오류**: `code` 누락·`redirectUri` 불일치·`refreshToken` 누락은 400. 카카오 교환 실패(예: 시크릿 누락 KOE010, 만료된 인가 코드)·만료/폐기된 refresh 토큰·유효하지 않은 access 토큰은 401. 카카오 설정 또는 `JWT_SECRET`이 없으면 500, DB를 쓸 수 없으면 503.
- **로그인 필요한 API 만들기**: 라우터에 `requireAuth`(`backend/src/middlewares/requireAuth.ts`)를 붙이고 `authOf(res).userId`로 회원 ID를 꺼낸다.
- **DB 준비**: 새 DB는 `backend/sql/schema.sql`, 기존 DB는 `backend/sql/migrations/002_auth_users.sql`을 적용한다.

## 개발용 추천 탭 경로 (2026-11-11)

현재 Express 접두사는 `/api/recommendations`이며 `/api/v1` 제품 명세와 다르다. `NODE_ENV=production`에서는 기본적으로 추천 경로가 503이며, 명시적 운영 시연 설정으로 제품 경로만 활성화할 수 있다. `MVP_CATALOG_MODE=mysql-seed`에서 행신 DEMO 가격만 조회한다.

아래 세 경로는 `Authorization: Bearer <accessToken>`이 필요하다. AI(Claude) 조건 추출만 사용자별로 분당 10회, 한국 시간 기준 일일 50회, 동시 1회로 제한한다. 한도 초과는 429를 반환하며 호출 기록은 실행 인스턴스들이 같은 MySQL에서 공유한다. 카페인 미리보기는 별도 한도를 사용한다.

| 경로 | 요청 | 처리 |
| --- | --- | --- |
| `POST /api/recommendations/search` | `{ "conditions": { "maxPrice": 5000, "purpose": null, "tastes": ["DECAF"], "features": ["OUTLET", "QUIET"], "lat": 37.62, "lng": 126.83, "travelMode": "walk", "travelMinutes": 5 } }` | AI 조건 추출 없이 DB 검색. 위치, 이동 시간, `features`는 선택 사항 |
| `POST /api/recommendations/chat/prepare` | `{ "message": "...", "selectedConditions": { "maxPrice": 3000, "purpose": null, "tastes": ["MILK"] }, "location": { "lat": 37.62, "lng": 126.83 } }` | mock 또는 Claude로 조건 추출 후 선택한 칩과 병합; 최종 조건·자연어 근거·미해결 항목·서명된 `proposalId` 반환 |
| `POST /api/recommendations/chat/confirm` | `{ "proposalId": "...", "confirmed": true }` | 제안을 발급받은 사용자·서명·만료·미해결 여부를 확인한 뒤 토큰에 담긴 조건으로 DB 검색. 요청 본문의 추가 조건은 무시 |

`/search`와 `/chat/confirm`은 공통 성공 응답의 `data`에 `items`를 반환한다. 예를 들어 일치하는 메뉴가 없으면 `{"success":true,"data":{"items":[]},"message":null}`이다. `/chat/prepare`의 `data.status`는 조건을 확인할 수 있을 때 `AWAITING_CONFIRMATION`, 미해결 조건이 있을 때 `NEEDS_CLARIFICATION`이다. 명시적 확인이 없거나 제안이 유효하지 않으면 `/chat/confirm`은 409를 반환한다.

`matchedMenu.caffeineMg`는 추천된 판매 옵션의 한 잔 함량이고, `caffeinePresent`는 같은 옵션에 별도로 확인된 포함 여부(`true`, `false`, 미확인 `null`)다. 숫자 함량이 있으면 해당 mg을 표시한다. 포함이 확인됐고 함량이 없으면 **카페인 포함 · 함량 미확인**, 없음이 확인되면 **카페인 0 mg**, 둘 다 모르면 **카페인 정보 미확인**을 표시한다. 기존 숫자 데이터는 그대로 사용하며 메뉴 이름이나 디카페인 분류로 함량을 추정하지 않는다.

개발 백엔드 인스턴스는 같은 `JWT_SECRET`과 MySQL DB를 사용한다. 추천 확인 서명 키는 `JWT_SECRET`에서 로그인 토큰과 다른 용도로 파생한다. 교체 전 발급한 추천 제안에 409가 반환되면 자연어 분석을 다시 요청한다.

기존 모의 경로인 `POST /`, `/prepare`, `/confirm`은 [실시간 추천](ai-recommendation.md)에 별도로 정리했다. 기존 프런트의 `RecommendationScreen`은 `api/recommendations.ts`를 통해 모의 `/prepare`와 `/confirm`을 호출하며, 기존 루트 경로는 백엔드 테스트에서 사용한다.

`selectedConditions`는 선택 사항이다. 자연어에서 언급하지 않은 예산·목적은 선택한 칩을 유지하며, 명시한 값은 자연어를 우선한다. 취향은 중복 없이 합친다. 위치는 `location`에서 반영하며, 이동 시간 칩을 선택해 `selectedConditions`에 좌표를 보낸 경우 그 좌표도 사용할 수 있다. 두 좌표가 모두 있으면 `location`을 우선한다. 이동 시간 칩은 서명된 조건에 포함한다. 자연어 원문 근거는 추출된 조건에 대한 것이며, 병합된 최종 조건 전체를 사용자가 확인한 뒤 검색한다. 조건 해제·제외 요청은 미지원으로 남기며 칩에서 변경한다.

이동 시간을 보내려면 `lat`·`lng`와 함께 `travelMode`(`walk` 또는 `drive`)와 `travelMinutes`(1~60 사이의 정수 분)를 보내야 한다. 조건 형식이 맞지 않으면 422를 반환한다. 도보 분당 70m, 차량 분당 500m로 환산한 직선 반경 안의 매장에서 가격순 상위 3곳을 고른다. 반경은 SQL에서 후보 수 제한(500곳)보다 먼저 적용하므로, 반경 밖 매장 수는 503 여부에 영향을 주지 않는다. 앱이 위치를 얻지 못하면 이동 시간 조건 없이 검색하고 화면에 미적용을 알린다.

Claude 호출은 응답 수신을 포함해 10초, 재시도 없이 1번으로 제한한다. 추천 이유 호출이 시간 초과되면 DB 검색 결과와 기본 문구를 그대로 반환한다. 자연어 추출이 시간 초과되면 504와 재시도·칩 검색 안내를 반환한다. 앱 요청 제한은 20초다.

지원 조건은 다음과 같다.

- 필수 조건: 0 이상 정수 예산, `DRIVE_THRU`, `DECAF`, `MILK`, 이동 시간.
- 메뉴명 `menuName`: 자연어에 나온 메뉴 하나를 `evidence.menuName`에 원문으로 담아 확인 제안에 서명한다. 메뉴명만 요청하거나 예산·매장 특징과 함께 요청할 수 있다. 서버는 후보를 고르기 전에 판매 중인 옵션의 표준 메뉴명을 공백·대소문자를 무시하고 비교한다. `라떼`는 `카페라떼`도 검색하며, 디카페인 요청은 `is_decaf`를 확인한다. 일치하는 판매 옵션이 없으면 `items: []`다. 기존 앱은 `/chat/confirm`에 `proposalId`를 보내는 방식으로 메뉴 조건을 적용한다.
- 매장 특징 `features`: `OUTLET`(콘센트), `QUIET`(조용한), `WORK`(공부·작업), `WIFI`(와이파이), `SPACIOUS`(넓은), `PARKING`(주차). 허용 코드만, 중복 없이 받고 아니면 422다. 비어 있으면 조건과 서명된 제안에 `features` 키를 두지 않는다. 서버는 근거만 떼어 보지 않고 원문 전체를 절 단위로 특징 사전에 다시 판정한다. `evidence.features`와 겹치는 긍정 언급이 있고 부정 언급이 없는 특징만 남기고, 나머지(예: '조용한'만 근거인데 `PARKING`, `콘센트는 필요 없고`의 `OUTLET`)는 조건에서 빼고 `unresolved`에 남긴다. 이때 상태는 `NEEDS_CLARIFICATION`이라 확인할 수 없다.
- 모의 추출(`EXTRACTION_MODE=mock`): 예산(`5천 원 이하`, `4,500원 미만`, `1.5만 원 이하`, `1만 5천 원 이하`), 일부 메뉴명(아메리카노, 바닐라 라떼 등), 디카페인·우유, 드라이브스루, 매장 특징을 함께 추출한다. 금액 전체를 해석할 수 없거나, 인식하지 못한 메뉴명·조건이 남거나, 여러 메뉴·온도·제외 요청이 있으면 `unresolved`에 남겨 되묻는다.
- 지원하지 않는 조건: 산미·고소함·단맛, 대화.

`features`가 없을 때의 검색은 다음과 같다.

- 가격순 상위 매장 3곳을 반환한다. 같은 가격이면 영수증 인증 리뷰 점수, 그다음 거리 순이다.
- 이유에는 영수증 인증·별점 4 이상 최신 리뷰 1건을 붙인다.
- 리뷰 추가 조회는 없다.

`features`가 있으면 상위 3곳으로 자르기 전에 후보 매장의 `community_reviews`를 조회한다.

- 조회 범위: 매장별 최근 50건이다. 삭제되지 않은 사용자 리뷰(미인증 포함)와 `source='GENERATED'` 예시 리뷰를 함께 조회한다.
- 판정: `reviewFeatures.ts` 사전으로 리뷰를 문장·절 단위로 나눠 특징별 긍정·부정을 정한다. 특징 명사(콘센트·주차 등)는 그 뒤의 서술어로 판정하고(`주차 금지`, `콘센트 고장`은 부정), 서술어가 긍정·부정 어느 쪽인지 알 수 없는 단순 언급(`주차장 옆이에요`)은 집계하지 않는다. 상태 표현(`조용해서`)은 연결 어미에서 끊어 뒤 절의 서술어(`사람도 없어요`)와 섞지 않는다. `콘센트랑 와이파이가 있어요`, `콘센트, 와이파이가 있어요`, `콘센트·와이파이가 없어요`처럼 `랑·와·도`나 쉼표·가운데점으로만 이어진 특징 명사는 뒤 서술어를 함께 쓴다. `주차장이 넓어요`, `주차 자리가 많아요`처럼 주차를 꾸미는 넓이 표현은 매장 넓이(`SPACIOUS`)가 아니라 주차(`PARKING`)로 판정한다. 매장별로 특징마다 긍정 리뷰 수가 부정 리뷰 수보다 많아야 일치다.
- 후보: 요청한 특징 중 1개 이상 일치한 매장만 남긴다. 일치한 매장이 없으면 `items: []`다.
- 정렬: 일치한 특징 수, 그다음 가격(이후 기존 기준) 순이다.
- 이유의 첫 문장: 일치한 리뷰 문장(DB 원문, 최대 120자)이다. 일치한 특징 수가 같으면 영수증 인증 방문자, 미인증 방문자, 예시 리뷰 순으로 최신 문장을 인용한다. 각 출처는 `영수증 인증 방문자의 리뷰`, `방문자 리뷰`, `예시 리뷰`로 표시한다.
- 확인하지 못한 특징은 `조용한지는 아직 리뷰에서 확인되지 않았어요.`처럼 알린다.

정상 빈 검색은 `items: []`이고 DB 오류는 503이다. 응답의 `matchedMenu`는 일치한 가격 옵션이고 `isDemo: true`, `checkedAt: null`이다. Claude 이유 선택은 설정이 `claude`일 때만 시도하며, 검증 실패 시 DB 근거 문구로 돌아간다. 실제 MySQL·Claude·기기 연결 성공 여부는 이 명세만으로 주장하지 않는다.

## 통합 로그인 보안·세션 계약 (PR #47)

1. `POST /auth/kakao/start {}` → `{authorizeUrl,redirectUri,state,flowToken}` (5분 일회용).
2. `POST /auth/kakao {code,redirectUri,state,flowToken}` → 기존 `{accessToken,refreshToken,user}` 형식.
3. `GET /api/users/me`는 users 회원·active·현재 세션을 검증하며 id/nickname/profileImageUrl/role을 반환한다.
4. refresh는 같은 세션의 토큰을 한 번만 교체한다. 서명 실패 시 기존 토큰을 유지한다. 로그인부터 최대 14일이다.
5. logout은 refresh뿐 아니라 해당 세션의 기존 access 요청도 차단한다. 반복 요청은 성공한다.

코드·redirectUri만 보내던 이전 클라이언트는 state/flowToken 방식으로 업데이트해야 한다.
이전 JWT/세션은 인증 DB 통합 이후 재로그인한다. 상세 DB 이전은 local-login-integration.md를 참조한다.

# 점주 메뉴판 OCR

점주의 직접 등록(`POST /api/owner/cafes/:cafeId/menus`)과 수정(`PATCH /api/owner/menus/:priceId`)에서 `caffeinePresent`와 `caffeineMg`를 선택적으로 입력할 수 있다. 예를 들어 포함 여부만 확인됐다면 `{"caffeinePresent":true,"caffeineMg":null}`을 보낸다. 두 값을 함께 보내 모순되면 400을 반환한다. 판매 옵션의 메뉴·사이즈·온도가 바뀌면 명시적으로 제출한 카페인 정보만 적용한다. 다른 지점의 판매 옵션은 수정하지 않는다.

점주 메뉴판은 `cafes.owner_id`로 실제 로그인 계정에 연결된 매장만 조회·변경할 수 있습니다. 초대 코드 발급·검증은 이 기능의 범위 밖입니다. 개발 앱에서 실제 API를 시험하려면 `USE_MOCK_API=false`가 반영된 번들과 이미 연결된 계정을 사용합니다.

| API | 동작 |
| --- | --- |
| `GET /api/owner/me` | 로그인 계정에 연결된 첫 매장과 등록 메뉴 수 조회 |
| `POST /api/owner/menu-board/scan` | `{ cafeId, images: [{ type, base64 }] }`를 받아 OCR 후보 반환 |
| `POST /api/owner/menu-board/diff` | 같은 사진 요청으로 등록 메뉴와 비교하고 변경 후보 반환 |
| `POST /api/owner/menus/bulk` | 확인 화면에서 선택한 메뉴 옵션 일괄 등록 |
| `POST /api/owner/menus/apply-diff` | 선택한 가격 변경, 새 메뉴, 판매 중지를 한 트랜잭션에서 반영 |

OCR은 JPEG/PNG 1~5장, 장당 10MiB·합계 20MiB까지 받습니다. 원본은 서버에 저장하지 않습니다. 메뉴명·가격을 위치 기준으로 추출하며 분류·사이즈·온도는 확인 화면에서 수정할 수 있습니다. 읽지 못한 사진이 있으면 갱신 후보를 만들지 않습니다. 온도 미확인 옵션은 가격 관리에 남지만 HOT/ICE로 필터링한 가격 비교에는 나타나지 않습니다.

실제 OCR 호출은 `NODE_ENV=development`, `HOST=127.0.0.1`에서만 열립니다. 기존 `CLOVA_OCR_URL`, `CLOVA_OCR_SECRET`, 한국 시간 기준의 `CLOVA_OCR_BUDGET_MONTH=YYYY-MM`, 확인한 `CLOVA_OCR_CALL_LIMIT`(기본 0), 영수증 OCR과 동일한 호출 기록 폴더의 절대 경로 `MENU_BOARD_OCR_USAGE_DIR`를 설정합니다. 영수증 브랜치의 기록 폴더는 `backend/artifacts/clova-quota`입니다. 두 경로에서 같은 월·한도·기록 폴더를 사용해야 한도를 공유합니다. 사진 한 장당 한 번 예약하고, 외부로 보내기 시작한 호출은 재시도하지 않습니다.


메뉴판 가격 보정:
- `3.5` 같은 소수점 표기는 사진에 `단위: 천원` 또는 `단위: 1,000원`이 명시된 경우에만 원 단위로 환산합니다.
- 단위가 확인되지 않으면 메뉴 후보를 유지하고 가격을 미확인으로 반환합니다. 점주가 원 단위 가격을 입력해야 반영할 수 있습니다.
- 변경 확인 화면에서 새 메뉴뿐 아니라 기존 메뉴의 변경 가격도 직접 수정할 수 있습니다. 기존 옵션의 ID·온도·사이즈는 유지합니다.
- 점주가 저장한 OWNER 가격은 점주 확인 여부·확인일과 함께 일반 추천 및 MVP DB 검색에도 반영합니다. 시연 가격의 출처는 구분하여 유지합니다.

온도·사이즈가 불명확한 변경 후보는 `existingOptions`로 기존 옵션을 제시합니다. 점주가 대상을 선택하면 해당 ID와 기존 가격을 사용한 가격 변경으로 반영하며, 자동 추정하지 않습니다. 천원 단위가 명시된 사진에서는 한두 자리 정수 가격도 천원 단위로 환산합니다.

사이즈 미인식 시 Regular로 추정해 가격을 변경하지 않습니다. 개별 가격의 `원` 표기를 사진 전체 단위보다 우선하고, 메뉴명 안의 숫자는 뒤따르는 가격과 구분하여 유지합니다.

HOT·ICE 헤더의 두 가격 열은 온도별 후보로 분리합니다. 구분할 수 없는 복수 가격은 가격 미확인 후보로 유지합니다. 두 OCR은 공통 `CLOVA_OCR_USAGE_DIR`(미설정 시 backend/artifacts/clova-quota)을 사용하며 월·호출 한도를 공유합니다. 기존 MENU_BOARD_OCR_USAGE_DIR도 공통 경로의 호환 설정으로 지원합니다.

같은 높이에 서로 다른 메뉴가 나열되면 메뉴·가격 쌍을 먼저 분리합니다. 한 메뉴의 복수 가격만 가격 열로 해석하며, 수동 확인 후보의 디카페인 등 분류와 기존 옵션의 정체성을 보존합니다.

OCR이 가격과 `원`을 별도 필드로 반환하면 같은 행의 인접 숫자와 통화 단위를 먼저 결합합니다. 결합된 필드의 신뢰도는 가장 낮은 값을 유지한 뒤 메뉴 분리·단위 판단·HOT/ICE 열 처리를 적용합니다.

메뉴명·숫자가 한 OCR 필드에 묶인 경우도 먼저 분리합니다. `메뉴 50원`, `메뉴`+`50원`, `메뉴`+`50`+`원`, `메뉴 50`+`원`이 동일한 원 단위 금액을 유지하도록 정규화합니다.

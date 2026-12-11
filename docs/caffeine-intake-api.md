# 카페인 섭취 기록 · API 및 구현 기준

기준 문서는 **커피 주유소 · API 명세서 수정본**(2026-11-24, develop + PR #39~#44 기준)이다. 이 문서는 해당 명세의 공통 규칙과 추천·구매·주문 계약을 따르는 **카페인 기능 구현 기준**이다. 기록 저장·일일 조회·삭제와 자연어 미리보기는 백엔드에 연결되어 있다. 주문 미리보기와 주문 기록 저장은 주문 조회 API를 연결하기 전까지 503을 반환한다. 수정본 §8에는 #40에서 기존 `/caffeine/today` 기능을 삭제한 이력이 있다. [팀 API 명세서 수정본](https://www.notion.so/422d5c5cc25181c2be0ce4154b4abf7c)

## 1. 사용자 흐름

1. 사용자가 “오전에 라떼 한 잔 마셨어”라고 입력하거나, 픽업 완료 주문에서 **마신 양 기록**을 누른다.
2. 앱에서 메뉴·사이즈·마신 양·섭취 시각을 확인하고 저장한다. 주문·영수증의 구매 수량은 섭취 합계에 자동으로 들어가지 않는다.
3. 앱은 오늘 확인된 카페인 합계를 표시한다. 사용자가 다음 메뉴를 고를 때, 그 메뉴를 마셨을 경우의 예상 합계와 기준 초과 여부를 보여준다.

함량 입력이 끝나지 않은 동안은 개발용 메뉴의 고정 데이터로 흐름을 검증한다. 운영에서 함량을 찾을 수 없는 메뉴는 `null`로 표시한다.

## 2. API 계약

팀 명세와 동일하게 `/api/...`, JSON, 문자열 ID, ISO 8601 시각을 쓴다. 모든 경로에 `Authorization: Bearer {accessToken}`이 필요하고, 서버는 인증된 사용자 ID로 기록과 주문을 조회한다.

| Method | 경로 | 요청 → 응답의 `data` | 권한 |
| --- | --- | --- | --- |
| POST | `/api/caffeine/intakes/preview` | `{ message }` 또는 `{ orderId }` → `{ status, items, unresolved, existingIntake? }` | USER |
| POST | `/api/caffeine/intakes/batch` | `{ idempotencyKey, items: CaffeineIntakeInput[] }` → `CaffeineIntake[]` | USER |
| GET | `/api/caffeine/daily?date=YYYY-MM-DD` | 날짜 생략 시 한국 시간 기준 오늘 → `{ date, knownCaffeineMg, unknownCount, adultReferenceMg, remainingCaffeineMg, overReferenceMg, items }` | USER |
| GET | `/api/caffeine/assessment?menuId={priceId}&date=YYYY-MM-DD` | 일별 요약 필드와 선택한 메뉴 옵션 `candidate`, `projectedCaffeineMg`, `status`, `recommendationConditions` 반환. 날짜 생략 시 한국 시간 기준 오늘 | USER |
| DELETE | `/api/caffeine/intakes/{intakeId}` | 잘못 등록한 내 기록 삭제 → `null`. 앱은 필요하면 수정한 값으로 다시 등록한다. | USER |

성공은 `{ "success": true, "data": ..., "message": null }` 형식이다. 실패는 `{ "success": false, "data": null, "message": "사용자에게 보여 줄 문구" }` 형식이다. 잘못된 입력은 400, 토큰 누락·만료는 401, 타인 소유는 403, 대상 없음은 404, 주문 상태나 멱등 키 충돌은 409다. 자연어 호출 한도는 429, AI(Claude) 오류는 502, DB 장애는 503을 사용한다.

### 입력·저장 필드

| 필드 | 의미 |
| --- | --- |
| `source` | `manual` 직접 입력, `naturalLanguage` 자연어에서 확인, `order` 주문에서 확인 |
| `menuName` | 사용자가 확인한 기록명. 주문 기록은 서버의 주문 상품명을 사용한다. |
| `menuId`, `size`, `temperature` | `menuId`는 기존 추천의 `matchedMenu.id`와 같은 가격 옵션 ID다. 서버가 이 ID로 사이즈·온도를 조회해 응답에 넣는다. |
| `quantity` | 본인이 실제 마신 양. MVP에서는 잔·캔 단위의 양의 정수를 받는다. |
| `consumedAt` | 실제 섭취 시각. 날짜 분류는 `Asia/Seoul` 기준이다. |
| `orderId` | `source: "order"`일 때 필수. 현행 주문은 단일 타임딜 상품과 수량으로 구성되므로 주문 ID를 사용한다. |
| `labelCaffeineMg` | 선택값. 사용자가 확인한 제품 표기의 1잔·1캔당 함량. 외부 음료의 제품 표기를 입력할 때 사용한다. |

저장 응답인 `CaffeineIntake`에는 서버가 확정한 `id`, `source`, `menuName`, `quantity`, `consumedAt`, `caffeineMg`, `totalCaffeineMg`와 해당되는 메뉴 옵션·주문 ID가 들어간다. `caffeineMg`는 1잔·1캔당 함량이다. 서버가 정확한 메뉴 옵션이나 사용자가 확인한 제품 표기에서 이 값을 얻어 저장한다. 값이 0mg으로 확인되면 `0`, 함량을 모르면 `null`이다. `totalCaffeineMg`는 `caffeineMg × quantity`이며, 함량 미확인 시 `null`이다. 이후 메뉴 값이 바뀌어도 기존 기록에는 저장 당시의 값이 남는다.

### 기록 후보와 저장

- 자연어 미리보기는 기존 추천의 준비·확인 흐름을 따른다. Claude는 메뉴명·수량·시각을 후보로 추출한다. 메뉴 옵션을 특정하려면 사이즈가 필요한 경우와 같이 확인할 항목이 있으면 `NEEDS_CLARIFICATION`과 `unresolved`를 반환한다. 확인 가능한 상태는 `AWAITING_CONFIRMATION`이다. 미리보기에서 확정하지 못한 필드는 생략한다. 사용자가 직접 입력으로 보완할 수 있다.
- 주문 미리보기는 서버가 로그인 사용자 소유의 `PICKED_UP` 주문인지 조회한다. 후보에 `orderedQuantity`를 담고 `quantity`는 사용자가 직접 정한다. 주문 상품이 정확한 메뉴 옵션에 연결되면 함량을 표시한다. 이미 기록한 주문이면 `status: "ALREADY_RECORDED"`, `items: []`, `unresolved: []`와 함께 `existingIntake`를 반환한다.
- 저장 시 서버가 입력을 검사한다. 주문 연동 시에는 소유권·상태를 다시 확인하고, 한 주문에 섭취 기록 한 건을 허용하며 주문 수량을 넘기면 거절한다. 같은 사용자와 `idempotencyKey`로 동일한 저장 요청을 재시도하면 기존 결과를 반환한다. 키에 연결된 기록을 삭제했거나 같은 키로 다른 입력을 보내면 409다. 배치는 최대 20건이며 전부 저장되거나 전부 실패하도록 처리한다.

저장 요청 예시. 150mg은 제품 표기를 입력하는 개발용 예시 값이다.

```json
{
  "idempotencyKey": "caffeine-log-01",
  "items": [
    { "source": "manual", "menuName": "병커피", "labelCaffeineMg": 150, "quantity": 1, "consumedAt": "2026-11-29T09:10:00+09:00" },
    { "source": "naturalLanguage", "menuName": "에너지드링크", "quantity": 1, "consumedAt": "2026-11-29T12:30:00+09:00" }
  ]
}
```

## 3. 일일 합계와 추천 반영

- `knownCaffeineMg`는 해당 날짜에 **함량이 확인된 기록**의 `totalCaffeineMg` 합계다. `unknownCount`는 함량 미확인 기록 건수다. 예를 들어 주문 음료 150mg과 함량 미확인 음료 한 건이면 **확인된 합계 150mg · 함량 미확인 1건**으로 표시한다.
- `adultReferenceMg`는 일반 성인용 식약처 최대 일일 섭취 권고량인 400mg이다. 화면에는 기준의 출처를 표시하고, 비교 문구는 “오늘 기록 기준 예상 420mg”처럼 작성한다. MVP는 일반 성인 대상이며 개인별 민감도에 따른 적정량은 계산하지 않는다. [식약처 카페인 안내](https://www.mfds.go.kr/brd/m_227/view.do?seq=27563) · [FDA 카페인 안내](https://www.fda.gov/consumers/consumer-updates/spilling-beans-how-much-caffeine-too-much)
- `remainingCaffeineMg`와 `overReferenceMg`는 확인된 합계와 기준의 차이다. 각각 음수가 되면 0으로 표시한다. 기준과 같으면 두 값이 모두 0이다.
- 다음 음료 평가 API에 추천이나 매장 메뉴의 옵션 ID를 전달한다. 서버가 **확인된 합계 + 후보 1잔의 함량**을 계산해 `BELOW_REFERENCE`, `AT_REFERENCE`, `ABOVE_REFERENCE` 상태를 반환한다. 후보 함량이 미확인이면 예상 합계는 `null`, 상태는 `UNKNOWN`이다. 함량 미확인 기록이 있으면 화면에 확인된 항목 기준임을 표시한다. 평가 요청은 섭취 기록을 생성하지 않는다.
- `ABOVE_REFERENCE`이면 `recommendationConditions: { "tastes": ["DECAF"] }`를 반환한다. 앱은 이 조건을 기존 `POST /api/recommendations/search`의 `conditions`로 전달하고, 대안의 메뉴 옵션 ID를 평가 API로 보내 예상 합계를 표시한다. 다른 상태에서 `recommendationConditions`는 `null`이다. [상품 검색 코드](../backend/src/modules/recommendations/productSearch.ts)

위 저장 요청 예시의 일일 조회 응답

```json
{
  "success": true,
  "data": {
    "date": "2026-11-29",
    "knownCaffeineMg": 150,
    "unknownCount": 1,
    "adultReferenceMg": 400,
    "remainingCaffeineMg": 250,
    "overReferenceMg": 0,
    "items": [
      { "id": "331563da-f72c-4a6b-9965-b348e3ae0d23", "source": "manual", "menuName": "병커피", "quantity": 1, "consumedAt": "2026-11-29T00:10:00.000Z", "caffeineMg": 150, "totalCaffeineMg": 150 },
      { "id": "42bf4c7a-285e-445f-9147-138539daf9a5", "source": "naturalLanguage", "menuName": "에너지드링크", "quantity": 1, "consumedAt": "2026-11-29T03:30:00.000Z", "caffeineMg": null, "totalCaffeineMg": null }
    ]
  },
  "message": null
}
```

## 4. 구현 순서와 완료 기준

로컬 `npm.cmd run dev`는 섭취 기록, 메뉴별 함량, AI 호출 제한을 적용한다. 수동으로 구성하는 DB는 [메뉴 함량 마이그레이션과 시드 실행 순서](../backend/sql/migrations/README.md#메뉴-옵션별-카페인-008-010)를 따른다. 별도로 DB를 관리하는 환경에서는 [섭취 기록 마이그레이션](../backend/sql/migrations/007_caffeine_intakes.sql)과 [AI 호출 제한 마이그레이션](../backend/sql/migrations/001_recommendation_quota.sql)을 적용한다. 자연어 미리보기는 `EXTRACTION_MODE=claude`에서 `ANTHROPIC_API_KEY`·`ANTHROPIC_MODEL`을 사용한다. 기본 모드에서는 직접 입력 안내를 반환한다.

| 순서 | 작업 | 완료 기준 |
| --- | --- | --- |
| 1 | 공통 기록 저장·조회와 개발용 함량 데이터 | 동일한 저장 요청을 재시도해도 한 번만 기록된다. 날짜가 한국 시간 자정을 넘으면 해당 날짜의 합계만 바뀐다. `null`은 미확인으로 세고 `0`은 확인된 값으로 처리한다. |
| 2 | 기존 추천 결과에 함량 연결 | 동일한 추천 요청을 섭취 기록 전후로 실행하면 예상 합계가 달라진다. 초과가 예상되면 디카페인 대안으로 이어진다. |
| 3 | 자연어 미리보기 연결 | 모호한 입력은 확인 화면으로 이어진다. 여러 음료를 인식하더라도 사용자가 저장한 항목만 합산한다. |
| 4 | 주문 상세에서 불러오기 | 본인 픽업 완료 주문에서 구매 수량보다 적은 양을 기록할 수 있다. 미결제·취소 주문과 이미 기록한 주문은 다시 합산되지 않는다. 실제 연동은 주문 조회와 정확한 메뉴 옵션 연결을 전제로 한다. |
| 5 | 실제 메뉴 DB 값 연결 | 개발용 함량 데이터를 실제 옵션별 값으로 교체한다. 같은 API 응답 형식으로 알려진 함량과 `null`을 처리한다. [현재 메뉴 스키마](../backend/sql/schema.sql) |

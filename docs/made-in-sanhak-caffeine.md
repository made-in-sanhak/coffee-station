# Made_In_Sanhak 카페인과 참고 레시피

## 실제 함량과 참고값 분리

매장 ID 990101, 이름 Made_In_Sanhak의 Regular/기본 HOT/ICE 비디카페인 커피에 참고 레시피가 있다. 에스프레소 1샷 63mg, 아메리카노·카페라떼 2샷 126mg이다. 이는 [Mayo Clinic 카페인 참고표](https://www.mayoclinic.org/healthy-lifestyle/nutrition-and-healthy-eating/in-depth/caffeine/art-20049372)를 바탕으로 샷 수를 가정한 것이며, 매장 레시피·실측으로 확인한 함량이 아니다.

이 값은 **일반 메뉴의 caffeineMg에 들어가지 않는다**. 섭취 저장·기준 판정·추천의 카페인 필터·영수증 매칭·코치 계산은 기존 공통 SQL의 확인된 값만 사용하고, 비어 있으면 null을 유지한다. 260mg 기록 후 함량 미확인 아메리카노를 선택해도 386mg으로 판정하지 않으며 UNKNOWN이다.

## 조회 전용 API

`GET /api/cafes/:id/caffeine-references`

성공 응답의 data 예:

```json
[
  {
    "menuId": "701",
    "name": "아메리카노",
    "size": "Regular",
    "temperature": "HOT",
    "referenceCaffeineMg": 126,
    "basis": "REFERENCE_RECIPE",
    "measured": false
  }
]
```

- 매장 ID·이름이 모두 맞고, 일반 함량이 없으며 옵션별 영양 행도 없는 대상만 반환한다.
- 다른 매장, 디카페인, 다른 사이즈·온도, 기존 함량이 있는 메뉴는 빈 목록 또는 해당 항목 제외다.
- 존재하지 않는 매장은 404다.
- 점주가 함량을 지운 옵션은 영양 행에 null이 남으므로 참고 목록에서도 제외된다. 일반 메뉴 재조회와 점주 PATCH 응답은 null을 유지한다.
- API는 읽기 전용이다. DB 쓰기·스키마 변경·환경 변수 추가가 없고 과거 기록도 바꾸지 않는다.

## 제출된 APK와의 호환

프런트와 기존 API 응답 구조는 변경하지 않는다. 기존 APK는 새 참고값 API를 호출하지 않으므로 이 참고값을 화면에 새로 표시하지 않는다. 기존 화면의 일반 caffeineMg와 섭취 계산을 안전하게 유지하기 위한 제한이다. 기존 APK 화면에 숫자를 표시하고 계산에도 쓰려면 점주가 확인한 실제 옵션 함량을 등록해야 한다.

기존 저장값(예: 아이스 카페라떼 100mg, 아이스티 0mg)은 그대로 사용한다. 이미 배포된 공통 SQL이 만든 과거 기록이 있다면 실제 함량 여부를 별도로 확인해야 하며, 이 PR은 확인 없이 과거 기록을 일괄 수정하지 않는다.

## 회귀 검사

CI production-demo MySQL 작업에서 다음을 검증한다.

- 일반 함량과 참고값의 분리, 매장·옵션 범위, 0·소수값 보존
- 실제 HTTP: 260mg + 미확인 메뉴의 assessment UNKNOWN, intake null 저장, daily 260mg 유지
- 코치 snapshot의 합계·남은 양·미확인 건수, 메뉴 lookup null
- 점주 PATCH 110mg 저장 → null 삭제 → PATCH 응답·일반 메뉴 재조회·DB·참고 목록 모두 삭제 유지
- 나중에 실제 함량을 등록해도 과거 미확인 기록을 소급 변경하지 않음

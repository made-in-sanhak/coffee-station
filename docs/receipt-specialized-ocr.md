# 영수증 특화 OCR 로컬 실행

개발 서버를 `HOST=127.0.0.1`에서 실행하고, 저장소 루트의 로컬 `.env`를 설정합니다.

- `RECEIPT_OCR_ENABLED=true`
- `CLOVA_RECEIPT_OCR_URL`: 발급받은 HTTPS 영수증 전용 URL (`/document/receipt`로 끝남)
- `CLOVA_RECEIPT_OCR_SECRET`: 영수증 전용 시크릿
- `CLOVA_OCR_BUDGET_MONTH`: 한국 시간 기준 월 (`YYYY-MM`)
- `CLOVA_OCR_CALL_LIMIT`: 이번 달 사용 가능한 호출 수 (1~100, 기본 0은 차단)

메뉴판은 기존 General OCR 설정을 사용합니다. 두 엔드포인트는 공통 호출 기록 폴더(`CLOVA_OCR_USAGE_DIR`)와 월 한도를 공유합니다.

`POST /api/receipts/scan`은 사진을 받아 매장명, 결제 일시, 총액, 품목을 기존 구매 입력 화면용으로 변환합니다. 결제 일시는 한국 시간으로 해석합니다. 화면에서 스캔 결과를 확인하고 수정한 뒤 기존 구매 저장 흐름으로 저장합니다. 이전 General OCR 샘플 JSON도 불러올 수 있습니다.

이름, 수량 또는 금액 중 읽은 정보가 있는 품목은 확인 화면에 표시합니다. 누락된 값은 직접 입력해야 저장할 수 있습니다.

매장명으로 하나의 매장을 찾지 못하면, 영수증 주소의 시·도 약칭을 정리하고 도로명과 건물번호를 등록 주소와 대조합니다. 주소가 한 매장에만 일치하면 해당 매장명을 제안합니다(`storeMatch: address`). 매장명과 주소가 서로 다른 매장을 가리키거나 주소 후보가 여러 곳이면 자동 연결을 보류합니다(`storeMatch: conflict` 또는 `ambiguous`). 이러한 경우에는 앱에서 매장명을 확인한 후 저장합니다. 매장을 찾은 뒤 메뉴 조회만 실패하거나 시간 초과된 경우에도 찾은 매장은 유지합니다.

[CLOVA Document OCR 영수증 API](https://api.ncloud-docs.com/docs/ai-application-service-ocr-ocrdocumentocr-receipt)

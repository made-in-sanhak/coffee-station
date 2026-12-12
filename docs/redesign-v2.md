# 커피 주유소 리디자인 v2 화면 목록

피그마 플러그인 v2의 `code.js`에 정의된 9개 묶음, 66개 프레임의 앱 대응표입니다. 상태가 달라지는 프레임은 같은 라우트에서 처리합니다. 외부 카카오페이 결제창은 결제사의 화면을 엽니다.

## 시작하기

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 01 | 로그인 | 첫 화면에서 앱이 하는 일을 말 대신 보여 줘요. 내 주변 최저가가 가격판에 바로 떠요.<br>카카오 로그인 하나만 크게 두고, 점주 로그인은 아래 링크로 내렸어요.<br>기능 칩 3개는 한 줄 설명이 붙은 목록으로 바꿨어요. | Login · [`LoginScreen.tsx`](../frontend/src/screens/auth/LoginScreen.tsx) | 아니요 |
| 01-B | 취향 설정 | 질문 5개가 한 화면에 몰려 있던 것을 3단계로 나눴어요. 첫 단계는 지도에 바로 쓰이는 메뉴만 물어요.<br>메뉴는 큰 타일로 바꿔 한 손으로 고르기 쉽게 했어요. 첫 번째로 고른 메뉴에 ‘지도 기본’ 표시가 붙어요.<br>사이즈·이용 방식·카페 유형·취향은 2~3단계로 옮겼어요. 건너뛰기는 오른쪽 위에 그대로 있어요. | Preference·Preferences · [`PreferenceScreen.tsx`](../frontend/src/screens/auth/PreferenceScreen.tsx) | 아니요 |
| 01-C | 위치 권한 안내 | 위치 확인만 담백하게 묻도록 설명 문구, 혜택 목록, 지도 그림을 모두 뺐어요(피드백 반영).<br>남긴 것은 제목, 위치를 어디에 쓰는지 한 줄, 허용과 나중에 하기 버튼뿐이에요. | LocationPermission · [`LocationPermissionScreen.tsx`](../frontend/src/screens/onboarding/LocationPermissionScreen.tsx) | 아니요 |

## 지도와 카페

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 02 | 지도 홈 | 지도 핀을 작은 가격판으로 바꿨어요. 가장 싼 곳은 진초록 판에 노란 숫자로 떠서 한눈에 찾을 수 있어요.<br>목록 위에 최저가와 평균을 같이 보여 주고, 매장마다 ‘평균보다 얼마 싼지’를 붙였어요.<br>위쪽 칩을 메뉴 · 아이스/핫 · 사이즈로 나눴어요. 지금은 ‘아이스 아메리카노’ 하나로 묶여 있어 온도와 사이즈를 따로 바꿀 수 없어요(피드백 반영).<br>목록 제목에 비교 기준(아메리카노 · 아이스 · 라지)을 적어 서로 다른 사이즈 가격이 섞이지 않게 했어요(피드백 반영).<br>하단 탭을 홈·지도·AI 추천·휴게소·내 기록 5개로 나눴어요. 지금은 홈 화면과 지도 화면이 같은 탭이었어요. | Map · [`MapScreen.tsx`](../frontend/src/screens/map/MapScreen.tsx) | 아니요 |
| 02-F | 지도 · 비교 조건 | 조건 시트를 끝까지 내리지 않아도 결과 수가 버튼에 바로 보여요. ‘카페 5곳 보기’처럼요.<br>하나만 고르는 온도·사이즈는 세그먼트로, 여러 개 고르는 추가 조건은 칩으로 구분했어요.<br>사이즈에서 ‘전체’를 뺐어요. 서로 다른 사이즈 가격이 한 목록에 섞이지 않게 하나만 고르게 했어요(피드백 반영).<br>초기화 버튼을 위로 올리고, 메뉴는 다른 메뉴까지 고를 수 있게 열어 뒀어요. | Map · 비교 조건 · [`MapScreen.tsx`](../frontend/src/screens/map/MapScreen.tsx) | 아니요 |
| 02-C | 검색한 장소로 지도 이동 | ‘최저’ 표시를 실제로 가장 싼 컴포즈커피(1,800원)에 붙였어요. 지금 화면은 2,000원 매장에 붙어 있어요.<br>검색어는 검색창 안에 남기고 지우기 버튼을 둬서, 내 주변으로 돌아가는 길이 두 가지가 돼요.<br>같은 가격은 같은 순위로 묶어 보여 줘요(메가·빽다방 공동 3위). | PlaceSearch → Map · [`PlaceSearchScreen.tsx`](../frontend/src/screens/map/PlaceSearchScreen.tsx), [`MapScreen.tsx`](../frontend/src/screens/map/MapScreen.tsx) | 아니요 |
| 02-D | 목록 펼침 · 대표 메뉴 (신규) | 목록에서 카페를 누르면 그 줄이 아래로 펼쳐지면서 대표 메뉴와 가격이 나와요(피드백 반영). 지도를 떠나지 않고 메뉴를 견줘 볼 수 있어요.<br>펼친 줄 안에 카페 보기와 주문하기를 두어 바로 다음 단계로 갈 수 있어요. 다시 누르면 접혀요. | Map · 새 목록 상태 · [`MapScreen.tsx`](../frontend/src/screens/map/MapScreen.tsx) | 아니요 |
| 03 | 카페 상세 | ‘리뷰 쓰기’ 자리에 ‘주문하기’를 두었어요. 타임딜이 없어도 언제든 주문할 수 있어요(기획안 반영). 리뷰는 구매 후와 휴게소에서 써요.<br>대표 메뉴 가격을 가격판에 크게 띄우고 ‘주변 평균보다 720원 싸요’를 같이 보여 줘요.<br>타임딜은 가격판 아래 노란 띠로 따로 뺐어요. 일반 주문과 섞이지 않아요.<br>가격 출처(점주 확인 · 10.11)를 가격판 안으로 올려서 믿고 볼 수 있게 했어요. | CafeDetail · [`CafeDetailScreen.tsx`](../frontend/src/screens/cafe/CafeDetailScreen.tsx) | 아니요 |
| 03-1 | 카페 상세 · 메뉴 분류 | 메뉴 분류를 화면 위에 붙는 밑줄 탭으로 바꿨어요. 스크롤해도 분류가 따라와요.<br>메뉴마다 + 버튼을 달아 바로 옵션을 고르고 주문서로 갈 수 있어요.<br>타임딜 중인 메뉴는 할인가를 노란색으로 따로 보여 줘요. | CafeDetail · 메뉴 분류 · [`CafeDetailScreen.tsx`](../frontend/src/screens/cafe/CafeDetailScreen.tsx) | 아니요 |
| 03-2 | 카페 상세 · 커피 전체 보기 | 펼친 목록도 같은 줄 높이와 + 버튼을 써서, 긴 목록에서도 가격 열이 한 줄로 맞아요.<br>‘메뉴 접기’는 목록 끝에 두고, 다음 분류(디카페인)가 바로 이어지게 했어요.<br>지금 화면은 길이가 1,090px까지 늘어나지만 개선안은 한 화면 안에서 스크롤해요. | CafeDetail · 커피 전체 · [`CafeDetailScreen.tsx`](../frontend/src/screens/cafe/CafeDetailScreen.tsx) | 아니요 |
| 03-B | 옵션 고르기 (신규) | 기획안의 상시 주문을 위해 새로 넣은 화면이에요. 메뉴의 + 버튼을 누르면 열려요.<br>온도·샷 추가·수량만 묻고, 버튼에 최종 금액을 바로 적어요(4,000원 · 주문서로).<br>결제 후 매장이 수락해야 제조가 시작된다는 걸 버튼 아래에 미리 알려 줘요. | CafeDetail · 새 옵션 시트 · [`MenuOptionSheet.tsx`](../frontend/src/screens/cafe/MenuOptionSheet.tsx) | 아니요 |
| 04 | 메뉴 가격 비교 | 최저·평균·최고 세 숫자를 가격판 하나로 모으고, 그 아래 가격 막대에 매장 위치를 점으로 찍었어요.<br>매장별 목록에 ‘평균보다 얼마’를 붙여 비싼 곳과 싼 곳이 바로 갈려요.<br>가격 기준(점주 등록·영수증 인증)을 목록 아래에 적어 숫자의 출처를 밝혔어요. | Compare · [`CompareScreen.tsx`](../frontend/src/screens/cafe/CompareScreen.tsx) | 아니요 |

## 홈과 AI 추천

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 15-B | 홈 | 홈 맨 위에 ‘내 주변 최저가 가격판’을 두었어요. 앱을 열자마자 오늘 가장 싼 곳이 보이고, 누르면 지도로 가요.<br>AI 추천·영수증 찍기·쿠폰·카페인을 아이콘 4개로 모아 한 번에 갈 수 있게 했어요.<br>쿠폰 진행도는 도장 3칸으로 보여 줘요. 남은 횟수 대신 ‘영수증 한 장이면 쿠폰이 나와요’라고 말해요.<br>타임딜 바는 15-A 팝업을 닫은 뒤에 남는 띠예요. 검은 띠에 남은 시간과 할인 내용을 한 줄에 담았어요.<br>딱딱했던 문구를 말 걸듯 바꿨어요. ‘오늘의 추천 매장’ → ‘오늘 들르기 좋은 카페’, 쿠폰 안내는 ‘영수증 한 장이면 쿠폰이 나와요’처럼요(피드백 반영). | Home · 새 화면 · [`HomeScreen.tsx`](../frontend/src/screens/home/HomeScreen.tsx) | 아니요 |
| 15-A | 홈 · 타임딜 팝업 | v2: 팀 피드백대로 아래 시트를 원래(v17 15-A)처럼 화면 가운데 팝업으로 되돌렸어요. 앱을 열면 홈 위에 떠요.<br>팝업 머리는 홈 가격판과 같은 짙은 초록에 노란 ‘타임딜’ 표, 할인율을 숫자판 글씨로 크게 써서 리디자인 화면들과 맞췄어요.<br>세트 구성 → 남은 시간 → 할인 전·후 가격 → 주문 버튼 순서는 원래 팝업 그대로예요. 재촉 문구 대신 ‘마감 전에 주문하면 20%’는 유지했어요.<br>‘오늘 하루 보지 않기’와 ‘닫기’는 원래대로 두었어요. 닫으면 15-B 홈 아래 검은 타임딜 띠로 이어져요. | Home · 팝업 · [`TimeDealPromotion.tsx`](../frontend/src/screens/events/TimeDealPromotion.tsx) | 아니요 |
| 05 | AI 추천 조건 | 고른 조건이 맨 위 문장에 바로 채워져요. ‘5천 원 이하로 공부·작업하기 좋은…’처럼 AI에게 무엇을 부탁하는지 읽을 수 있어요.<br>하나만 고르는 질문과 여러 개 고르는 질문(커피 취향)을 표시로 구분했어요.<br>추가 요청 칸에 예시(콘센트, 조용한 곳)를 넣어 무엇을 적을지 알려 줘요. | Recommend · [`RecommendScreen.tsx`](../frontend/src/screens/recommend/RecommendScreen.tsx) | 아니요 |
| 05-L | AI 추천 · 찾는 중 (신규) | 추천을 기다리는 동안 보여 줄 화면을 새로 만들었어요(피드백 반영). 무엇을 부탁했는지 문장은 위에 그대로 남겨요.<br>결과 카드 자리를 회색 뼈대로 미리 그려, 곧 3곳이 나온다는 걸 보여 줘요. 기다리기 싫으면 취소할 수 있어요. | RecommendationResult · 새 로딩 상태 · [`RecommendationResultScreen.tsx`](../frontend/src/screens/recommend/RecommendationResultScreen.tsx) | 아니요 |
| 05-N | AI 추천 · 맞는 카페 없음 (신규) | 조건에 맞는 카페가 없을 때 띄우는 알림창이에요(피드백 반영). 빈 결과 화면으로 넘기지 않고 조건 화면 위에 바로 알려요.<br>어떤 조건을 넓히면 되는지(예산·이동 시간) 한 줄로 알려 주고, 확인을 누르면 조건을 바로 고칠 수 있어요. | RecommendationResult · 새 빈 결과 상태 · [`RecommendationResultScreen.tsx`](../frontend/src/screens/recommend/RecommendationResultScreen.tsx) | 아니요 |
| 05-E | AI 추천 · 서버 오류 (신규) | 서버 문제로 추천을 못 받았을 때의 화면을 새로 만들었어요(피드백 반영).<br>고른 조건은 그대로 남겨 두고 ‘다시 시도’ 한 번으로 같은 부탁을 다시 보낼 수 있어요. | RecommendationResult · 새 오류 상태 · [`RecommendationResultScreen.tsx`](../frontend/src/screens/recommend/RecommendationResultScreen.tsx) | 아니요 |
| 06 | AI 추천 결과 | 1위 카드를 크게 키우고 바로 갈 수 있는 버튼(카페 보기 · 경유 길찾기)을 붙였어요. 2·3위는 작게 이어 붙였어요.<br>AI가 쓴 추천 이유는 초록 말풍선 안에 넣어 리뷰·가격 정보와 구분했어요.<br>내가 고른 조건은 위쪽 칩으로 남기고 ‘조건 바꾸기’로 바로 돌아갈 수 있어요.<br>순위는 가격·거리·리뷰로 정하고 AI는 이유만 설명한다는 점을 아래에 밝혔어요. | RecommendationResult · [`RecommendationResultScreen.tsx`](../frontend/src/screens/recommend/RecommendationResultScreen.tsx) | 아니요 |

## 주문과 결제

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 16 | 주문서 · 카카오페이 | 결제 금액을 영수증 모양 카드로 바꿨어요. 상품 금액 → 할인 → 최종 금액이 위에서 아래로 읽혀요.<br>타임딜 남은 시간은 맨 위 노란 띠 하나로만 보여 주고, 같은 정보가 여러 번 나오지 않게 했어요.<br>픽업 시간은 세그먼트로, 결제 버튼은 카카오페이 노란색으로 바꾸고 금액을 버튼에 적었어요.<br>동의 항목은 하나로 묶고 펼쳐 볼 수 있게 했어요. 지금 화면은 1,208px 길이였어요. | Order · [`OrderScreen.tsx`](../frontend/src/screens/order/OrderScreen.tsx), 일반 메뉴 주문 미리보기 MenuOrderPreview · [`MenuOrderPreviewScreen.tsx`](../frontend/src/screens/cafe/MenuOrderPreviewScreen.tsx) | 아니요 |
| 17 | 결제 대기 · 카카오톡 인증 | 지금 어디까지 왔는지 단계 목록 하나로 보여 줘요. 진행 중인 단계만 노란 점으로 강조했어요.<br>‘카카오톡 다시 열기’를 카카오 노란 버튼으로 바꿔 무엇을 하면 되는지 분명하게 했어요.<br>주문 정보는 접어서 금액만 크게, 타임딜 남은 시간은 그 아래 한 줄로 정리했어요. | PaymentPending · [`PaymentPendingScreen.tsx`](../frontend/src/screens/order/PaymentPendingScreen.tsx) | 아니요 |
| 외부 | 카카오페이 결제창 (외부) | ‘너무 상세하다’는 의견에 맞춰 주소·테스트 값 같은 개발 설명을 빼고, 외부 화면이라는 것과 흐름 세 단계만 남겼어요(피드백 반영).<br>결제가 끝나면 18 주문 완료, 취소하거나 실패하면 19로 돌아온다는 것만 적었어요. | PaymentPending → 외부 카카오페이 · [`PaymentPendingScreen.tsx`](../frontend/src/screens/order/PaymentPendingScreen.tsx) | 외부 결제 |
| 18 | 주문 완료 · 픽업 대기 | 픽업 번호 A-142를 가격판과 같은 숫자판에 아주 크게 띄웠어요. 카운터 앞에서 휴대폰을 내밀기만 하면 돼요.<br>결제 완료 → 주문 수락 → 제조 중 → 픽업 대기를 가로 진행 막대 하나로 줄였어요.<br>픽업 후에 리뷰를 쓸 수 있다는 안내를 넣었어요(리뷰는 구매 후에 쓰는 기획안 반영). 카페인 기록으로도 바로 이어져요. | OrderComplete · [`OrderCompleteScreen.tsx`](../frontend/src/screens/order/OrderCompleteScreen.tsx) | 아니요 |
| 19 | 결제 실패 · 취소 | ‘돈은 빠져나가지 않았어요’를 초록 안내로 맨 위에 올렸어요. 실패 화면에서 가장 먼저 궁금한 것이에요.<br>타임딜 가격이 아직 유지된다는 점과 남은 시간을 금액 바로 옆에 두었어요.<br>다시 결제하기 버튼에 금액을 적고, 다른 결제 수단으로 바꾸는 길도 열어 뒀어요. | PaymentFailure · [`PaymentFailureScreen.tsx`](../frontend/src/screens/order/PaymentFailureScreen.tsx) | 아니요 |

## 기록과 쿠폰

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 07 | 영수증 찍기 | 카메라 화면을 꽉 채우고 셔터를 가운데 크게 뒀어요. 앨범에서 고르기와 직접 입력은 셔터 양옆에 있어요.<br>쿠폰 진행도를 카메라 위 작은 알약으로 줄였어요. 문구는 ‘영수증 한 장이면 쿠폰이 나와요’예요(피드백 반영).<br>영수증을 맞출 네 귀퉁이 표시를 노란색으로 바꿔 어두운 곳에서도 잘 보이게 했어요. | Receipt · [`ReceiptScreen.tsx`](../frontend/src/screens/receipt/ReceiptScreen.tsx) | 아니요 |
| 08 | 인식 결과 확인 | 찍은 영수증을 작게 옆에 붙여 두어, 읽은 내용과 원본을 같이 볼 수 있어요.<br>읽어 낸 칸마다 초록 체크를 달고 ‘수정’은 오른쪽에 모았어요.<br>저장하면 무엇이 생기는지(세 번째 인증 → 쿠폰)를 버튼 바로 위에 알려 줘요. | ReceiptReview · [`ReceiptReviewScreen.tsx`](../frontend/src/screens/receipt/ReceiptReviewScreen.tsx) | 아니요 |
| 22-2 | 저장 후 · 마신 양 기록 | 저장이 끝났다는 걸 시트 맨 위에 초록 줄로 먼저 알려 줘요. 그다음 카페인 질문으로 넘어가요.<br>산 잔 수와 마신 잔 수를 나눠서, 같이 산 음료는 0잔으로 둘 수 있어요.<br>버튼에 기록될 카페인 양(275mg)을 미리 적어 두었어요. 건너뛰기도 같은 높이에 있어요. | ReceiptReview · 카페인 시트 · [`ReceiptIntakeSheet.tsx`](../frontend/src/screens/receipt/ReceiptIntakeSheet.tsx) | 아니요 |
| 09 | 구매 캘린더 | 제목에 화면 번호(‘09 구매 캘린더’)가 그대로 나오던 것을 고쳤어요.<br>날짜 아래 점 대신 그날 쓴 금액을 적어, 달력만 봐도 많이 쓴 날이 보여요.<br>구매 내역마다 ‘리뷰 쓰기’를 달았어요. 리뷰는 산 뒤에 쓰는 기획안 흐름이에요.<br>구매/카페인 전환을 위로 올려 22-1 카페인 달력과 같은 화면으로 묶었어요. | Calendar · [`CalendarScreen.tsx`](../frontend/src/screens/purchase/CalendarScreen.tsx) | 아니요 |
| 22-1 | 구매 캘린더 · 카페인 | 카페인 달력은 칸 색만으로 위험도를 읽게 했어요. 150 미만은 흰색, 150부터 연한 노랑, 300부터 진한 노랑, 400을 넘으면 빨강이에요.<br>하루 평균·많이 마신 시간·기준을 넘긴 날을 가격판 한 장에 모았어요.<br>코치 리포트 알림은 달력 바로 아래에 두어 ‘왜 월요일에 많이 마셨는지’로 이어지게 했어요. | Calendar · 카페인 탭 · [`CalendarScreen.tsx`](../frontend/src/screens/purchase/CalendarScreen.tsx) | 아니요 |
| 10 | 쿠폰함 | 쿠폰을 진짜 쿠폰처럼 절취선이 있는 표로 바꿨어요. 왼쪽 큰 숫자만 봐도 얼마짜리인지 알 수 있어요.<br>바코드는 가장 위 쿠폰에만 펼쳐 두고, 화면 밝기를 올리는 버튼을 붙였어요.<br>‘다음 쿠폰까지 영수증 1회’처럼 어색했던 말을 ‘영수증 한 장만 더 인증하면 쿠폰이 나와요’로 바꾸고, 도장 3칸으로 진행을 보여 줘요(피드백 반영). | Coupons · [`CouponsScreen.tsx`](../frontend/src/screens/coupon/CouponsScreen.tsx) | 아니요 (실제 모드는 `/api/coupons`, 영수증 인증 3장마다 1,000원 쿠폰) |

## 카페인

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 21-1 | 오늘 카페인 | 막대 대신 자동차 연료계 모양 게이지로 바꿨어요. 바늘이 빨간 구간(300mg~)에 가까워질수록 조심하라는 뜻이에요.<br>‘기준까지 175mg 남았어요’를 숫자 바로 아래 한 줄로 두어 지금 마셔도 되는지 바로 읽혀요.<br>함량을 모르는 음료는 합계에서 빠졌다는 걸 노란 알약으로 알리고, 목록에서 바로 함량을 넣을 수 있어요. | Caffeine · [`CaffeineScreen.tsx`](../frontend/src/screens/purchase/CaffeineScreen.tsx) | 아니요 |
| 21-2 | 마신 음료 · 말로 입력 | ‘이렇게 말해도 돼요’ 예시와 화면 아래 큰 마이크를 빼고, 녹음 버튼을 편집창 오른쪽 아래에 넣었어요(피드백 반영).<br>말한 내용은 편집창 안에 바로 적혀서, 틀린 곳은 손으로 고친 뒤 음료 확인으로 넘어가요.<br>AI가 하는 일(메뉴·양·시각 정리)과 하지 않는 일(카페인 계산)은 한 줄로 줄였어요. | Caffeine · 자연어 입력 · [`CaffeineScreen.tsx`](../frontend/src/screens/purchase/CaffeineScreen.tsx) | 아니요 |
| 21-3 | 기록 확인 · 확인 필요 | 확인이 필요한 음료만 노란 테두리로 감싸고, 무엇을 골라야 하는지 바로 그 안에 적었어요.<br>사이즈를 고르기 전에는 저장 버튼이 잠기고, 버튼 문구가 ‘사이즈를 골라 주세요’로 바뀌어요.<br>함량을 모르는 음료는 비워 둬도 저장된다는 걸 버튼 아래에 알려 줘요. | Caffeine · 확인 필요 · [`CaffeineScreen.tsx`](../frontend/src/screens/purchase/CaffeineScreen.tsx) | 아니요 |
| 21-4 | 기록 확인 · 저장 | 사이즈를 고르면 그 자리에서 카페인 양(75mg)이 붙고 노란 테두리가 사라져요.<br>저장하면 오늘 합계가 어떻게 바뀌는지(150 → 225mg)를 버튼 바로 위 가격판에 보여 줘요.<br>버튼에 저장할 건수를 적어 무엇이 저장되는지 분명하게 했어요. | Caffeine · 저장 · [`CaffeineScreen.tsx`](../frontend/src/screens/purchase/CaffeineScreen.tsx) | 아니요 |
| 21-5 | 마신 음료 · 직접 입력 | 자주 마신 음료를 맨 위 칩으로 꺼내 한 번에 고를 수 있게 했어요. 카페인 양도 같이 보여요.<br>매장 메뉴는 검색으로, 그 밖의 음료는 아래 칸에 직접 적는 두 갈래로 나눴어요.<br>함량 칸을 비우면 어떻게 저장되는지 칸 바로 아래에 적었어요. | Caffeine · 직접 입력 · [`CaffeineScreen.tsx`](../frontend/src/screens/purchase/CaffeineScreen.tsx) | 아니요 |
| 21-6 | 주문에서 마신 양 기록 | ‘몇 잔 마셨나요’를 컵 버튼 두 개로 바꿨어요. 숫자를 올리고 내리는 것보다 빠르게 고를 수 있어요.<br>기록하면 오늘 합계가 425mg이 되어 기준을 넘는다는 걸 버튼을 누르기 전에 알려 줘요.<br>주문 종류는 ‘앱 주문(타임딜)’으로 적어 일반 주문과 구분했어요(기획안 반영). | OrderComplete → Caffeine(orderId) · [`OrderIntakeRecord.tsx`](../frontend/src/screens/order/OrderIntakeRecord.tsx) | 예 (실제 모드는 준비 중) |
| 21-7 | 이미 기록한 주문 | 같은 주문을 두 번 기록하려 할 때 막는 화면이에요. 이미 남긴 기록을 카드로 보여 줘서 무엇이 저장됐는지 확인할 수 있어요.<br>바꾸고 싶을 때의 방법(지우고 다시 기록)을 두 번째 버튼으로 바로 이어 두었어요. | Caffeine(orderId) · 중복 기록 · [`OrderIntakeRecord.tsx`](../frontend/src/screens/order/OrderIntakeRecord.tsx) | 예 (실제 모드는 준비 중) |
| 21-8 | AI 추천 · 카페인 예상 | 추천 메뉴를 마시면 오늘 카페인이 어디까지 가는지 막대 하나로 보여 줘요. 기준선을 넘는 부분만 빨갛게 칠했어요.<br>‘디카페인으로 다시 찾기’를 링크에서 버튼으로 키워 바로 고를 수 있게 했어요.<br>함량을 모르는 매장은 회색 표시로 따로 알려 줘요. | RecommendationResult · 카페인 예상 · [`RecommendationResultScreen.tsx`](../frontend/src/screens/recommend/RecommendationResultScreen.tsx) | 아니요 |
| 22-3 | 11월 카페인 리포트 | 한 달 막대그래프에 400mg 기준선을 긋고, 넘은 날(모두 월요일)만 빨갛게 칠했어요. 코치의 첫 문장이 그래프에서 바로 보여요.<br>코치 분석은 아이콘이 붙은 카드 4장으로 나눠, 무엇을 알아냈고 다음에 무엇을 할지 순서대로 읽혀요.<br>숫자는 서버가 계산하고 AI는 문장만 다듬는다는 점을 맨 아래에 밝혔어요. | CaffeineCoach · 새 리포트 · [`CaffeineCoachScreen.tsx`](../frontend/src/screens/purchase/CaffeineCoachScreen.tsx) | 예 |
| 22-4 | 카페인 코치 대화 | 오늘 마신 양과 남은 여유를 대화창 위에 막대로 고정해, 대화 중에도 기준이 보여요.<br>코치 답변 안에 ‘R은 괜찮고 L은 넘어요’를 비교 카드로 넣어 숫자를 다시 읽지 않아도 돼요.<br>다음에 물어볼 만한 질문을 버튼으로 깔아 두고, 입력창에는 음성 입력을 붙였어요. | CaffeineCoach · 새 대화 · [`CaffeineCoachScreen.tsx`](../frontend/src/screens/purchase/CaffeineCoachScreen.tsx) | 예 |
| 22-5 | 코치 알림 (앱 푸시) | ‘아침 커피, 기록할까요?’ 알림에 [마셨어요 · 안 마셨어요] 버튼을 붙였어요. 앱을 열지 않고 바로 기록할 수 있어요.<br>알림 제목에 숫자를 앞세워(오늘 225mg) 잠금화면에서 훑어봐도 핵심이 읽혀요.<br>지난 알림은 작게 접어 두어 오늘 알림이 먼저 읽혀요. | CaffeineCoach · 새 알림 미리보기 · [`CaffeineCoachScreen.tsx`](../frontend/src/screens/purchase/CaffeineCoachScreen.tsx) | 예 |
| 22-6 | 카페인 코치 설정 | ‘내 하루 기준’을 맨 위에 크게 두고 슬라이더로 바꿀 수 있게 했어요. 식약처 권고(400mg)는 눈금에 표시했어요.<br>알림 4가지는 언제 오는지 한 줄 설명과 켜고 끄는 스위치를 같은 줄에 두었어요.<br>방해 금지 시간과 ‘하루 최대 3번’ 약속을 아래에 묶어 알림이 지나치지 않다는 걸 보여 줘요. | CaffeineCoach · 새 설정 · [`CaffeineCoachScreen.tsx`](../frontend/src/screens/purchase/CaffeineCoachScreen.tsx) | 예 |

## 휴게소

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 12 | 휴게소 · 커피 리뷰 | ‘커피 리뷰 ▾’ 드롭다운을 밑줄 탭 두 개로 바꾸고 이름을 ‘이야기 · 모임’ 두 개로 줄였어요. 지금은 휴게소·커피 리뷰·같이 가요 세 이름이 섞여 있고, 리뷰 탭 안에 신메뉴·질문 글도 들어 있어요(피드백 반영).<br>리뷰 쓰기를 + 버튼 대신 글자가 있는 버튼으로 바꿨어요. 카페 상세에서 옮겨 온 리뷰 쓰기의 새 자리예요(기획안 반영).<br>영수증으로 확인한 리뷰에는 ‘구매 인증’ 표시를 붙여 믿을 만한 글을 구분했어요.<br>AI 신메뉴 요약은 가격판 띠로 바꾸고 브랜드 이름을 미리 보여 줘요. | Community · 이야기 · [`CommunityScreen.tsx`](../frontend/src/screens/community/CommunityScreen.tsx) | 아니요 |
| 12-B | 휴게소 · 모임 | 모임 날짜와 시간을 카드 왼쪽 달력 칸에 크게 뽑았어요. 오늘 모임은 진초록으로 칠해 먼저 눈에 띄어요.<br>‘1자리 남음’은 빨간 표시로, ‘모집 중’은 초록 표시로 나눠 서두를 모임이 바로 보여요.<br>모임 만들기를 오른쪽 아래 버튼으로 옮기고, 위쪽은 동네·정렬 설정만 남겼어요.<br>‘같이 가요’를 탭 이름 ‘모임’으로 맞춰 휴게소 안의 이름을 둘(이야기 · 모임)로 줄였어요(피드백 반영). | Community · 모임 · [`CommunityScreen.tsx`](../frontend/src/screens/community/CommunityScreen.tsx) | 아니요 |
| 12-C | 모임 상세 | ‘카공’ ‘모집 중’ ‘카공족’이 붙어 읽히던 것을 나눴어요. 분류는 테두리 표시, 모집 상태는 초록 표시로 다르게 칠하고 사이를 띄웠어요(피드백 반영).<br>모임장 줄은 이름 · 역할 표시 · 시간을 각각 다른 모양으로 써서 단어가 섞이지 않아요.<br>언제·어디서·몇 명을 가격판 한 장에 모으고, 빈 자리는 점선 원으로 그렸어요. | MeetupDetail · [`MeetupDetailScreen.tsx`](../frontend/src/screens/community/MeetupDetailScreen.tsx) | 아니요 |

## 점주 인증

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 14-0-1 | 점주 로그인 | v2: 가운데가 비어 있던 검은 화면을 01 로그인과 같은 틀(왼쪽 정렬 제목 · 판 · 기능 목록 · 카카오 버튼)로 다시 짰어요. 점주 화면이라 바탕만 검정이에요.<br>원래 흐름(카카오 로그인 → 초대 코드 6자리 → 매장 확인)을 판에 1·2·3으로 보여 줘서, 로그인 뒤에 무엇을 하는지 먼저 알 수 있어요.<br>버튼처럼 보이던 기능 칩은 01과 같은 한 줄 설명 목록으로 바꿨어요(이전 피드백 반영 유지).<br>‘일반 사용자이신가요? 사용자로 로그인’과 연결 안내 한 줄은 원래 자리(카카오 버튼 아래)로 돌려놓았어요. | OwnerLogin · [`OwnerLoginScreen.tsx`](../frontend/src/screens/owner/invite/OwnerLoginScreen.tsx) | 아니요 |
| 14-0-2 | 초대 코드 입력 | 맨 위 제목(초대 코드 입력), 제목 아래 두 줄 설명, ‘코드가 없나요? 점주 인증 신청하기’를 뺐어요(피드백 반영).<br>코드 6칸을 숫자판 글씨로 크게 키우고, 지금 칠 칸에 커서를 보여 줘요. 6자리를 다 채우기 전에는 버튼이 잠겨요.<br>v2: 머리에 ‘초대 코드 입력’ 제목을 넣어 14-0-4 ‘매장 확인’과 맞추고, 원래 흐름의 ‘코드가 없나요? 점주 인증 신청하기’(→ 14-0-5)를 버튼 위로 되살렸어요. | OwnerInvite · [`OwnerInviteScreen.tsx`](../frontend/src/screens/owner/invite/OwnerInviteScreen.tsx) | 아니요 |
| 14-0-3 | 초대 코드 오류 | 14-0-2와 같이 맨 위 제목, 설명 두 줄, 점주 인증 신청 링크를 뺐어요(피드백 반영).<br>틀린 코드는 6칸 전체를 빨간 테두리로 바꾸고, 이유와 남은 시도 횟수를 바로 아래에 적었어요.<br>v2: 머리에 ‘초대 코드 입력’ 제목을 넣어 14-0-4 ‘매장 확인’과 맞추고, 원래 흐름의 ‘코드가 없나요? 점주 인증 신청하기’(→ 14-0-5)를 버튼 위로 되살렸어요. | OwnerInvite · 오류 · [`OwnerInviteScreen.tsx`](../frontend/src/screens/owner/invite/OwnerInviteScreen.tsx) | 아니요 |
| 14-0-4 | 매장 확인 | ‘이 매장이 맞나요?’와 아래 두 줄 설명을 빼고, 맨 위 ‘매장 확인’만 제목으로 남겼어요(피드백 반영).<br>연결될 매장과 계정을 위아래로 이어 그리고, 받게 될 권한을 칩으로 보여 줘요.<br>‘아니에요, 다른 매장이에요’를 같은 크기 버튼으로 두어 잘못 연결하는 일을 막았어요. | OwnerStoreConfirm · [`OwnerStoreConfirmScreen.tsx`](../frontend/src/screens/owner/invite/OwnerStoreConfirmScreen.tsx) | 아니요 |
| 14-0-5 | 점주 인증 · 매장 선택 | 제목과 설명 문구를 빼고, 맨 위 제목을 ‘지역 검색’으로 바꿨어요(피드백 반영).<br>검색 결과마다 주소와 거리를 같은 줄 높이로 맞추고, 고른 매장은 검은 테두리와 체크로 표시해요.<br>찾는 매장이 없을 때의 길(입점 문의)은 목록 끝에 남겼어요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |
| 14-0-6 | 점주 인증 · 사업자 정보 | 제목과 설명 문구를 빼고, 맨 위 제목을 ‘사업자 정보 등록’으로 바꿨어요(피드백 반영).<br>대표자명과 개업일자를 한 줄에 나란히 두고, 사업자등록번호는 숫자판 글씨로 써서 자리수 틀림을 찾기 쉬워요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |
| 14-0-7 | 점주 인증 · 사업자 확인 실패 | 14-0-6과 같이 제목 문구를 빼고 맨 위를 ‘사업자 정보 등록’으로 맞췄어요(피드백 반영).<br>어느 칸이 틀렸는지(개업일자)를 빨간 테두리로 짚고, 남은 시도 횟수는 그 칸 바로 아래에 적었어요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |
| 14-0-8 | 점주 인증 · 심사 중 | ‘신청이 접수됐어요’ 아래 설명 줄글과 맨 위 ‘인증 신청 완료’ 제목을 뺐어요(피드백 반영).<br>심사 단계를 진행 표시로 보여 주고, 지금 단계(커피 주유소 팀 확인)만 노란 점으로 강조했어요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |
| 14-0-9 | 점주 인증 · 승인 완료 | 제목 아래 설명 줄글과 맨 위 ‘점주 인증’ 제목을 뺐어요(피드백 반영). 메모에 ‘없애’만 적혀 있어 14-0-8과 같은 방식으로 봤어요.<br>연결된 매장·계정·인증일은 카드 한 장으로 보여 주고, 다음 할 일(메뉴판 등록)을 첫 번째 버튼으로 이어 줘요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |
| 14-0-10 | 점주 인증 · 반려 | ‘아래 사유를 확인하고 다시 신청해 주세요’ 줄글과 맨 위 ‘점주 인증’ 제목을 뺐어요(피드백 반영). 메모에 ‘없애’만 적혀 있어 다른 완료 화면과 같은 방식으로 봤어요.<br>반려 사유를 빨간 테두리 카드 맨 위에 한 문장으로 두고, 어떻게 하면 되는지를 바로 아래에 이어 적었어요. | OwnerVerification · 새 화면 · [`OwnerVerificationScreen.tsx`](../frontend/src/screens/owner/invite/OwnerVerificationScreen.tsx) | 예 |

## 점주 센터

| 번호 | 피그마 화면 | 무엇을 바꿨나 | 앱 라우트 및 파일 | 모의 모드 전용 |
| --- | --- | --- | --- | --- |
| 13 | 점주 센터 | 점주 화면은 머리를 검게 칠해 손님 화면과 헷갈리지 않게 했어요. 가격 확인 요청은 그 안의 노란 띠로 맨 먼저 보여요.<br>주문 받기 스위치와 신규 주문 수를 맨 위 카드로 올렸어요. 상시 주문이 생기면서 가장 자주 볼 곳이에요(기획안 반영).<br>‘상세 조회’를 ‘매장 페이지 조회’, ‘경유 길찾기’를 ‘길찾기 시작’으로 바꾸고, 이름 아래에 무엇을 센 숫자인지 한 줄로 적었어요. 숫자마다 단위(회·건)도 붙였어요(피드백 반영).<br>그래프 제목을 ‘요일별 매장 페이지 조회’로 바꾸고 세로축 눈금(0·100·200)과 단위(회)를 넣었어요(피드백 반영). | Owner · [`OwnerScreen.tsx`](../frontend/src/screens/owner/OwnerScreen.tsx) | 아니요 |
| 14 | 메뉴·가격 관리 | 가격 칸을 숫자판 글씨로 바꾸고, 바꾼 칸만 노랗게 칠해 무엇을 고쳤는지 바로 보여요.<br>저장 버튼에 바뀐 건수를 적고, 저장하면 지도에 바로 반영된다는 걸 버튼 아래에 알려 줘요.<br>분류 칩에 메뉴 수와 품절 수를 붙여 긴 목록을 빨리 좁힐 수 있어요. | OwnerMenus · [`OwnerMenusScreen.tsx`](../frontend/src/screens/owner/OwnerMenusScreen.tsx) | 아니요 |
| 14-1 | 메뉴판 등록 안내 | ‘메뉴판 사진 → 메뉴 목록’으로 바뀌는 모습을 그림으로 먼저 보여 줘요. 무엇을 하면 되는지 글을 읽기 전에 알 수 있어요.<br>세 단계를 가로 한 줄로 줄이고, 버튼 이름을 ‘메뉴판 촬영하기’에서 ‘촬영하기’로 줄였어요(피드백 반영).<br>앨범에서 고르기와 직접 입력은 보조 버튼으로 내렸어요. | OwnerMenuOnboarding · [`OwnerMenuOnboardingScreen.tsx`](../frontend/src/screens/owner/menuBoard/OwnerMenuOnboardingScreen.tsx) | 아니요 |
| 14-2 | 메뉴판 촬영 | 영수증 찍기(07)와 같은 카메라 화면을 써서 한 번 익히면 두 곳 다 쓸 수 있어요.<br>‘여러 면이면 나눠 찍어도 돼요’를 위쪽 알약으로, 빛 반사 주의는 맞춤 안내 아래로 옮겼어요. | MenuBoardCapture · 등록 · [`MenuBoardCaptureScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuBoardCaptureScreen.tsx) | 아니요 |
| 14-3 | 메뉴판 인식 중 | 단계 목록과 ‘메뉴판을 읽고 있어요’ 문구를 빼고, 메뉴판 사진 위로 노란 선이 오르내리는 것만 남겼어요(피드백 반영). 비교 페이지에서는 선이 실제로 움직여요.<br>사진을 화면 가득 키워 무엇을 읽고 있는지 바로 보이게 했어요. 기다리기 싫으면 취소할 수 있어요. | MenuBoardProcessing · [`MenuBoardProcessingScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuBoardProcessingScreen.tsx) | 아니요 |
| 14-4 | 메뉴판 인식 결과 확인 | 확인이 필요한 2개만 노란 칸과 이유(‘가격 글자가 흐려요’, ‘3,600원일 수도 있어요’)로 골라 보여 줘요.<br>‘확인 필요 2개’ 칩을 누르면 그 둘만 남아 빨리 고칠 수 있어요.<br>등록 버튼에 등록될 메뉴 수를 적고, 끈 메뉴는 빠진다는 걸 아래에 알려 줘요. | MenuBoardReview · [`MenuBoardReviewScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuBoardReviewScreen.tsx) | 아니요 |
| 14-5 | 메뉴 등록 완료 | 등록이 끝나면 손님 지도에 우리 매장이 어떻게 보이는지 가격 핀으로 미리 보여 줘요.<br>분류별 메뉴 수를 숫자판 한 줄로 정리했어요.<br>가격이 바뀌면 메뉴판으로 다시 갱신할 수 있다는 다음 행동을 알려 둬요. | MenuRegisterDone · [`MenuRegisterDoneScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuRegisterDoneScreen.tsx) | 아니요 |
| 14-6 | 메뉴·가격 관리 · 메뉴판 갱신 | 메뉴판으로 한 번에 갱신하는 길을 목록 맨 위 진초록 카드로 올렸어요. 가격이 여러 개 바뀌었을 때 하나씩 고치지 않아도 돼요.<br>카드 안 버튼은 14-7 제목에 맞춰 ‘수정’으로 바꿨어요. 아래 메뉴 줄의 가격 칸·스위치와 헷갈리지 않게 노란 버튼 하나만 두었어요. | OwnerMenus · 갱신 · [`OwnerMenusScreen.tsx`](../frontend/src/screens/owner/OwnerMenusScreen.tsx) | 아니요 |
| 14-7 | 메뉴판 다시 촬영 | 제목을 ‘수정’으로 바꾸고, 메뉴판 사진과 [앨범에서 선택] · [촬영하기] 두 버튼만 남겼어요(피드백 반영).<br>안내 알약, 맞춤 안내 문구, 직접 입력 버튼은 모두 뺐어요. | MenuBoardCapture · 갱신 · [`MenuBoardCaptureScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuBoardCaptureScreen.tsx) | 아니요 |
| 14-8 | 메뉴판 변경 사항 확인 | 바뀐 것만 카드로 모으고 종류별 표시(가격 오름 · 새 메뉴 · 판매 중지)를 붙였어요.<br>이전 가격 → 새 가격을 숫자판 글씨로 나란히 두어 얼마나 바뀌었는지 바로 비교돼요.<br>메뉴판에서 빠진 메뉴는 ‘반영하면 판매 중지’로 빨갛게 알려, 실수로 내리는 일을 막아요. | MenuBoardDiff · [`MenuBoardDiffScreen.tsx`](../frontend/src/screens/owner/menuBoard/MenuBoardDiffScreen.tsx) | 아니요 |
| 20 | 점주 · 주문 접수 | ‘주문 받기 · 영업 중’ 스위치를 머리 띠에 두어 바쁠 때 바로 끌 수 있어요(기획안 반영).<br>새 주문은 노란 테두리 카드로 맨 위에, 수락 버튼은 크게, 자동 거절까지 남은 시간은 막대로 보여 줘요.<br>주문마다 ‘타임딜’ · ‘일반’ 표시를 붙여 할인 주문을 구분해요(기획안 반영).<br>픽업 번호는 손님 화면(18)과 같은 숫자판 글씨라 카운터에서 바로 맞춰 볼 수 있어요. | OwnerOrders · [`OwnerOrdersScreen.tsx`](../frontend/src/screens/owner/OwnerOrdersScreen.tsx) | 아니요 |

## 디자인 맞춤 확인 (2026-12-05)

### 확인 방법

- 정답은 피그마 플러그인 v2의 `code.js`입니다. 화면마다 글자 위치·크기·굵기·색·자간과 채움·모서리·테두리·아이콘을 뽑아 앱 코드와 하나씩 대조했어요.
- 모의 모드(`USE_MOCK_API=true`)로 Android 14 에뮬레이터(1080×2400, 420dpi)에 띄운 캡처를 디자인 그림 옆에 놓고 비교했어요. 매장 이름과 숫자는 모의 데이터라 디자인과 다를 수 있어요.
- 에뮬레이터로 확인한 화면(47개): 01, 01-C, 02, 02-D, 02-F, 03, 03-1, 03-2, 03-B, 04, 15-A, 15-B, 05, 06, 16, 07, 08, 22-2, 09, 22-1, 10, 21-1, 21-2, 21-5, 21-6, 21-7, 22-3, 22-4, 22-5, 22-6, 12, 12-B, 12-C, 14-0-1~14-0-10, 13, 14, 14-6, 14-7.
- 코드로만 대조한 화면(19개): 01-B 첫 로그인 단계(모의 모드는 카카오 로그인을 못 해요. 수정 화면은 에뮬레이터로 확인), 02-C, 05-L, 05-N, 05-E, 21-8, 17, 외부, 18, 19(실제 결제 흐름이 있어야 나와요), 21-3, 21-4(한글 자연어 입력이 필요해요), 14-1~14-5, 14-8, 20(모의 점주 주문이 0건이라 빈 상태만 보여요).

### 공통 처리

- `Screen`: 머리가 검은 화면은 상태 표시줄 글자를 흰색으로 둬요. 아래 안전 영역은 바로 위에 닿는 면과 같은 색으로 칠해요(탭 화면은 탭 바와 같은 흰색, 카메라처럼 본문까지 검은 화면은 `surface="dark"`, 흰 바탕 화면은 `surface="white"`).
- 바닥 시트(Modal)는 화면 맨 아래까지 그려지므로 `SheetBottomInset`으로 제스처 바·내비게이션 바 높이만큼 띄워요.
- 가격판(`Board`)은 점무늬와 위쪽 광택을 함께 그려요.

### 남은 차이 (의도한 것)

- 정직한 표시: DEMO 가격은 ‘시연 가격 · 확인일 미확인’, 모의 화면은 ‘시연’·‘미리보기용 쿠폰이에요’, 01은 ‘주변 가격 예시’처럼 디자인에 없는 표시를 남겼어요.
- 데이터가 없어 그리지 않은 것: 홈·지도 알림 빨간 점, 09 ‘리뷰 완료’ 배지, 21-1 기록 줄의 카페 이름, 15-A 세트 메뉴 여러 줄.
- 서버가 확정해야 하는 문구: 19 ‘돈은 빠져나가지 않았어요’는 서버가 확정할 때만 보여요. 16 주문번호는 결제할 때 생겨서 그 전에는 안내 문구를 보여요.
- 기능을 지키려고 남긴 것: 02·05 마이크(음성 입력), 03 ‘가격 확인 요청’과 주소 줄, 13 ‘점주 인증 신청하기’·‘초대 코드 입력’, 14 ‘새 타임딜 등록’. 03-1은 다음 분류를 아래에 이어 보여 주지 않고 탭으로 걸러요. 07·14-2·14-7은 실시간 카메라 미리보기 대신 기기 카메라를 열어요(새 의존성 없음).
- 주문: 03·03-B·메뉴 주문 미리보기는 모의 모드에서 ‘주문 미리보기’, 실제 모드에서 ‘일반 주문 준비 중’이에요. 17·19의 시간은 결제 기한이고, 19는 다른 결제 수단 대신 ‘주문서로 돌아가기’를 둬요. 카카오페이 결제창은 실제 결제창으로 넘어가요.
- 그 밖: 22-1 범례는 ‘400 초과’(400mg은 빨강이 아니에요), 22-5 상태 표시줄 줄은 검정이고 그러데이션은 본문부터, 21-6 마신 시각은 24시간 입력이에요. 지도 그림은 카카오 지도 키가 있어야 그려지고, 핀 숫자는 WebView라 시스템 condensed 글꼴을 써요.

### 모의 모드 전용

실제 모드에서는 ‘준비 중’과 `TODO(백엔드 협의)`로 둬요. 22-3~22-6 카페인 코치, 14-0-5~14-0-10 점주 인증, 21-6·21-7 주문에서 마신 양 기록, 12-C 모임 시작·종료 시각과 메모, 21-1 기록의 함량 입력(저장된 기록의 함량을 고치는 API가 없어요).

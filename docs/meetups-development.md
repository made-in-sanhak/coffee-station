# 휴게소 모임과 대화

모임 목록·상세·생성·참가·탈퇴·모임장 취소를 기존 휴게소 화면에 연결합니다.
정원은 모임장을 포함한 2~50명입니다. 참가·탈퇴·취소·메시지 작업은 모임 행을 잠그는 트랜잭션으로 처리합니다.

| 메서드 | 경로 | 기능 |
| --- | --- | --- |
| GET | /api/meetups | 미래 모임 목록, category/query/cafeId/sort 및 위치 필터 |
| POST | /api/meetups | 로그인한 사용자가 모임 생성 및 모임장 참가 |
| GET | /api/meetups/:id | 모임 상세와 참가자 |
| POST | /api/meetups/:id/join | 정원 확인 후 참가, 이미 참가한 요청은 현재 상태 반환 |
| DELETE | /api/meetups/:id/join | 탈퇴, 모임장은 취소 사용 |
| DELETE | /api/meetups/:id | 모임장 취소, 모임·대화 기록 보존 |
| GET | /api/meetups/:id/messages | 참가자만 최신 100개 조회, before ID로 이전 대화 조회 |
| POST | /api/meetups/:id/messages | 참가자만 공백 제외 1~1000자 메시지 저장 |

목록은 최대 200개를 조회합니다. 위치 필터는 해당 목록의 등록 카페 좌표를 기준으로 계산하며, 직접 입력한 장소는 위치 필터에서 제외합니다. 대화는 상세 화면 안에서 5초 간격으로 갱신합니다.

## DB 적용

로컬에서는 저장소 루트의 npm run dev가 기존 DB 백업 후 backend/sql/migrations/009_meetups.sql을 자동 적용합니다. 배포 시에는 같은 migration을 서버 DB에 적용한 뒤 백엔드를 배포합니다. 로컬 모임 데이터는 서버로 자동 이전되지 않습니다.

## 검증

백엔드 npm test, 프론트 typecheck 및 점주·커뮤니티 화면 테스트를 사용합니다. 실제 MySQL 회귀 검증은 비어 있는 coffee_meetup_test_<숫자> DB와 MEETUP_TEST_DB=1을 지정하고 빌드 후 node --test tests/meetupsMysql.cjs로 실행합니다. 테스트는 해당 DB에 테이블과 계정을 생성합니다.

## 화면 확인 범위

피그마 12-B 목록과 12-C 상세의 기존 구성에 API를 연결했습니다. 대화는 상세 내 목록과 입력창을 사용합니다. 별도 대화 화면 진입, 하단 참여 버튼 고정, 종료 시간·소요 시간·세부 만날 위치·주문 음료 필드는 후속 작업입니다. 이번 모임 화면의 에뮬레이터 직접 조작 검증은 수행하지 않았습니다.
# 카페인 코치 · API 및 구현 기준

섭취 기록([카페인 섭취 기록](caffeine-intake-api.md))을 바탕으로 오늘 남은 여유량을 알려 주고, 질문에 답하고, 알림을 판단하는 기능이다. 백엔드 모듈은 `backend/src/modules/caffeineCoach/`이다.

**원칙**
- 판단과 숫자는 서버 규칙이 정한다. AI(Claude)는 질문의 의도를 분류하고, 서버가 만든 문장을 다듬는 데만 쓴다.
- 답변은 숫자 문장(`facts`: 섭취량·기준·잔여량·메뉴 함량, 서버 고정)과 권고(`tips`, 서버가 정함)로 나눈다. 권고마다 서버가 승인한 동의 문장 목록(`tipVariants`)이 있고, AI는 질문 말투에 맞는 문장의 **번호만** 고른다. 번호가 맞지 않으면 첫 문장을 쓴다. AI가 문장을 쓰지 않으므로 숫자의 의미나 권고(예: "한 잔 더 괜찮아요" 같은 반대 권고)가 바뀔 수 없다.
- 기준에 닿았는지·넘었는지는 표시값이 아니라 실제 합계로 판단하고, 실제로 남았는데 0.1mg보다 작으면 "0.1mg 미만 남았어요"로 보여 준다. 오늘 합계와 남은 양은 백만분의 1mg 단위 정수로 계산하고, 메뉴 상한도 SQL에서 같은 단위 정수로 비교한다(0.2mg 메뉴는 0.2mg 상한 안).
- AI 호출이 실패하거나 사용자별 한도를 넘거나 `ANTHROPIC_API_KEY`가 없으면 규칙과 템플릿으로 계속 동작한다.
- 진단이나 의학적 조언은 하지 않는다. 두근거림·불면 같은 증상을 말하면 AI 판단과 관계없이 고정 문구로 전문가 상담을 안내한다.
- 기준은 식약처 성인 하루 최대 권고량 400mg이고, 사용자가 300 또는 200으로 낮출 수 있다.

## 1. 단계

| 단계 | 파일 | 내용 |
| --- | --- | --- |
| 분석 | `snapshot.ts` | 최근 30일(한국 시간) 기록으로 오늘 합계, 남은 여유량, 기록한 날 평균, 기준 초과일, 요일·시간대별 값, 함량 미확인 건수, 최근 7일 요약을 계산한다. 함량을 모르는 기록은 0으로 세지 않고 따로 센다. 그런 기록만 있는 날은 기록한 날·평균·초과일에서 빠진다(주간·월간 리포트도 같음). |
| 판단 | `decide.ts` | DB·현재 시각에 의존하지 않는 순수 함수. 아래 알림 규칙과 걸러내기를 적용한다. |
| 문장화·검증 | `language.ts`, `templates.ts` | 의도 추출, 제안 문장 다듬기·검증, 숫자 문장 템플릿 |
| 대화·조언 | `coach.ts` | 조언, 대화, 메뉴 후보, 대화 저장 |
| 설정 | `settings.ts` | 설정 조회·부분 변경. 행이 없으면 기본값 |
| 주간 리포트 | `report.ts` | 지난주(월~일) 통계(기록일, 평균, 초과일과 날짜, 미확인 건수, 가장 많이 마신 시)를 계산해 `caffeine_reports`에 저장. 문장은 템플릿(`model` NULL) |

### 알림 판단 규칙(`decide`)

| 유형 | 조건 | `dedupe_key` |
| --- | --- | --- |
| `CAFFEINE_LIMIT` | 오늘 합계가 내 기준의 80% 이상, 그리고 기준 초과(하루 두 단계: 80% 알림을 받은 날에도 기준을 넘으면 한 번 더) | `LIMIT:YYYY-MM-DD`, `LIMIT:OVER:YYYY-MM-DD` |
| `CAFFEINE_LATE` | 방금 저장한 기록의 섭취 시각이 설정 시각(기본 17:00) 이후 | `LATE:YYYY-MM-DD` |
| `CAFFEINE_REPORT` | 스케줄 실행 중 월요일 09시 | `REPORT:W:YYYY-MM-DD` |
| `CAFFEINE_LOG` | 스케줄 실행 중, 최근 30일 중 4일 이상 기록한 시간대인데 오늘 그 시간대 기록이 없음(기본 꺼짐) | `LOG:YYYY-MM-DD:HH` |

걸러내기: 방해 금지 시간(기본 22:00~08:00, 시작=끝이면 사용 안 함), 하루 최대 알림 수(기본 3), 꺼진 유형, 이미 만든 `dedupe_key`, "그만 받기"한 유형, 최근 7일 3번 이상 무시한 유형(리포트 제외). 우선순위는 LIMIT > LATE > REPORT > LOG이다.

알림 문구는 `templates.ts`의 `alertMessage`가 서버 값으로 만든다. 기준 알림은 80% 이상(`오늘 기준의 80%를 넘었어요`), 기준 도달(`오늘 기준 400mg에 닿았어요`), 기준 초과(`오늘 기준 400mg을 넘었어요`)를 구분하고, 늦은 시간 알림은 설정 시각(`오후 5시 이후 카페인이에요`)을, 주간 리포트 알림은 저장된 리포트의 평균과 초과일을 쓴다.

### 앱 안 알림(행동 단계)

- 섭취 기록을 **새로** 저장하면(같은 요청 재전송 제외) `alerts.ts`의 `afterIntakesSaved`가 분석 → 판단 → 저장을 실행한다. 알림 처리에 실패해도 기록 저장은 성공으로 응답한다.
- 저장은 `INSERT IGNORE`이고 `UNIQUE(user_id, dedupe_key)`라 서버 두 대가 동시에 판단해도 알림은 하나만 생긴다. **실제로 새로 저장된 알림만** 발송부를 부른다.
- 발송부는 `common/push.ts`의 `PushSender` 인터페이스다. FCM은 연결하지 않았고 지금 구현은 로그만 남긴다(`pushed_at`은 실제 발송 때만 기록). Firebase 프로젝트가 생기면 이 구현만 바꿔 끼운다.
- 판단에 쓰는 기록(`readHistory`): 오늘 보낸 코치 알림 수(알림 키에 든 한국 날짜로 셈), 이미 만든 `dedupe_key`, 그만 받기한 유형, 최근 7일 읽지 않고 닫은 횟수.
- 한 사용자의 판단은 사용자 행 잠금(`FOR UPDATE`) 트랜잭션 안에서 한 번에 하나씩 한다. 한도 확인과 저장이 한 트랜잭션이라, 다른 키(`LIMIT:날짜`와 `LIMIT:OVER:날짜` 등)를 동시에 판단해도 하루 최대 알림 수를 넘지 않는다. 트랜잭션 안에서는 그 연결 하나만 쓰고, 발송은 커밋 뒤에 한다.
- 주간 리포트·기록 도우미는 스케줄 실행이 필요해 아직 호출하지 않는다(판단 함수는 지원). 설정 화면에서 두 알림에 '아직 준비 중이에요'를 표시한다.
- 기록 저장의 트랜잭션 연결을 돌려준 **뒤에** 판단한다. 연결을 쥔 채 판단하면 동시 저장이 연결 풀(10개)을 넘을 때 서로를 기다리며 서버 전체 DB 요청이 멈춘다(실제 MySQL 테스트에서 12명 동시 저장으로 확인).

| Method | 경로 | 내용 |
| --- | --- | --- |
| GET | `/api/notifications` | 닫지 않은 최근 50개 `{ items: [{ id, type, title, body, targetId, createdAt, readAt, muted }], unreadCount }` |
| POST | `/api/notifications/{id}/read` | 읽음 |
| POST | `/api/notifications/{id}/dismiss` | 닫기(목록에서 빠지고, 읽지 않고 닫은 횟수가 쌓이면 그 유형을 잠시 보내지 않음) |
| POST | `/api/notifications/{id}/mute` | 그만 받기. 코치 알림이면 코치 설정의 해당 알림도 끈다 → `{ type, setting }`. 설정에서 다시 켜면 그만 받기가 풀린다 |

모두 로그인 필요, 남의 알림은 404. 앱은 알림을 누르면 `notificationTarget`(기준 알림 → 코치 대화, 늦은 시간·기록 도우미 → 오늘 카페인, 리포트 → 코치 리포트)으로 이동한다. 푸시 딥링크도 같은 표를 쓴다.

> 리포트 문장의 Claude 다듬기, 월간 리포트, 스케줄 실행(주간 리포트 알림·기록 도우미), FCM 연결은 다음 단계다.

## 2. API

모든 경로는 로그인이 필요하고 본인 데이터만 읽고 쓴다. 응답 형식은 공통 `{ success, data, message }`이다.

| Method | 경로 | 요청 → 응답 `data` |
| --- | --- | --- |
| GET | `/api/caffeine/coach/advice` | → `{ date, todayMg, limitMg, remainingMg, overMg, remainingText, unknownCount, advice }` (대화 화면 상단 바). `remainingText`는 본문과 같은 남은 양 표시(`'49.6mg'`, 0.1mg보다 작게 남으면 `'0.1mg 미만'`). AI를 부르지 않는다. |
| POST | `/api/caffeine/coach/chat` | `{ message(1~200자), lat?, lng? }` → `{ intent, reply, model, today, menus: { recommended, excluded, notice }, recommendationConditions }` |
| GET | `/api/caffeine/coach/messages` | → 최근 대화 30개(오래된 순) `[{ id, role: USER/COACH, content, context, createdAt }]` |
| GET | `/api/caffeine/monthly?month=YYYY-MM` | 구매 캘린더 카페인 보기 → `{ month, limitMg, stats: { recordedDays, averageMg, overLimitDays, unknownCount, peakHour, ... }, days: [{ date, totalMg, unknownCount, items }] }`. 날짜는 한국 시간, 기준 초과는 내 코치 기준으로 센다. `analysis`는 리포트 화면의 코치 분석(기준 초과 요일·날짜, 가장 많이 마신 시, 미확인 건수, 디카페인 제안)으로, 서버 계산값만 쓴 템플릿 문장이다 |
| GET | `/api/caffeine/coach/reports/weekly` | → 지난주 리포트 `{ stats, summaryText, model, generatedAt }`. 없으면 이때 만들어 저장하고, 있으면 저장된 것을 준다(기간당 하나) |
| GET | `/api/caffeine/coach/settings` | → `CoachSettings` (행이 없으면 기본값) |
| PATCH | `/api/caffeine/coach/settings` | 바꿀 필드만 → 합친 `CoachSettings` |

`CoachSettings`: `dailyLimitMg`(200/300/400만), `remainingAlert`, `lateAlert`, `lateAlertTime`(HH:MM), `logHelper`, `weeklyReport`, `quietStart`, `quietEnd`(HH:MM), `maxAlertsPerDay`(0~10).
기획안의 `PUT`은 앱의 공용 API 도우미에 맞춰 부분 변경 `PATCH`로 바꿨다.

### 대화 의도

| intent | 응답 |
| --- | --- |
| `CAN_DRINK_MORE` | 남은 여유량 이하 메뉴 후보(`recommended`, 추천 검색 재사용)와 남은 양을 넘어서 뺀 메뉴(`excluded[].reason`, 예: "더벤티 행신역점의 아메리카노 Large(168mg)은 남은 121mg을 넘어서 뺐어요."). 검색 상한은 **반올림 전** 남은 양이고 0mg일 때도 그대로 건다(함량이 있는 디카페인도 후보에서 빠짐). 오늘 합계는 소수 첫째 자리 올림, 남은 양은 내림으로 보여 줘 둘의 합이 기준과 같다. 메뉴 함량은 남은 양 안이면 내림, 넘으면 올림해 보여 준다. 앱은 지도에서 보고 있던 위치를 함께 보내고, 서버는 도보 15분 안에서 찾는다. 운영에서 추천이 막혀 있으면(`recommendations/availability.ts`, 추천 라우터와 같은 조건) 후보 없이 `notice`로 남은 양만 안내한다. 기준에 닿았거나 오후 2시 이후 섭취 비율이 50% 이상이면 `recommendationConditions: { tastes: ['DECAF'] }`를 주고, 앱의 '근처 디카페인 카페' 버튼은 이 조건을 추천 화면에 넘겨 디카페인을 고른 상태로 연다. |
| `WEEK_SUMMARY` | 최근 7일 기록일, 하루 평균, 기준 초과일 |
| `TODAY_LOG` | 오늘 건수와 합계 |
| `SYMPTOM` | 고정 전문가 상담 안내(다듬지 않음) |
| `OTHER` | "카페인 관련 질문만 도와드려요" 고정 안내 |

`model`은 AI가 다듬은 문장을 썼을 때 모델명, 템플릿이면 `null`이다. 대화는 `caffeine_coach_messages`에 질문(USER)과 답변(COACH)을 한 번의 다중 행 INSERT로 함께 저장하고(답변 저장이 실패하면 질문도 남지 않음), COACH 행의 `context`에 의도, 오늘 합계·기준·여유량, 추천 `priceIds`를 남긴다.

### 오류

잘못된 입력 400, 미로그인 401, DB 장애 503. 메뉴 후보를 불러오지 못하면(카탈로그 모드가 `mysql-seed`가 아니거나 조회 실패) 대화는 성공하고 `menus.notice`로 알린다. AI 한도 초과는 오류가 아니라 템플릿 응답으로 처리한다.

## 3. AI 설정과 한도

- `ANTHROPIC_API_KEY`(서버 전용), `ANTHROPIC_MODEL`(기본 `claude-haiku-5-5`). 키는 앱 번들, 응답, 로그에 넣지 않는다.
- 공용 클라이언트 `backend/src/common/llm.ts`: JSON 스키마 구조화 출력. 기본은 추천 경로와 같은 1번 호출·10초·재시도 없음이고, `json`은 실패 시 `null`, `extract`는 상태 코드(429/502/503/504)를 던진다.
- 코치 대화: 시도당 4초·재시도 1회지만 전체 시한을 `AbortSignal`로 걸어 `retry-after` 대기까지 끊는다. 의도 추출은 최대 5초, 두 호출을 합쳐 대화 시작부터 12초이고, 남은 시간이 1.5초 미만이면 AI 없이 템플릿을 쓴다. 메뉴 후보 DB 조회 두 개는 동시에(각 최대 5초) 해서 앱의 20초 제한 안에 끝난다.
- 사용자별 한도(AI_COACH): 추천과 같은 `MysqlQuotaStore`에 `coach:{userId}` 키로 분 5회, 하루 30회, 동시 1회. 대화 1번이 1회다(의도 추출과 문장 다듬기 포함).

## 4. DB

`backend/sql/migrations/013_caffeine_coach.sql`이 `caffeine_coach_settings`, `caffeine_coach_messages`, `caffeine_reports`, `notifications`, `push_tokens`를 추가한다(ERD 정의 기준). 기존 `caffeine_intakes`(JSON 저장 구조)는 바꾸지 않는다.

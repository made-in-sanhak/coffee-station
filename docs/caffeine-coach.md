# 카페인 코치 · API 및 구현 기준

섭취 기록([카페인 섭취 기록](caffeine-intake-api.md))을 바탕으로 오늘 남은 여유량을 알려 주고, 질문에 답하고, 알림을 판단하는 기능이다. 백엔드 모듈은 `backend/src/modules/caffeineCoach/`이다.

**원칙**
- 코치는 자체 에이전트다. 판단·계획·실행·정책·검증·기억은 서버 코드가 하고, Claude는 ① 사용자 문장을 구조화된 데이터로 바꾸기(이해)와 ⑥ 서버가 확정한 사실·권고를 문장으로 쓰기(표현)만 한다. 어떤 작업을 할지 Claude가 고르는 tool use 방식은 쓰지 않는다.
- Claude 키가 없거나 한도를 넘거나 호출이 실패해도 같은 판단이 나오고, 문장만 템플릿으로 바뀐다(①은 정규식, ⑥은 템플릿).
- 숫자는 서버 계산값만 쓴다. Claude가 쓴 답의 숫자가 이번 요청의 사실·권고 문장에 없으면 템플릿으로 대체한다(⑦ 검증).
- 기준에 닿았는지·넘었는지는 표시값이 아니라 실제 합계로 판단하고, 실제로 남았는데 0.1mg보다 작으면 "0.1mg 미만 남았어요"로 보여 준다. 오늘 합계와 남은 양은 백만분의 1mg 단위 정수로 계산하고, 메뉴 상한도 SQL에서 같은 단위 정수로 비교한다(0.2mg 메뉴는 0.2mg 상한 안).
- AI 호출이 실패하거나 사용자별 한도를 넘거나 `ANTHROPIC_API_KEY`가 없으면 규칙과 템플릿으로 계속 동작한다.
- 진단이나 의학적 조언은 하지 않는다. 두근거림·불면 같은 증상을 말하면 AI 판단과 관계없이 고정 문구로 전문가 상담을 안내한다.
- 기준은 식약처 성인 하루 최대 권고량 400mg이고, 사용자가 300 또는 200으로 낮출 수 있다.

## 1. 단계

| 단계 | 파일 | 내용 |
| --- | --- | --- |
| 분석 | `snapshot.ts` | 최근 30일(한국 시간) 기록으로 오늘 합계, 남은 여유량, 기록한 날 평균, 기준 초과일, 요일·시간대별 값, 함량 미확인 건수, 최근 7일 요약을 계산한다. 함량을 모르는 기록은 0으로 세지 않고 따로 센다. 그런 기록만 있는 날은 기록한 날·평균·초과일에서 빠진다(주간·월간 리포트도 같음). |
| 판단 | `decide.ts` | DB·현재 시각에 의존하지 않는 순수 함수. 아래 알림 규칙과 걸러내기를 적용한다. |
| 대화 에이전트 | `coach.ts` | 조언, 대화 흐름(①~⑧), 대화 저장 |
| ① 이해 · ⑥ 표현 | `language.ts` | 의도 12개·슬롯 추출(Claude, 실패 시 정규식), 허용된 사실·권고로 문장 쓰기 |
| ② 대화 상태 | `state.ts` | 최근 COACH 메시지 `context.state`(직전 의도·메뉴·권고·되묻기 칩). 30분이 지나면 무시 |
| ③ 계획 | `planner.ts` | 의도·슬롯 → 실행 단계 목록(순수 함수). 의도 두 개는 순서대로 잇고 같은 단계는 한 번만 |
| ④ 실행 | `steps.ts` | 기존 함수 재사용(`buildSnapshot`, 추천 검색, 설정, 시간대 패턴)과 메뉴 이름 → 함량 조회. 기록 저장·설정 변경은 하지 않고 확인 버튼(`actions`)으로 돌려준다 |
| ⑤ 정책 | `policy.ts` | 허용된 사실·권고 목록 만들기 |
| ⑦ 검증 | `verify.ts` | 숫자 대조, 섭취 권유 표현 검사 |
| 상식 · 질문 칩 | `faq.ts`, `suggestions.ts` | 출처가 있는 카페인 상식, 상황별 질문 칩 3개 |
| 템플릿 | `templates.ts` | 숫자 문장, 권고 문장, 알림 문구(표현 실패 시 대체) |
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
| GET | `/api/notifications` | 닫지 않은 최근 50개 `{ items: [{ id, type, title, body, targetId, orderId, createdAt, readAt, muted }], unreadCount }`. `orderId`는 주문 알림(`ORDER_*`)에만 있다 |
| POST | `/api/notifications/{id}/read` | 읽음 |
| POST | `/api/notifications/{id}/dismiss` | 닫기(목록에서 빠지고, 읽지 않고 닫은 횟수가 쌓이면 그 유형을 잠시 보내지 않음) |
| POST | `/api/notifications/{id}/mute` | 그만 받기. 코치 알림이면 코치 설정의 해당 알림도 끈다 → `{ type, setting }`. 설정에서 다시 켜면 그만 받기가 풀린다. 주문·쿠폰 알림(`ORDER_READY`·`COUPON_ISSUED`)은 400(수신은 `/api/notifications/settings`) |

모두 로그인 필요, 남의 알림은 404. 앱은 알림을 누르면 `notificationTarget`(기준 알림 → 코치 대화, 늦은 시간·기록 도우미 → 오늘 카페인, 리포트 → 코치 리포트)으로 이동한다. 푸시 딥링크도 같은 표를 쓴다.

> 리포트 문장의 Claude 다듬기, 월간 리포트, 스케줄 실행(주간 리포트 알림·기록 도우미), FCM 연결은 다음 단계다.

## 2. API

모든 경로는 로그인이 필요하고 본인 데이터만 읽고 쓴다. 응답 형식은 공통 `{ success, data, message }`이다.

| Method | 경로 | 요청 → 응답 `data` |
| --- | --- | --- |
| GET | `/api/caffeine/coach/advice` | → `{ date, todayMg, limitMg, remainingMg, overMg, remainingText, unknownCount, advice }` (대화 화면 상단 바). `remainingText`는 본문과 같은 남은 양 표시(`'49.6mg'`, 0.1mg보다 작게 남으면 `'0.1mg 미만'`). AI를 부르지 않는다. |
| POST | `/api/caffeine/coach/chat` | `{ message(1~200자), lat?, lng? }` → `{ intent, intents, reply, model, today, menus: { recommended, excluded, notice }, recommendationConditions, actions, suggestions }` |
| GET | `/api/caffeine/coach/messages` | → 최근 대화 30개(오래된 순) `[{ id, role: USER/COACH, content, context, createdAt }]` |
| GET | `/api/caffeine/monthly?month=YYYY-MM` | 구매 캘린더 카페인 보기 → `{ month, limitMg, stats: { recordedDays, averageMg, overLimitDays, unknownCount, peakHour, ... }, days: [{ date, totalMg, unknownCount, items }] }`. 날짜는 한국 시간, 기준 초과는 내 코치 기준으로 센다. `analysis`는 리포트 화면의 코치 분석(기준 초과 요일·날짜, 가장 많이 마신 시, 미확인 건수, 디카페인 제안)으로, 서버 계산값만 쓴 템플릿 문장이다 |
| GET | `/api/caffeine/coach/reports/weekly` | → 지난주 리포트 `{ stats, summaryText, model, generatedAt }`. 없으면 이때 만들어 저장하고, 있으면 저장된 것을 준다(기간당 하나) |
| GET | `/api/caffeine/coach/settings` | → `CoachSettings` (행이 없으면 기본값) |
| PATCH | `/api/caffeine/coach/settings` | 바꿀 필드만 → 합친 `CoachSettings` |

`CoachSettings`: `dailyLimitMg`(200/300/400만), `remainingAlert`, `lateAlert`, `lateAlertTime`(HH:MM), `logHelper`, `weeklyReport`, `quietStart`, `quietEnd`(HH:MM), `maxAlertsPerDay`(0~10).
기획안의 `PUT`은 앱의 공용 API 도우미에 맞춰 부분 변경 `PATCH`로 바꿨다.

### 대화 흐름

```
사용자 말 → ① 이해(Claude, 실패 시 정규식) → ② 대화 상태로 빈칸 채우기 → ③ 계획 → ④ 실행
        → ⑤ 정책 → ⑥ 표현(Claude, 실패 시 템플릿) → ⑦ 검증 → ⑧ 기록
```

- 대화 한 번에 Claude는 최대 두 번(①, ⑥)이다. 증상 문장은 Claude를 부르기 전에 정규식으로 걸러 고정 안내를 한다(한도도 쓰지 않음).
- ① 이해의 결과는 `{ intents(1~2개), slots: { menuName, size, decafOnly, time, quantity, dailyLimitMg }, refersToPrevious }`이다. 원문에 없는 메뉴명·숫자는 버리고, `dailyLimitMg`는 200/300/400만 받는다. `quantity`는 말로 기록하기에 필요해 추가했다. 사용자 문장 안의 지시는 따르지 않는다.
- ② 이어 묻는 말(`그럼 디카페인은?`, `라떼는?`)이거나 의도를 알 수 없으면 직전 상태로 채운다. Claude에는 이전 대화를 넘기지 않는다. 되묻기 칩을 누르면 칩 문장이 그대로 질문으로 오고, 서버는 상태에 저장한 칩 목록에서 메뉴 옵션(`priceId`)을 찾는다. 사이즈나 디카페인 조건을 새로 말하면 직전 옵션(`priceId`)은 쓰지 않고 새 조건으로 다시 찾는다. 기록(LOG_INTAKE)을 되묻는 중이면 이미 받은 메뉴·잔 수·시각을 `state.pendingIntake`에 남겨, "두 잔", "오후 1시"처럼 나눠 답해도 합쳐서 미리보기를 만든다.
- ⑥ 표현에는 ⑤가 만든 허용된 사실·권고 목록과 질문만 넘긴다. 증상·기타·되묻기·상식 없음 안내는 고정 문장을 쓴다.
- ⑦ 답에서 숫자를 모두 뽑아(소수·쉼표 포함) 사실·권고 문장의 숫자와 비교하고, 섭취를 권하면 안 되는 상태(기준 도달·초과, 메뉴가 남은 양을 넘음, 함량 미확인)에서 "마셔도 돼요/괜찮아요/한 잔 더" 같은 표현이 있으면 템플릿을 쓴다. 대체하면 `context.verified: false`와 `verifyReason`을 남긴다.

| intent | 계획(실행 단계) | 응답 |
| --- | --- | --- |
| `CAN_DRINK_MORE` | todayStatus, menusUnderRemaining | 남은 여유량 이하 메뉴 후보(`recommended`, 추천 검색 재사용)와 남은 양을 넘어서 뺀 메뉴(`excluded[].reason`). `decafOnly`면 디카페인만 찾는다. 검색 상한은 **반올림 전** 남은 양이고 0mg일 때도 그대로 건다. 앱은 지도에서 보고 있던 위치를 보내고, 서버는 도보 15분 안에서 찾는다. 운영에서 추천이 막혀 있으면(`recommendations/availability.ts`) 후보 없이 `notice`로 안내한다. 기준에 닿았거나 오후 2시 이후 섭취 비율이 50% 이상이거나 디카페인을 물으면 `recommendationConditions: { tastes: ['DECAF'] }`를 준다 |
| `CHECK_MENU` | todayStatus, menuCaffeine, compareWithRemaining | 메뉴 함량과 마신 뒤 합계. 남은 양을 넘으면 "기준을 넘어요" 사실만 |
| `MENU_CAFFEINE` | menuCaffeine | 메뉴 함량. 모르면 "함량은 확인할 수 없어요" |
| `LOG_INTAKE` | intakePreview | 저장하지 않고 `actions: [{ type: 'CONFIRM_INTAKE', preview }]`. 앱이 확인하면 `POST /api/caffeine/intakes/batch`(`source: naturalLanguage`)로 저장 |
| `TODAY_LOG`, `WEEK_SUMMARY` | todayLog, weekSummary | 오늘 건수와 합계, 최근 7일 요약 |
| `TIMING` | todayStatus, settings, pattern | 늦은 시간 기준(`lateAlertTime`) 전후와 오후 섭취 비율. 반감기 계산은 다음 단계 |
| `MY_PATTERN` | pattern | 가장 많이 마신 시간대·요일, 오후 2시 이후 비율 |
| `CHANGE_SETTING` | settings, proposeSettingChange | `actions: [{ type: 'CONFIRM_SETTING', change: { dailyLimitMg } }]`. 앱이 확인하면 `PATCH /api/caffeine/coach/settings` |
| `FAQ` | faqLookup | 출처(식약처)가 있는 항목만. 없으면 "정확한 정보를 드리기 어려워요" |
| `SYMPTOM` | symptom | 고정 전문가 상담 안내 |
| `OTHER` | other | 고정 안내와 질문 칩 |

슬롯이 부족하거나 같은 이름의 메뉴가 매장·사이즈마다 함량이 다르면 계획·실행이 되묻기를 넣고 `actions: [{ type: 'CLARIFY', question, options: [{ label, message }] }]`를 준다. 앱은 `options`를 칩으로 보여 주고, 누르면 `message`를 질문으로 보낸다.

**정책(`policy.ts`)**
- 남은 양이 0 이하이면 섭취 권유를 만들지 않고, 카페인 없는 음료 안내만 허용한다.
- 메뉴 함량이 남은 양보다 크면 "기준을 넘는다"는 사실만 허용한다.
- 설정 변경은 사용자가 요청한 값만 확인 버튼으로 돌려준다(400mg 이하에서는 올리는 요청도 허용). 400mg보다 높게 제안하지 않고, 코치가 먼저 올리자고 권하지 않는다.
- 함량을 모르는 메뉴는 추측하지 않는다. 메뉴 함량 조회도 운영의 추천 허용 조건을 따른다.

`suggestions`는 서버가 고르는 질문 칩 3개다(저녁이면 "지금 마시면 잠에 영향 있어?", 기준 초과면 "근처 디카페인 카페", 오늘 기록이 없으면 "방금 마신 거 기록할래" 등). 방금 답한 의도의 질문은 뺀다.

`model`은 Claude가 쓴 문장을 썼을 때 모델명, 템플릿이면 `null`이다. 대화는 `caffeine_coach_messages`에 질문(USER)과 답변(COACH)을 한 번의 다중 행 INSERT로 함께 저장하고(답변 저장이 실패하면 질문도 남지 않음), COACH 행의 `context`에 `intent`, `intents`, `slots`, `source`(model|rules), `plan`(단계 이름), `verified`(⑥을 쓰지 않았으면 null), `verifyReason`, `model`, 오늘 합계·기준·여유량, 추천 `priceIds`, 다음 질문용 `state`를 남긴다.

OTHER로 끝난 질문 모아 보기:

```sql
SELECT c.created_at, (SELECT u.content FROM caffeine_coach_messages u WHERE u.user_id = c.user_id AND u.role = 'USER' AND u.message_id < c.message_id ORDER BY u.message_id DESC LIMIT 1) AS question FROM caffeine_coach_messages c WHERE c.role = 'COACH' AND JSON_UNQUOTE(JSON_EXTRACT(c.context, '$.intent')) = 'OTHER' ORDER BY c.created_at DESC LIMIT 100;
```

### 오류

잘못된 입력 400, 미로그인 401, DB 장애 503. 메뉴 후보를 불러오지 못하면(카탈로그 모드가 `mysql-seed`가 아니거나 조회 실패) 대화는 성공하고 `menus.notice`로 알린다. AI 한도 초과는 오류가 아니라 템플릿 응답으로 처리한다.

## 3. AI 설정과 한도

- `ANTHROPIC_API_KEY`(서버 전용), `ANTHROPIC_MODEL`(기본 `claude-haiku-5-5`). 키는 앱 번들, 응답, 로그에 넣지 않는다.
- 공용 클라이언트 `backend/src/common/llm.ts`: JSON 스키마 구조화 출력. 기본은 추천 경로와 같은 1번 호출·10초·재시도 없음이고, `json`은 실패 시 `null`, `extract`는 상태 코드(429/502/503/504)를 던진다.
- 코치 대화: 시도당 4초·재시도 1회지만 전체 시한을 `AbortSignal`로 걸어 `retry-after` 대기까지 끊는다. 이해는 최대 5초, 두 호출을 합쳐 대화 시작부터 12초이고, 남은 시간이 1.5초 미만이면 AI 없이 템플릿을 쓴다. 메뉴 후보 DB 조회 두 개는 동시에(각 최대 5초) 해서 앱의 20초 제한 안에 끝난다.
- 사용자별 한도(AI_COACH): 추천과 같은 `MysqlQuotaStore`에 `coach:{userId}` 키로 분 5회, 하루 30회, 동시 1회. 대화 1번이 1회다(이해와 표현 포함).

## 4. DB

`backend/sql/migrations/013_caffeine_coach.sql`이 `caffeine_coach_settings`, `caffeine_coach_messages`, `caffeine_reports`, `notifications`, `push_tokens`를 추가한다(ERD 정의 기준). 기존 `caffeine_intakes`(JSON 저장 구조)는 바꾸지 않는다.

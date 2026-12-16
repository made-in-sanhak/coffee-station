# 운영 RDS 업데이트와 지도·AI·OCR 시연

이 절차는 초기 `brands`, `cafes`, `menus`, `menu_prices` 네 테이블만 있는 MySQL 8.x RDS 및 새 테스트 DB를 대상으로 한다. 실제 RDS에 적용한 결과는 아니다. 운영 데이터·스냅샷·인증서·기기 검증은 서버 담당자와 진행한다.

## 역할과 적용 조건

- 백엔드: 적용 도구·기능 코드·회귀 테스트·실행 절차를 제공한다.
- 서버 담당자: RDS 구조/건수 확인, 백업·복구, 접근 권한·CA·비밀 환경변수, 점검 시간, 단일 migration 실행과 배포를 맡는다.
- 프런트 및 백엔드 공동: 실제 서비스 로그인과 모바일 지도·AI·영수증/메뉴판 OCR 흐름을 확인한다.

초기 RDS의 테이블 정의/엔진/버전이 다르면 도구가 중단한다. 이전 로컬 `community_accounts`, `auth_users`, `auth_sessions` 구조는 이 도구의 대상이 아니다. 자동으로 데이터를 지우거나 호환되지 않는 열을 변경하지 않는다. 원격 접속을 금지한 개발 준비 스크립트는 그대로 유지한다.

## 1. 서버에서 사전 확인

1. 배포할 PR 커밋을 고정한다. 이 문서와 도구는 같은 커밋을 사용한다.
2. 실제 네 테이블의 `SHOW CREATE TABLE`, 행 수, 행신 ID/이름/출처, 기존 회원·주문·점주 변경 존재 여부를 기록한다. 시연 대상 ID에 다른 매장 이름이 있으면 수정하지 말고 대조한다.
3. `coffee-db-before-schema-1205` 스냅샷이 완료됐는지 AWS에서 확인한다. 이 이름을 인자로 적는 것은 담당자의 확인 기록이며 도구가 AWS 스냅샷 상태를 대신 확인하지 않는다.
4. 스냅샷은 새 RDS 인스턴스로 복원하고 애플리케이션 연결을 변경하는 복구 절차/담당자를 정한다. 스냅샷 이후 쓰기는 복원 시 사라질 수 있다.
5. 스냅샷 복원 테스트 DB에서 아래 계획/적용/재실행을 먼저 수행한다. 그 후 운영의 모든 API 서버·주문 유지관리 작업·DB 쓰기 작업을 중지하고 새 백업을 확인한다.

서버 인스턴스별로 migration을 반복 실행하지 않는다. DB에 연결 가능한 승인된 관리 환경 한 곳에서만 수행한다. 애플리케이션 DB 계정에는 평상시 DDL 권한이 필요 없으며 적용용 계정과 분리할 수 있다.

## 2. TLS와 환경 주입

도구는 `.env`를 읽지 않는다. 서버 비밀 관리 방식으로 `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL_CA_FILE`을 프로세스 환경에 주입한다. 비밀번호를 명령행 인자/로그/PR에 쓰지 않는다. `DB_NAME`은 기존 `coffee_station`을 명시한다.

`DB_SSL_CA_FILE`은 RDS CA 번들의 읽을 수 있는 경로다. 인증서 검증을 끄지 않는다. 앱도 동일한 설정으로 DB 인증서를 검증한다. 운영 시연 기능은 CA 설정이 없으면 503이다. 컨테이너의 경우 호스트 CA를 읽기 전용으로 마운트하고 **컨테이너 내부 경로**를 지정한다. CA는 서버 담당자가 신뢰할 수 있는 AWS 배포 경로로 준비한다.

최종 이미지에는 적용 도구와 SQL을 포함한다. 관리 호스트의 체크아웃에서는 `cd backend && npm ci` 후 아래를 실행한다. 이미지에서 실행할 경우 동일한 DB 환경과 CA 마운트를 주고 `node scripts/production-db.cjs ...`를 실행한다.

서버 `.env`에서 `DB_PASSWORD`를 지운 뒤에는 `COFFEE_SECRETS_ID`를 주고 `node scripts/production-db-with-secrets.cjs ...`(`npm run db:production:secrets -- ...`)를 실행한다. 시크릿에서 `DB_PASSWORD`만 읽으며 인자는 아래와 같다. 앱 계정에 DDL 권한이 없으면 적용은 별도 계정의 값을 주입해 `production-db.cjs`로 한다. 컨테이너 실행 명령은 [운영 DB 관리 명령](secrets-manager.md#운영-db-관리-명령)을 따른다. DB 준비 전 앱을 시작하지 않는다.

## 3. 읽기 전용 계획

```sh
cd backend
npm run db:production -- --refresh-haengsin
```

Secrets Manager를 쓰면 3·4번의 `db:production`을 `db:production:secrets`로 바꿔 실행한다.

기본 동작은 테이블 정의와 적용 이력을 읽어 계획만 출력한다. 테이블·이력·시드를 만들거나 변경하지 않는다. `--refresh-haengsin`을 빼면 시드 단계 없이 스키마만 계획한다. 실제 TLS 연결을 확인하고 v1 적용 전에는 기준 열/타입/NULL/PK/엔진을 비교한다. v1 적용 후에는 후속 ALTER를 초기 타입으로 되돌려 비교하지 않고 적용 이력·체크섬·필수 테이블 존재를 확인한다.

구조가 다르다는 오류가 나면 전체 `schema.sql` 재실행으로 해결하려 하지 않는다. 출력된 열을 기존 정의와 대조하고 별도 migration을 검토한다. 모든 SQL 파일을 숫자순으로 일괄 실행하거나 `--force`로 오류를 무시하지 않는다.

## 4. 승인된 적용

서버 쓰기 중지·스냅샷 완료·행신 대상이 전부 팀의 시드 데이터라는 사실을 확인한 담당자가 실행한다.

```sh
npm run db:production -- \
  --apply \
  --confirm-db coffee_station \
  --backup-id coffee-db-before-schema-1205 \
  --maintenance-confirmed \
  --refresh-haengsin \
  --seed-only-data-confirmed
```

테스트 복원본에서는 `--confirm-db`를 해당 테스트 DB 이름으로 바꾼다. 대상 DB명이 실제 연결 DB와 다르면 중단한다. `--backup-id`에는 그 실행 직전 확인한 백업 식별자를 사용한다. 시드 갱신이 필요 없으면 `--refresh-haengsin`, `--seed-only-data-confirmed`를 모두 생략한다.

도구의 적용 순서:

1. 고정된 `sql/deployment/production-base-v1.sql`의 누락 기본 테이블 생성. 기존 네 테이블은 이 v1 기준으로 비교하며 ID를 바꾸지 않는다. 이후 기능 추가는 후속 migration으로 적용한다.
2. `006_community_schema.sql`.
3. `migrateAuth(connection)`로 `005_unified_auth` 실행. SQL만 실행하지 않는다.
4. `007_caffeine_intakes` → `008_menu_option_caffeine` → `010_owner_option_caffeine` → `001_recommendation_quota`.
5. `007_owner_invites` → `008_owner_management` → `009_meetups` → `010_user_purchases` → `011_commerce` → `012_ocr_budget` → `013_caffeine_coach`(카페인 코치 설정·대화·리포트·알림·푸시 토큰 테이블 추가, 기존 테이블 변경 없음) → `014_receipt_coupons`(영수증 인증·쿠폰 테이블 추가, 기존 테이블 변경 없음).
6. 요청한 경우 행신 메뉴·가격/좌표/주소 갱신 후 `haengsin_caffeine.sql` 적용.

`004_service_auth`, 생성 가상 리뷰와 리뷰 import는 실행하지 않는다. 실제 사용자/시연 계정이나 점주를 자동 생성하지 않는다.

도구는 DB 적용 잠금, `app_migrations`, 체크섬·시작/완료·백업 참조를 기록하는 `deployment_schema_steps`를 사용한다. 동일한 완료 단계는 재실행 시 건너뛴다. 이미 적용한 SQL이나 시드를 수정하면 체크섬이 달라져 중단하며, 다음 갱신은 새 단계로 작성해야 한다. 새 DB용 `schema.sql`은 발전시켜도 되지만 배포된 v1 고정 파일은 변경하지 않는다. v1 파일은 이 도구 최초 버전의 기본 SQL과 동일한 내용으로 분리했다.

행신 메뉴와 영양정보는 기존 `seeds/haengsin.sql`, `seeds/haengsin_caffeine.sql`에서 관리한다. 운영과 개발 도구는 각 파일의 `-- production-haengsin-menus-v2`, `-- production-haengsin-caffeine-v2` 앞에 있는 v1 원문과 그 이후의 보완분을 구분한다. 이미 적용한 원문과 경계는 바꾸지 않는다.

- 기존 v1 DB에서 갱신 계획을 실행하면 가격·카페인 v1은 `skip`, 메뉴 분류·카페인 v2만 `apply`로 표시된다. 최초 적용 시에는 네 단계가 모두 필요하다.
- v2는 가격이나 주문을 변경하지 않는다. 점주 변경이 발견되면 운영 도구는 기존 보호 절차에 따라 중단한다. [추가 지점과 메뉴별 근거](caffeine-content-sources.md#같은-브랜드의-행신-추가-지점)를 확인한다.

### 행신 갱신의 정확한 범위

- `haengsin.sql`에 명시된 고정 매장만 갱신한다. 기존 매장·메뉴·가격 ID를 보존하며 누락 조합을 추가한다. 개발용 점주 테스트 매장이나 다른 지역 가격은 대상이 아니다.
- 대상 매장에 점주 연결/메뉴 변경 이력, `OWNER`·`RECEIPT` 등 보호 출처, 점주 확인 가격 또는 정규화 후 중복 옵션이 있으면 갱신을 중단한다.
- `--seed-only-data-confirmed`는 기존 `COLLECTED`도 팀이 넣은 로컬 시드임을 확인하는 의미다. 이 경우 대상 가격 출처를 `DEMO`로 전환하고 원본 시드와 일치하는 옵션의 가격을 갱신한다. 실제 수집/사용자 데이터가 섞였으면 이 옵션을 사용하지 않는다.
- 시드가 설명하는 옵션은 최신 가격/판매상태로 갱신한다. 복사 대상 지점도 사이즈의 앞뒤 공백·대소문자·`기본=Regular`, 온도의 공백·대소문자를 정규화해 누락 판단과 갱신에 같은 기준을 사용한다. 갱신된 옵션은 가격 ID를 유지하며 시드 또는 기준 지점의 표준 사이즈·온도를 저장하므로 지도 필터에서도 같은 옵션으로 조회된다. 새 시드에 없는 이전 옵션은 삭제하지 않고 보존한다. 공용 메뉴 자체의 이름/속성을 무조건 덮어쓰지 않는다.
- DEMO는 시연 가격이다. 점주 검증 가격이나 실제 확인일로 표시하지 않는다. 카페인은 공식 출처가 있는 시드만 적용하며 점주 수동 함량은 기존 규칙대로 보존한다.

### 실패한 경우

즉시 앱을 중지한 상태로 유지하고 실패 단계/DB 상태를 확인한다. MySQL DDL은 암묵적으로 커밋되므로 전체를 한 번에 rollback할 수 없다. 선택한 옵션과 관계없이 전체 적용 이력에 `STARTED` 등 미완료 상태가 있으면 계획·적용 모두 중단한다. 적용은 잠금을 획득한 뒤 쓰기 전에 다시 전체 이력을 확인한다. 체크섬이 달라도 다시 진행하지 않는다. 이력을 지우거나 성공으로 바꿔 강행하지 말고 스냅샷 복원 또는 검토된 복구 migration을 사용한다. 파일/단계는 이미 실행된 이후 변경하지 않는다.

## 5. 운영 시연 기능 활성화

모든 설정은 기본 비활성이다. `NODE_ENV=production`을 유지한다. 코드 변경 전에 쓰던 `development` 우회 실행이나 `DEVOWN` 로그인을 사용하지 않는다.

```dotenv
PRODUCTION_DEMO_MAP_ENABLED=true
PRODUCTION_DEMO_RECOMMENDATIONS_ENABLED=true
PRODUCTION_DEMO_OCR_ENABLED=true
MVP_CATALOG_MODE=mysql-seed
EXTRACTION_MODE=claude
RECEIPT_OCR_ENABLED=true
CLOVA_OCR_BUDGET_MONTH=2026-12
CLOVA_OCR_CALL_LIMIT=50
```

`50`은 설정 예시이며 합의된 비용 한도가 아니다. 실제 제공자 계정의 요금·무료 제공량·예상 시연 횟수를 확인하고 1~100 사이에서 정한다. 이 제한은 원화 청구액 차단이 아니라 호출 시도 수 제한이다. Claude(Anthropic Console)에도 별도 제공자 예산/알림을 설정한다.

별도로 비밀 환경변수로 다음을 주입한다.

- `JWT_SECRET`: 모든 서버에 같은 강한 값. `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`, `KAKAO_REDIRECT_URI` 및 실제 로그인 설정.
- `ANTHROPIC_API_KEY`(모델은 `ANTHROPIC_MODEL`, 기본 `claude-haiku-5-5`): 실제 유효한 키. 운영 자연어 추천은 mock 모드로 대신 성공하지 않는다. 운영에서 `EXTRACTION_MODE=gemini`가 남아 있고 키가 없으면 서버가 시작하지 않는다.
- 메뉴판: `CLOVA_OCR_URL`(`/general`), `CLOVA_OCR_SECRET`.
- 영수증: `CLOVA_RECEIPT_OCR_URL`(`/document/receipt`), `CLOVA_RECEIPT_OCR_SECRET`.

### 접근·한도

- 지도: `/api/cafes?menu=...`, `/api/cafes/options`만 명시적으로 연다. 일반 공개 매장 조회 계약은 유지한다.
- 추천: 제품 `/search`, `/chat/prepare`, `/chat/confirm`만 연다. 모두 유효 서비스 로그인/활성 세션이 필요하다. `/mvp/*`, 기존 `/prepare`, `/confirm`, 루트 추천은 계속 503이다. 제품 자연어 추출(Claude)은 사용자별 분당 10회·한국 시간 일일 50회·동시 1회 MySQL 한도와 제안 소유권을 유지한다. 검색/확인에는 기존 IP 한도도 적용된다.
- 영수증 OCR: 운영에서 로그인 검사를 큰 JSON 파싱보다 먼저 한다. 메뉴판 OCR은 기존 점주 소유 매장 검사를 유지한다.
- OCR: `ocr_monthly_budget` 한 행을 잠가 모든 서버의 영수증·메뉴판 호출 시도를 합산한다. 사진 수만큼 호출 전에 차감한다. 부족한 여러 장 묶음은 전송 전에 거절한다. 전송 실패/시간 초과는 과금 가능성이 있어 예산을 돌려주지 않으며 자동 재시도하지 않는다.
- OCR 사용자별 분당 10요청·하루 50요청·동시 1요청 제한도 공통 MySQL 저장소를 사용한다. 한 요청에 메뉴판 사진은 최대 5장이다.
- 서버 간 월 한도 설정이 다르거나 DB 사용 불가이면 안전하게 503, 한도 소진이면 429다. 동일 월 예산 행의 한도는 서버 재시작으로 초기화되지 않는다. 예산 증액은 별도 검토 없이 DB를 수동 변경하지 않는다. 다음 한국 시간 월로 설정을 갱신해야 다음 달 예약을 허용한다.
- 로컬 개발의 기존 파일 예산은 유지한다. 운영에서는 로컬 폴더를 공통 예산으로 사용하지 않는다.

## 6. 배포 후 확인

1. 성공 이력, 필수 테이블·인덱스·FK, 기존 ID/비대상 데이터와 변경 전후 건수 비교. 빈 시연 DB에서 행신만 적재하면 매장 21개/가격 2,740개가 기준이며 기존 데이터가 있으면 전체 건수는 달라진다.
2. 실제 앱 서비스 로그인과 세션. 점주 메뉴판 시연은 관리자 초대 발급 → 실제 계정 초대 수락으로 연결한다. 운영 서버의 개발용 점주 로그인은 비활성화 상태를 유지한다.
3. 지도 메뉴별 가격/사이즈 및 DEMO 표시. AI 준비→본인 조건 확인, 다른 사용자 확인 거부, 잘못된/폐기된 토큰 거부.
4. 실제 영수증 1장, 점주 메뉴판 1장을 읽고 사용자 검토 흐름 확인. OCR이 영수증 소유 인증·쿠폰 보상 완료를 의미하지는 않는다.
5. 여러 서버와 재시작 후 동일 사용량 유지. 예산은 다음 읽기 전용 쿼리로 확인한다.

```sql
SELECT id, applied_at FROM app_migrations ORDER BY applied_at, id;
SELECT id, status, backup_reference, applied_at FROM deployment_schema_steps;
SELECT budget_month, call_limit, attempted FROM ocr_monthly_budget;
```

6. 프록시 신뢰 범위/EC2 직접 접근 제한과 큰 업로드 요청 크기, 제공자 제한 시간보다 긴 ALB/프록시 시간 예산을 확인한다. 현재 앱 요청 제한은 20초다.
7. 서버 시작은 주문 유지관리 작업도 시작한다. 결제 설정과 기존 주문 상태를 확인하고 실제 승인/환불 여부는 별도로 검증한다.
8. 문제 시 해당 `PRODUCTION_DEMO_*_ENABLED=false`로 기능을 끄고 재배포한다. 이전 코드 이미지 복구와 DB 스냅샷 복원은 서로 별개이며 사용자 쓰기 손실을 검토한다.

## 검증 범위

새 테스트는 운영 RDS 대신 격리 MySQL 8.4를 사용한다. `fd82b28`의 네 테이블 정의, 빈 DB, 반복 적용, 가격 ID 유지, 비대상 데이터 보존, 보호 출처 거부, 실패 이력 중단, 두 자식 프로세스의 월 한도 공유, 영수증/메뉴판의 공통 한도 및 실패 시도 차감을 검사한다. 외부 OCR은 모의 응답을 사용한다. 로컬 통합 DB 연결은 테스트용이며 실제 RDS CA/네트워크/복원/실제 Gemini·CLOVA·기기 검증을 대체하지 않는다.

운영 DB에 테스트 파일을 실행하지 않는다. 재현용 임시 컨테이너의 테스트 계정/암호는 CI 픽스처 전용이다.

```sh
docker run -d --name coffee-production-demo-test -p 127.0.0.1:33425:3306 \
  -e MYSQL_ROOT_PASSWORD=production-demo-test-only -e MYSQL_ROOT_HOST=% mysql:8.4
# MySQL 준비 완료 후 backend에서 실행
npm run build
PRODUCTION_DEMO_TEST_PORT=33425 node --test tests/productionDemo.cjs tests/productionDemoMysql.cjs tests/productionDeploymentReviewsMysql.cjs
docker stop coffee-production-demo-test
```

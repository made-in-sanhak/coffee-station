# 운영 기본 스키마 고정본

`production-base-v1.sql`은 운영 적용 도구 최초 도입 시점의 `schema.sql`을 내용 변경 없이 분리한 스냅샷이다. `production-base-v1` 단계의 입력과 기존 네 테이블 구조 비교 기준으로 사용한다.

배포한 뒤에는 이 파일을 수정하지 않는다. 새 기능은 `sql/schema.sql`의 새 DB 정의와 `sql/migrations/`의 새 migration을 함께 추가하고 운영·로컬 manifest에 등록한다. 기존 RDS의 v1 체크섬은 새 DB 정의 변경으로 달라지지 않아야 한다. 새 migration을 추가할 때 빈 DB와 이전 버전 DB에서 모두 검증한다.

초기 열 정의 비교는 v1 적용 전만 수행한다. v1 적용 완료 후에는 이력·체크섬·필수 테이블 검증을 유지하되 후속 migration이 확장한 열을 초기 타입과 다시 비교하지 않는다. 후속 ALTER를 적용한 뒤 계획·적용을 재실행하는 회귀 검사를 포함한다.

운영 절차는 [시연 준비 문서](../../../docs/production-demo.md)를 따른다. `schema.sql` 전체를 고정 단계 ID에 다시 연결하지 않는다.

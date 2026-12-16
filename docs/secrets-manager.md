# 운영 비밀값: AWS Secrets Manager

운영 백엔드(EC2 A·B, Docker Compose)는 비밀값 8개를 서버 `.env`가 아니라 Secrets Manager의 시크릿 `coffee/prod/backend`에서 읽는다.

## 동작

- 컨테이너는 `node scripts/start-with-secrets.cjs`로 시작한다(`backend/Dockerfile`).
- `COFFEE_SECRETS_ID`가 있으면 그 시크릿(키/값 JSON)을 읽는다. 운영 compose에는 `coffee/prod/backend`로 설정돼 있다.
  - 허용 목록의 키만 `process.env`에 넣고, 같은 키가 `.env`에 있어도 시크릿 값이 덮어쓴다.
  - 그다음 같은 프로세스에서 서버를 시작한다.
- `COFFEE_SECRETS_ID`가 없으면 AWS를 부르지 않고 지금처럼 시작한다. 로컬 개발과 테스트가 이 경우다.
- 리전은 `AWS_REGION`을 쓰고, 없으면 `ap-northeast-2`를 쓴다.
- 자격 증명은 EC2 인스턴스 역할만 쓴다. 액세스 키는 쓰지 않는다.
- 시크릿을 쓸 때는 허용 목록의 키를 시크릿에서만 가져온다. 시크릿에 없는 키는 `.env`에 값이 남아 있어도 빈 값으로 바꾸고, 키 이름을 경고로 남긴다.
- 다음 경우에는 오류를 출력하고 종료 코드 1로 끝나며, `.env` 값으로 대신 시작하지 않는다.
  - 권한이나 네트워크 문제로 읽지 못한 경우
  - 10초 안에 응답이 없는 경우
  - 시크릿이 JSON 객체가 아닌 경우
  - 허용된 키의 값이 비어 있거나 문자열이 아닌 경우
  - 아래 표의 필수 키가 시크릿에 없는 경우
- 로그에는 `[secrets] Secrets Manager에서 N개 키 적용: 키 이름들`처럼 키 이름만 남는다. 허용 목록에 없는 키는 이름만 경고로 남기고 무시한다.

허용 목록 (`backend/scripts/start-with-secrets.cjs`의 `ALLOWED_KEYS`):

| 키 | 쓰는 곳 | 시크릿에 없으면 시작을 막는 조건 |
|---|---|---|
| `DB_PASSWORD` | RDS 접속 | 항상 |
| `JWT_SECRET` | 로그인 토큰 서명. A·B가 같은 값을 써야 한다 | 항상 |
| `KAKAO_REST_API_KEY` | 카카오 로그인 | 항상 |
| `KAKAO_CLIENT_SECRET` | 카카오 로그인 | 막지 않음(카카오 콘솔에서 클라이언트 시크릿을 켰다면 꼭 넣는다) |
| `KAKAOPAY_SECRET_KEY` | 카카오페이 | `KAKAOPAY_CID`, `KAKAOPAY_CALLBACK_BASE_URL`이 있을 때 (예전 `PAYMENT_MODE=mock` 값도 예외 없음) |
| `ANTHROPIC_API_KEY` | Claude | `EXTRACTION_MODE`가 `claude`(또는 예전 값 `gemini`)일 때 |
| `CLOVA_OCR_SECRET` | 메뉴판 OCR | `PRODUCTION_DEMO_OCR_ENABLED=true`이고 `CLOVA_OCR_URL`이 있을 때 |
| `CLOVA_RECEIPT_OCR_SECRET` | 영수증 OCR | `PRODUCTION_DEMO_OCR_ENABLED=true`, `RECEIPT_OCR_ENABLED=true`이고 `CLOVA_RECEIPT_OCR_URL`이 있을 때 |

기능을 끌 때는 시크릿에서 키만 지우지 말고 위 조건의 설정도 함께 끈다.

새 비밀값을 추가할 때는 허용 목록과 시크릿에 함께 넣는다. 둘 중 하나만 넣으면 그 값은 적용되지 않는다.

비밀이 아닌 설정은 계속 서버 `.env`에 둔다. `DB_HOST`, `DB_USER`, `CLOVA_OCR_URL`, `PRODUCTION_DEMO_*` 등이 여기에 해당한다.

카카오페이 테스트 결제를 공용 서버에 적용하는 순서는 [공용 서버 테스트 결제](server-kakaopay-checkout.md)를 따른다.

## 운영 적용 순서

**1~3번은 PR을 머지하기 전에 끝낸다.** develop에 머지되면 `deploy-backend.yml`이 A → B 순서로 자동 배포한다. 시크릿, 권한, 홉 제한 중 하나라도 빠졌으면 A의 컨테이너가 시작되지 않는다. 그러면 배포가 실패하고, A는 대상 그룹에서 빠진 채로 남는다. 이때 B는 이전 버전으로 계속 서비스한다.

### 1. 시크릿 생성

1. AWS 콘솔(리전: 서울 `ap-northeast-2`) → Secrets Manager → **새 보안 암호 저장**으로 들어간다.
2. 보안 암호 유형은 **다른 유형의 보안 암호**를 고른다.
3. 키/값 탭에서 위 표의 키 중 사용하는 것을 입력한다(최대 8개).
   - 각 값은 서버 `~/coffee-station/.env`에서 직접 옮겨 적는다.
   - 값을 채팅, 메신저, 캡처, PR, 이슈로 공유하지 않는다.
   - 서버 `.env`에서 비어 있는 키(쓰지 않는 기능)는 시크릿에 넣지 않는다. 빈 값을 넣으면 서버가 시작을 거부한다.
   - 서버 `.env`의 설정을 위 표의 조건과 비교해, 필요한 키가 빠지지 않았는지 확인한다.
4. 암호화 키는 기본값 `aws/secretsmanager`로 둔다.
5. 보안 암호 이름은 **`coffee/prod/backend`**로 정한다. 자동 교체는 사용하지 않는다.
6. 저장한 뒤 상세 화면에서 **보안 암호 ARN**을 복사해 둔다.
   - 형식은 `arn:aws:secretsmanager:ap-northeast-2:<계정ID>:secret:coffee/prod/backend-<6자리>`다.

키/값 탭이 아니라 일반 텍스트로 넣는다면 아래 모양의 JSON이어야 한다(값은 실제 값으로 바꿔 넣는다).

```json
{
  "DB_PASSWORD": "<값>",
  "JWT_SECRET": "<값>",
  "KAKAO_REST_API_KEY": "<값>",
  "KAKAO_CLIENT_SECRET": "<값>",
  "KAKAOPAY_SECRET_KEY": "<값>",
  "ANTHROPIC_API_KEY": "<값>",
  "CLOVA_OCR_SECRET": "<값>",
  "CLOVA_RECEIPT_OCR_SECRET": "<값>"
}
```

### 2. IAM: EC2 인스턴스 역할에 읽기 권한

1. EC2 → 인스턴스 A 선택 → 보안 탭 → **IAM 역할**에서 역할 이름을 확인한다. B도 같은 역할인지 확인한다.
   - 역할이 다르면 두 역할 모두에 아래 정책을 넣는다.
2. IAM → 역할 → 해당 역할 → 권한 추가 → **인라인 정책 생성** → JSON에 아래를 넣는다.
   - `Resource`에는 1번에서 복사한 ARN을 그대로 넣는다.
   - 정책 이름은 예를 들어 `coffee-prod-backend-secret-read`로 한다.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadCoffeeBackendSecret",
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:ap-northeast-2:<계정ID>:secret:coffee/prod/backend-<6자리>"
    }
  ]
}
```

1번에서 기본 키(`aws/secretsmanager`)가 아니라 직접 만든 KMS 키를 골랐다면, 그 키에 대한 `kms:Decrypt` 권한도 필요하다.

### 3. IMDS 홉 제한 2 (A·B 모두)

컨테이너는 브리지 네트워크를 지나 인스턴스 메타데이터(IMDSv2)에 접근한다. 그래서 홉 제한이 1이면 역할 자격 증명을 받지 못한다.

1. EC2 → 인스턴스 A 선택 → 작업 → 인스턴스 설정 → **인스턴스 메타데이터 옵션 수정**으로 들어간다.
2. **메타데이터 응답 홉 제한**을 `2`로 바꾸고 저장한다. 나머지(IMDSv2 필수 등)는 그대로 둔다.
3. 인스턴스 B에도 똑같이 한다.

설정은 바로 적용되며 재부팅은 필요 없다. 콘솔에서는 인스턴스 상세 → 세부 정보 탭의 **IMDS 응답 홉 제한**에서 확인한다. CLI로는 아래처럼 확인하고, 각 인스턴스가 `2`로 나와야 한다.

```sh
aws ec2 describe-instances --region ap-northeast-2 \
  --instance-ids <A 인스턴스 ID> <B 인스턴스 ID> \
  --query 'Reservations[].Instances[].[InstanceId,MetadataOptions.HttpPutResponseHopLimit]' --output table
```

머지 전에 A에 SSM으로 접속해 컨테이너 안에서 권한을 미리 확인할 수 있다(선택).

- 첫 명령은 역할 이름을 출력한다. 홉 제한을 확인하는 용도다.
- 둘째 명령은 시크릿 **이름만** 출력한다. 권한을 확인하는 용도다.
- 값이 화면에 나오지 않도록 둘째 명령의 `--query Name`을 빼지 않는다.

```sh
sudo docker run --rm amazon/aws-cli sts get-caller-identity --query Arn --output text
sudo docker run --rm amazon/aws-cli secretsmanager get-secret-value \
  --region ap-northeast-2 --secret-id coffee/prod/backend --query Name --output text
```

### 4. PR 머지 → 자동 배포

1. 서버 `.env`에서 AWS 액세스 키 두 줄을 확인한다.
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`가 비어 있거나 없어야 한다.
   - 값이 있으면 SDK가 인스턴스 역할보다 그 키를 먼저 쓴다. 운영에서는 지운다.
2. PR을 develop에 머지한다.
   - 이 시점에는 서버 `.env`에 비밀값이 남아 있어도 된다. 시크릿 값이 덮어쓴다.
3. GitHub Actions → **Deploy backend** 실행에서 A, B 모두 `HEALTHY`가 나오는지 확인한다.
4. 각 서버에서 아래 명령을 실행한다.

   ```sh
   cd ~/coffee-station
   sudo docker compose -f infra/docker-compose.prod.yml logs backend | grep '\[secrets\]'
   ```

   - `[secrets] Secrets Manager에서 N개 키 적용: ...`이 보여야 한다. N은 1번에서 넣은 키 수다.
   - 값은 나오지 않는다.
5. 앱에서 카카오 로그인, 주문·결제 화면, 그리고 쓰고 있다면 OCR을 점검한다.

배포가 실패하면 Actions 로그의 `[secrets] ... 서버를 시작하지 않습니다.` 뒤 사유를 본다.

| 사유 | 원인 |
|---|---|
| `AccessDeniedException` | 2번 권한 |
| 자격 증명 관련 오류, `응답이 없습니다` | 3번 홉 제한 |
| `ResourceNotFoundException` | 시크릿 이름이나 리전 |
| `... 값은 비어 있지 않은 문자열이어야 합니다` | 1번의 빈 값 |
| `시크릿에 필요한 키가 없습니다: ...` | 1번에서 빠진 키. 쓰지 않는 기능이면 그 기능의 설정을 끈다 |

원인을 고친 뒤 Actions에서 Deploy backend를 다시 실행(workflow_dispatch)한다. 급하면 7번 롤백을 따른다.

### 5. 서버 `.env`에서 비밀값 제거 (A 먼저, 그다음 B)

한 대씩 진행한다. 아래는 A 기준이고, A가 끝나면 B에 똑같이 한다.

1. EC2 → 대상 그룹 → 해당 그룹 → 대상 탭에서 A를 **등록 취소**한다. 드레이닝이 끝날 때까지 기다린다.
2. A에 SSM으로 접속해 `.env`를 백업한 뒤 비밀값 8줄을 지운다.

   ```sh
   sudo -iu ubuntu
   cd ~/coffee-station
   cp .env ~/env-before-secrets-$(date +%m%d)   # 롤백용 임시 사본. 6번에서 지운다
   chmod 600 ~/env-before-secrets-*
   sed -i -E '/^(DB_PASSWORD|JWT_SECRET|KAKAO_REST_API_KEY|KAKAO_CLIENT_SECRET|KAKAOPAY_SECRET_KEY|ANTHROPIC_API_KEY|CLOVA_OCR_SECRET|CLOVA_RECEIPT_OCR_SECRET)=/d' .env
   grep -cE '^(DB_PASSWORD|JWT_SECRET|KAKAO_REST_API_KEY|KAKAO_CLIENT_SECRET|KAKAOPAY_SECRET_KEY|ANTHROPIC_API_KEY|CLOVA_OCR_SECRET|CLOVA_RECEIPT_OCR_SECRET)=' .env   # 0이 나와야 한다
   ```

   - `sed` 대신 편집기로 지워도 된다.
   - `cat .env`처럼 값을 화면에 출력하지 않는다.

3. 컨테이너를 다시 만들고 상태를 확인한다.

   ```sh
   sudo docker compose -f infra/docker-compose.prod.yml up -d --force-recreate backend
   sudo docker compose -f infra/docker-compose.prod.yml logs --tail 30 backend | grep '\[secrets\]'
   curl -s http://localhost:8080/health   # "db":"ok" 확인
   ```

4. 대상 그룹에 A를 다시 **등록**하고 상태가 `healthy`가 될 때까지 기다린다.
5. B에 1~4를 똑같이 한다.

### 6. 정리

지우기 전에 아래 [운영 DB 관리 명령](#운영-db-관리-명령)의 계획 확인이 `.env`의 `DB_PASSWORD` 없이 되는지 확인한다.

- 예전 `.env` 사본에 비밀값이 남아 있는지 A·B 모두 확인한다. 예를 들어 `~/backup-1206`, 5번에서 만든 `~/env-before-secrets-*`가 있다.
- 4번과 5번 점검이 끝나 롤백이 필요 없어지면 이 사본들을 지운다.

```sh
ls -la ~ | grep -iE 'backup|env'
grep -rlE '^(DB_PASSWORD|JWT_SECRET|KAKAO_CLIENT_SECRET|KAKAOPAY_SECRET_KEY|ANTHROPIC_API_KEY|CLOVA_OCR_SECRET|CLOVA_RECEIPT_OCR_SECRET)=' ~ 2>/dev/null   # 파일 이름만 나온다
rm -i ~/env-before-secrets-*   # 위 목록에서 확인한 예전 사본도 같은 방법으로 지운다
```

`grep -l`은 파일 이름만 출력한다. 값이 화면에 나오지 않는다.

### 7. 롤백 (시크릿을 읽지 못해 서버가 뜨지 않을 때)

문제가 난 서버에서만 진행한다. 원인(1~3번)을 고친 뒤에는 다시 되돌린다.

1. 대상 그룹에서 그 서버가 빠져 있는지 확인한다. 자동 배포가 실패했다면 이미 빠져 있다.
2. SSM으로 접속해 시크릿 사용을 잠시 끈다.

   ```sh
   sudo -iu ubuntu
   cd ~/coffee-station
   sed -i '/COFFEE_SECRETS_ID: coffee\/prod\/backend/d' infra/docker-compose.prod.yml
   ```

3. `.env`에 비밀값이 없으면 5번에서 만든 사본으로 되돌린다. 편집기로 해당 줄만 다시 넣어도 된다.

   ```sh
   cp ~/env-before-secrets-<날짜> .env
   ```

4. 다시 시작하고 확인한다.

   ```sh
   sudo docker compose -f infra/docker-compose.prod.yml up -d --force-recreate backend
   curl -s http://localhost:8080/health
   ```

   - `COFFEE_SECRETS_ID`가 없으면 AWS를 부르지 않고 `.env`로 시작한다. 로그에 `[secrets]` 줄도 없다.

5. 대상 그룹에 다시 등록한다.
6. 원인을 고친 뒤 되돌린다.

   ```sh
   git checkout -- infra/docker-compose.prod.yml
   ```

   - 그다음 5번 순서로 `.env`의 비밀값을 다시 지운다.
   - 로컬 변경을 남겨 두면 다음 자동 배포의 `git merge --ff-only`가 실패할 수 있다.

## 운영 DB 관리 명령

서버 `.env`에서 `DB_PASSWORD`를 지우면 `production-db.cjs`를 직접 실행할 때 비밀번호가 없다. 실행 중인 서버가 읽은 시크릿은 `docker exec`나 다른 프로세스로 전달되지 않는다. 대신 `scripts/production-db-with-secrets.cjs`(`npm run db:production:secrets`)를 쓴다.

- 시크릿에서 `DB_PASSWORD`만 읽고 `production-db.cjs`를 실행한다. 서버는 시작하지 않는다.
- 인자와 기본 동작(읽기 전용 계획)은 `production-db.cjs`와 같다.
- `COFFEE_SECRETS_ID`나 시크릿의 `DB_PASSWORD`가 없으면 중단한다. 기존 환경변수의 비밀번호로 대신 실행하지 않는다.

서버 A에서, 적용할 커밋을 별도 디렉터리(아래 예: `~/db-tool`)에 체크아웃한 뒤 이미지를 만들어 실행한다. 실행 중인 서버의 체크아웃과 컨테이너는 바꾸지 않는다.

```sh
sudo docker build -t coffee-db-tool ~/db-tool/backend
sudo docker run --rm \
  --env-file /home/ubuntu/coffee-station/.env \
  -e COFFEE_SECRETS_ID=coffee/prod/backend -e AWS_REGION=ap-northeast-2 \
  -e DB_SSL_CA_FILE=/run/certs/rds-ca.pem \
  -v /home/ubuntu/global-bundle.pem:/run/certs/rds-ca.pem:ro \
  coffee-db-tool node scripts/production-db-with-secrets.cjs
```

적용할 때는 마지막 줄 뒤에 [운영 시연 절차](production-demo.md) 4번의 인자를 붙인다.

**적용 계정:** 시크릿의 비밀번호는 `.env`의 `DB_USER`(앱 계정)용이다. 앱 계정에 DDL 권한이 없으면 계획 확인만 위 명령으로 하고, 적용은 DDL 권한이 있는 계정으로 기존 `production-db.cjs`를 실행한다. 그 계정의 비밀번호는 앱 시크릿에 넣지 않고 실행할 때만 입력한다.

```sh
read -rp 'DB 적용 계정: ' DB_USER; read -rsp '비밀번호: ' DB_PASSWORD; echo; export DB_USER DB_PASSWORD
sudo --preserve-env=DB_USER,DB_PASSWORD docker run --rm \
  --env-file /home/ubuntu/coffee-station/.env -e DB_USER -e DB_PASSWORD \
  -e DB_SSL_CA_FILE=/run/certs/rds-ca.pem \
  -v /home/ubuntu/global-bundle.pem:/run/certs/rds-ca.pem:ro \
  coffee-db-tool node scripts/production-db.cjs
unset DB_USER DB_PASSWORD
```

`unset`은 계획 확인과 적용을 모두 마친 뒤에 실행한다.

## 비용

- 시크릿 1개당 월 약 0.40달러이고, API 호출 1만 건당 0.05달러가 붙는다(서울 리전 기준, 바뀔 수 있다).
- 이 구성은 컨테이너가 시작될 때와 DB 관리 명령을 실행할 때 한 번씩만 조회한다. 그 횟수만큼만 호출되므로 호출 요금은 거의 없다.

# 카카오페이 테스트 결제 시연 준비

실과금 없는 단건 테스트 CID `TC0ONETIME`과 `Secret key(dev)`를 사용한다. 키를 Git, 프런트 번들, 채팅, 캡처에 넣지 않는다. 가맹 계약/정산 기능을 추가하는 작업은 아니다.

## 현재 코드와 추가 도구

- 기존 주문/결제 구현은 `docs/deals-orders-kakaopay.md`를 따른다. 실제 키가 유효한지와 기기 인증 성공 여부는 자동 테스트 통과만으로 보장하지 않는다.
- `npm.cmd run check:payment`: 현재 서버 설정을 읽고 값 자체는 출력하지 않는다. DB/결제사 호출이나 파일 수정이 없다. 누락이 있으면 종료 코드 1이다.
- `npm.cmd run check:payment -- --db`: 로컬 DB 연결, 결제 테이블 조회, 시연 가능한 타임딜 존재 여부를 추가 검사한다. SELECT만 실행하며 DB 생성/수정은 하지 않는다. 원격 DB는 검사하지 않는다.
- `npm.cmd run payment:relay`: `127.0.0.1:8090`에서 결제 복귀 GET 3개만 기존 백엔드 `127.0.0.1:8080`에 전달한다. 백엔드·Docker는 시작하지 않는다. 개발용 로그인, 주문·점주 API, /health는 전달하지 않는다. 요청 URL/토큰을 로그로 출력하지 않는다.
- `npm.cmd run smoke:payment-demo`: 실제 백엔드의 로컬 개발·로컬 DB·테스트 CID 조건을 확인한 뒤, 초기 DB라면 개발용 초대 확인·수락으로 `Made_In_Sanhak` 매장을 연결한다. 다른 매장에 이미 연결된 계정은 변경하지 않는다. 판매 가능한 상품이 없으면 1,000원 이하·재고 20개의 타임딜을 준비한다. 기존 판매 상품이 있으면 덮어쓰지 않는다. 테스트 주문 생성·동일 요청 재전송·재고 예약·취소·복원·로그아웃을 실제 로컬 HTTP/DB로 검증한다. 취소한 점검 주문 이력과 시연 상품은 남는다. 기본값은 실행일 KST 0시부터 17일이며, 예를 들어 `npm.cmd run smoke:payment-demo -- 7`로 기간을 지정한다.
- `npm.cmd run smoke:payment-demo -- --provider-ready`: **실제 카카오페이 테스트 ready/order API를 호출한다.** 같은 키로 재요청 시 결제창 주소를 재사용하는지, HTTPS 콜백의 잘못된 state가 거절되는지, 미결제 취소 시 재고가 복원되는지 확인한다. 기기 인증·승인·환불은 하지 않는다. 테스트 CID와 로컬 개발 환경에서만 실행되며 도메인 등록과 실행 중인 백엔드/중계/터널이 필요하다. 결제창 주소·키·토큰은 출력하지 않는다.
- 다른 포트: `npm.cmd run payment:relay -- 8091 8080` (중계 포트, 백엔드 포트 순서).

## 팀원 PC에서 시연하는 권장 구성

Android 기기 ─ USB/adb reverse ─ 팀원 PC의 앱 백엔드 8080

결제 브라우저 ─ HTTPS 터널 ─ 콜백 중계 8090 ─ 같은 백엔드 8080

결제 준비·승인·주문 조회가 반드시 같은 DB/백엔드를 사용해야 한다. 휴대전화의 localhost와 에뮬레이터용 10.0.2.2 주소를 공개 콜백 주소로 등록하지 않는다. 개발용 점주 기능을 유지하려고 HOST를 0.0.0.0으로 바꾸거나 백엔드 전체를 터널에 노출하지 않는다. 원격 서버를 사용하는 경우 정상 카카오 로그인과 해당 회원의 매장 소유권을 사용한다.

## HTTPS 주소가 없을 때

### ngrok 사용 (테스트 사용자별 설정)

**테스트하는 사용자는 자신의 ngrok 계정으로, 테스트를 실행할 PC에 연결되는 HTTPS 복귀 주소를 직접 준비해야 한다.** 다른 팀원의 주소를 그대로 복사하지 않는다. 아래 YOUR_DOMAIN은 실제 주소가 아니므로 본인 계정의 주소로 교체한다.

1. 테스트할 PC에 최신 ngrok CLI를 설치하고 본인 계정의 authtoken을 등록한다. 웹사이트 로그인과 CLI 인증은 별개다. 토큰은 ngrok 설정에만 보관하고 Git·채팅·캡처에 넣지 않는다.
2. ngrok이 최소 지원 버전 오류를 내면 ngrok update 후 ngrok version으로 확인한다. ngrok config check는 설정 파일 검사이며 실제 계정 인증을 보장하지 않는다.
3. ngrok http 8090 실행 화면의 Session Status=online과 Forwarding 주소를 확인한다. 지원하지 않는 --url 옵션을 억지로 사용하지 않아도 기본 dev domain으로 실행할 수 있다.
4. 실제 Forwarding origin을 본인 PC의 KAKAOPAY_CALLBACK_BASE_URL과 카카오페이 Web 사이트 도메인에 동일하게 설정한다. /api 같은 경로와 query는 넣지 않는다.
5. 같은 계정으로 PC를 옮기면 기존 dev domain을 재사용할 수 있지만, 기존 PC의 터널을 종료하고 새 PC의 8090에 터널을 열어야 한다. 계정이나 도메인이 다르면 등록 도메인·콜백 설정도 갱신한다.

터널의 online은 백엔드·중계·실제 결제 성공까지 보장하지 않는다. ngrok에는 앱 API 8080 전체가 아닌 **복귀 전용 중계 8090**만 연결한다.

Cloudflare 주소 발급이 429로 실패하여 ngrok을 사용했다. ngrok 인증 토큰은 사용자 PC의 ngrok 설정에만 보관하고 프로젝트에 복사하지 않는다.

각 명령은 `backend` 폴더의 별도 PowerShell에서 실행한다. 서버를 중복 실행하지 않는다.

```powershell
# 터미널 1: 이번 실행에 콜백 origin 적용 후 백엔드 실행
$env:KAKAOPAY_CALLBACK_BASE_URL = 'https://YOUR_DOMAIN.ngrok-free.dev'
npm.cmd run dev
```

```powershell
# 터미널 2: 복귀 전용 중계
npm.cmd run payment:relay
```

```powershell
# 터미널 3: 계정에 등록된 ngrok dev domain으로 연결
ngrok http 8090
```

YOUR_DOMAIN은 본인 ngrok 실행 화면에 출력된 주소로 교체한다. 예시를 팀 공용 주소로 사용하지 말고 실제 주소를 카카오페이의 Web 사이트 도메인에도 등록한다. ngrok dev domain은 같은 계정에서 재시작해도 유지되지만, 터널 프로세스가 종료되면 접속할 수 없다.

개인 `.env`는 이번 코드 작업에서 수정하지 않았다. 콜백 주소는 현재 실행 프로세스에 적용했으므로 다음 시작에도 위 환경변수 명령을 함께 사용하거나 본인이 `.env`에 같은 주소를 저장한다. 주소에 `/api`를 붙이지 않는다.

무료 ngrok은 브라우저 GET 요청에 안내 화면을 표시할 수 있다. **실제 결제에 사용할 휴대전화의 결제 브라우저에서** 먼저 아래 주소를 열고 안내가 나오면 `Visit Site`를 누른다. 이후 400이 보이는 것은 주문 파라미터 없이 접근했기 때문이다. 502는 백엔드/중계 연결을 확인한다. 같은 브라우저의 안내 제외 쿠키는 7일 유지되므로 발표 전 다시 확인한다. curl/서버 fetch 테스트 통과만으로 모바일 브라우저 통과를 보장하지 않는다. [공식 무료 안내](https://ngrok.com/docs/pricing-limits/free-plan-limits)

```text
https://YOUR_DOMAIN.ngrok-free.dev/api/payments/kakaopay/fail
```

주소 설정 이후 별도 터미널에서 검사할 때도 같은 환경변수를 적용한다.

```powershell
$env:KAKAOPAY_CALLBACK_BASE_URL = 'https://YOUR_DOMAIN.ngrok-free.dev'
npm.cmd run check:payment -- --db
npm.cmd run smoke:payment-demo
# 카카오페이 도메인 등록 후 실제 테스트 준비/조회까지 확인하는 경우에만 실행
npm.cmd run smoke:payment-demo -- --provider-ready
```

### Cloudflare 대안

Cloudflare Quick Tunnel은 테스트용 임시 HTTPS 주소를 제공하며 계정/도메인 없이 사용할 수 있다. [공식 안내](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), [Windows 설치 안내](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/).

아래는 각기 다른 터미널에서 실행한다. 모든 명령의 현재 위치는 저장소의 `backend` 폴더다. 아직 설치하지 않았다면 공식 안내에 따라 cloudflared를 설치한다. 이 작업에서는 설치/외부 터널 실행을 자동 수행하지 않았다.

1. 기존 개발 실행 절차로 MySQL과 백엔드를 준비한다. `npm.cmd run dev`는 .env 보완, DB 백업·migration·seed를 수행하므로 기존 실행 문서를 먼저 확인한다. 이미 실행 중이라면 중복 실행하지 않는다.
2. 별도 터미널에서 중계를 실행하고 켜 둔다.

```powershell
npm.cmd run payment:relay
```

3. 또 다른 터미널에서 터널을 실행하고 켜 둔다. **8080이 아니라 8090에 연결한다.**

```powershell
cloudflared tunnel --url http://127.0.0.1:8090
```

4. 출력된 실제 `https://...trycloudflare.com` 주소를 카카오페이 애플리케이션의 웹 도메인에 등록한다. 아래 값은 루트 `.env`에 직접 넣는다. 접두사 `SECRET_KEY `는 키 앞에 붙이지 않는다.

```dotenv
KAKAOPAY_SECRET_KEY=발급받은_Secret_key_dev_원문
KAKAOPAY_CID=TC0ONETIME
KAKAOPAY_CALLBACK_BASE_URL=https://실제로_발급된_주소.trycloudflare.com
USE_MOCK_API=false
```

주소에는 `/api`나 query를 붙이지 않는다. 터널 재생성 시 주소가 바뀌므로 도메인 등록과 .env를 함께 갱신하고 백엔드를 재시작한다. 발표 직전 만든 터널을 유지한다. Quick Tunnel은 고정 주소/가용성을 보장하지 않는다.

5. 백엔드 재시작 후 점검한다. .env 변경은 이미 실행 중인 프로세스에 자동 반영되지 않는다. USE_MOCK_API를 바꿨으면 Metro도 재시작한다.

```powershell
npm.cmd run check:payment -- --db
```

콜백은 다음 경로 3개다. orderId/state/pg_token은 기존 결제 코드가 붙인다. 직접 입력하거나 가짜 성공값을 만들지 않는다.

```text
/api/payments/kakaopay/approve
/api/payments/kakaopay/cancel
/api/payments/kakaopay/fail
```

## 에뮬레이터 검증과 Chrome 초기 설정

에뮬레이터에서도 주문·테스트 결제창·승인·앱 복귀를 해당 브라우저와 앱 전환이 동작하는 범위에서 확인할 수 있다. 실제 기기의 카카오톡 전환·복귀 검증은 별도다.

결제 버튼 이후 Chrome 최초 설정 화면(Make Chrome your own)이 뜨면 아직 결제창까지 확인된 것이 아니다. 사용자가 Use without an account 등으로 Chrome 초기 설정을 마친 뒤 앱으로 돌아가 **기존 주문의 결제창 다시 열기**로 계속 확인한다. 새 주문을 반복 생성하지 않는다.

Chrome 실행만으로 카카오페이 인증·최종 승인·PAID·환불·앱 복귀를 검증했다고 기록하지 않는다. 테스트 CID의 목업 흐름과 실제 결제 인증도 구분한다.

## 팀원 Android 기기 준비

1. 실제 기기의 USB 디버깅을 허용하고 debug 앱을 설치한다. Windows Android 빌드는 한글/OneDrive 밖 경로(예: C:\dev\coffee-station)에서 진행한다. 기존 node_modules나 Android 빌드 산출물을 다른 폴더에서 덮어쓰지 않는다.
2. Android SDK의 adb로 아래를 실행한다. 여러 기기가 연결되어 있으면 `adb -s 기기번호 reverse ...`를 사용한다.

```powershell
adb reverse tcp:8080 tcp:8080
adb reverse tcp:8082 tcp:8082
```

Metro 8082 기준 예시다. 다른 Metro 포트를 사용하면 reverse 포트도 맞춘다.

3. 앱의 기존 API 주소 설정에서 `http://127.0.0.1:8080`을 사용한다. **콜백 전용 HTTPS 터널 주소를 앱 API 주소로 사용하지 않는다.** USB가 끊기면 앱 API 연결도 끊긴다.
4. 카카오톡 로그인 환경과 앱의 정상 서비스 로그인을 준비한다. 미리보기/mock 세션은 주문 쓰기 요청에 사용할 수 없다. 자동 refresh는 아직 연결되지 않았으므로 발표 직전에 다시 로그인한다.
5. 점주 화면에서 본인 매장의 판매 중인 메뉴로 할인상품을 등록한다. 발표 시간을 포함하는 시작/종료 시간, 재고(예: 10개), 정가 이하의 양수 가격을 지정한다. check:payment는 상품과 재고를 변경하지 않는다. smoke:payment-demo를 명시적으로 실행하면 앞서 설명한 개발용 상품 준비와 테스트 주문 생성·취소가 수행된다.

## 실제 기기에서 남겨둔 검증

- [ ] 상품 선택 → 견적 확인·동의 → 주문 생성 → 카카오페이 테스트 결제창
- [ ] 카카오톡 인증 → HTTPS 콜백 → 서버 승인 → 앱 복귀 → PAID 확인
- [ ] 연결된 점주 계정 주문 목록 → 수락 → 준비 완료 → 픽업 완료
- [ ] 결제창 취소, 결제 후 전체 취소 및 재고 복원
- [ ] 결제 인증 완료 뒤 점주가 3분 안에 수락하지 않으면 자동 환불되는 흐름 확인

스텁 테스트는 실제 카카오페이 인증·승인·환불 검증이 아니다. 키 설정 검사도 결제사 키 유효성이나 카카오페이에 등록한 도메인을 조회하지 않는다. 실제 승인 검증 전에는 '기기 시연 완료'로 표시하지 않는다.

## 이번 준비 작업의 검증 기록 (2026-12-01)

- 기준 develop: `0e0cead`. 기존 로컬 `.env.example` 수정은 보존하고 중복된 결제 변수만 정리했다. 개인 `.env`는 수정하지 않았다.
- 백엔드 TypeScript 빌드 통과. 기본 테스트 132개 통과, DB 등 환경 의존 11개 건너뜀.
- 프런트 TypeScript 검사와 주문/결제 관련 4개 suite, 29개 테스트 통과. 프런트 코드는 수정하지 않았다.
- 중계의 승인/취소/실패 전달, 개발 로그인·일반 API·POST 차단, 헤더 미전달, 외부 redirect 차단, 백엔드 중단 시 502를 로컬 가짜 백엔드로 확인했다.
- 설정 점검: 키 입력 형식·테스트 CID·실제 API 사용 모드 확인. HTTPS 콜백 주소는 미설정, 로컬 DB는 ECONNREFUSED로 테이블/상품 검증 불가.
- 실제 카카오페이 호출·외부 터널 실행·앱 실행·GitHub 업로드는 수행하지 않았다.

## 도메인 등록 이후 추가 검증 (2026-12-02)

- 사용자 화면에서 카카오페이 Web 사이트 도메인 등록 완료를 확인하고, 해당 주소를 실행 중인 백엔드 환경변수에 적용했다. 로그인용 카카오 키는 변경하지 않았다.
- Docker·백엔드·복귀 전용 중계·ngrok을 실행했다. Android Studio/에뮬레이터는 실행하지 않았다.
- `Made_In_Sanhak` 아메리카노: 1,000원, 재고 20개, 2026-12-19 00:00 KST 종료(12/18까지)로 준비했다. 다른 매장 가격·메뉴는 변경하지 않았다.
- 실제 HTTP/로컬 MySQL로 견적·주문 생성·동일 요청 복구·재고 1개 예약·미결제 주문 점주 접수 차단·취소·중복 취소·재고 복원을 확인했다.
- 실제 카카오페이 테스트 ready 응답에서 공식 결제창 URL을 받았다. 같은 요청 키 재시도는 같은 URL을 반환했다. 미결제 취소 과정에서 실제 결제사 주문 조회를 실행하고 로컬 주문을 CANCELLED로 정리했다. 실제 환불 실행을 검증한 것은 아니다.
- 외부 HTTPS 콜백에 잘못된 state를 보내 403과 주문 상태 유지(PENDING_PAYMENT)를 확인했다. 승인 상태나 유효한 pg_token을 임의로 만들지 않았다.
- 백엔드 TypeScript 빌드와 기본 테스트 132개를 다시 통과했다. 별도 환경 의존 테스트 11개는 제외했다. 설정 점검의 로컬 DB·결제 테이블·판매 상품 항목은 모두 통과했다.
- 기기의 카카오톡 인증·최종 승인·앱 복귀·승인 후 환불·다른 팀원 PC의 설정은 남아 있다. 프런트와 개인 `.env`는 수정하지 않았으며 GitHub 업로드는 하지 않았다.

## 데스크탑 이관·develop 동기화 (2026-12-02)

- 최신 develop의 영수증 OCR 변경을 병합했다. 개인 .env와 기존 로컬 기록 문서는 변경하지 않았다.
- 데스크탑의 ngrok 무료 계정 연결, 콜백 중계 8090, 백엔드·DB·Metro와 Medium Phone API 36.1 앱 실행을 확인했다.
- 사용자가 결제 버튼 이후 Chrome 초기 설정 화면 진입을 확인했다. 결제 인증·최종 승인·PAID·환불·앱 자동 복귀 완료를 의미하지 않는다.
- 노트북의 로컬 DB·시연 상품·.env·ngrok 인증 정보는 fetch로 복사되지 않는다. 테스트할 PC에서 각각 준비한다.

## PR #70 리뷰 반영: 실제 서버 확인과 생성 응답 복구

- 시연 스크립트는 로그인 전에 GET /auth/dev/payment-demo로 protocolVersion=1을 확인한다. 구버전 서버나 다른 설정의 서버에는 로그인·상품·주문 쓰기를 시작하지 않는다. 이 경로는 점검 헤더가 있는 로컬 개발 요청에만 응답하며 키·DB 접속 정보를 반환하지 않는다.
- 스크립트의 모든 로컬 API 요청에 X-Coffee-Payment-Demo: 1을 붙인다. 실제 서버는 요청마다 라우터 실행 전에 개발 전용 로그인 허용 여부, 루프백 바인딩·접속, 서버 자신의 DB_HOST가 루프백인지, 서버 자신의 CID가 TC0ONETIME인지 확인한다. 이 점검 프로토콜을 적용한 서버는 사전 확인 이후에도 현재 조건을 다시 검사하며, 원격 DB·운영 CID이면 점검 쓰기·결제를 차단한다. 일반 앱 요청의 인증·결제 동작은 변경하지 않는다.
- check:payment의 형식 검사는 검사 프로세스의 설정이다. 실제 점검 요청을 처리하는 서버의 조건은 위 서버 가드로 별도 확인한다.
- 초기 DB의 미연결 개발 매장은 기존 개발용 초대 verify → accept → me 흐름으로 연결하고, 매장 ID 990101을 확인한 뒤 진행한다. 초대가 유효하지 않거나 다른 매장이면 중단한다.
- 타임딜·주문 생성에서 전송·본문 수신 실패 또는 5xx 응답으로 결과가 불확실하면 같은 본문·요청 키로 한 번만 재요청한다. 주문 ID를 복구하면 finally 정리에서도 취소할 수 있다. 명확한 4xx 거절은 자동 재시도하지 않는다.
- 두 번 모두 응답이 불확실하면 추가 주문·결제 요청을 계속 만들지 않는다. 로그에 표시한 비밀값이 아닌 생성 요청 키와 앱의 주문 상태를 확인한 뒤 재실행한다. 이 경우 즉시 취소를 보장하지 않으며 기존 서버의 만료·결제 대사 규칙을 따른다.
- 같은 날 기존 상품이 종료·품절되어 새 타임딜을 만들 때는 새 UUID 요청 키를 발급한다. 해당 생성의 응답 복구에서는 그 키를 그대로 사용한다. 기존 타임딜을 다시 공개하거나 재고를 덮어쓰지 않는다.
- 회귀 검증은 실제 서버의 가드에 HTTP 요청을 보내는 테스트와 모의 HTTP 응답 테스트로 수행한다. 앱 DB·실제 결제사·기기는 이 회귀 테스트에서 실행하지 않는다.

리뷰 대응 검증: 추가 회귀 11개를 포함해 백엔드 기본 146개 통과, 환경 의존 11개 제외. 실제 DB·외부 결제사·앱은 이 검증에서 실행하지 않았다.

### 추가 리뷰: 실제 서버의 콜백 origin 검사

--provider-ready는 사전 확인 응답의 callbackOrigin을 필수로 사용한다. 이 값은 실제 백엔드가 paymentSettings로 확인한 공개 HTTPS origin이며 비밀키나 DB 정보는 반환하지 않는다. 서버 설정이 없거나 HTTP·루프백·경로·인증정보가 포함되어 유효하지 않으면 null이다.
스크립트는 서버의 callbackOrigin이 없거나 유효하지 않으면 로그인·상품·주문 생성과 결제 준비 전에 중단한다. 스크립트 터미널의 KAKAOPAY_CALLBACK_BASE_URL이 없거나 서버와 달라도 이를 대체값으로 사용하지 않는다.
결제 준비 후에는 서버가 반환한 origin으로 잘못된 state 콜백 요청을 반드시 수행하고 403 및 주문의 PENDING_PAYMENT 유지를 확인한다. 콜백 응답이 실패하거나 403이 아니면 점검을 성공 종료하지 않고 기존 주문 취소 정리를 시도한다. 이 검증도 실제 승인·환불·앱 복귀를 의미하지 않는다.

### 추가 리뷰: 터널 자체의 403과 백엔드 state 거절 구분

백엔드는 실제 결제 callback_hash 검증이 실패한 전용 오류에만 X-Coffee-Payment-Callback-Result: invalid-state를 붙인다. 다른 권한 오류·입력 오류·존재하지 않는 주문 응답에는 붙이지 않는다. 중계는 백엔드가 보낸 정확한 식별값을 403 응답에서만 전달하고 다른 헤더·오류 본문은 전달하지 않는다.
--provider-ready는 403 상태와 이 식별값을 모두 확인한다. 터널·프록시의 접근 차단 HTML 403이나 알 수 없는 식별값은 점검 실패로 처리하고 기존 주문 취소 정리를 시도한다. 식별값은 고정된 응답 구분용 값이며 비밀값이나 암호학적 인증 수단이 아니다.

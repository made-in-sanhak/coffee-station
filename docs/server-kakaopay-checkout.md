# 공용 서버 카카오페이 테스트 결제

결제 요청만으로 주문을 승인하던 임시 모드를 제거했다. 새 주문은 카카오페이 결제창을 열고, 인증 후 HTTPS 콜백에서 서버가 승인한 결과를 조회해야 완료된다. `PAYMENT_MODE=mock`이 남아 있어도 즉시 승인하지 않는다.

## 머지 전 서버 담당자 준비

1. 카카오페이 개발자센터의 **Secret key(dev)**와 테스트 CID **TC0ONETIME**을 사용한다. 운영 결제용 키·CID와 혼용하지 않는다. 테스트 결제는 실제 청구용 가맹점 결제와 구분한다.
2. Secrets Manager `coffee/prod/backend`에 `KAKAOPAY_SECRET_KEY`를 넣는다. `SECRET_KEY ` 접두사를 값에 붙이지 않는다. 키를 Git·앱·PR·메신저에 공유하지 않는다.
3. **EC2 A·B 모두** 동일한 비밀이 아닌 설정을 넣는다.

   ```dotenv
   KAKAOPAY_CID=TC0ONETIME
   KAKAOPAY_CALLBACK_BASE_URL=https://<공용-API-도메인>
   ```

   콜백 값은 실제 도메인으로 바꾸며 경로·쿼리 없이 HTTPS origin만 넣는다. 예전 `PAYMENT_MODE`는 제거한다. 개인 ngrok은 공용 HTTPS 서버를 사용하는 이 구성에서 필요하지 않다.
4. 카카오페이 콘솔에서 해당 도메인을 등록하고 ALB/리버스 프록시/WAF가 아래 GET 요청과 `orderId`, `state`, `pg_token` 쿼리를 백엔드까지 전달하도록 확인한다. 로그인 페이지로 가로채거나 콜백 state 검사를 우회하지 않는다.

   - `/api/payments/kakaopay/approve`
   - `/api/payments/kakaopay/cancel`
   - `/api/payments/kakaopay/fail`

5. 두 서버의 인스턴스 역할에 기존 시크릿 읽기 권한이 있는지 확인한다. 카카오페이로 나가는 HTTPS 통신도 가능해야 한다. 키가 빠지면 Secrets Manager 로더는 시작을 막는다. 부분 설정에서는 결제가 비활성화될 수 있으므로 `/health` 성공만으로 결제 준비가 끝났다고 판단하지 않는다.

## 배포와 읽기 전용 설정 점검

이 변경 자체에 새 DB 마이그레이션은 없다. 최신 develop에 필요한 기존 마이그레이션은 적용돼 있어야 한다. 설정을 두 서버에 준비한 뒤 머지·기존 A → B 배포 절차를 따른다. 배포 도중에는 이전 임시 결제 코드가 남은 서버에서 시연하지 않는다.

새 이미지의 각 백엔드 컨테이너에서 다음을 실행한다(Compose 파일·서비스 이름은 실제 배포 구성 사용).

```sh
node scripts/check-payment.cjs --server
```

소스 체크아웃에서는 `backend/`에서 빌드 후 `npm run check:payment:server`도 가능하다. 이 명령은 운영과 같은 Secrets Manager 로더로 키 존재·형식, 테스트 CID, 공용 HTTPS 콜백 설정을 검사한다. 서버·주문 유지보수 작업자를 시작하거나 결제사 호출·DB 쓰기를 하지 않는다. 실제 키 유효성, 도메인 등록 및 네트워크 접근은 별도로 확인해야 한다. `--db` 검사는 계속 로컬 DB만 허용한다.

## 앱과 최종 확인

기존 앱의 카카오페이 HTTPS 결제창 실행·실패 후 다시 열기·앱 복귀·주문 상태 조회 경로를 사용한다. 앱 API 주소가 같은 공용 서버를 가리켜야 한다. 이전 임시 주문을 재사용하지 말고 새 주문을 생성한다. 이 PR은 프런트 코드를 변경하지 않는다.

1. 판매 중인 타임딜로 새 주문을 생성하고 결제 버튼을 누른다.
2. 카카오페이 결제창이 열리고, 인증 전 주문은 `PENDING_PAYMENT`인지 확인한다. 결제 준비 요청 재시도는 같은 요청 키·TID를 사용한다.
3. 실제 휴대전화에서 테스트 인증 → 공용 HTTPS 콜백 → 서버 승인 → `coffeestation://payment-return?orderId=...` 복귀 → 서버 상태 조회 후 완료·픽업 번호 표시를 확인한다.
4. 인증 취소·실패, 결제창 다시 열기, 점주 거절·환불, 미수락 자동 환불과 쿠폰·재고 복구도 확인한다. 인증·승인 응답이 불확실하면 거래번호 조회로 복구하며 임의로 완료 처리하지 않는다.

이전 `MOCK-` 주문의 취소·자동 정리는 DB에서만 처리한다. 카카오페이에 가짜 거래번호를 조회하거나 환불하지 않고 새 결제를 생성하지도 않는다.

코드의 자동 테스트는 결제사 응답을 대체한다. 실제 EC2·RDS·Secrets Manager 설정 변경이나 실기기 테스트 결제 완료를 뜻하지 않는다.

공식 규격: [카카오페이 단건 결제](https://developers.kakaopay.com/docs/payment/online/single-payment).

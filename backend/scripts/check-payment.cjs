// 설정값 자체를 출력하지 않는 테스트 결제 사전 검사. 결제사 호출/DB 쓰기/서버 시작 없음.
async function main() {
  const server = process.argv.includes('--server');
  // 운영 컨테이너와 같은 비밀값 로더만 실행한다. 서버/유지보수 작업자는 시작하지 않는다.
  if (server) await require('./start-with-secrets.cjs').loadSecrets();
  // 설정 모듈은 로드 시 활성 AI 키까지 검사하므로 반드시 시크릿 적용 뒤 불러온다.
  const { env } = require('../dist/config/env');
  const { paymentSettings } = require('../dist/modules/commerce/gateway');
  let failures = 0;
  const check = (ok, message) => {
    console.log(`${ok ? 'OK' : '확인 필요'}: ${message}`);
    if (!ok) failures++;
  };
  if (!server) check(env.nodeEnv !== 'production', '로컬 테스트 시연용 환경 (--server로 공용 서버 설정 검사)');
  const key = process.env.KAKAOPAY_SECRET_KEY?.trim();
  check(Boolean(key) && !/^SECRET_KEY\s/i.test(key) && !/발급|여기에|change-me/i.test(key),
    '개발용 키 입력 및 접두사 중복 여부 (실제 키 유효성은 결제사에서 확인 필요)');
  check(process.env.KAKAOPAY_CID?.trim() === 'TC0ONETIME', '단건 테스트 CID');
  try {
    const settings = paymentSettings();
    const url = new URL(settings.base);
    const host = url.hostname.toLowerCase().replace(/\.+$/, '');
    // 공용 콜백은 DNS 도메인을 사용한다. URL이 정규화한 축약/16진 IP도 거절한다.
    const publicDomain = host.includes('.') && !require('node:net').isIP(host)
      && !host.includes(':') && !['localhost', 'local', 'internal', 'example', 'example.com'].some(
        suffix => host === suffix || host.endsWith('.' + suffix));
    check(url.protocol === 'https:' && publicDomain,
    '기기에서 접속할 HTTPS 콜백 origin (도메인 등록·접속 확인은 별도)');
  } catch {
    check(false, 'KAKAOPAY_CALLBACK_BASE_URL에 경로 없는 HTTPS 주소 설정');
  }
  if (!server) check(process.env.USE_MOCK_API === 'false', 'USE_MOCK_API=false (변경 후 Metro 재시작 필요)');
  const jwtSecret = server ? process.env.JWT_SECRET : env.jwtSecret;
  check(Boolean(jwtSecret) && jwtSecret.length >= 32 && !jwtSecret.startsWith('change-me'),
    '서비스 로그인용 JWT 서명 키 설정');
  if (process.argv.includes('--db')) {
    if (!['localhost', '127.0.0.1', '::1'].includes(env.db.host)) {
      check(false, '이 도구의 DB 검사는 로컬 DB에서만 허용');
    } else {
      const { pool } = require('../dist/config/db');
      try {
        await pool.query('SELECT 1');
        for (const table of ['commerce_deals', 'commerce_orders', 'commerce_payments', 'commerce_order_history']) {
          await pool.query(`SELECT 1 FROM ${table} LIMIT 0`);
          check(true, `${table} 테이블 조회`);
        }
        const [rows] = await pool.query("SELECT COUNT(*) count FROM commerce_deals d JOIN cafes c ON c.cafe_id=d.cafe_id JOIN menu_prices p ON p.price_id=d.price_id AND p.cafe_id=d.cafe_id WHERE d.active=1 AND d.stock>0 AND d.starts_at <= UTC_TIMESTAMP(3)+INTERVAL 9 HOUR AND d.ends_at > UTC_TIMESTAMP(3)+INTERVAL 9 HOUR AND c.owner_id IS NOT NULL AND p.sale_status='ON_SALE'");
        check(Number(rows[0].count) > 0, '점주 연결·판매 중 메뉴·재고·판매 기간을 갖춘 타임딜');
      } catch (e) {
        // message에는 접속 정보가 포함될 수 있으므로 고정된 안내만 출력한다.
        const codes = ['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE'];
        check(false, `로컬 DB 연결/테이블 확인${codes.includes(e.code) ? ` (${e.code})` : ''}`);
      } finally {
        await pool.end();
      }
    }
  }
  console.log('이 검사는 키 발급 환경·카카오페이 도메인 등록·실제 승인·앱 복귀를 검증하지 않습니다.');
  process.exitCode = failures ? 1 : 0;
}
main().catch(() => { console.error('검사를 완료하지 못했습니다. 설정을 확인해 주세요.'); process.exitCode = 1; });

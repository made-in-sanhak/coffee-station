'use strict';
// 운영 DB 관리 명령(production-db.cjs)을 Secrets Manager의 DB_PASSWORD로 실행합니다. 서버는 시작하지 않습니다.
// 인자는 production-db.cjs와 같고, 기본 동작도 읽기 전용 계획 확인입니다.
// 시크릿의 비밀번호는 앱 계정(DB_USER)용입니다. DDL 권한이 있는 별도 계정은 production-db.cjs에 직접 환경변수를 주입합니다.
const { SecretsError, loadSecrets } = require('./start-with-secrets.cjs');
const productionDb = require('./production-db.cjs');

const KEYS = ['DB_PASSWORD'];

async function main({ args = process.argv.slice(2), env = process.env, clientFactory, log = console, run = productionDb.main } = {}) {
  try {
    productionDb.options(args); // 잘못된 인자는 AWS를 부르기 전에 거절합니다.
    // 남아 있는 .env 비밀번호로 몰래 대신 실행하지 않습니다.
    if (!env.COFFEE_SECRETS_ID?.trim()) throw new SecretsError('COFFEE_SECRETS_ID를 설정해 주세요.');
    await loadSecrets({ env, clientFactory, log, keys: KEYS, required: KEYS });
    await run(args, env);
  } catch (error) {
    log.error(`운영 DB 준비 중단: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    return 1;
  }
  return 0;
}

module.exports = { main };

if (require.main === module) main().then((code) => { process.exitCode = code; });

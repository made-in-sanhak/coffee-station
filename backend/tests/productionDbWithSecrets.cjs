process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');
const { main } = require('../scripts/production-db-with-secrets.cjs');
const { connectionSettings } = require('../scripts/production-db.cjs');

const MARK = 'zz-test-value-';
// 로컬 파일에서 비밀값을 지운 뒤의 환경: DB_PASSWORD가 없다.
const dbEnv = () => ({
  COFFEE_SECRETS_ID: 'coffee/prod/backend', DB_HOST: 'db.test', DB_NAME: 'coffee_station',
  DB_USER: 'coffee_app', DB_SSL_CA_FILE: '/run/certs/rds-ca.pem',
});
const setup = (secret) => {
  const lines = [], runs = [];
  const push = (...args) => lines.push(args.join(' '));
  let calls = 0;
  return {
    runs, text: () => lines.join('\n'), calls: () => calls,
    options: {
      log: { log: push, warn: push, error: push },
      clientFactory: () => ({ send: async () => { calls++; return { SecretString: JSON.stringify(secret) }; } }),
      run: async (args, env) => { runs.push({ args, settings: connectionSettings(env) }); },
    },
  };
};

test('DB_PASSWORD가 환경에 없어도 시크릿에서 읽어 DB 명령만 실행한다', async () => {
  const t = setup({ DB_PASSWORD: MARK + 'db', JWT_SECRET: MARK + 'jwt' });
  const env = dbEnv();
  const args = ['--apply', '--confirm-db', 'coffee_station', '--backup-id', 'snapshot', '--maintenance-confirmed'];
  assert.throws(() => connectionSettings(env), /DB_PASSWORD/);
  assert.equal(await main({ args, env, ...t.options }), 0);
  assert.deepEqual(t.runs[0].args, args);
  assert.equal(t.runs[0].settings.password, MARK + 'db');
  // 관리 명령에 필요 없는 비밀값은 넣지 않는다.
  assert.equal(env.JWT_SECRET, undefined);
  assert.doesNotMatch(t.text(), new RegExp(MARK));
});

test('시크릿에 DB_PASSWORD가 없으면 예전 환경변수로 실행하지 않는다', async () => {
  const t = setup({ JWT_SECRET: MARK + 'jwt' });
  assert.equal(await main({ args: [], env: { ...dbEnv(), DB_PASSWORD: 'from-dotenv' }, ...t.options }), 1);
  assert.equal(t.runs.length, 0);
  assert.match(t.text(), /필요한 키가 없습니다: DB_PASSWORD/);
});

test('시크릿 ID가 없거나 인자가 잘못되면 AWS를 부르지 않고 중단한다', async () => {
  const t = setup({ DB_PASSWORD: MARK + 'db' });
  assert.equal(await main({ args: [], env: { ...dbEnv(), COFFEE_SECRETS_ID: '' }, ...t.options }), 1);
  assert.equal(await main({ args: ['--apply'], env: dbEnv(), ...t.options }), 1);
  assert.equal(t.calls(), 0);
  assert.equal(t.runs.length, 0);
});

test('명령으로 직접 실행하면 실패를 종료 코드 1로 알린다', () => {
  const result = spawnSync(process.execPath, ['scripts/production-db-with-secrets.cjs'], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8',
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /COFFEE_SECRETS_ID/);
});

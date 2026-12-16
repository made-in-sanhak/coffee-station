process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('공용 서버 사전 검사는 production 테스트 CID를 허용하며 기존 mock 설정으로 키 누락을 통과시키지 않는다', () => {
  const env = {
    ...process.env, NODE_ENV: 'test', COFFEE_SECRETS_ID: '',
    KAKAOPAY_SECRET_KEY: 'test-only-not-a-real-key', KAKAOPAY_CID: 'TC0ONETIME',
    KAKAOPAY_CALLBACK_BASE_URL: 'https://pay.coffee.test',
    JWT_SECRET: 'test-only-'.repeat(8), PAYMENT_MODE: 'mock',
  };
  // NODE_ENV=test prevents .env loading; settings are made production-equivalent
  // inside the child before calling the actual CLI. No server, DB or provider starts.
  const run = patch => spawnSync(process.execPath, ['-e', `
    const {env}=require('./dist/config/env');env.nodeEnv='production';
    process.argv.push('--server');require('./scripts/check-payment.cjs');
  `], { cwd: path.join(__dirname, '..'), env: { ...env, ...patch }, encoding: 'utf8' });
  const good = run({});
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.ok(!good.stdout.includes(env.KAKAOPAY_SECRET_KEY));
  for (const patch of [
    { KAKAOPAY_SECRET_KEY: '' }, { KAKAOPAY_CID: 'LIVE-CID' },
    { KAKAOPAY_CALLBACK_BASE_URL: 'http://127.0.0.1:8080' },
    { KAKAOPAY_CALLBACK_BASE_URL: 'https://pay.coffee.test/api' },
    ...['10.0.0.5','172.16.0.1','192.168.1.1','127.1','0x7f000001',
      'localhost.','LOCALHOST.','api.localhost.','backend','backend.',
      '[::1]','[fc00::1]','[::ffff:10.0.0.5]','pay.example.com.'].map(
        host => ({ KAKAOPAY_CALLBACK_BASE_URL: 'https://' + host })),
  ]) assert.equal(run(patch).status, 1);
});

test('공용 서버 검사는 시크릿을 설정 모듈보다 먼저 적용하며 배포 이미지에 포함된다', () => {
  const result = spawnSync(process.execPath, ['-e', `
    const assert=require('node:assert/strict');
    const config=require.resolve('./dist/config/env');
    require('./scripts/start-with-secrets.cjs').loadSecrets=async()=>{
      assert.equal(require.cache[config],undefined);
      process.env.KAKAOPAY_SECRET_KEY='test-only-injected-secret';
      process.env.JWT_SECRET='test-only-jwt-'.repeat(5);
    };
    process.argv.push('--server');require('./scripts/check-payment.cjs');
  `], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'test', JWT_SECRET: '', KAKAOPAY_SECRET_KEY: '',
      KAKAOPAY_CID: 'TC0ONETIME', KAKAOPAY_CALLBACK_BASE_URL: 'https://pay.coffee.test' },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(!result.stdout.includes('test-only-injected-secret'));
  const dockerfile = require('node:fs').readFileSync(path.join(__dirname, '../Dockerfile'), 'utf8');
  assert.match(dockerfile, /COPY scripts\/[^\n]*scripts\/check-payment\.cjs[^\n]*\.\/scripts\//);
});

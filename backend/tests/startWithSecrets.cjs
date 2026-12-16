process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ALLOWED_KEYS, applySecret, loadSecrets, main, requiredServerKeys } = require('../scripts/start-with-secrets.cjs');

// 실제 비밀값이 아닌 테스트용 표식입니다. 로그에 이 표식이 한 번이라도 나오면 값이 샌 것입니다.
const MARK = 'zz-test-value-';
const capture = () => {
  const lines = [];
  const push = (...args) => lines.push(args.join(' '));
  return { lines, log: { log: push, warn: push, error: push }, text: () => lines.join('\n') };
};
// 서버가 항상 요구하는 키만 담은 시크릿
const BASE = { DB_PASSWORD: MARK + 'db', JWT_SECRET: MARK + 'jwt', KAKAO_REST_API_KEY: MARK + 'kakao' };
const fakeClient = (respond) => {
  const calls = [];
  return {
    calls,
    factory: (region) => {
      calls.push({ region });
      return {
        send: async (command, options) => { calls.push({ input: command.input, options }); return respond(command); },
        destroy() { calls.push({ destroyed: true }); },
      };
    },
  };
};

test('COFFEE_SECRETS_ID가 없으면 AWS를 부르지 않고 바로 시작한다', async () => {
  const aws = fakeClient(() => { throw new Error('AWS must not be called'); });
  const out = capture();
  const env = { DB_PASSWORD: 'from-dotenv' };
  assert.equal(await loadSecrets({ env, clientFactory: aws.factory, log: out.log }), null);
  let started = 0, exited = null;
  await main({ env: { COFFEE_SECRETS_ID: '  ' }, clientFactory: aws.factory, log: out.log, start: () => { started++; }, exit: (code) => { exited = code; } });
  assert.equal(started, 1);
  assert.equal(exited, null);
  assert.equal(aws.calls.length, 0);
  assert.equal(env.DB_PASSWORD, 'from-dotenv');
  assert.equal(out.lines.length, 0);
});

test('허용 목록의 키만 적용하고 .env 값을 덮어쓰며, 목록 밖 키는 이름만 경고한다', async () => {
  const secret = Object.fromEntries(ALLOWED_KEYS.map((key) => [key, MARK + key]));
  secret.AWS_SECRET_ACCESS_KEY = MARK + 'aws';
  secret.NODE_ENV = MARK + 'node';
  const aws = fakeClient(() => ({ SecretString: JSON.stringify(secret) }));
  const out = capture();
  const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', DB_PASSWORD: 'from-dotenv', NODE_ENV: 'production' };
  const result = await loadSecrets({ env, clientFactory: aws.factory, log: out.log });
  assert.deepEqual(result.applied, [...ALLOWED_KEYS]);
  assert.deepEqual(result.ignored, ['AWS_SECRET_ACCESS_KEY', 'NODE_ENV']);
  for (const key of ALLOWED_KEYS) assert.equal(env[key], MARK + key);
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(env.AWS_SECRET_ACCESS_KEY, undefined);
  // 기본 리전과 요청한 시크릿 ID, 클라이언트 정리
  assert.equal(aws.calls[0].region, 'ap-northeast-2');
  assert.equal(aws.calls[1].input.SecretId, 'coffee/prod/backend');
  assert.ok(aws.calls[1].options.abortSignal);
  assert.ok(aws.calls.some((call) => call.destroyed));
  assert.match(out.text(), /Secrets Manager에서 8개 키 적용: DB_PASSWORD, JWT_SECRET/);
  assert.match(out.text(), /무시했습니다: AWS_SECRET_ACCESS_KEY, NODE_ENV/);
  assert.doesNotMatch(out.text(), new RegExp(MARK));
});

test('AWS_REGION이 있으면 그 리전을 쓴다', async () => {
  const aws = fakeClient(() => ({ SecretString: JSON.stringify(BASE) }));
  const out = capture();
  const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', AWS_REGION: 'us-east-1' };
  await loadSecrets({ env, clientFactory: aws.factory, log: out.log });
  assert.equal(aws.calls[0].region, 'us-east-1');
  assert.match(out.text(), /3개 키 적용: DB_PASSWORD, JWT_SECRET, KAKAO_REST_API_KEY/);
});

test('조회 실패, 시간 초과, 잘못된 형식이면 서버를 시작하지 않고 1로 끝내며 값은 로그에 남기지 않는다', async () => {
  const cases = [
    ['권한 없음', () => { const e = new Error('not authorized to perform secretsmanager:GetSecretValue'); e.name = 'AccessDeniedException'; throw e; }, /AccessDeniedException/],
    ['깨진 JSON', () => ({ SecretString: `{"JWT_SECRET":"${MARK}broken` }), /JSON 형식이 아닙니다/],
    ['JSON 배열', () => ({ SecretString: JSON.stringify([MARK + 'array']) }), /키\/값 JSON 객체/],
    ['문자열이 아닌 값', () => ({ SecretString: JSON.stringify({ DB_PASSWORD: 1234, JWT_SECRET: MARK + 'jwt' }) }), /DB_PASSWORD 값은/],
    ['빈 값', () => ({ SecretString: JSON.stringify({ JWT_SECRET: '' }) }), /JWT_SECRET 값은/],
    ['공백 값', () => ({ SecretString: JSON.stringify({ ...BASE, DB_PASSWORD: '  ' }) }), /DB_PASSWORD 값은/],
    ['빈 객체', () => ({ SecretString: '{}' }), /필요한 키가 없습니다: DB_PASSWORD, JWT_SECRET, KAKAO_REST_API_KEY/],
    ...Object.keys(BASE).map((key) => [`${key} 누락`, () => {
      const { [key]: _omitted, ...rest } = BASE;
      return { SecretString: JSON.stringify(rest) };
    }, new RegExp(`필요한 키가 없습니다: ${key}`)]),
    ['바이너리 시크릿', () => ({ SecretBinary: new Uint8Array([1]) }), /문자열\(JSON\) 시크릿이 아닙니다/],
  ];
  for (const [name, respond, message] of cases) {
    const aws = fakeClient(respond);
    const out = capture();
    // .env에 예전 비밀값이 모두 남아 있어도 그 값으로 시작하면 안 된다.
    const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', ...Object.fromEntries(ALLOWED_KEYS.map((key) => [key, 'from-dotenv'])) };
    let started = 0, exited = null;
    await main({ env, clientFactory: aws.factory, log: out.log, start: () => { started++; }, exit: (code) => { exited = code; } });
    assert.equal(exited, 1, name);
    assert.equal(started, 0, name);
    assert.match(out.text(), message, name);
    assert.match(out.text(), /서버를 시작하지 않습니다/, name);
    assert.doesNotMatch(out.text(), new RegExp(MARK), name);
    // 실패하면 일부 키만 바뀐 채로 남지 않는다
    for (const key of ALLOWED_KEYS) assert.equal(env[key], 'from-dotenv', name);
  }

  // 응답이 오지 않으면 시간 제한 뒤 요청을 끊고 실패한다.
  let aborted = false;
  const hanging = {
    factory: () => ({
      send: (_command, { abortSignal }) => new Promise(() => { abortSignal.addEventListener('abort', () => { aborted = true; }); }),
    }),
  };
  await assert.rejects(
    loadSecrets({ env: { COFFEE_SECRETS_ID: 'coffee/prod/backend' }, clientFactory: hanging.factory, log: capture().log, timeoutMs: 50 }),
    /응답이 없습니다/,
  );
  assert.equal(aborted, true);
});

test('켜져 있는 기능의 키만 필수로 요구한다', () => {
  const base = Object.keys(BASE);
  const extra = (env) => requiredServerKeys(env).filter((key) => !base.includes(key));
  const pay = { KAKAOPAY_CID: 'cid', KAKAOPAY_CALLBACK_BASE_URL: 'https://pay.test' };
  const ocr = { CLOVA_OCR_URL: 'https://ocr.test', RECEIPT_OCR_ENABLED: 'true', CLOVA_RECEIPT_OCR_URL: 'https://receipt.test' };
  assert.deepEqual(requiredServerKeys({}), base);
  assert.deepEqual(extra({ EXTRACTION_MODE: 'mock', PAYMENT_MODE: 'mock', ...pay, ...ocr }), ['KAKAOPAY_SECRET_KEY']);
  assert.deepEqual(extra({ EXTRACTION_MODE: 'claude' }), ['ANTHROPIC_API_KEY']);
  assert.deepEqual(extra({ EXTRACTION_MODE: 'gemini' }), ['ANTHROPIC_API_KEY']);
  assert.deepEqual(extra(pay), ['KAKAOPAY_SECRET_KEY']);
  assert.deepEqual(extra({ ...ocr, PRODUCTION_DEMO_OCR_ENABLED: 'true' }), ['CLOVA_OCR_SECRET', 'CLOVA_RECEIPT_OCR_SECRET']);
  assert.deepEqual(extra({ ...ocr, PRODUCTION_DEMO_OCR_ENABLED: 'true', RECEIPT_OCR_ENABLED: 'false' }), ['CLOVA_OCR_SECRET']);
});

test('켜진 기능의 키가 시크릿에 없으면 기존 env에 값이 있어도 시작하지 않는다', async () => {
  const aws = fakeClient(() => ({ SecretString: JSON.stringify(BASE) }));
  const out = capture();
  let started = 0, exited = null;
  await main({
    env: { COFFEE_SECRETS_ID: 'coffee/prod/backend', EXTRACTION_MODE: 'claude', ANTHROPIC_API_KEY: 'from-dotenv' },
    clientFactory: aws.factory, log: out.log, start: () => { started++; }, exit: (code) => { exited = code; },
  });
  assert.equal(started, 0);
  assert.equal(exited, 1);
  assert.match(out.text(), /필요한 키가 없습니다: ANTHROPIC_API_KEY/);
});

test('쓰지 않는 기능의 키는 없어도 시작하되 기존 env 값과 .env 파일 값으로 대체되지 않는다', async () => {
  const aws = fakeClient(() => ({ SecretString: JSON.stringify(BASE) }));
  const out = capture();
  const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', CLOVA_OCR_SECRET: MARK + 'old' };
  let started = 0;
  await main({ env, clientFactory: aws.factory, log: out.log, start: () => { started++; }, exit: () => assert.fail('exit') });
  assert.equal(started, 1);
  assert.equal(env.CLOVA_OCR_SECRET, '');
  assert.match(out.text(), /기존 환경변수 값을 쓰지 않습니다: CLOVA_OCR_SECRET\n/);
  assert.doesNotMatch(out.text(), new RegExp(MARK));
  // 설정 모듈이 나중에 읽는 .env도 빈 값으로 막아 둔 키를 다시 채우지 못한다.
  require('dotenv').populate(env, { CLOVA_OCR_SECRET: 'from-file', KAKAO_CLIENT_SECRET: 'from-file' });
  assert.equal(env.CLOVA_OCR_SECRET, '');
  assert.equal(env.KAKAO_CLIENT_SECRET, '');
});

test('applySecret은 오류 메시지에도 시크릿 원문을 넣지 않는다', () => {
  for (const raw of [`${MARK}not-json`, `{"DB_PASSWORD": ${MARK}}`]) {
    assert.throws(() => applySecret(raw, {}, capture().log), (error) => {
      assert.doesNotMatch(error.message, new RegExp(MARK));
      return true;
    });
  }
});

test('시크릿 ID가 없으면 스크립트가 같은 프로세스에서 실제 서버를 띄운다', async () => {
  // dist/server.js는 require.main일 때만 스스로 시작하므로, 스크립트가 startServer()를 불러야 한다.
  const { spawn } = require('node:child_process');
  const path = require('node:path');
  const child = spawn(process.execPath, ['-e', `
    process.env.NODE_ENV = 'test';
    const http = require('node:http');
    const listen = http.Server.prototype.listen;
    http.Server.prototype.listen = function (...args) {
      this.once('listening', () => { console.log('LISTENING ' + this.address().port); process.exit(0); });
      return listen.call(this, 0, '127.0.0.1');
    };
    require('./scripts/start-with-secrets.cjs').main();
  `], {
    cwd: path.resolve(__dirname, '..'),
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, EXTRACTION_MODE: 'mock' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill(); resolve('timeout'); }, 15_000);
    child.on('exit', (exitCode) => { clearTimeout(timer); resolve(exitCode); });
  });
  assert.equal(code, 0, output);
  assert.match(output, /LISTENING \d+/);
  assert.doesNotMatch(output, /\[secrets\]/);
});

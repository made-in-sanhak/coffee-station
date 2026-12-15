process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ALLOWED_KEYS, applySecret, loadSecrets, main } = require('../scripts/start-with-secrets.cjs');

// 실제 비밀값이 아닌 테스트용 표식입니다. 로그에 이 표식이 한 번이라도 나오면 값이 샌 것입니다.
const MARK = 'zz-test-value-';
const capture = () => {
  const lines = [];
  const push = (...args) => lines.push(args.join(' '));
  return { lines, log: { log: push, warn: push, error: push }, text: () => lines.join('\n') };
};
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
  const aws = fakeClient(() => ({ SecretString: JSON.stringify({ JWT_SECRET: MARK + 'jwt' }) }));
  const out = capture();
  const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', AWS_REGION: 'us-east-1' };
  await loadSecrets({ env, clientFactory: aws.factory, log: out.log });
  assert.equal(aws.calls[0].region, 'us-east-1');
  assert.match(out.text(), /1개 키 적용: JWT_SECRET/);
});

test('조회 실패, 시간 초과, 잘못된 형식이면 서버를 시작하지 않고 1로 끝내며 값은 로그에 남기지 않는다', async () => {
  const cases = [
    ['권한 없음', () => { const e = new Error('not authorized to perform secretsmanager:GetSecretValue'); e.name = 'AccessDeniedException'; throw e; }, /AccessDeniedException/],
    ['깨진 JSON', () => ({ SecretString: `{"JWT_SECRET":"${MARK}broken` }), /JSON 형식이 아닙니다/],
    ['JSON 배열', () => ({ SecretString: JSON.stringify([MARK + 'array']) }), /키\/값 JSON 객체/],
    ['문자열이 아닌 값', () => ({ SecretString: JSON.stringify({ DB_PASSWORD: 1234, JWT_SECRET: MARK + 'jwt' }) }), /DB_PASSWORD 값은/],
    ['빈 값', () => ({ SecretString: JSON.stringify({ JWT_SECRET: '' }) }), /JWT_SECRET 값은/],
    ['바이너리 시크릿', () => ({ SecretBinary: new Uint8Array([1]) }), /문자열\(JSON\) 시크릿이 아닙니다/],
  ];
  for (const [name, respond, message] of cases) {
    const aws = fakeClient(respond);
    const out = capture();
    const env = { COFFEE_SECRETS_ID: 'coffee/prod/backend', JWT_SECRET: 'from-dotenv' };
    let started = 0, exited = null;
    await main({ env, clientFactory: aws.factory, log: out.log, start: () => { started++; }, exit: (code) => { exited = code; } });
    assert.equal(exited, 1, name);
    assert.equal(started, 0, name);
    assert.match(out.text(), message, name);
    assert.match(out.text(), /서버를 시작하지 않습니다/, name);
    assert.doesNotMatch(out.text(), new RegExp(MARK), name);
    // 실패하면 일부 키만 바뀐 채로 남지 않는다
    assert.equal(env.JWT_SECRET, 'from-dotenv', name);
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

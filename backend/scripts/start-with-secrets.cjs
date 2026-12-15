'use strict';
// 운영 시작 스크립트. COFFEE_SECRETS_ID가 있으면 AWS Secrets Manager의 비밀값을 process.env에 채운 뒤
// 같은 프로세스에서 서버를 시작합니다. 없으면 지금처럼 바로 시작합니다(로컬 개발·테스트).
// 설정 모듈(src/config/env.ts)은 불러오는 순간 process.env를 읽으므로, 비밀값을 채운 뒤에 서버를 require합니다.
// 자격 증명은 EC2 인스턴스 역할(기본 자격 증명 체인)만 씁니다. 로그에는 키 이름만 남기고 값은 절대 남기지 않습니다.

// 시크릿에서 받아들이는 키. 새 비밀값은 이 목록과 시크릿에 함께 추가합니다.
const ALLOWED_KEYS = Object.freeze([
  'DB_PASSWORD',
  'JWT_SECRET',
  'KAKAO_REST_API_KEY',
  'KAKAO_CLIENT_SECRET',
  'KAKAOPAY_SECRET_KEY',
  'ANTHROPIC_API_KEY',
  'CLOVA_OCR_SECRET',
  'CLOVA_RECEIPT_OCR_SECRET',
]);
const DEFAULT_REGION = 'ap-northeast-2';
const TIMEOUT_MS = 10_000;

class SecretsError extends Error {}

function createClient(region) {
  const { SecretsManagerClient } = require('@aws-sdk/client-secrets-manager');
  return new SecretsManagerClient({ region });
}

// 시크릿 문자열을 받아 옵니다. 시간 안에 끝나지 않으면 실패로 봅니다.
async function fetchSecretString(secretId, { client, timeoutMs = TIMEOUT_MS }) {
  const { GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
  const abort = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new SecretsError(`${timeoutMs / 1000}초 안에 응답이 없습니다.`));
    }, timeoutMs);
  });
  try {
    const result = await Promise.race([
      client.send(new GetSecretValueCommand({ SecretId: secretId }), { abortSignal: abort.signal }),
      timeout,
    ]);
    if (typeof result?.SecretString !== 'string') throw new SecretsError('문자열(JSON) 시크릿이 아닙니다.');
    return result.SecretString;
  } catch (error) {
    if (error instanceof SecretsError) throw error;
    // AWS 오류는 이름과 메시지(권한·네트워크 사유)만 전합니다. 응답 본문은 붙이지 않습니다.
    const name = error && error.name ? error.name : 'Error';
    throw new SecretsError(`${name}: ${error && error.message ? error.message : '알 수 없는 오류'}`);
  } finally {
    clearTimeout(timer);
  }
}

// 서버가 시작하려면 시크릿에 꼭 있어야 하는 키. DB·로그인 키는 항상, 나머지는 켜져 있는 기능의 키만 요구합니다.
// 기능을 켜는 조건은 각 모듈(config/env.ts, commerce/gateway.ts, menuBoard/ocr.ts, routes/receipts.ts)과 같습니다.
function requiredServerKeys(env) {
  const text = (key) => env[key]?.trim() ?? '';
  const required = ['DB_PASSWORD', 'JWT_SECRET', 'KAKAO_REST_API_KEY'];
  if (['claude', 'gemini'].includes(text('EXTRACTION_MODE'))) required.push('ANTHROPIC_API_KEY');
  if (text('PAYMENT_MODE').toLowerCase() !== 'mock' && text('KAKAOPAY_CID') && text('KAKAOPAY_CALLBACK_BASE_URL'))
    required.push('KAKAOPAY_SECRET_KEY');
  if (text('PRODUCTION_DEMO_OCR_ENABLED') === 'true') {
    if (text('CLOVA_OCR_URL')) required.push('CLOVA_OCR_SECRET');
    if (text('RECEIPT_OCR_ENABLED') === 'true' && text('CLOVA_RECEIPT_OCR_URL')) required.push('CLOVA_RECEIPT_OCR_SECRET');
  }
  return required;
}

// keys에 있는 키만 env에 넣습니다. 시크릿 값이 기존 값(.env)을 덮어씁니다.
// 시크릿에 없는 키는 기존 값을 남기지 않고 빈 값으로 바꿉니다. 지우기만 하면 dotenv가 .env 파일에서 다시 채울 수 있습니다.
function applySecret(secretString, env, log = console, { keys = ALLOWED_KEYS, required = [] } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(secretString);
  } catch {
    // JSON.parse의 오류 메시지에는 입력 일부가 들어가므로 그대로 쓰지 않습니다.
    throw new SecretsError('시크릿이 JSON 형식이 아닙니다.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new SecretsError('시크릿은 키/값 JSON 객체여야 합니다.');
  const has = (key) => Object.prototype.hasOwnProperty.call(parsed, key);
  const ignored = Object.keys(parsed).filter((key) => !ALLOWED_KEYS.includes(key));
  const applied = keys.filter(has);
  for (const key of applied) {
    if (typeof parsed[key] !== 'string' || !parsed[key].trim())
      throw new SecretsError(`${key} 값은 비어 있지 않은 문자열이어야 합니다.`);
  }
  const missing = required.filter((key) => !has(key));
  if (missing.length) throw new SecretsError(`시크릿에 필요한 키가 없습니다: ${missing.join(', ')}`);
  // 모두 확인한 뒤에 한 번에 적용합니다(일부만 바뀐 채 실패하지 않게).
  const cleared = keys.filter((key) => !has(key) && env[key]);
  for (const key of keys) env[key] = has(key) ? parsed[key] : '';
  if (ignored.length) log.warn(`[secrets] 허용 목록에 없는 키를 무시했습니다: ${ignored.join(', ')}`);
  if (cleared.length) log.warn(`[secrets] 시크릿에 없어 기존 환경변수 값을 쓰지 않습니다: ${cleared.join(', ')}`);
  log.log(`[secrets] Secrets Manager에서 ${applied.length}개 키 적용: ${applied.join(', ') || '(없음)'}`);
  return { applied, ignored, cleared };
}

// COFFEE_SECRETS_ID가 없으면 아무것도 하지 않고 null을 돌려줍니다.
// keys·required를 주지 않으면 서버 기준입니다. DB 관리 명령은 DB_PASSWORD만 지정합니다.
async function loadSecrets({
  env = process.env, clientFactory = createClient, log = console, timeoutMs,
  keys = ALLOWED_KEYS, required = requiredServerKeys(env),
} = {}) {
  const secretId = env.COFFEE_SECRETS_ID?.trim();
  if (!secretId) return null;
  const client = clientFactory(env.AWS_REGION?.trim() || DEFAULT_REGION);
  try {
    return applySecret(await fetchSecretString(secretId, { client, timeoutMs }), env, log, { keys, required });
  } finally {
    client.destroy?.();
  }
}

function startServer() {
  const { startServer: start } = require('../dist/server.js');
  return start().catch(async (error) => {
    console.error(error instanceof Error ? error.message : '서버 시작에 실패했습니다.');
    await require('../dist/config/db').pool.end().catch(() => {});
    process.exitCode = 1;
  });
}

async function main({ env = process.env, clientFactory, log = console, start = startServer, exit = process.exit } = {}) {
  try {
    await loadSecrets({ env, clientFactory, log });
  } catch (error) {
    // .env 값으로 몰래 대신 시작하지 않습니다.
    log.error(`[secrets] Secrets Manager 시크릿을 읽지 못해 서버를 시작하지 않습니다. ${error instanceof SecretsError ? error.message : '알 수 없는 오류'}`);
    return exit(1);
  }
  return start();
}

module.exports = { ALLOWED_KEYS, SecretsError, requiredServerKeys, applySecret, fetchSecretString, loadSecrets, main };

if (require.main === module) main();

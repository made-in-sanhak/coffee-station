import Anthropic from '@anthropic-ai/sdk';
import { AppError } from './AppError';
import { aiPolicy } from '../config/aiPolicy';
import { env } from '../config/env';

// 서버 공용 LLM 클라이언트(Claude). 응답 값은 호출하는 쪽에서 반드시 다시 검증합니다.
// - extract: 실패하면 AppError(429 한도, 504 시간 초과, 502 그 밖, 503 설정 없음)를 던집니다.
// - json: 실패하면 null을 돌려주고, 호출하는 쪽은 템플릿 문장으로 대체합니다.
export type JsonSchema = Record<string, unknown>;
export interface LlmJsonRequest {
  system: string;
  user: string;
  schema: JsonSchema;
  maxTokens?: number;
  // 기본은 기존 추천 경로와 같은 시도 1번, aiPolicy.providerTimeoutMs(10초)입니다.
  // 앱의 요청 제한(20초) 안에 (시도 수 × 시간)과 DB 조회가 들어가야 합니다.
  timeoutMs?: number;
  retries?: number;
  // 재시도 대기(retry-after 포함)까지 끊는 전체 시한. 코치처럼 한 요청 안에서 시간을 나눠 쓸 때 넘깁니다.
  signal?: AbortSignal;
}

let client: Anthropic | null = null;

function anthropic(): Anthropic | null {
  if (!env.anthropic.apiKey) return null;
  client ??= new Anthropic({ apiKey: env.anthropic.apiKey, timeout: aiPolicy.providerTimeoutMs, maxRetries: 0 });
  return client;
}

function failure(error: unknown): AppError {
  // 키나 요청 본문은 남기지 않고, 상태 코드만 남깁니다.
  const status = error instanceof Anthropic.APIError ? String(error.status ?? 'network') : 'unknown';
  console.warn(`[llm] Claude 호출 실패 (${status})`);
  if (error instanceof Anthropic.RateLimitError) return new AppError(429, 'AI 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.');
  if (error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError) {
    return new AppError(504, 'AI 응답 시간이 초과되었어요.');
  }
  return new AppError(502, 'AI 응답을 받지 못했어요.');
}

// 구조화 출력 스키마는 모든 필드를 필수로 두므로, 값이 없는 근거(null)는 서버에서 지웁니다.
export function withoutNulls(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value as Record<string, string>;
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== null)) as Record<string, string>;
}

// 구조화 출력용: 값이 null이거나 주어진 타입인 필드
export const nullable = (schema: JsonSchema): JsonSchema => ({ anyOf: [schema, { type: 'null' }] });

export const llm = {
  // 템플릿 대신 Claude를 쓸 수 있는지. 저장할 때는 이 모델명을 남깁니다.
  model(): string | null {
    return env.anthropic.apiKey ? env.anthropic.model : null;
  },
  // 테스트는 이 메서드를 바꿔 끼웁니다.
  async extract(request: LlmJsonRequest): Promise<unknown> {
    const api = anthropic();
    if (!api) throw new AppError(503, 'Claude 설정을 확인해 주세요.');
    let response: Anthropic.Message;
    try {
      response = await api.messages.create({
        model: env.anthropic.model,
        max_tokens: request.maxTokens ?? 2048,
        system: request.system,
        messages: [{ role: 'user', content: request.user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: request.schema } },
      }, {
        timeout: request.timeoutMs ?? aiPolicy.providerTimeoutMs,
        maxRetries: request.retries ?? 0,
        ...(request.signal && { signal: request.signal }),
      });
    } catch (error) {
      throw failure(error);
    }
    if (response.stop_reason !== 'end_turn') throw new AppError(502, 'AI 응답을 확인할 수 없어요.');
    const text = response.content.map(block => (block.type === 'text' ? block.text : '')).join('');
    try {
      return JSON.parse(text);
    } catch {
      throw new AppError(502, 'AI 응답을 확인할 수 없어요.');
    }
  },
  async json(request: LlmJsonRequest): Promise<unknown | null> {
    try {
      return await llm.extract(request);
    } catch {
      return null;
    }
  },
};

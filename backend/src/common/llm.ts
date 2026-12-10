import Anthropic from '@anthropic-ai/sdk';
import { env } from '../config/env';

// 서버 공용 LLM 클라이언트(Claude). 실패하면 예외 대신 null을 돌려주고,
// 호출하는 쪽은 null이면 템플릿 문장으로 대체합니다. 응답 값은 호출하는 쪽에서 다시 검증합니다.
export type JsonSchema = Record<string, unknown>;
export interface LlmJsonRequest {
  system: string;
  user: string;
  schema: JsonSchema;
  maxTokens?: number;
}

// 앱의 요청 제한(20초) 안에 끝나도록, 시도당 8초 × (재시도 1회 포함) 2번까지만 기다립니다.
const timeoutMs = 8_000;
let client: Anthropic | null = null;

function anthropic(): Anthropic | null {
  if (!env.anthropic.apiKey) return null;
  client ??= new Anthropic({ apiKey: env.anthropic.apiKey, timeout: timeoutMs, maxRetries: 1 });
  return client;
}

function failure(error: unknown) {
  // 키나 요청 본문은 남기지 않고, 상태 코드만 남깁니다.
  const status = error instanceof Anthropic.APIError ? String(error.status ?? 'network') : 'unknown';
  console.warn(`[llm] Claude 호출 실패 (${status})`);
}

export const llm = {
  // 템플릿 대신 Claude를 쓸 수 있는지. 리포트의 model 컬럼에는 이 값을 저장합니다.
  model(): string | null {
    return env.anthropic.apiKey ? env.anthropic.model : null;
  },
  // 테스트는 이 메서드를 바꿔 끼웁니다.
  async json(request: LlmJsonRequest): Promise<unknown | null> {
    const api = anthropic();
    if (!api) return null;
    try {
      const response = await api.messages.create({
        model: env.anthropic.model,
        max_tokens: request.maxTokens ?? 2048,
        system: request.system,
        messages: [{ role: 'user', content: request.user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: request.schema } },
      });
      if (response.stop_reason !== 'end_turn') return null;
      const text = response.content.map(block => (block.type === 'text' ? block.text : '')).join('');
      return JSON.parse(text);
    } catch (error) {
      failure(error);
      return null;
    }
  },
};

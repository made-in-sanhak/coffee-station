import type { RowDataPacket } from 'mysql2/promise';
import { llm } from '../../common/llm';
import { pool } from '../../config/db';
import { MysqlQuotaStore } from '../recommendations/mysqlQuota';
import { searchProducts } from '../recommendations/productSearch';
import { createQuota } from '../recommendations/quota';
import { aiSignal, coachBudget, extractIntent, isSymptom, ruleResult, writeReply, type Intent, type MenuSize } from './language';
import { planFor, planNames } from './planner';
import { applyPolicy, templateReply } from './policy';
import { settingsStore } from './settings';
import { buildSnapshot, type CaffeineSnapshot } from './snapshot';
import { fillFromState, readState, type CoachState } from './state';
import { consumedAtOf, execute, lookupMenu, type Location, type MenuCard } from './steps';
import { suggestionsFor } from './suggestions';
import { adviceText, remainingLabel } from './templates';
import { verifyReply } from './verify';

export type { Location, MenuCard } from './steps';
export { afternoonDecafShare } from './policy';

// 카페인 코치 에이전트. 판단·계획·실행·정책·검증·기억은 서버 코드가 하고, Claude는 ① 이해와 ⑥ 표현만 합니다.
// ① 이해 → ② 상태로 빈칸 채우기 → ③ 계획 → ④ 실행 → ⑤ 정책 → ⑥ 표현 → ⑦ 검증 → ⑧ 기록
// Claude 키가 없거나 한도를 넘으면 ①은 정규식, ⑥은 템플릿으로 대체하고 ②~⑤·⑦·⑧은 같습니다.

// 사용자별 AI 호출 한도(AI_COACH). 추천과 같은 저장소를 쓰고 키 앞에 coach:를 붙여 따로 셉니다.
// 대화 한 번(Claude 최대 두 번)에 한 번 예약합니다. 한도를 넘거나 저장소를 쓸 수 없으면 템플릿으로 답합니다.
const reserve = createQuota(new MysqlQuotaStore(pool), { perMinute: 5, perDay: 30, concurrent: 1, leaseMs: 20_000 });

// remainingText는 화면이 남은 양을 본문과 같게 보여 주도록 서버가 만든 표시 문구입니다('49.6mg', '0.1mg 미만').
const today = (s: CaffeineSnapshot) => ({
  date: s.date, todayMg: s.todayMg, limitMg: s.limitMg, remainingMg: s.remainingMg, overMg: s.overMg,
  remainingText: remainingLabel(s),
  unknownCount: s.todayUnknownCount,
});

export async function readAdvice(userId: number, now = new Date()) {
  const settings = await settingsStore.read(userId);
  const snapshot = await buildSnapshot(userId, now, settings.dailyLimitMg);
  // 화면을 열 때마다 부르므로 AI 없이 템플릿 문장만 씁니다.
  return { ...today(snapshot), advice: adviceText(snapshot) };
}

async function reserveAi(userId: number): Promise<(() => Promise<void>) | null> {
  if (!llm.model()) return null;
  try { return await reserve('coach:' + userId); } catch { return null; }
}

// 질문과 답변을 한 문장으로 함께 저장합니다. 따로 저장하면 답변 저장이 실패했을 때 질문만 남아,
// 앱이 같은 질문을 다시 보내면 대화 기록에 질문이 두 번 쌓입니다.
async function saveExchange(userId: number, question: string, answer: string, context: unknown, now: Date) {
  await pool.execute(
    `INSERT INTO caffeine_coach_messages (user_id, role, content, context, created_at) VALUES (?, 'USER', ?, NULL, FROM_UNIXTIME(?)), (?, 'COACH', ?, ?, FROM_UNIXTIME(?))`,
    [userId, question, Math.floor(now.getTime()/1000), userId, answer, JSON.stringify(context), Math.floor(now.getTime()/1000)],
  );
}

const sizeOf = (value: string): MenuSize | null =>
  /^large$/i.test(value) ? 'LARGE' : /^(?:regular|기본)$/i.test(value) ? 'REGULAR' : null;

type Search = typeof searchProducts;
export async function chat(userId: number, message: string, location?: Location, now = new Date(), search: Search = searchProducts) {
  const settings = await settingsStore.read(userId);
  const snapshot = await buildSnapshot(userId, now, settings.dailyLimitMg);
  const state = await readState(userId, now);
  const deadline = Date.now() + coachBudget.totalMs;
  // 증상은 Claude를 부르지 않고 고정 안내를 하므로 한도도 쓰지 않습니다.
  const release = isSymptom(message) ? null : await reserveAi(userId);
  try {
    // ① 이해
    const found = release ? await extractIntent(message, aiSignal(deadline, coachBudget.intentMs)) : ruleResult(message);
    // ② 대화 상태로 빈칸 채우기
    const filled = fillFromState(found, state, message);
    // ③ 계획
    const plan = planFor(filled.intents, filled.slots);
    // ④ 실행
    const outcome = await execute(plan, {
      message, intents: filled.intents, slots: filled.slots, now, snapshot, settings, location, search, lookup: lookupMenu,
    });
    // ⑤ 정책
    const first = outcome.menus?.recommended.find(menu => menu.caffeineMg !== null);
    const best = snapshot.remainingExactMg > 0 && first ? { name: `${first.name} ${first.size}`, caffeineMg: first.caffeineMg as number } : null;
    const policy = applyPolicy(filled.intents, outcome, snapshot, settings, now, best, filled.slots.decafOnly);
    const template = templateReply(policy);
    // ⑥ 표현과 ⑦ 검증
    let reply = template;
    let model: string | null = null;
    let verified: boolean | null = null;
    let verifyReason: string | null = null;
    if (release && policy.expressible) {
      const written = await writeReply(message, policy.facts, policy.advice, aiSignal(deadline));
      if (written) {
        const check = verifyReply(written.text, [...policy.facts, ...policy.advice], policy.noDrinking);
        verified = check.ok;
        if (check.ok) { reply = written.text; model = written.model; } else verifyReason = check.reason;
      }
    }
    // ⑧ 기록: 다음 질문이 이어 쓸 상태와, 판단 과정을 남깁니다.
    const primary: Intent = filled.intents[0];
    const lookedUp = outcome.menu?.status === 'FOUND' ? outcome.menu.menu : null;
    const nextState: CoachState = {
      intent: primary === 'SYMPTOM' ? null : primary === 'OTHER' ? state?.intent ?? null : primary,
      menu: lookedUp ? { name: lookedUp.name, size: sizeOf(lookedUp.size), priceId: lookedUp.priceId }
        : filled.slots.menuName ? { name: filled.slots.menuName, size: filled.slots.size, priceId: filled.slots.priceId ?? null }
        : state?.menu ?? null,
      // 기록을 되묻는 중이면 이미 받은 값을 남겨, 다음 발화("두 잔", "오후 1시")와 합칩니다.
      pendingIntake: outcome.clarify && filled.intents.includes('LOG_INTAKE') ? {
        menuName: filled.slots.menuName, size: filled.slots.size, priceId: filled.slots.priceId ?? null,
        decafOnly: filled.slots.decafOnly, quantity: filled.slots.quantity,
        // 미래 시각처럼 받을 수 없는 시각은 남기지 않고 다시 묻습니다.
        time: filled.slots.time && consumedAtOf(filled.slots.time, now) ? filled.slots.time : null,
      } : null,
      suggestion: policy.suggestion,
      options: outcome.clarify?.options ?? [],
      at: now.toISOString(),
    };
    const { priceId: _priceId, ...slots } = filled.slots;
    const context = {
      intent: primary, intents: filled.intents, source: found.source, slots, refersToPrevious: filled.refersToPrevious,
      plan: planNames(plan), verified, ...(verifyReason && { verifyReason }), model,
      ...today(snapshot), priceIds: outcome.menus?.recommended.map(menu => menu.priceId) ?? [],
      state: nextState,
    };
    const createdAt = new Date(Math.floor(Date.now()/1000)*1000);
    await saveExchange(userId, message, reply, context, createdAt);
    return {
      intent: primary,
      intents: filled.intents,
      reply,
      createdAt: createdAt.toISOString(),
      model,
      today: today(snapshot),
      menus: outcome.menus ?? { recommended: [] as MenuCard[], excluded: [] as Array<MenuCard & { reason: string }>, notice: null },
      recommendationConditions: policy.suggestDecaf ? { tastes: ['DECAF'] as const } : null,
      actions: policy.actions,
      suggestions: suggestionsFor(snapshot, settings, now, filled.intents),
    };
  } finally {
    await release?.().catch(() => undefined);
  }
}

export async function readMessages(userId: number, limit = 30) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT CAST(message_id AS CHAR) AS id, role, content, context, UNIX_TIMESTAMP(created_at) AS created_at
     FROM caffeine_coach_messages WHERE user_id = ? ORDER BY message_id DESC LIMIT ${Math.min(Math.max(1, Math.trunc(limit)), 50)}`,
    [userId],
  );
  return rows.reverse().map(row => ({
    id: String(row.id), role: row.role as 'USER' | 'COACH', content: String(row.content),
    context: row.context ?? null, createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
  }));
}

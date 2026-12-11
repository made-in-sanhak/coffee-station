import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { llm } from '../../common/llm';
import { pool } from '../../config/db';
import { MysqlQuotaStore } from '../recommendations/mysqlQuota';
import { recommendationsAvailable } from '../recommendations/availability';
import { searchProducts } from '../recommendations/productSearch';
import { createQuota } from '../recommendations/quota';
import { aiSignal, chooseTips, coachBudget, extractIntent, ruleIntent, type Intent, type IntentResult } from './language';
import { settingsStore } from './settings';
import { buildSnapshot, type CaffeineSnapshot } from './snapshot';
import {
  adviceText, canDrinkMoreText, joinReply, otherReply, remainingLabel, symptomReply, todayLogText, weekSummaryText, type TipKey,
} from './templates';

// 사용자별 AI 호출 한도(AI_COACH). 추천과 같은 저장소를 쓰고 키 앞에 coach:를 붙여 따로 셉니다.
// 한도를 넘거나 저장소를 쓸 수 없으면 템플릿으로 답합니다.
const reserve = createQuota(new MysqlQuotaStore(pool), { perMinute: 5, perDay: 30, concurrent: 1, leaseMs: 20_000 });
// 오후 2시 이후 섭취 비율이 이 이상이면 디카페인을 함께 제안합니다.
export const afternoonDecafShare = 0.5;
const walkMinutes = 15;

export interface Location { lat: number; lng: number }
export interface MenuCard {
  priceId: string;
  cafeId: string;
  cafeName: string;
  name: string;
  size: string;
  temperature: string;
  price: number;
  caffeineMg: number | null;
  distance?: number;
  isDemo: boolean;
}

// remainingText는 화면이 남은 양을 본문과 같게 보여 주도록 서버가 만든 표시 문구입니다('49.6mg', '0.1mg 미만').
const today = (s: CaffeineSnapshot) => ({
  date: s.date, todayMg: s.todayMg, limitMg: s.limitMg, remainingMg: s.remainingMg, overMg: s.overMg,
  remainingText: remainingLabel(s),
  unknownCount: s.todayUnknownCount,
});

async function snapshotFor(userId: number, now: Date) {
  const settings = await settingsStore.read(userId);
  return buildSnapshot(userId, now, settings.dailyLimitMg);
}

export async function readAdvice(userId: number, now = new Date()) {
  const snapshot = await snapshotFor(userId, now);
  // 화면을 열 때마다 부르므로 AI 없이 템플릿 문장만 씁니다.
  return { ...today(snapshot), advice: adviceText(snapshot) };
}

async function withAi<T>(userId: number, work: () => Promise<T>, fallback: () => T): Promise<T> {
  if (!llm.model()) return fallback();
  let release: (() => Promise<void>) | undefined;
  try { release = await reserve('coach:' + userId); } catch { return fallback(); }
  try { return await work(); } finally { await release().catch(() => undefined); }
}

type Search = typeof searchProducts;
// 시드 함량은 185.81처럼 소수가 많아 소수 첫째 자리까지만 보여 줍니다. 남은 양 안의 메뉴는 내림(남은 양도 내림 표시)하고,
// 넘는 메뉴는 올림해서 121.04mg이 "121mg인데 넘는다"처럼 보이지 않게 합니다. 0.3×10 같은 부동소수 오차는 보정합니다.
const displayMg = (value: number | null, round = Math.round) => {
  if (value === null) return null;
  const nudge = round === Math.floor ? 1e-9 : round === Math.ceil ? -1e-9 : 0;
  return round(value * 10 + nudge) / 10;
};
async function menus(snapshot: CaffeineSnapshot, location: Location | undefined, search: Search) {
  const conditions = {
    maxPrice: null, purpose: null, knownCaffeineOnly: true,
    // 남은 양이 0이어도 상한(0mg)을 그대로 걸어, 함량이 있는 디카페인도 후보에 넣지 않습니다.
    tastes: [],
    ...(location && { lat: location.lat, lng: location.lng, travelMode: 'walk', travelMinutes: walkMinutes }),
  };
  const card = (item: Awaited<ReturnType<Search>>['items'][number], round = Math.round): MenuCard => ({
    priceId: item.matchedMenu.id, cafeId: item.cafe.id, cafeName: item.cafe.name,
    name: item.matchedMenu.name, size: item.matchedMenu.size, temperature: item.matchedMenu.temperature,
    price: item.matchedMenu.price, caffeineMg: displayMg(item.matchedMenu.caffeineMg, round), isDemo: item.matchedMenu.isDemo,
    ...('distance' in item.cafe && { distance: item.cafe.distance }),
  });
  // 운영에서 추천이 막혀 있으면 코치도 메뉴 후보를 보내지 않고 남은 양만 안내합니다.
  if (!recommendationsAvailable()) {
    return { recommended: [], excluded: [], notice: '메뉴 추천은 아직 준비 중이에요. 남은 양만 참고해 주세요.' };
  }
  try {
    // 두 조회를 동시에 해서 DB가 느릴 때도 기다리는 시간이 한 번(최대 5초)으로 끝나게 합니다.
    const [within, over] = await Promise.all([
      // 반올림 전 남은 양으로 검색해야 합계가 기준을 넘는 메뉴가 들어오지 않습니다.
      search(conditions, undefined, { maxMg: snapshot.remainingExactMg }),
      search(conditions, undefined, { overMg: snapshot.remainingExactMg }),
    ]);
    return {
      // 남은 양(내림 표시) 안의 메뉴는 내림해서, 보여 주는 함량이 보여 주는 남은 양을 넘지 않게 합니다.
      recommended: within.items.map(item => card(item, Math.floor)),
      excluded: over.items.slice(0, 2).map(item => card(item, Math.ceil)).map(menu => ({
        ...menu,
        reason: `${menu.cafeName}의 ${menu.name} ${menu.size}(${menu.caffeineMg}mg)은 남은 ${remainingLabel(snapshot)}을 넘어서 뺐어요.`,
      })),
      notice: null as string | null,
    };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { recommended: [], excluded: [], notice: '메뉴 후보를 불러오지 못했어요. 남은 양만 참고해 주세요.' };
  }
}

// 질문과 답변을 한 문장으로 함께 저장합니다. 따로 저장하면 답변 저장이 실패했을 때 질문만 남아,
// 앱이 같은 질문을 다시 보내면 대화 기록에 질문이 두 번 쌓입니다.
async function saveExchange(userId: number, question: string, answer: string, context: unknown) {
  await pool.execute(
    `INSERT INTO caffeine_coach_messages (user_id, role, content, context) VALUES (?, 'USER', ?, NULL), (?, 'COACH', ?, ?)`,
    [userId, question, userId, answer, JSON.stringify(context)],
  );
}

export async function chat(userId: number, message: string, location?: Location, now = new Date(), search: Search = searchProducts) {
  const snapshot = await snapshotFor(userId, now);
  const fallbackIntent = (): IntentResult => ({ intent: ruleIntent(message), slots: { menuName: null }, source: 'rules' });
  const deadline = Date.now() + coachBudget.totalMs;
  const result = await withAi(userId, async () => {
    const found = await extractIntent(message, aiSignal(deadline, coachBudget.intentMs));
    const answer = await answerFor(found.intent, snapshot, location, search);
    // 고정 안내(증상·기타)는 다듬지 않습니다.
    // 권고 문장은 서버가 승인한 동의 문장 중에서만 고릅니다(고정 안내와 숫자뿐인 요약은 권고가 없음).
    const picked = await chooseTips(answer.reply.tips, message, aiSignal(deadline));
    return { found, answer, reply: joinReply(answer.reply, picked.choices), model: picked.model };
  }, () => null);
  const found = result?.found ?? fallbackIntent();
  const answer = result?.answer ?? await answerFor(found.intent, snapshot, location, search);
  const reply = result?.reply ?? joinReply(answer.reply);
  const model = result?.model ?? null;
  const context = {
    intent: found.intent, intentSource: found.source, slots: found.slots, model,
    ...today(snapshot), priceIds: answer.menus.recommended.map(menu => menu.priceId),
  };
  await saveExchange(userId, message, reply, context);
  return {
    intent: found.intent, reply, model, today: today(snapshot),
    menus: answer.menus,
    recommendationConditions: answer.suggestDecaf ? { tastes: ['DECAF'] as const } : null,
  };
}

async function answerFor(intent: Intent, snapshot: CaffeineSnapshot, location: Location | undefined, search: Search) {
  const empty = { recommended: [] as MenuCard[], excluded: [] as Array<MenuCard & { reason: string }>, notice: null as string | null };
  // 고정 안내와 숫자뿐인 요약은 다듬지 않습니다.
  const fixed = (facts: string) => ({ reply: { facts, tips: [] as TipKey[] }, menus: empty, suggestDecaf: false });
  if (intent === 'SYMPTOM') return fixed(symptomReply);
  if (intent === 'OTHER') return fixed(otherReply);
  if (intent === 'WEEK_SUMMARY') return fixed(weekSummaryText(snapshot));
  if (intent === 'TODAY_LOG') return fixed(todayLogText(snapshot));
  const found = await menus(snapshot, location, search);
  const suggestDecaf = snapshot.remainingExactMg <= 0 || snapshot.afternoonShare >= afternoonDecafShare;
  const first = found.recommended.find(menu => menu.caffeineMg !== null);
  const best = snapshot.remainingExactMg > 0 && first ? { name: `${first.name} ${first.size}`, caffeineMg: first.caffeineMg as number } : null;
  return { reply: canDrinkMoreText(snapshot, best, snapshot.remainingExactMg > 0 && snapshot.afternoonShare >= afternoonDecafShare), menus: found, suggestDecaf };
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

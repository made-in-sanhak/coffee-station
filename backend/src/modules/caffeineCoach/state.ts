import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import type { Intent, IntentResult, MenuSize } from './language';

// ② 대화 상태. 테이블을 추가하지 않고 가장 최근 COACH 메시지의 context.state에 저장합니다.
// Claude에는 이전 대화를 넘기지 않고, 빈칸은 이 상태로 서버가 채웁니다.
export const stateTtlMs = 30 * 60_000;

export interface StateMenu { name: string; size: MenuSize | null; priceId: string | null }
// 되묻기 칩: 사용자가 칩을 누르면 message가 그대로 질문으로 오고, 서버는 여기서 priceId를 찾습니다.
export interface StateOption { message: string; priceId: string | null; name: string | null; size: MenuSize | null }
// 진행 중인 기록(LOG_INTAKE)의 되묻기. 잔 수·시각·메뉴를 여러 발화로 나눠 답해도 이미 받은 값을 잃지 않게 합니다.
export interface PendingIntake {
  menuName: string | null;
  size: MenuSize | null;
  priceId: string | null;
  decafOnly: boolean;
  quantity: number | null;
  time: string | null;
}
export interface CoachState {
  intent: Intent | null;
  menu: StateMenu | null;
  pendingIntake: PendingIntake | null;
  // 직전 답에서 서버가 권한 것(예: DECAF, NO_CAFFEINE)
  suggestion: string | null;
  options: StateOption[];
  at: string;
}

type Db = Pick<typeof pool, 'execute'>;

export async function readState(userId: number, now: Date, db: Db = pool): Promise<CoachState | null> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT role, context, UNIX_TIMESTAMP(created_at) AS created_at FROM caffeine_coach_messages
     WHERE user_id = ? AND role = 'COACH' ORDER BY message_id DESC LIMIT 1`,
    [userId],
  );
  const row = rows.find(item => item.role === 'COACH');
  if (!row) return null;
  const context = typeof row.context === 'string' ? safeJson(row.context) : row.context;
  return validState(context?.state, now);
}

function safeJson(value: string) {
  try { return JSON.parse(value) as Record<string, unknown>; } catch { return null; }
}

const sizes = new Set(['REGULAR', 'LARGE']);
const sizeOf = (value: unknown): MenuSize | null => (sizes.has(value as string) ? value as MenuSize : null);
const idOf = (value: unknown) => (typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) ? value : null);
const timePattern = /^(?:NOW|AGO:\d{1,3}|(?:[01]\d|2[0-3]):[0-5]\d)$/;

function pendingOf(value: unknown): PendingIntake | null {
  if (!value || typeof value !== 'object') return null;
  const pending = value as Record<string, unknown>;
  const quantity = Number.isInteger(pending.quantity) && (pending.quantity as number) >= 1 && (pending.quantity as number) <= 20
    ? pending.quantity as number : null;
  return {
    menuName: typeof pending.menuName === 'string' && pending.menuName ? pending.menuName.slice(0, 100) : null,
    size: sizeOf(pending.size),
    priceId: idOf(pending.priceId),
    decafOnly: pending.decafOnly === true,
    quantity,
    time: typeof pending.time === 'string' && timePattern.test(pending.time) ? pending.time : null,
  };
}

// 30분이 지났거나 모양이 맞지 않는 상태는 없는 것으로 봅니다.
export function validState(value: unknown, now: Date): CoachState | null {
  if (!value || typeof value !== 'object') return null;
  const state = value as Record<string, unknown>;
  const at = typeof state.at === 'string' ? Date.parse(state.at) : NaN;
  if (!Number.isFinite(at) || now.getTime() - at > stateTtlMs || at - now.getTime() > 60_000) return null;
  const menu = state.menu && typeof state.menu === 'object' ? state.menu as Record<string, unknown> : null;
  const options = Array.isArray(state.options) ? state.options : [];
  return {
    intent: typeof state.intent === 'string' ? state.intent as Intent : null,
    menu: menu && typeof menu.name === 'string' && menu.name
      ? { name: menu.name, size: sizeOf(menu.size), priceId: idOf(menu.priceId) } : null,
    pendingIntake: pendingOf(state.pendingIntake),
    suggestion: typeof state.suggestion === 'string' ? state.suggestion : null,
    options: options.flatMap(option => {
      if (!option || typeof option !== 'object' || typeof option.message !== 'string') return [];
      return [{ message: option.message, priceId: idOf(option.priceId), name: typeof option.name === 'string' ? option.name : null, size: sizeOf(option.size) }];
    }).slice(0, 6),
    at: new Date(at).toISOString(),
  };
}

const menuIntents = new Set<Intent>(['CHECK_MENU', 'MENU_CAFFEINE', 'LOG_INTAKE']);
const carried = new Set<Intent>(['CAN_DRINK_MORE', 'CHECK_MENU', 'MENU_CAFFEINE', 'LOG_INTAKE', 'TIMING']);

// 상태로 빈칸 채우기. 순수 함수라 테스트에서 now와 상태를 고정해 확인합니다.
export function fillFromState(found: IntentResult, state: CoachState | null, message: string): IntentResult {
  if (!state || found.intents.includes('SYMPTOM')) return found;
  const slots = { ...found.slots };
  let list = [...found.intents];
  // 1) 되묻기 칩을 그대로 보낸 경우: 칩에 담아 둔 메뉴 옵션(priceId)을 씁니다.
  const option = state.options.find(item => item.message === message.trim());
  if (option) {
    if (option.priceId) slots.priceId = option.priceId;
    if (option.name) slots.menuName = option.name;
    if (option.size) slots.size = option.size;
  }
  const previous = state.intent && carried.has(state.intent) ? state.intent : null;
  const vague = list.length === 1 && list[0] === 'OTHER';
  // 2) 진행 중인 기록의 되묻기에 답한 경우("두 잔", "오후 1시", "라떼"): 이미 받은 값에 새 값만 합칩니다.
  const pending = state.pendingIntake;
  if (pending && !option && (vague || (list.length === 1 && list[0] === 'LOG_INTAKE'))) {
    const sameMenu = !slots.menuName || !pending.menuName || slots.menuName === pending.menuName;
    const answers = slots.quantity !== null || slots.time !== null || (!!slots.menuName && !pending.menuName) || slots.size !== null;
    if (sameMenu && answers) {
      const keepsMenu = !slots.menuName || slots.menuName === pending.menuName;
      return {
        ...found,
        intents: ['LOG_INTAKE'],
        slots: {
          ...slots,
          menuName: slots.menuName ?? pending.menuName,
          size: slots.size ?? pending.size,
          decafOnly: slots.decafOnly || pending.decafOnly,
          quantity: slots.quantity ?? pending.quantity,
          time: slots.time ?? pending.time,
          // 메뉴·사이즈·디카페인 조건이 그대로일 때만 이전에 고른 옵션을 이어 씁니다.
          priceId: keepsMenu && !found.slots.size && !found.slots.decafOnly ? pending.priceId : null,
        },
      };
    }
  }
  if (found.refersToPrevious || vague || option) {
    if (vague && previous) {
      // "그럼 디카페인은?": 새 메뉴 없이 디카페인만 물으면 남은 양 안의 디카페인 메뉴를 찾습니다.
      list = slots.decafOnly && !slots.menuName ? ['CAN_DRINK_MORE'] : [previous];
    }
  }
  // 3) 메뉴가 필요한 의도인데 메뉴가 비었으면 직전 메뉴로 채웁니다(디카페인만 바꾼 경우는 위에서 처리).
  // 이어 묻는 말일 때만 채웁니다. "방금 마신 거 기록할래"처럼 새로 말한 기록에 예전 메뉴를 넣지 않습니다.
  if (list.some(intent => menuIntents.has(intent)) && !slots.menuName && state.menu
    && (found.refersToPrevious || vague || option)) {
    slots.menuName = state.menu.name;
    slots.size ??= state.menu.size;
    // 사이즈나 디카페인 조건을 새로 말하면 직전 옵션(priceId)은 버리고 새 조건으로 다시 찾습니다.
    // 일반 아메리카노 다음 "그럼 디카페인으로 마셨어"가 일반 메뉴의 함량으로 기록되지 않게 합니다.
    if (!found.slots.size && !found.slots.decafOnly && !slots.priceId) slots.priceId = state.menu.priceId;
  }
  return { ...found, intents: list, slots };
}

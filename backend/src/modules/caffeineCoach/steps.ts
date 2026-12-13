import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { pool } from '../../config/db';
import { menuCaffeineMgSql } from '../caffeine/menuCaffeine';
import { recommendationsAvailable } from '../recommendations/availability';
import { searchProducts } from '../recommendations/productSearch';
import { faqLookup, type FaqItem } from './faq';
import type { Intent, MenuSize, Slots } from './language';
import type { ClarifyNeed, PlanStep } from './planner';
import type { CoachSettings } from './settings';
import { kst, type CaffeineSnapshot } from './snapshot';
import type { StateOption } from './state';
import { remainingLabel } from './templates';

// ④ 실행. 계획의 단계를 순서대로 실행하고, 결과는 숫자와 사실만 담습니다(문장은 ⑤ 정책과 템플릿이 만듭니다).
// 기록 저장과 설정 변경은 여기서 하지 않습니다. 확인 버튼(actions)으로 돌려주고, 앱이 기존 저장 API를 부릅니다.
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
export interface MenuInfo {
  priceId: string | null;
  name: string;
  size: string;
  cafeName: string | null;
  caffeineMg: number | null;
}
export type MenuLookup =
  | { status: 'FOUND'; menu: MenuInfo }
  | { status: 'AMBIGUOUS'; options: MenuInfo[] }
  | { status: 'NOT_FOUND' }
  | { status: 'UNAVAILABLE' };
export interface IntakePreview {
  source: 'naturalLanguage';
  menuName: string;
  quantity: number;
  consumedAt: string;
  menuId?: string;
  size?: string;
  caffeineMg: number | null;
  totalCaffeineMg: number | null;
}
export interface Pattern {
  recordedDays: number;
  peakHour: number | null;
  peakWeekday: number | null;
  afternoonPercent: number;
}
export interface Clarify { need: ClarifyNeed; question: string; options: StateOption[] }
type MenuResult = { recommended: MenuCard[]; excluded: Array<MenuCard & { reason: string }>; notice: string | null };
export interface Outcome {
  today: boolean;
  menus: MenuResult | null;
  menu: MenuLookup | null;
  compare: { fits: boolean; totalMg: number; afterMg: number; quantity: number } | null;
  intake: IntakePreview | null;
  settings: CoachSettings | null;
  pattern: Pattern | null;
  settingChange: { from: number; to: number } | null;
  faq: FaqItem[] | null;
  clarify: Clarify | null;
  todayLog: boolean;
  weekSummary: boolean;
  symptom: boolean;
  other: boolean;
}

type Search = typeof searchProducts;
export interface StepContext {
  message: string;
  intents: Intent[];
  slots: Slots;
  now: Date;
  snapshot: CaffeineSnapshot;
  settings: CoachSettings;
  location?: Location;
  search: Search;
  lookup: typeof lookupMenu;
}

const walkMinutes = 15;
const micro = 1_000_000;

// 시드 함량은 185.81처럼 소수가 많아 소수 첫째 자리까지만 보여 줍니다. 남은 양 안의 메뉴는 내림(남은 양도 내림 표시)하고,
// 넘는 메뉴는 올림해서 121.04mg이 "121mg인데 넘는다"처럼 보이지 않게 합니다. 0.3×10 같은 부동소수 오차는 보정합니다.
export const displayMg = (value: number | null, round = Math.round) => {
  if (value === null) return null;
  const nudge = round === Math.floor ? 1e-9 : round === Math.ceil ? -1e-9 : 0;
  return round(value * 10 + nudge) / 10;
};

export async function menus(snapshot: CaffeineSnapshot, location: Location | undefined, search: Search, decafOnly = false): Promise<MenuResult> {
  const conditions = {
    maxPrice: null, purpose: null, knownCaffeineOnly: true,
    // 남은 양이 0이어도 상한(0mg)을 그대로 걸어, 함량이 있는 디카페인도 후보에 넣지 않습니다.
    tastes: decafOnly ? ['DECAF'] : [],
    ...(location && { lat: location.lat, lng: location.lng, travelMode: 'walk', travelMinutes: walkMinutes }),
  } as Parameters<Search>[0];
  const card = (item: Awaited<ReturnType<Search>>['items'][number], round = Math.round): MenuCard => ({
    priceId: item.matchedMenu.id, cafeId: item.cafe.id, cafeName: item.cafe.name,
    name: item.matchedMenu.name, size: item.matchedMenu.size, temperature: item.matchedMenu.temperature,
    price: item.matchedMenu.price, caffeineMg: displayMg(item.matchedMenu.caffeineMg, round), isDemo: item.matchedMenu.isDemo,
    ...('distance' in item.cafe && { distance: item.cafe.distance }),
  });
  // 운영에서 추천이 막혀 있으면 코치도 메뉴 후보를 보내지 않고 남은 양만 안내합니다.
  if (!recommendationsAvailable()) {
    return { recommended: [], excluded: [], notice: '지금은 메뉴 후보를 보여 드릴 수 없어요. 남은 양만 참고해 주세요.' };
  }
  try {
    // 두 조회를 동시에 해서 DB가 느릴 때도 기다리는 시간이 한 번(최대 5초)으로 끝나게 합니다.
    const [within, over] = await Promise.all([
      // 반올림 전 남은 양으로 검색해야 합계가 기준을 넘는 메뉴가 들어오지 않습니다.
      search(conditions, undefined, { maxMg: snapshot.remainingExactMg }),
      search(conditions, undefined, { overMg: snapshot.remainingExactMg }),
    ]);
    return {
      recommended: within.items.map(item => card(item, Math.floor)),
      excluded: over.items.slice(0, 2).map(item => card(item, Math.ceil)).map(menu => ({
        ...menu,
        reason: `${menu.cafeName}의 ${menu.name} ${menu.size}(${menu.caffeineMg}mg)은 남은 ${remainingLabel(snapshot)}을 넘어서 뺐어요.`,
      })),
      notice: null,
    };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { recommended: [], excluded: [], notice: '메뉴 후보를 불러오지 못했어요. 남은 양만 참고해 주세요.' };
  }
}

// 메뉴 이름 → 함량. 추천 검색과 같은 판매 중·공개 가격 조건을 쓰고, 같은 이름이라도 브랜드·사이즈마다 함량이 다르면
// 되묻기 후보(AMBIGUOUS)로 돌려줍니다. 함량을 추측하지 않습니다.
const aliases: Record<string, string> = { 라떼: '카페라떼', 라테: '카페라떼', 카페라테: '카페라떼', 아아: '아메리카노' };
const normalize = (value: string) => value.replace(/\s+/g, '').toLowerCase();
const escapeLike = (value: string) => value.replace(/[\\%_]/g, char => '\\' + char);

export async function lookupMenu(
  input: { name: string | null; size: MenuSize | null; decafOnly: boolean; priceId?: string | null },
  db: Pick<typeof pool, 'execute'> = pool,
): Promise<MenuLookup> {
  if (!recommendationsAvailable()) return { status: 'UNAVAILABLE' };
  const filters = ["(p.source = 'DEMO' OR (p.source = 'OWNER' AND p.owner_verified = 1))", "p.sale_status = 'ON_SALE'"];
  const params: string[] = [];
  if (input.priceId) {
    filters.push('p.price_id = CAST(? AS SIGNED)');
    params.push(input.priceId);
  } else {
    if (!input.name) return { status: 'NOT_FOUND' };
    const wanted = aliases[normalize(input.name)] ?? input.name;
    filters.push("REPLACE(m.standard_name, ' ', '') LIKE ?");
    params.push(`%${escapeLike(normalize(wanted))}%`);
    if (input.size === 'LARGE') filters.push("UPPER(TRIM(p.size)) = 'LARGE'");
    if (input.size === 'REGULAR') filters.push("UPPER(TRIM(p.size)) IN ('REGULAR', '기본')");
    if (input.decafOnly) filters.push('m.is_decaf = 1');
  }
  let rows: RowDataPacket[];
  try {
    [rows] = await db.execute<RowDataPacket[]>(
      `SELECT CAST(p.price_id AS CHAR) AS price_id, f.name AS cafe_name, m.standard_name AS menu_name, p.size,
         ${menuCaffeineMgSql} AS caffeine_mg
       FROM menu_prices p JOIN cafes f ON f.cafe_id = p.cafe_id JOIN menus m ON m.menu_id = p.menu_id
       LEFT JOIN menu_option_caffeine n ON n.price_id = p.price_id
       WHERE ${filters.join(' AND ')} ORDER BY p.price_id LIMIT 200`,
      params,
    );
  } catch {
    return { status: 'UNAVAILABLE' };
  }
  if (!rows.length) return { status: 'NOT_FOUND' };
  const wanted = input.name ? normalize(aliases[normalize(input.name)] ?? input.name) : null;
  // 이름이 정확히 같은 메뉴가 있으면 그것만 봅니다('라떼' → 카페라떼, 바닐라라떼 제외).
  const exact = wanted ? rows.filter(row => normalize(String(row.menu_name)) === wanted) : [];
  const chosen = exact.length ? exact : rows;
  const groups = new Map<string, MenuInfo & { cafes: Set<string> }>();
  for (const row of chosen) {
    const mg = typeof row.caffeine_mg === 'number' && row.caffeine_mg >= 0 ? row.caffeine_mg : null;
    const key = `${row.menu_name}|${String(row.size).toUpperCase()}|${mg === null ? 'null' : Math.round(mg * 10)}`;
    const group = groups.get(key);
    if (group) { group.cafes.add(String(row.cafe_name)); continue; }
    groups.set(key, {
      priceId: String(row.price_id), name: String(row.menu_name), size: String(row.size),
      cafeName: String(row.cafe_name), caffeineMg: mg, cafes: new Set([String(row.cafe_name)]),
    });
  }
  const list = [...groups.values()].map(({ cafes, ...menu }) => ({ ...menu, cafeName: cafes.size === 1 ? menu.cafeName : null }));
  if (list.length === 1) return { status: 'FOUND', menu: list[0] };
  // 후보 칩에는 매장 이름을 함께 보여 줘야 고를 수 있으므로 대표 매장 이름을 씁니다.
  return {
    status: 'AMBIGUOUS',
    options: [...groups.values()].slice(0, 4).map(({ cafes: _cafes, ...menu }) => menu),
  };
}

const sizeText = (value: string) => value;
const timeText = (time: string) => {
  if (time === 'NOW') return '방금';
  if (time.startsWith('AGO:')) {
    const minutes = Number(time.slice(4));
    return minutes % 60 === 0 ? `${minutes / 60}시간 전에` : `${minutes}분 전에`;
  }
  const hour = Number(time.slice(0, 2)), minute = Number(time.slice(3, 5));
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}시${minute ? ` ${minute}분` : ''}에`;
};
const countText = (count: number) => (['한', '두', '세', '네', '다섯'][count - 1] ?? String(count)) + ' 잔';

// 마신 시각(한국 시각) → ISO. 미래 시각은 받지 않습니다.
export function consumedAtOf(time: string, now: Date): string | null {
  if (time === 'NOW') return now.toISOString();
  if (time.startsWith('AGO:')) return new Date(now.getTime() - Number(time.slice(4)) * 60_000).toISOString();
  const at = new Date(`${kst(now).date}T${time}:00+09:00`);
  return Number.isFinite(at.getTime()) && at <= now ? at.toISOString() : null;
}

function menuQuestion(intent: Intent, label: string, slots: Slots) {
  if (intent === 'LOG_INTAKE') return `${label} ${countText(slots.quantity ?? 1)} ${timeText(slots.time ?? 'NOW')} 마셨어`;
  if (intent === 'MENU_CAFFEINE') return `${label} 카페인 얼마야?`;
  return `${label} 마셔도 돼?`;
}

const primaryMenuIntent = (intents: Intent[]): Intent =>
  intents.find(intent => intent === 'CHECK_MENU' || intent === 'MENU_CAFFEINE' || intent === 'LOG_INTAKE') ?? 'CHECK_MENU';

function clarifyFor(need: ClarifyNeed, ctx: StepContext): Clarify {
  const { snapshot, slots, settings } = ctx;
  const recent = [...new Set(snapshot.todayItems.map(item => item.menuName).filter(Boolean))].slice(-2);
  const names = [...new Set([...recent, '아메리카노', '카페라떼'])].slice(0, 3);
  const option = (message: string, name: string | null = null): StateOption => ({ message, priceId: null, name, size: null });
  if (need === 'LIMIT') {
    return {
      need, question: `하루 기준을 몇 mg으로 바꿀까요? 지금은 ${settings.dailyLimitMg}mg이에요.`,
      options: [200, 300, 400].filter(mg => mg !== settings.dailyLimitMg).map(mg => option(`하루 기준 ${mg}mg으로 바꿔줘`)),
    };
  }
  if (need === 'INTAKE_MENU') {
    return {
      need, question: '어떤 음료를 몇 잔 마셨는지 알려 주세요.',
      options: names.map(name => option(`${name} 한 잔 방금 마셨어`, name)),
    };
  }
  if (need === 'INTAKE_DETAIL') {
    const name = slots.menuName ?? '음료';
    const size = slots.size === 'LARGE' ? ' Large' : slots.size === 'REGULAR' ? ' Regular' : '';
    if (slots.quantity === null) {
      return {
        need, question: `${name}를 몇 잔 마셨는지 알려 주세요.`,
        options: [1, 2].map(count => option(`${name}${size} ${countText(count)} ${timeText(slots.time ?? 'NOW')} 마셨어`, name)),
      };
    }
    return {
      need, question: `${name}를 언제 마셨는지 알려 주세요.`,
      options: ['NOW', 'AGO:30', 'AGO:60'].map(time => option(`${name}${size} ${countText(slots.quantity ?? 1)} ${timeText(time)} 마셨어`, name)),
    };
  }
  const intent = primaryMenuIntent(ctx.intents);
  return {
    need, question: '어떤 메뉴인지 알려 주세요.',
    options: names.map(name => option(menuQuestion(intent, name, slots), name)),
  };
}

// 이름이 같은 메뉴가 여러 개면(브랜드·사이즈별 함량이 다름) 매장·사이즈 후보를 칩으로 되묻습니다.
function ambiguousClarify(options: MenuInfo[], ctx: StepContext): Clarify {
  const intent = primaryMenuIntent(ctx.intents);
  return {
    need: 'MENU',
    question: '매장이나 사이즈에 따라 카페인이 달라요. 어느 매장의 어떤 사이즈인지 골라 주세요.',
    options: options.map(menu => ({
      message: menuQuestion(intent, `${menu.cafeName ? menu.cafeName + ' ' : ''}${menu.name} ${sizeText(menu.size)}`, ctx.slots),
      priceId: menu.priceId, name: menu.name,
      size: /^large$/i.test(menu.size) ? 'LARGE' : /^(?:regular|기본)$/i.test(menu.size) ? 'REGULAR' : null,
    })),
  };
}

function pattern(snapshot: CaffeineSnapshot): Pattern {
  const peak = (values: number[]) => {
    const max = Math.max(...values);
    return max > 0 ? values.indexOf(max) : null;
  };
  return {
    recordedDays: snapshot.recordedDays,
    peakHour: peak(snapshot.hourlyMg),
    peakWeekday: peak(snapshot.weekdayAverageMg),
    afternoonPercent: Math.round(snapshot.afternoonShare * 100),
  };
}

export const emptyOutcome = (): Outcome => ({
  today: false, menus: null, menu: null, compare: null, intake: null, settings: null, pattern: null,
  settingChange: null, faq: null, clarify: null, todayLog: false, weekSummary: false, symptom: false, other: false,
});

export async function execute(plan: PlanStep[], ctx: StepContext): Promise<Outcome> {
  const outcome = emptyOutcome();
  const { slots, snapshot } = ctx;
  const findMenu = async () => {
    outcome.menu ??= await ctx.lookup({ name: slots.menuName, size: slots.size, decafOnly: slots.decafOnly, priceId: slots.priceId });
    if (outcome.menu.status === 'AMBIGUOUS') outcome.clarify ??= ambiguousClarify(outcome.menu.options, ctx);
    return outcome.menu;
  };
  for (const step of plan) {
    switch (step.name) {
      case 'todayStatus': outcome.today = true; break;
      case 'menusUnderRemaining': outcome.menus = await menus(snapshot, ctx.location, ctx.search, slots.decafOnly); break;
      case 'menuCaffeine': await findMenu(); break;
      case 'compareWithRemaining': {
        const found = await findMenu();
        if (found.status !== 'FOUND' || found.menu.caffeineMg === null) break;
        const quantity = slots.quantity ?? 1;
        const totalMicro = Math.round(found.menu.caffeineMg * micro) * quantity;
        outcome.compare = {
          fits: totalMicro <= Math.round(snapshot.remainingExactMg * micro),
          quantity,
          totalMg: displayMg(totalMicro / micro, Math.ceil) as number,
          afterMg: displayMg((Math.round(snapshot.exactTodayMg * micro) + totalMicro) / micro, Math.ceil) as number,
        };
        break;
      }
      case 'intakePreview': {
        const consumedAt = consumedAtOf(slots.time as string, ctx.now);
        if (!consumedAt) { outcome.clarify = clarifyFor('INTAKE_DETAIL', { ...ctx, slots: { ...slots, time: null } }); break; }
        const found = await findMenu();
        if (found.status === 'AMBIGUOUS') break;
        const menu = found.status === 'FOUND' ? found.menu : null;
        const quantity = slots.quantity as number;
        const caffeineMg = menu?.caffeineMg ?? null;
        outcome.intake = {
          source: 'naturalLanguage',
          menuName: menu?.name ?? (slots.menuName as string),
          quantity, consumedAt,
          // 함량을 아는 메뉴 옵션이 하나로 정해졌을 때만 menuId를 붙여, 저장 API가 같은 함량으로 계산하게 합니다.
          ...(menu?.priceId && { menuId: menu.priceId, size: menu.size }),
          caffeineMg: displayMg(caffeineMg),
          totalCaffeineMg: caffeineMg === null ? null : displayMg(caffeineMg * quantity),
        };
        break;
      }
      case 'settings': outcome.settings = ctx.settings; break;
      case 'pattern': outcome.pattern = pattern(snapshot); break;
      case 'proposeSettingChange':
        if (slots.dailyLimitMg !== null) outcome.settingChange = { from: ctx.settings.dailyLimitMg, to: slots.dailyLimitMg };
        break;
      case 'faqLookup': outcome.faq = faqLookup(ctx.message); break;
      case 'todayLog': outcome.todayLog = true; break;
      case 'weekSummary': outcome.weekSummary = true; break;
      case 'symptom': outcome.symptom = true; break;
      case 'other': outcome.other = true; break;
      case 'clarify': outcome.clarify ??= clarifyFor(step.need as ClarifyNeed, ctx); break;
    }
  }
  return outcome;
}

import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/db';
import { menuCaffeineMgSql } from '../caffeine/menuCaffeine';
import haengsinAliases from './haengsinAliases.json';
import type { parseReceipt } from './model';

const normalize = (name: string) => name.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

export interface CafeRow extends RowDataPacket { id: string; name: string; address: string; brand?: string | null }

// 영수증의 브랜드 표기만 통일한다. 행신점과 행신역점처럼 지점명이 다르면 일치하지 않는다.
export function receiptStoreKey(name: string) {
  return normalize(name).replace(/^메가(?:mgc|엠지씨)?커피/, '메가mgc커피');
}

export async function receiptStores() {
  const [cafes] = await pool.execute<CafeRow[]>(`SELECT CAST(c.cafe_id AS CHAR) AS id, c.name, c.address,
      b.name AS brand
    FROM cafes c LEFT JOIN brands b ON b.brand_id=c.brand_id`);
  return cafes;
}

export function matchesStoreName(cafe: CafeRow, key: string) {
  return !!key && receiptStoreKey(cafe.name) === key && receiptStoreKey(cafe.brand ?? '') !== key;
}
interface MenuRow extends RowDataPacket {
  id: string; name: string; size: string; temperature: string | null; caffeineMg: number | null;
}

function matchNames(menus: MenuRow[], cafeName: string) {
  const candidates = new Map<string, Map<string, string>>();
  const add = (name: string, menu: MenuRow) => {
    const key = normalize(name);
    if (!key) return;
    let matches = candidates.get(key);
    if (!matches) candidates.set(key, matches = new Map());
    matches.set(menu.id, menu.name);
  };

  for (const menu of menus) add(menu.name, menu);
  // 행신 시드의 매장 상품명은 해당 매장에 실제 판매 메뉴가 있을 때만 연결합니다.
  for (const [store, alias, standard] of haengsinAliases) {
    if (normalize(store) !== normalize(cafeName)) continue;
    for (const menu of menus) {
      if (normalize(menu.name) === normalize(standard)) add(alias, menu);
    }
  }
  if (normalize(cafeName).startsWith('메가mgc커피')) {
    for (const menu of menus) {
      if (normalize(menu.name) === '아메리카노') add('아아', menu);
    }
  }
  return candidates;
}

function optionVariants(text: string, options: Set<string>) {
  const words = text.replace(/\bT\s*\/\s*O\s*$/i, ' T/O')
    .match(/\([^()]*\)|\[[^\[\]]*\]|[^\s()[\]]+/g) ?? [];
  const isOption = (word: string) => {
    if (!word.startsWith('(') && !word.startsWith('[')) return options.has(normalize(word));
    const group = word.slice(1, -1).trim();
    return group.length > 0 && group.split(/[\s\/,]+/).every(token =>
      options.has(normalize(token)) || /^[hi]$/i.test(token),
    );
  };
  const variants: { name: string; qualifiers: string[] }[] = [];
  // 한쪽만 제거한 후보도 남겨 표준명의 일부인 '아이스' 등을 보존합니다.
  for (let start = 0; start < words.length; start++) {
    for (let end = words.length; end > start; end--) {
      if (start > 0 || end < words.length) variants.push({
        name: normalize(words.slice(start, end).join(' ')),
        qualifiers: [...words.slice(0, start), ...words.slice(end)]
          .filter(word => !/^t\/o$/i.test(word))
          .flatMap(word => word.replace(/[()[\]]/g, '').split(/[\s/,]+/).map(normalize).filter(Boolean)),
      });
      const last = words[end - 1];
      if (!isOption(last) && !/^t\/o$/i.test(last)) break;
    }
    if (!isOption(words[start])) break;
  }
  return variants;
}

const MAX_STORE_CANDIDATES = 5;

const temperatures = new Map([
  ['h', 'HOT'], ['hot', 'HOT'], ['핫', 'HOT'], ['따뜻한', 'HOT'],
  ['i', 'ICE'], ['ice', 'ICE'], ['iced', 'ICE'], ['아이스', 'ICE'],
]);

type ReceiptDraft = ReturnType<typeof parseReceipt>;
export interface StoreCandidate { cafeId: string; name: string; address: string }
type MatchedReceiptDraft = Omit<ReceiptDraft, 'items'> & {
  matchedCafeId?: string;
  storeMatch?: 'address' | 'conflict' | 'ambiguous';
  // 사용자가 방문 매장을 확인할 때 먼저 보여 줄 등록 매장(확정 매장이 있으면 맨 앞).
  storeCandidates?: StoreCandidate[];
  // 인증 매장으로 고를 수 있는 후보(서명 대상). 응답에는 싣지 않고 서명으로만 내보냅니다.
  storeProofCafeIds?: string[];
  items: (ReceiptDraft['items'][number] & {
    matchedMenuId?: string;
    standardMenuName?: string;
    matchedCaffeineMg?: number;
  })[];
};

const regionAliases = new Map(Object.entries({
  서울특별시: '서울', 서울시: '서울', 부산광역시: '부산', 부산시: '부산',
  대구광역시: '대구', 대구시: '대구', 인천광역시: '인천', 인천시: '인천',
  광주광역시: '광주', 대전광역시: '대전', 대전시: '대전',
  울산광역시: '울산', 울산시: '울산', 세종특별자치시: '세종', 세종시: '세종',
  경기도: '경기', 강원도: '강원', 강원특별자치도: '강원',
  충청북도: '충북', 충청남도: '충남', 전라북도: '전북', 전북특별자치도: '전북',
  전라남도: '전남', 경상북도: '경북', 경상남도: '경남',
  제주도: '제주', 제주특별자치도: '제주',
}));

function normalizeRegion(value: string) {
  const region = value.replace(/^\s*(?:매장\s*)?주소\s*:\s*/u, '').trim();
  return normalize(region.replace(/^[가-힣]+(?=[\s,]|$)/u, token => regionAliases.get(token) ?? token));
}

function roadAddress(value: string) {
  const match = /(?:^|[\s,:(])([가-힣0-9·.]+(?:대로|로|길))\s*(\d+(?:\s*-\s*\d+)?)(?!\s*-)(?=$|[\s,()])/u
    .exec(value.normalize('NFKC'));
  if (!match) return undefined;
  const [, road, building] = match;
  return {
    key: `${normalize(road)} ${building.replace(/\s/g, '')}`,
    region: normalizeRegion(match.input.slice(0, match.index)),
  };
}

function sameRoadAddress(left: NonNullable<ReturnType<typeof roadAddress>>, right: NonNullable<ReturnType<typeof roadAddress>>) {
  return left.key === right.key &&
    (left.region.endsWith(right.region) || right.region.endsWith(left.region));
}

export async function matchReceiptMenus(
  draft: ReceiptDraft,
  signal?: AbortSignal,
  onStoreMatched?: (draft: MatchedReceiptDraft) => void,
): Promise<MatchedReceiptDraft> {
  const storeKey = receiptStoreKey(draft.storeName);
  const addresses = (draft.storeAddresses ?? []).map(roadAddress).filter(address => address !== undefined);
  if (!storeKey && !addresses.length) return draft;

  const cafes = await receiptStores();
  signal?.throwIfAborted();
  const names = cafes.filter(cafe => matchesStoreName(cafe, storeKey));
  const addressMatches = addresses.length ? cafes.filter(cafe => {
    const registered = roadAddress(cafe.address ?? '');
    return registered && addresses.some(address => sameRoadAddress(address, registered));
  }) : [];
  const brandMatches = storeKey ? cafes.filter(candidate => {
    const brand = receiptStoreKey(candidate.brand ?? '');
    return brand.length > 0 && storeKey.startsWith(brand);
  }) : [];
  // 이름·주소·브랜드로 찾은 매장을 후보로 돌려줍니다. 후보는 확정이 아니라 사용자 확인용입니다.
  // 인증 매장(리뷰 자격·점주 집계)으로 고를 수 있는 후보는 따로 좁힙니다. 매장을 확정했으면 그 매장만,
  // 못 했으면 OCR 주소가 맞는 매장과 전체 이름이 하나로 맞는 매장(지점 근거)만입니다. 브랜드만 같은 다른 지점은 제외합니다.
  const candidatesFor = (first?: CafeRow) => {
    const seen = new Set<string>();
    const list: StoreCandidate[] = [];
    for (const candidate of [first, ...names, ...addressMatches, ...brandMatches]) {
      if (!candidate || seen.has(candidate.id) || list.length >= MAX_STORE_CANDIDATES) continue;
      seen.add(candidate.id);
      list.push({ cafeId: candidate.id, name: candidate.name, address: candidate.address ?? '' });
    }
    const evidence = first ? [first] : [...addressMatches, ...(names.length === 1 ? names : [])];
    const proofIds = list.map(item => item.cafeId).filter(id => evidence.some(cafe => cafe.id === id));
    return list.length ? { storeCandidates: list, ...(proofIds.length ? { storeProofCafeIds: proofIds } : {}) } : {};
  };
  let cafe: CafeRow | undefined;
  let byName = false;
  if (names.length && addressMatches.length) {
    // 같은 건물에 매장이 여럿이어도 매장명이 정확히 맞는 곳이 주소 후보 중 하나면 확정합니다.
    const both = addressMatches.filter(candidate => names.some(named => named.id === candidate.id));
    if (!both.length) return { ...draft, storeMatch: 'conflict', ...candidatesFor() };
    if (both.length > 1) return { ...draft, storeMatch: 'ambiguous', ...candidatesFor() };
    [cafe] = both;
    byName = true;
  } else if (addressMatches.length > 1) {
    // 매장명이 정확하지 않으면 같은 주소의 후보를 브랜드명으로만 좁히고, 사용자 확인을 거칩니다.
    const sameBrand = addressMatches.filter(candidate => brandMatches.includes(candidate));
    if (sameBrand.length !== 1) return { ...draft, storeMatch: 'ambiguous', ...candidatesFor() };
    [cafe] = sameBrand;
  } else if (names.length === 1) {
    [cafe] = names;
    byName = true;
  } else {
    cafe = addressMatches[0];
  }
  if (!cafe) {
    return names.length > 1
      ? { ...draft, storeMatch: 'ambiguous', ...candidatesFor() }
      : { ...draft, ...candidatesFor() };
  }

  const matched = {
    ...draft,
    ...candidatesFor(cafe),
    matchedCafeId: cafe.id,
    ...(!byName ? { storeName: cafe.name, storeMatch: 'address' as const } : {}),
  };
  onStoreMatched?.(matched);
  if (!draft.items.some(item => normalize(item.menuName))) return matched;

  const [menus] = await pool.execute<MenuRow[]>(`SELECT CAST(m.menu_id AS CHAR) AS id, m.standard_name AS name,
      p.size, p.option_name AS temperature, ${menuCaffeineMgSql} AS caffeineMg
    FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
    LEFT JOIN menu_option_caffeine n ON n.price_id=p.price_id
    WHERE p.cafe_id=? AND p.sale_status='ON_SALE'`, [cafe.id]);
  signal?.throwIfAborted();
  const candidates = matchNames(menus, cafe.name);
  const options = new Set(['ice', 'iced', 'hot', '아이스', '핫', '따뜻한']);
  for (const { size } of menus) {
    const key = normalize(size);
    if (key) options.add(key);
  }

  return {
    ...matched,
    items: draft.items.map(item => {
      const name = item.menuName.normalize('NFKC').replace(/^\s*\[(?:포장|매장)\]\s*/, '');
      let matches = candidates.get(normalize(name));
      const variants = matches ? [] : optionVariants(name, options);
      if (!matches) {
        matches = new Map();
        for (const { name: variant } of variants) {
          for (const [id, standardName] of candidates.get(variant) ?? []) {
            matches.set(id, standardName);
          }
        }
      }
      if (matches.size !== 1) return item;
      const [[matchedMenuId, standardMenuName]] = matches;
      const possibleOptions = menus.filter(menu => menu.id === matchedMenuId &&
        (!variants.length || variants.some(({ name: variant, qualifiers }) =>
          candidates.get(variant)?.has(matchedMenuId) && qualifiers.every(qualifier =>
            temperatures.has(qualifier)
              ? temperatures.get(qualifier) === menu.temperature
              : qualifier === normalize(menu.size),
          ),
        )));
      const caffeine = possibleOptions[0]?.caffeineMg;
      return {
        ...item, matchedMenuId, standardMenuName,
        ...(possibleOptions.length === 1 && typeof caffeine === 'number' && Number.isFinite(caffeine) &&
          caffeine >= 0 && caffeine <= 3000 ? { matchedCaffeineMg: caffeine } : {}),
      };
    }),
  };
}

export async function matchReceiptMenusWithinDeadline(draft: ReceiptDraft, timeoutMs = 1500) {
  const controller = new AbortController();
  let bestDraft: MatchedReceiptDraft = draft;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<MatchedReceiptDraft>(resolve => {
    timer = setTimeout(() => {
      resolve(bestDraft);
      controller.abort();
    }, timeoutMs);
  });
  try {
    const lookup = matchReceiptMenus(draft, controller.signal, matched => { bestDraft = matched; });
    return await Promise.race([lookup, fallback]);
  } catch (error) {
    console.warn('영수증 메뉴 조회 실패', (error as { code?: string })?.code ?? 'unknown');
    return bestDraft;
  } finally {
    clearTimeout(timer);
  }
}

import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/db';
import haengsinAliases from './haengsinAliases.json';
import type { parseReceipt } from './model';

const normalize = (name: string) => name.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

interface CafeRow extends RowDataPacket { id: string; name: string }
interface MenuRow extends RowDataPacket { id: string; name: string; size: string }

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
  const variants = new Set<string>();
  // 한쪽만 제거한 후보도 남겨 표준명의 일부인 '아이스' 등을 보존합니다.
  for (let start = 0; start < words.length; start++) {
    for (let end = words.length; end > start; end--) {
      if (start > 0 || end < words.length) variants.add(normalize(words.slice(start, end).join(' ')));
      const last = words[end - 1];
      if (!isOption(last) && !/^t\/o$/i.test(last)) break;
    }
    if (!isOption(words[start])) break;
  }
  return variants;
}

type ReceiptDraft = ReturnType<typeof parseReceipt>;

export async function matchReceiptMenus(draft: ReceiptDraft, signal?: AbortSignal) {
  const storeKey = normalize(draft.storeName);
  if (!storeKey || !draft.items.some(item => normalize(item.menuName))) return draft;

  const [cafes] = await pool.execute<CafeRow[]>('SELECT CAST(cafe_id AS CHAR) AS id, name FROM cafes');
  signal?.throwIfAborted();
  const stores = cafes.filter(cafe => normalize(cafe.name) === storeKey);
  if (stores.length !== 1) return draft;

  const [cafe] = stores;
  const [menus] = await pool.execute<MenuRow[]>(`SELECT DISTINCT CAST(m.menu_id AS CHAR) AS id, m.standard_name AS name, p.size
    FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
    WHERE p.cafe_id=? AND p.sale_status='ON_SALE'`, [cafe.id]);
  signal?.throwIfAborted();
  const candidates = matchNames(menus, cafe.name);
  const options = new Set(['ice', 'iced', 'hot', '아이스', '핫', '따뜻한']);
  for (const { size } of menus) {
    const key = normalize(size);
    if (key) options.add(key);
  }

  return {
    ...draft,
    items: draft.items.map(item => {
      const name = item.menuName.normalize('NFKC').replace(/^\s*\[(?:포장|매장)\]\s*/, '');
      let matches = candidates.get(normalize(name));
      if (!matches) {
        matches = new Map();
        for (const variant of optionVariants(name, options)) {
          for (const [id, standardName] of candidates.get(variant) ?? []) {
            matches.set(id, standardName);
          }
        }
      }
      if (matches.size !== 1) return item;
      const [[matchedMenuId, standardMenuName]] = matches;
      return { ...item, matchedMenuId, standardMenuName };
    }),
  };
}

export async function matchReceiptMenusWithinDeadline(draft: ReceiptDraft, timeoutMs = 1500) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<ReceiptDraft>(resolve => {
    timer = setTimeout(() => {
      resolve(draft);
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([matchReceiptMenus(draft, controller.signal), fallback]);
  } catch (error) {
    console.warn('영수증 메뉴 조회 실패', (error as { code?: string })?.code ?? 'unknown');
    return draft;
  } finally {
    clearTimeout(timer);
  }
}

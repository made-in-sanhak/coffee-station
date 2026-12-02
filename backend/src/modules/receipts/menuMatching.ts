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

function withoutOptions(text: string, sizes: Set<string>) {
  // 괄호 안의 옵션과 앞뒤 옵션만 제거합니다. 메뉴명 안의 단어는 보존합니다.
  const words = text.normalize('NFKC').replace(/[()[\]]/g, ' ').trim().split(/\s+/);
  const options = new Set([...sizes, 'ice', 'iced', 'hot', '아이스', '핫', '따뜻한']);
  while (words.length > 1 && options.has(normalize(words[0]))) words.shift();
  while (words.length > 1 && options.has(normalize(words[words.length - 1]))) words.pop();
  return normalize(words.join(' '));
}

export async function matchReceiptMenus(draft: ReturnType<typeof parseReceipt>) {
  const storeKey = normalize(draft.storeName);
  if (!storeKey || !draft.items.some(item => normalize(item.menuName))) return draft;

  const [cafes] = await pool.execute<CafeRow[]>('SELECT CAST(cafe_id AS CHAR) AS id, name FROM cafes');
  const stores = cafes.filter(cafe => normalize(cafe.name) === storeKey);
  if (stores.length !== 1) return draft;

  const [cafe] = stores;
  const [menus] = await pool.execute<MenuRow[]>(`SELECT DISTINCT CAST(m.menu_id AS CHAR) AS id, m.standard_name AS name, p.size
    FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
    WHERE p.cafe_id=? AND p.sale_status='ON_SALE'`, [cafe.id]);
  const candidates = matchNames(menus, cafe.name);
  const sizes = new Set(menus.map(menu => normalize(menu.size)).filter(Boolean));

  return {
    ...draft,
    items: draft.items.map(item => {
      const name = item.menuName.normalize('NFKC').replace(/^\s*\[(?:포장|매장)\]\s*/, '');
      const matches = candidates.get(normalize(name)) ?? candidates.get(withoutOptions(name, sizes));
      if (matches?.size !== 1) return item;
      const [[matchedMenuId, standardMenuName]] = matches;
      return { ...item, matchedMenuId, standardMenuName };
    }),
  };
}

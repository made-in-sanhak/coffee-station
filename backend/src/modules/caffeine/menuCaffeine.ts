// Shared by queries using p = menu_prices, m = menus and n = menu_option_caffeine.
export const menuCaffeineMgSql = `CAST(CASE WHEN n.caffeine_present = 0 THEN 0
  WHEN n.price_id IS NOT NULL THEN n.caffeine_mg
  ELSE CASE UPPER(TRIM(p.size))
  WHEN 'LARGE' THEN m.caffeine_large_mg
  WHEN 'REGULAR' THEN m.caffeine_regular_mg
  WHEN '기본' THEN m.caffeine_regular_mg
END END AS DOUBLE)`;

export function caffeinePresence(value: unknown): boolean | null {
  if (value === 1) return true;
  if (value === 0) return false;
  return null;
}

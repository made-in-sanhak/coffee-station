// Shared by queries using p = menu_prices, m = menus and n = menu_option_caffeine.
export const menuCaffeineMgSql = `CAST(CASE WHEN n.price_id IS NOT NULL THEN n.caffeine_mg
  ELSE CASE UPPER(TRIM(p.size))
  WHEN 'LARGE' THEN m.caffeine_large_mg
  WHEN 'REGULAR' THEN m.caffeine_regular_mg
  WHEN '기본' THEN m.caffeine_regular_mg
END END AS DOUBLE)`;

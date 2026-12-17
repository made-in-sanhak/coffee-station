// p = menu_prices, m = menus, n = menu_option_caffeine인 모든 조회에서 공유합니다.
// 저장값이 없는 Made_In_Sanhak 기본 커피만 참고 기준값으로 보완합니다.
// 실제 옵션값(0 포함)과 다른 매장의 함량은 변경하지 않습니다.
const madeInSanhakCaffeineSql = `CASE WHEN p.cafe_id = 990101
  AND EXISTS (SELECT 1 FROM cafes caffeine_cafe
    WHERE caffeine_cafe.cafe_id = p.cafe_id AND BINARY caffeine_cafe.name = BINARY 'Made_In_Sanhak')
  AND UPPER(TRIM(p.size)) IN ('REGULAR', '기본')
  AND UPPER(TRIM(p.option_name)) IN ('HOT', 'ICE')
  AND COALESCE(m.is_decaf, 0) = 0
  THEN CASE TRIM(m.standard_name)
    WHEN '아메리카노' THEN 126
    WHEN '개발용 아메리카노' THEN 126
    WHEN '카페라떼' THEN 126
    WHEN '에스프레소' THEN 63
  END
END`;

export const menuCaffeineMgSql = `CAST(CASE WHEN n.caffeine_present = 0 THEN 0
  WHEN n.price_id IS NOT NULL THEN COALESCE(n.caffeine_mg, ${madeInSanhakCaffeineSql})
  ELSE COALESCE(CASE UPPER(TRIM(p.size))
    WHEN 'LARGE' THEN m.caffeine_large_mg
    WHEN 'REGULAR' THEN m.caffeine_regular_mg
    WHEN '기본' THEN m.caffeine_regular_mg
  END, ${madeInSanhakCaffeineSql})
END AS DOUBLE)`;

export function caffeinePresence(value: unknown): boolean | null {
  if (value === 1) return true;
  if (value === 0) return false;
  return null;
}

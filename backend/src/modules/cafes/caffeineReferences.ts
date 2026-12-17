import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { pool } from '../../config/db';
import { menuCaffeineMgSql } from '../caffeine/menuCaffeine';

// 참고 레시피는 일반 caffeineMg와 섭취량·코치 계산에 절대 사용하지 않습니다.
export const referenceCaffeineMgSql = `CAST(CASE WHEN p.cafe_id = 990101
  AND EXISTS (SELECT 1 FROM cafes caffeine_cafe
    WHERE caffeine_cafe.cafe_id=p.cafe_id AND BINARY caffeine_cafe.name=BINARY 'Made_In_Sanhak')
  AND n.price_id IS NULL AND (${menuCaffeineMgSql}) IS NULL
  AND UPPER(TRIM(p.size)) IN ('REGULAR','기본')
  AND UPPER(TRIM(p.option_name)) IN ('HOT','ICE')
  AND COALESCE(m.is_decaf,0)=0
  THEN CASE TRIM(m.standard_name)
    WHEN '아메리카노' THEN 126
    WHEN '개발용 아메리카노' THEN 126
    WHEN '카페라떼' THEN 126
    WHEN '에스프레소' THEN 63
  END
END AS DOUBLE)`;

export async function getCafeCaffeineReferences(cafeId: unknown) {
  if (typeof cafeId !== 'string' || !/^\d{1,19}$/.test(cafeId))
    throw new AppError(404, '매장을 찾을 수 없습니다.');
  const [cafes] = await pool.execute<RowDataPacket[]>('SELECT cafe_id FROM cafes WHERE cafe_id=?', [cafeId]);
  if (!cafes.length) throw new AppError(404, '매장을 찾을 수 없습니다.');
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT CAST(p.price_id AS CHAR) AS id,
    m.standard_name AS name,p.size,p.option_name AS temperature,
    ${referenceCaffeineMgSql} AS reference_mg
    FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
    LEFT JOIN menu_option_caffeine n ON n.price_id=p.price_id
    WHERE p.cafe_id=? AND p.sale_status<>'DELETED' ORDER BY p.price_id`, [cafeId]);
  return rows.filter(row => typeof row.reference_mg === 'number').map(row => ({
    menuId: String(row.id), name: String(row.name), size: String(row.size),
    temperature: String(row.temperature), referenceCaffeineMg: row.reference_mg as number,
    basis: 'REFERENCE_RECIPE' as const, measured: false,
  }));
}

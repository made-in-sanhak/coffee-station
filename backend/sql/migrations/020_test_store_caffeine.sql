-- 사용자가 지정한 테스트 매장 기준값. 실측 영양정보가 아닙니다.
-- 정확한 기존 옵션 ID·매장·메뉴·온도·사이즈가 모두 일치할 때 한 번 등록합니다.
-- 옵션 영양 행은 NULL이어도 보존합니다. 옵션 행이 없고 메뉴 기본 함량도 없을 때만 등록합니다.
INSERT INTO menu_option_caffeine(price_id,caffeine_mg,verified_at)
SELECT p.price_id, target.mg, CURRENT_DATE
FROM menu_prices p
JOIN cafes c ON c.cafe_id=p.cafe_id
JOIN menus m ON m.menu_id=p.menu_id
JOIN (
  SELECT 53130023913113 AS price_id, '아메리카노' AS name, 'HOT' AS temperature, 126 AS mg
  UNION ALL SELECT 133380769460077, '아메리카노', 'ICE', 126
  UNION ALL SELECT 86211899913106, '카페라떼', 'HOT', 126
  UNION ALL SELECT 52762201556517, '에스프레소', 'HOT', 63
) target ON target.price_id=p.price_id
LEFT JOIN menu_option_caffeine n ON n.price_id=p.price_id
WHERE p.cafe_id=990101 AND BINARY c.name=BINARY 'Made_In_Sanhak'
  AND BINARY m.standard_name=BINARY target.name AND COALESCE(m.is_decaf,0)=0
  AND BINARY p.size=BINARY 'Regular' AND BINARY p.option_name=BINARY target.temperature
  AND p.sale_status<>'DELETED'
  AND n.price_id IS NULL AND m.caffeine_regular_mg IS NULL
ON DUPLICATE KEY UPDATE price_id=menu_option_caffeine.price_id;
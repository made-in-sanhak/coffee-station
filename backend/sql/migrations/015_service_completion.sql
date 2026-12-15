-- 운영/개발 공통. 기존 주문·인증 기록을 삭제하지 않고 연결과 예약을 추가합니다.
-- 초 단위 DATETIME 반올림으로 인증 직후 집계에서 잠시 빠지는 것을 막습니다.
ALTER TABLE receipts MODIFY confirmed_at DATETIME(3) NULL;
SET @add_discount=IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='commerce_orders' AND column_name='coupon_discount')=0,
 'ALTER TABLE commerce_orders ADD COLUMN coupon_discount INT NOT NULL DEFAULT 0','SELECT 1');
PREPARE discount_statement FROM @add_discount;
EXECUTE discount_statement;
DEALLOCATE PREPARE discount_statement;
-- 011의 total=quantity*unit_price 제약만 할인 포함 제약으로 교체합니다.
SET @old_amount_check=(SELECT tc.CONSTRAINT_NAME FROM information_schema.table_constraints tc
 JOIN information_schema.check_constraints cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
 WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME='commerce_orders' AND tc.CONSTRAINT_TYPE='CHECK'
 AND REGEXP_REPLACE(cc.CHECK_CLAUSE,'[`[:space:]()]','')='total=quantity*unit_price' LIMIT 1);
SET @drop_amount_check=IF(@old_amount_check IS NULL,'SELECT 1',CONCAT('ALTER TABLE commerce_orders DROP CHECK `',REPLACE(@old_amount_check,'`','``'),'`'));
PREPARE amount_statement FROM @drop_amount_check;
EXECUTE amount_statement;
DEALLOCATE PREPARE amount_statement;
SET @add_amount_check=IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='commerce_orders' AND CONSTRAINT_NAME='chk_order_coupon_total')=0,
 'ALTER TABLE commerce_orders ADD CONSTRAINT chk_order_coupon_total CHECK(coupon_discount>=0 AND total>0 AND total=quantity*unit_price-coupon_discount)','SELECT 1');
PREPARE amount_statement FROM @add_amount_check;
EXECUTE amount_statement;
DEALLOCATE PREPARE amount_statement;
CREATE TABLE IF NOT EXISTS receipt_cafes (
  receipt_id CHAR(36) NOT NULL PRIMARY KEY,
  cafe_id BIGINT NOT NULL,
  KEY idx_receipt_cafe (cafe_id),
  FOREIGN KEY (receipt_id) REFERENCES receipts(receipt_id) ON DELETE CASCADE,
  FOREIGN KEY (cafe_id) REFERENCES cafes(cafe_id)
) ENGINE=InnoDB;
-- 과거 기록은 매장명이 정확히 일치하고 그 이름의 매장이 하나뿐일 때만 연결합니다.
INSERT IGNORE INTO receipt_cafes(receipt_id,cafe_id)
SELECT r.receipt_id,MIN(c.cafe_id) FROM receipts r JOIN cafes c ON c.name=r.store_name_raw
GROUP BY r.receipt_id HAVING COUNT(*)=1;
-- 커뮤니티 테이블은 utf8mb4를 명시해 DB 기본 collation과 다를 수 있습니다.
SELECT CHARACTER_SET_NAME,COLLATION_NAME INTO @review_charset,@review_collation
FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_reviews' AND column_name='id';
SET @review_receipts_sql=CONCAT('CREATE TABLE IF NOT EXISTS review_receipts (
  review_id VARCHAR(64) CHARACTER SET ',@review_charset,' COLLATE ',@review_collation,' NOT NULL PRIMARY KEY,
  receipt_id CHAR(36) NOT NULL,
  UNIQUE KEY uk_review_receipt (receipt_id),
  FOREIGN KEY (review_id) REFERENCES community_reviews(id) ON DELETE CASCADE,
  FOREIGN KEY (receipt_id) REFERENCES receipts(receipt_id)
) ENGINE=InnoDB');
PREPARE review_receipts_statement FROM @review_receipts_sql;
EXECUTE review_receipts_statement;
DEALLOCATE PREPARE review_receipts_statement;
CREATE TABLE IF NOT EXISTS commerce_order_discounts (
  order_id CHAR(36) NOT NULL PRIMARY KEY,
  coupon_id BIGINT NOT NULL,
  discount INT NOT NULL,
  CHECK (discount > 0),
  FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id)
) ENGINE=InnoDB;
-- 환불 완료 시에만 예약을 해제합니다. 할인 이력은 위 테이블에 보존합니다.
CREATE TABLE IF NOT EXISTS coupon_order_claims (
  coupon_id BIGINT NOT NULL PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  UNIQUE KEY uk_coupon_order (order_id),
  FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id),
  FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS notification_settings (
  user_id BIGINT NOT NULL PRIMARY KEY,
  order_alert BOOLEAN NOT NULL DEFAULT TRUE,
  coupon_alert BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

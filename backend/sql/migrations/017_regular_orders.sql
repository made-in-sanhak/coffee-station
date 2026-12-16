SET @add_regular_orders=IF((SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='commerce_orders' AND column_name='regular_cafe_id')=0,
 'ALTER TABLE commerce_orders
   MODIFY deal_id CHAR(36) NULL,
   ADD regular_cafe_id BIGINT NULL,
   ADD regular_price_id BIGINT NULL,
   ADD regular_menu_name VARCHAR(100) NULL,
   ADD regular_size VARCHAR(10) NULL,
   ADD regular_temperature VARCHAR(30) NULL,
   ADD FOREIGN KEY (regular_cafe_id) REFERENCES cafes(cafe_id),
   ADD CONSTRAINT commerce_order_source CHECK (
     (deal_id IS NOT NULL AND regular_cafe_id IS NULL) OR
     (deal_id IS NULL AND regular_cafe_id IS NOT NULL AND regular_price_id IS NOT NULL AND regular_menu_name IS NOT NULL AND stock_reserved=FALSE)
   )','SELECT 1');
PREPARE regular_orders_statement FROM @add_regular_orders;
EXECUTE regular_orders_statement;
DEALLOCATE PREPARE regular_orders_statement;

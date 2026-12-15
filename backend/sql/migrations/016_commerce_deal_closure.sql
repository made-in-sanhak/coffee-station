-- 비공개 상태와 종료 상태를 구분하고 기존 주문 이력은 보존합니다.
SET @add_closed_at=IF((SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='commerce_deals' AND column_name='closed_at')=0,
 'ALTER TABLE commerce_deals ADD COLUMN closed_at DATETIME(3) NULL','SELECT 1');
PREPARE closed_at_statement FROM @add_closed_at;
EXECUTE closed_at_statement;
DEALLOCATE PREPARE closed_at_statement;

SET @add_caffeine_present = IF((SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema = DATABASE() AND table_name = 'menu_option_caffeine' AND column_name = 'caffeine_present') = 0,
 'ALTER TABLE menu_option_caffeine
    ADD COLUMN caffeine_present BOOLEAN NULL COMMENT ''카페인 포함 여부(미확인 NULL)'',
    ADD CONSTRAINT menu_caffeine_presence_matches_amount
      CHECK (caffeine_present IS NULL OR caffeine_present IN (0, 1)
        AND (caffeine_mg IS NULL OR caffeine_present = (caffeine_mg > 0)))',
 'SELECT 1');
PREPARE caffeine_presence_statement FROM @add_caffeine_present;
EXECUTE caffeine_presence_statement;
DEALLOCATE PREPARE caffeine_presence_statement;

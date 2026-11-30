-- A row without a public source URL is an owner override, including unknown caffeine.
ALTER TABLE menu_option_caffeine
  MODIFY caffeine_mg DECIMAL(8, 3) NULL,
  MODIFY source_url VARCHAR(2048) NULL;

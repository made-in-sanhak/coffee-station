CREATE TABLE IF NOT EXISTS menu_option_caffeine (
  price_id BIGINT NOT NULL PRIMARY KEY,
  caffeine_mg DECIMAL(8, 3) NOT NULL,
  serving_ml SMALLINT UNSIGNED NULL,
  source_url VARCHAR(2048) NOT NULL,
  verified_at DATE NOT NULL,
  CHECK (caffeine_mg >= 0),
  CHECK (serving_ml IS NULL OR serving_ml > 0),
  FOREIGN KEY (price_id) REFERENCES menu_prices (price_id) ON DELETE CASCADE
) ENGINE=InnoDB;

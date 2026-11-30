-- Manual records are never receipt-verified. Keep batch keys after deletion to prevent replay.
CREATE TABLE IF NOT EXISTS purchase_batches (
 user_id BIGINT NOT NULL, request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 fingerprint CHAR(64) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,request_key), FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS user_purchases (
 id CHAR(36) PRIMARY KEY, user_id BIGINT NOT NULL, request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 cafe_id BIGINT NULL, cafe_name VARCHAR(100) NOT NULL, menu_name VARCHAR(100) NOT NULL,
 quantity INT NOT NULL, unit_price INT NOT NULL, caffeine_mg INT NULL,
 purchased_at DATETIME(3) NOT NULL, deleted_at DATETIME(3) NULL,
 INDEX purchase_user_month(user_id,deleted_at,purchased_at),
 FOREIGN KEY(user_id,request_key) REFERENCES purchase_batches(user_id,request_key) ON DELETE CASCADE,
 FOREIGN KEY(cafe_id) REFERENCES cafes(cafe_id)
) ENGINE=InnoDB;

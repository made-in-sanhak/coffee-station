CREATE TABLE IF NOT EXISTS commerce_deals (
 id CHAR(36) PRIMARY KEY, cafe_id BIGINT NOT NULL, price_id BIGINT NOT NULL,
 menu_name VARCHAR(100) NOT NULL, size VARCHAR(10) NOT NULL, temperature VARCHAR(30) NOT NULL,
 original_price INT NOT NULL, price INT NOT NULL, stock INT NOT NULL, active BOOLEAN NOT NULL,
 starts_at DATETIME(3) NOT NULL, ends_at DATETIME(3) NOT NULL, revision INT NOT NULL DEFAULT 1,
 create_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, create_hash CHAR(64) NOT NULL,
 UNIQUE KEY deal_request(cafe_id,create_key), created_at DATETIME(3) NOT NULL, INDEX deal_public(active,starts_at,ends_at), INDEX deal_cafe(cafe_id),
 FOREIGN KEY(cafe_id) REFERENCES cafes(cafe_id), FOREIGN KEY(price_id) REFERENCES menu_prices(price_id),
 CHECK(price>0 AND price<=original_price), CHECK(stock>=0), CHECK(ends_at>starts_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS commerce_orders (
 id CHAR(36) PRIMARY KEY, user_id BIGINT NOT NULL, deal_id CHAR(36) NOT NULL,
 request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, fingerprint CHAR(64) NOT NULL,
 quantity INT NOT NULL, unit_price INT NOT NULL, original_price INT NOT NULL, total INT NOT NULL,
 status VARCHAR(24) NOT NULL, stock_reserved BOOLEAN NOT NULL DEFAULT TRUE,
 pickup_code VARCHAR(12) NOT NULL, pickup_minutes INT NOT NULL, request_note VARCHAR(300) NOT NULL,
 created_at DATETIME(3) NOT NULL, expires_at DATETIME(3) NOT NULL, paid_at DATETIME(3) NULL,
 accept_deadline DATETIME(3) NULL, updated_at DATETIME(3) NOT NULL,
 UNIQUE KEY order_request(user_id,request_key), INDEX order_deal(deal_id,status), INDEX order_expire(status,expires_at,accept_deadline),
 FOREIGN KEY(user_id) REFERENCES users(user_id), FOREIGN KEY(deal_id) REFERENCES commerce_deals(id),
 CHECK(quantity BETWEEN 1 AND 20), CHECK(total=quantity*unit_price)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS commerce_payments (
 order_id CHAR(36) PRIMARY KEY, tid VARCHAR(40) NULL UNIQUE,
 state VARCHAR(24) NOT NULL, request_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL,
 callback_hash CHAR(64) NULL, payment_url TEXT NULL, pg_token VARCHAR(200) NULL,
 updated_at DATETIME(3) NOT NULL, FOREIGN KEY(order_id) REFERENCES commerce_orders(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS commerce_order_history (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, order_id CHAR(36) NOT NULL,
 status VARCHAR(24) NOT NULL, actor_id BIGINT NULL, reason VARCHAR(100) NOT NULL, created_at DATETIME(3) NOT NULL,
 FOREIGN KEY(order_id) REFERENCES commerce_orders(id), INDEX history_order(order_id,id)
) ENGINE=InnoDB;

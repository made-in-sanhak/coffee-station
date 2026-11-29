CREATE TABLE IF NOT EXISTS owner_menu_changes (
  change_id CHAR(36) NOT NULL PRIMARY KEY,
  cafe_id BIGINT NOT NULL,
  price_id BIGINT NOT NULL,
  owner_id BIGINT NOT NULL,
  action VARCHAR(16) NOT NULL,
  before_value JSON NULL,
  after_value JSON NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX owner_menu_history(cafe_id,created_at),
  FOREIGN KEY(cafe_id) REFERENCES cafes(cafe_id),
  FOREIGN KEY(price_id) REFERENCES menu_prices(price_id),
  FOREIGN KEY(owner_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS owner_price_request_resolutions (
  request_id CHAR(36) NOT NULL PRIMARY KEY,
  owner_id BIGINT NOT NULL,
  decision VARCHAR(10) NOT NULL,
  previous_price INT NOT NULL,
  resolved_price INT NOT NULL,
  resolved_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY(request_id) REFERENCES cafe_price_requests(id),
  FOREIGN KEY(owner_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

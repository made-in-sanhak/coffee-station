CREATE TABLE IF NOT EXISTS caffeine_intakes (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  consumed_on DATE NOT NULL,
  intake JSON NOT NULL,
  KEY caffeine_intakes_user_day (user_id, consumed_on),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS caffeine_intake_batches (
  user_id BIGINT NOT NULL,
  idempotency_key VARBINARY(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  intake_ids JSON NOT NULL,
  PRIMARY KEY (user_id, idempotency_key),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

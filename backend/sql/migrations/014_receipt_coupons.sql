-- 영수증 인증과 쿠폰: 서버 OCR로 읽은 영수증만 인증하고, 인증 3장마다 1,000원 쿠폰을 발급합니다.
-- 정의는 docs/erd/coffee_station_erd.sql의 receipts·coupons를 따르고, 회원이 삭제되면 함께 지웁니다.
-- 기존 테이블(user_purchases 등)은 변경하지 않습니다. 구매 기록과는 (user_id, request_key)로 연결합니다.

-- ERD와 다른 점
-- * receipt_id: 앱에 그대로 내려가므로 추측할 수 없는 UUID(CHAR(36))를 씁니다(user_purchases와 같음).
-- * ERD의 UNIQUE(cafe_id, paid_at, total_amount, transaction_ref)는 NULL이 있으면 중복을 막지 못합니다.
--   OCR 값으로 만든 dedupe_hash를 인증(CONFIRMED)할 때만 confirmed_hash에 복사하고 UNIQUE로 막습니다.
--   인증 전(PENDING) 스캔은 여러 번 있어도 되고, 같은 영수증은 계정과 관계없이 한 번만 인증됩니다.
CREATE TABLE IF NOT EXISTS receipts (
  receipt_id CHAR(36) NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  image_hash CHAR(64) NOT NULL,
  store_name_raw VARCHAR(100) NOT NULL,
  paid_at DATETIME NOT NULL,
  total_amount INT NOT NULL,
  transaction_ref VARCHAR(50) NULL,
  dedupe_hash CHAR(64) NOT NULL,
  confirmed_hash CHAR(64) NULL,
  request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at DATETIME NULL,
  UNIQUE KEY uk_receipts_confirmed (confirmed_hash),
  UNIQUE KEY uk_receipts_request (user_id, request_key),
  KEY idx_receipts_user_status (user_id, status),
  KEY idx_receipts_hash (image_hash),
  CONSTRAINT chk_receipts_amount CHECK (total_amount > 0),
  CONSTRAINT chk_receipts_status CHECK (status IN ('PENDING', 'CONFIRMED')),
  CONSTRAINT chk_receipts_confirmed CHECK (
    (status = 'CONFIRMED') = (confirmed_hash IS NOT NULL AND request_key IS NOT NULL AND confirmed_at IS NOT NULL)
  ),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS coupons (
  coupon_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  coupon_type VARCHAR(15) NOT NULL,
  cafe_id BIGINT NULL,
  title VARCHAR(50) NOT NULL,
  issue_key VARCHAR(60) NOT NULL,
  discount_type VARCHAR(10) NOT NULL,
  discount_value INT NOT NULL DEFAULT 0,
  min_spend INT NOT NULL DEFAULT 0,
  coupon_code VARCHAR(20) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  valid_until DATETIME NOT NULL,
  used_at DATETIME NULL,
  used_cafe_id BIGINT NULL,
  UNIQUE KEY uk_coupons_code (coupon_code),
  UNIQUE KEY uk_coupons_issue (issue_key),
  KEY idx_coupons_user_status (user_id, status),
  CONSTRAINT chk_coupons_type CHECK (coupon_type IN ('VERIFICATION', 'EVENT')),
  CONSTRAINT chk_coupons_discount CHECK (discount_type IN ('FIXED', 'PERCENT', 'FREE_ITEM')),
  CONSTRAINT chk_coupons_value CHECK (discount_value >= 0 AND (discount_type <> 'PERCENT' OR discount_value <= 100)),
  CONSTRAINT chk_coupons_status CHECK (status IN ('ACTIVE', 'USED')),
  CONSTRAINT chk_coupons_used CHECK ((status = 'USED') = (used_at IS NOT NULL)),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  FOREIGN KEY (cafe_id) REFERENCES cafes (cafe_id),
  FOREIGN KEY (used_cafe_id) REFERENCES cafes (cafe_id)
) ENGINE=InnoDB;

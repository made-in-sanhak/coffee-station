-- Codes are stored as SHA-256 hashes. Verification never consumes an invitation.
CREATE TABLE IF NOT EXISTS owner_invites (
  invite_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  cafe_id BIGINT NOT NULL,
  created_by BIGINT NOT NULL,
  expires_at DATETIME NOT NULL,
  used_by BIGINT NULL,
  used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX owner_invite_cafe(cafe_id),
  FOREIGN KEY(cafe_id) REFERENCES cafes(cafe_id),
  FOREIGN KEY(created_by) REFERENCES users(user_id),
  FOREIGN KEY(used_by) REFERENCES users(user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS owner_invite_attempts (
  user_id BIGINT NOT NULL PRIMARY KEY,
  failures INT NOT NULL DEFAULT 0,
  window_until DATETIME NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

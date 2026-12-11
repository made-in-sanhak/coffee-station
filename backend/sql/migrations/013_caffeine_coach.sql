-- 카페인 코치: 설정, 대화, 리포트, 알림, 푸시 토큰
-- 정의는 docs/erd/coffee_station_erd.sql을 따르고, 회원이 삭제되면 함께 지웁니다.

CREATE TABLE IF NOT EXISTS caffeine_coach_settings (
  user_id BIGINT NOT NULL PRIMARY KEY,
  daily_limit_mg INT NOT NULL DEFAULT 400,
  remaining_alert TINYINT(1) NOT NULL DEFAULT 1,
  late_alert TINYINT(1) NOT NULL DEFAULT 1,
  late_alert_time TIME NOT NULL DEFAULT '17:00:00',
  log_helper TINYINT(1) NOT NULL DEFAULT 0,
  weekly_report TINYINT(1) NOT NULL DEFAULT 1,
  quiet_start TIME NOT NULL DEFAULT '22:00:00',
  quiet_end TIME NOT NULL DEFAULT '08:00:00',
  max_alerts_per_day TINYINT NOT NULL DEFAULT 3,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_ccs_limit CHECK (daily_limit_mg IN (200, 300, 400)),
  CONSTRAINT chk_ccs_alerts CHECK (max_alerts_per_day BETWEEN 0 AND 10),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS caffeine_coach_messages (
  message_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  role VARCHAR(10) NOT NULL,
  content VARCHAR(1000) NOT NULL,
  context JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ccm_user (user_id, created_at),
  CONSTRAINT chk_ccm_role CHECK (role IN ('USER', 'COACH')),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS caffeine_reports (
  report_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  period_type VARCHAR(5) NOT NULL,
  period_start DATE NOT NULL,
  stats JSON NOT NULL,
  summary_text TEXT NULL,
  model VARCHAR(50) NULL,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_caffeine_reports_period (user_id, period_type, period_start),
  CONSTRAINT chk_cr_period CHECK (period_type IN ('WEEK', 'MONTH')),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  type VARCHAR(20) NOT NULL,
  title VARCHAR(100) NOT NULL,
  body VARCHAR(255) NULL,
  target_id BIGINT NULL,
  read_at DATETIME NULL,
  dedupe_key VARCHAR(80) NULL,
  pushed_at DATETIME NULL,
  dismissed_at DATETIME NULL,
  muted_type_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_notifications_dedupe (user_id, dedupe_key),
  KEY idx_noti_user (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS push_tokens (
  token_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  fcm_token VARCHAR(255) NOT NULL,
  platform VARCHAR(10) NOT NULL DEFAULT 'ANDROID',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  UNIQUE KEY uk_push_tokens_token (fcm_token),
  KEY idx_push_tokens_user (user_id, revoked_at),
  FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

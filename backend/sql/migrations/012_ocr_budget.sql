-- 영수증·메뉴판 OCR 공통 월별 시도 한도. 여러 인스턴스가 한 행을 잠근다.
CREATE TABLE IF NOT EXISTS ocr_monthly_budget (
  budget_month CHAR(7) PRIMARY KEY,
  call_limit INT UNSIGNED NOT NULL,
  attempted INT UNSIGNED NOT NULL DEFAULT 0,
  CHECK (call_limit BETWEEN 1 AND 100),
  CHECK (attempted <= call_limit)
) ENGINE=InnoDB;

-- 커피 주유소 ERD (2026-11-30 통합본 · 제약 복원판) · MySQL 8.4 (RDS)
-- 기존 통합본 + 점주 초대코드·국세청 인증, 카페인 섭취 기록, 카페인 코치 에이전트 테이블 반영
-- 이번 수정
--   1) v2에 있던 AUTO_INCREMENT · UNIQUE · INDEX · CHECK · FK 복원 (영수증 중복, 쿠폰 중복 발급 차단 등)
--   2) 차량 등급 제거에 맞춰 users.total_cups, users.receipt_verify_count 삭제
--      · 누적 잔수 = purchases SUM(quantity), 쿠폰 진행도 = receipts COUNT(status='CONFIRMED')
--   3) purchases: cafe_id NULL 허용, 온도·옵션·단가·멱등요청·삭제일시 추가 / price_reports.receipt_id NULL 허용
--   4) 추가: purchase_requests, api_budgets, api_call_attempts, menu_option_caffeine,
--      owner_menu_changes, order_status_histories, auth_login_flows
--   5) reviews.source(USER/GENERATED), orders 멱등키·재고선점, payments 승인 정보, refresh_tokens.session_id
-- 신규 DB용 전체 스키마입니다. 운영 DB에는 backend/sql/migrations 규칙으로 나눠 적용하세요.
SET NAMES utf8mb4;

-- =========================================================
-- 회원 · 인증
-- =========================================================

CREATE TABLE IF NOT EXISTS `users` (
	`user_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '사용자ID',
	`kakao_id`	VARCHAR(64)	NOT NULL	COMMENT '카카오회원번호',
	`nickname`	VARCHAR(30)	NOT NULL	COMMENT '닉네임',
	`profile_image_url`	VARCHAR(500)	NULL	COMMENT '프로필이미지URL',
	`role`	VARCHAR(10)	NOT NULL	DEFAULT 'USER'	COMMENT '권한(USER/OWNER/ADMIN)',
	`terms_agreed_at`	DATETIME	NOT NULL	COMMENT '약관동의일시',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '가입일시',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	`deleted_at`	DATETIME	NULL	COMMENT '탈퇴일시',
	PRIMARY KEY (`user_id`),
	UNIQUE KEY `uk_users_kakao` (`kakao_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='사용자';

CREATE TABLE IF NOT EXISTS `user_preferences` (
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`menus`	JSON	NULL	COMMENT '자주마시는메뉴목록',
	`brands`	JSON	NULL	COMMENT '선호브랜드목록',
	`tastes`	JSON	NULL	COMMENT '취향목록(산미적은/고소한 등)',
	`purposes`	JSON	NULL	COMMENT '이용목적목록',
	`sizes`	JSON	NULL	COMMENT '선호사이즈목록',
	`temperatures`	JSON	NULL	COMMENT '선호온도목록(HOT/ICE)',
	`price_max`	INT	NULL	COMMENT '최대가격(NULL=상관없음)',
	`travel_mode`	VARCHAR(5)	NOT NULL	DEFAULT 'WALK'	COMMENT '이동방식(WALK/DRIVE)',
	`travel_minutes`	INT	NOT NULL	DEFAULT 10	COMMENT '이동시간(분)',
	`order_method`	VARCHAR(20)	NULL	COMMENT '주문방식',
	`cafe_type`	VARCHAR(20)	NULL	COMMENT '선호카페유형',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='사용자취향';

CREATE TABLE IF NOT EXISTS `auth_login_flows` (
	`flow_hash`	CHAR(64)	NOT NULL	COMMENT '로그인흐름ID SHA-256해시',
	`state_hash`	CHAR(64)	NOT NULL	COMMENT '카카오 OAuth state 해시(원문저장금지)',
	`redirect_uri`	VARCHAR(2048)	NOT NULL	COMMENT '로그인 후 돌아갈 주소',
	`expires_at`	DATETIME	NOT NULL	COMMENT '만료일시(짧게, 1회용)',
	PRIMARY KEY (`flow_hash`),
	KEY `idx_alf_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카카오로그인진행상태';

CREATE TABLE IF NOT EXISTS `refresh_tokens` (
	`token_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '토큰ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`session_id`	CHAR(36)	NOT NULL	COMMENT '로그인세션ID(토큰 교체 시 유지, 세션 단위 로그아웃)',
	`token_hash`	CHAR(64)	NOT NULL	COMMENT '토큰SHA-256해시(원문저장금지)',
	`expires_at`	DATETIME	NOT NULL	COMMENT '만료일시',
	`revoked_at`	DATETIME	NULL	COMMENT '폐기일시(로그아웃·탈퇴·교체)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '발급일시',
	PRIMARY KEY (`token_id`),
	UNIQUE KEY `uk_rt_hash` (`token_hash`),
	KEY `idx_rt_user` (`user_id`, `revoked_at`),
	KEY `idx_rt_session` (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='리프레시토큰';

CREATE TABLE IF NOT EXISTS `push_tokens` (
	`token_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '푸시토큰ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`fcm_token`	VARCHAR(255)	NOT NULL	COMMENT 'FCM등록토큰',
	`platform`	VARCHAR(10)	NOT NULL	DEFAULT 'ANDROID'	COMMENT '플랫폼(ANDROID/IOS)',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '갱신일시',
	`revoked_at`	DATETIME	NULL	COMMENT '폐기일시(로그아웃·만료)',
	PRIMARY KEY (`token_id`),
	UNIQUE KEY `uk_push_tokens_token` (`fcm_token`),
	KEY `idx_push_tokens_user` (`user_id`, `revoked_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='푸시토큰';

CREATE TABLE IF NOT EXISTS `notifications` (
	`notification_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '알림ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '수신자ID',
	`type`	VARCHAR(20)	NOT NULL	COMMENT '유형(COUPON/ORDER/PRICE_REPORT/MEETUP/EVENT/CAFFEINE_LIMIT/CAFFEINE_LATE/CAFFEINE_LOG/CAFFEINE_REPORT)',
	`title`	VARCHAR(100)	NOT NULL	COMMENT '제목',
	`body`	VARCHAR(255)	NULL	COMMENT '내용',
	`target_id`	BIGINT	NULL	COMMENT '이동대상ID(유형별)',
	`read_at`	DATETIME	NULL	COMMENT '읽은일시',
	`dedupe_key`	VARCHAR(80)	NULL	COMMENT '중복방지키(예: LIMIT:2026-11-29)',
	`pushed_at`	DATETIME	NULL	COMMENT '푸시발송일시',
	`dismissed_at`	DATETIME	NULL	COMMENT '무시·닫은일시',
	`muted_type_at`	DATETIME	NULL	COMMENT '"이 알림 그만 받기" 일시',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '생성일시',
	PRIMARY KEY (`notification_id`),
	UNIQUE KEY `uk_notifications_dedupe` (`user_id`, `dedupe_key`),
	KEY `idx_noti_user` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='알림';

-- =========================================================
-- 외부 API 사용량 · 한도
-- =========================================================

CREATE TABLE IF NOT EXISTS `api_usage` (
	`api_type`	VARCHAR(20)	NOT NULL	COMMENT '종류(OCR/AI_RECOMMEND/AI_CHAT/AI_COACH/CAFFEINE_PREVIEW)',
	`usage_date`	DATE	NOT NULL	COMMENT '사용일(KST)',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`call_count`	INT	NOT NULL	DEFAULT 0	COMMENT '호출횟수',
	PRIMARY KEY (`api_type`, `usage_date`, `user_id`),
	CONSTRAINT `chk_api_usage_count` CHECK (call_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='사용자별일일API사용량';

CREATE TABLE IF NOT EXISTS `api_budgets` (
	`api_type`	VARCHAR(20)	NOT NULL	COMMENT '종류(OCR 등, 서비스 전체 한도)',
	`budget_month`	CHAR(7)	NOT NULL	COMMENT '대상월(KST, YYYY-MM)',
	`call_limit`	INT	NOT NULL	COMMENT '월한도(콘솔 무료·결제 한도에 맞춤)',
	`used_count`	INT	NOT NULL	DEFAULT 0	COMMENT '사용건수(외부 호출 전에 차감)',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`api_type`, `budget_month`),
	CONSTRAINT `chk_api_budgets_used` CHECK (used_count >= 0 AND used_count <= call_limit)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='서비스전체월간API한도';

CREATE TABLE IF NOT EXISTS `api_call_attempts` (
	`attempt_id`	CHAR(36)	NOT NULL	COMMENT '호출선점ID(UUID)',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`api_type`	VARCHAR(20)	NOT NULL	COMMENT '종류(AI_RECOMMEND/AI_CHAT 등)',
	`attempted_at`	DATETIME(3)	NOT NULL	COMMENT '선점일시',
	`expires_at`	DATETIME(3)	NOT NULL	COMMENT '선점만료일시(시간창 계산용)',
	PRIMARY KEY (`attempt_id`),
	KEY `idx_aca_window` (`user_id`, `api_type`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='API호출선점(동시요청·시간창제한)';

-- =========================================================
-- 매장 · 메뉴 · 가격
-- =========================================================

CREATE TABLE IF NOT EXISTS `brands` (
	`brand_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '브랜드ID',
	`name`	VARCHAR(50)	NOT NULL	COMMENT '브랜드명',
	`logo_key`	VARCHAR(255)	NULL	COMMENT '로고경로',
	PRIMARY KEY (`brand_id`),
	UNIQUE KEY `uk_brands_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='브랜드';

CREATE TABLE IF NOT EXISTS `cafes` (
	`cafe_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '매장ID',
	`brand_id`	BIGINT	NULL	COMMENT '브랜드ID(개인카페는 NULL)',
	`owner_id`	BIGINT	NULL	COMMENT '연결점주ID',
	`kakao_place_id`	VARCHAR(30)	NULL	COMMENT '카카오장소ID',
	`name`	VARCHAR(100)	NOT NULL	COMMENT '매장명',
	`address`	VARCHAR(255)	NOT NULL	COMMENT '주소',
	`phone`	VARCHAR(20)	NULL	COMMENT '전화번호',
	`latitude`	DECIMAL(10, 7)	NOT NULL	COMMENT '위도',
	`longitude`	DECIMAL(10, 7)	NOT NULL	COMMENT '경도',
	`has_drive_thru`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '드라이브스루여부',
	`rating_avg`	DECIMAL(2, 1)	NOT NULL	DEFAULT 0.0	COMMENT '평균평점',
	`review_count`	INT	NOT NULL	DEFAULT 0	COMMENT '리뷰수',
	`info_verified_at`	DATE	NULL	COMMENT '정보확인일',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`cafe_id`),
	UNIQUE KEY `uk_cafes_kakao` (`kakao_place_id`),
	KEY `idx_cafes_location` (`latitude`, `longitude`),
	KEY `idx_cafes_owner` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='매장';

CREATE TABLE IF NOT EXISTS `cafe_business_hours` (
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`day_of_week`	TINYINT	NOT NULL	COMMENT '요일(0=일~6=토)',
	`open_time`	TIME	NULL	COMMENT '오픈시간',
	`close_time`	TIME	NULL	COMMENT '마감시간',
	`is_closed`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '휴무여부',
	PRIMARY KEY (`cafe_id`, `day_of_week`),
	CONSTRAINT `chk_hours_dow` CHECK (day_of_week BETWEEN 0 AND 6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='매장영업시간';

CREATE TABLE IF NOT EXISTS `tags` (
	`tag_id`	INT	NOT NULL	AUTO_INCREMENT	COMMENT '태그ID',
	`name`	VARCHAR(30)	NOT NULL	COMMENT '태그명(조용함/콘센트/산미적음 등)',
	`category`	VARCHAR(20)	NOT NULL	COMMENT '분류(SPACE/TASTE/PURPOSE)',
	PRIMARY KEY (`tag_id`),
	UNIQUE KEY `uk_tags_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='특징태그';

CREATE TABLE IF NOT EXISTS `cafe_tags` (
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`tag_id`	INT	NOT NULL	COMMENT '태그ID',
	`tag_count`	INT	NOT NULL	DEFAULT 0	COMMENT '리뷰태그누적수',
	PRIMARY KEY (`cafe_id`, `tag_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='매장특징태그';

CREATE TABLE IF NOT EXISTS `favorite_cafes` (
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	PRIMARY KEY (`user_id`, `cafe_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='즐겨찾기매장';

CREATE TABLE IF NOT EXISTS `view_logs` (
	`log_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '로그ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`user_id`	BIGINT	NULL	COMMENT '사용자ID',
	`log_type`	VARCHAR(10)	NOT NULL	COMMENT '유형(DETAIL/ROUTE)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '일시',
	PRIMARY KEY (`log_id`),
	KEY `idx_logs_cafe_type_date` (`cafe_id`, `log_type`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='조회로그';

CREATE TABLE IF NOT EXISTS `menus` (
	`menu_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '메뉴ID',
	`brand_id`	BIGINT	NULL	COMMENT '브랜드ID(공통메뉴는 NULL)',
	`standard_name`	VARCHAR(100)	NOT NULL	COMMENT '표준메뉴명',
	`category`	VARCHAR(20)	NOT NULL	COMMENT '분류(COFFEE/LATTE/TEA/ETC)',
	`caffeine_regular_mg`	INT	NULL	COMMENT 'Regular카페인(mg, 옵션별 값이 없을 때 참고값)',
	`caffeine_large_mg`	INT	NULL	COMMENT 'Large카페인(mg, 옵션별 값이 없을 때 참고값)',
	`is_decaf`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '디카페인여부',
	`has_milk`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '우유포함여부',
	`caffeine_source`	VARCHAR(255)	NULL	COMMENT '카페인자료출처',
	PRIMARY KEY (`menu_id`),
	UNIQUE KEY `uk_menus_brand_name` (`brand_id`, `standard_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='메뉴';

CREATE TABLE IF NOT EXISTS `menu_prices` (
	`price_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '메뉴가격ID(옵션 단위)',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`menu_id`	BIGINT	NOT NULL	COMMENT '메뉴ID',
	`size`	VARCHAR(20)	NOT NULL	COMMENT '사이즈(표준값: REGULAR/LARGE, 팀 확정 필요)',
	`temperature`	VARCHAR(5)	NOT NULL	DEFAULT 'NONE'	COMMENT '온도(HOT/ICE/NONE)',
	`option_name`	VARCHAR(30)	NOT NULL	DEFAULT ''	COMMENT '옵션명(온도 제외)',
	`price`	INT	NOT NULL	COMMENT '가격(원)',
	`sale_status`	VARCHAR(10)	NOT NULL	DEFAULT 'ON_SALE'	COMMENT '판매상태(ON_SALE/SOLD_OUT)',
	`source`	VARCHAR(10)	NOT NULL	COMMENT '출처(OWNER/RECEIPT/COLLECTED/DEMO)',
	`price_scope`	VARCHAR(10)	NOT NULL	DEFAULT 'STORE'	COMMENT '가격기준(BRAND/STORE)',
	`owner_verified`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '점주확인여부',
	`is_new`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '신메뉴여부',
	`collected_at`	DATE	NOT NULL	COMMENT '입력일(수집·등록한 날)',
	`verified_at`	DATE	NULL	COMMENT '가격확인일(NULL=미확인)',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`price_id`),
	UNIQUE KEY `uk_mp_cafe_menu_opt` (`cafe_id`, `menu_id`, `size`, `temperature`, `option_name`),
	KEY `idx_mp_menu_price` (`menu_id`, `size`, `temperature`, `price`),
	CONSTRAINT `chk_mp_price` CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='메뉴가격';

CREATE TABLE IF NOT EXISTS `menu_option_caffeine` (
	`price_id`	BIGINT	NOT NULL	COMMENT '메뉴가격ID(사이즈·온도·옵션 단위)',
	`caffeine_mg`	DECIMAL(8, 3)	NULL	COMMENT '1잔당카페인(mg, 0=확인된0, NULL=미확인)',
	`serving_ml`	SMALLINT UNSIGNED	NULL	COMMENT '제공용량(ml)',
	`source_url`	VARCHAR(2048)	NULL	COMMENT '자료출처URL(점주입력은 NULL 가능)',
	`verified_at`	DATE	NOT NULL	COMMENT '확인일',
	PRIMARY KEY (`price_id`),
	CONSTRAINT `chk_moc_caffeine` CHECK (caffeine_mg IS NULL OR (caffeine_mg >= 0 AND caffeine_mg <= 3000))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='옵션별카페인';

CREATE TABLE IF NOT EXISTS `menu_price_histories` (
	`history_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '가격이력ID',
	`price_id`	BIGINT	NOT NULL	COMMENT '메뉴가격ID',
	`old_price`	INT	NOT NULL	COMMENT '이전가격',
	`new_price`	INT	NOT NULL	COMMENT '변경가격',
	`old_source`	VARCHAR(10)	NOT NULL	COMMENT '이전출처',
	`new_source`	VARCHAR(10)	NOT NULL	COMMENT '변경출처',
	`changed_by`	BIGINT	NULL	COMMENT '변경자ID',
	`changed_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '변경일시',
	PRIMARY KEY (`history_id`),
	KEY `idx_mph_price` (`price_id`, `changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='메뉴가격변경이력';

CREATE TABLE IF NOT EXISTS `owner_menu_changes` (
	`change_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '메뉴변경ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`price_id`	BIGINT	NULL	COMMENT '메뉴가격ID(삭제된 옵션은 이력만 남음)',
	`owner_id`	BIGINT	NOT NULL	COMMENT '변경점주ID',
	`action`	VARCHAR(16)	NOT NULL	COMMENT '동작(CREATE/UPDATE/DELETE/SOLD_OUT/ON_SALE)',
	`via`	VARCHAR(12)	NOT NULL	DEFAULT 'MANUAL'	COMMENT '경로(MANUAL/MENU_BOARD)',
	`before_value`	JSON	NULL	COMMENT '변경전값',
	`after_value`	JSON	NULL	COMMENT '변경후값',
	`created_at`	DATETIME(3)	NOT NULL	DEFAULT CURRENT_TIMESTAMP(3)	COMMENT '변경일시',
	PRIMARY KEY (`change_id`),
	KEY `idx_omc_cafe` (`cafe_id`, `created_at`),
	KEY `idx_omc_price` (`price_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='점주메뉴변경이력(메뉴판OCR포함)';

-- =========================================================
-- 점주 인증
-- =========================================================

CREATE TABLE IF NOT EXISTS `owner_invite_codes` (
	`invite_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '초대코드ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '연결할매장ID',
	`code_hash`	CHAR(64)	NOT NULL	COMMENT '코드SHA-256해시(원문저장금지)',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'ACTIVE'	COMMENT '상태(ACTIVE/USED/EXPIRED/REVOKED)',
	`expires_at`	DATETIME	NOT NULL	COMMENT '만료일시(발급+7일)',
	`issued_by`	BIGINT	NULL	COMMENT '발급관리자ID',
	`used_by`	BIGINT	NULL	COMMENT '사용자ID(사용 시)',
	`used_at`	DATETIME	NULL	COMMENT '사용일시',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '발급일시',
	PRIMARY KEY (`invite_id`),
	UNIQUE KEY `uk_owner_invite_codes_hash` (`code_hash`),
	KEY `idx_oic_cafe_status` (`cafe_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='점주초대코드';

CREATE TABLE IF NOT EXISTS `owner_invite_attempts` (
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`failed_count`	INT	NOT NULL	DEFAULT 0	COMMENT '연속실패횟수(5회 → 1시간 잠금)',
	`locked_until`	DATETIME	NULL	COMMENT '잠금해제시각',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='초대코드시도제한';

CREATE TABLE IF NOT EXISTS `owner_verifications` (
	`verification_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '점주인증ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '신청자ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`business_no`	VARCHAR(20)	NULL	COMMENT '사업자등록번호',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'REQUESTED'	COMMENT '상태(REQUESTED/APPROVED/REJECTED)',
	`reject_reason`	VARCHAR(255)	NULL	COMMENT '반려사유',
	`method`	VARCHAR(10)	NOT NULL	DEFAULT 'INVITE'	COMMENT '인증방식(INVITE/NTS)',
	`invite_id`	BIGINT	NULL	COMMENT '사용한초대코드ID(method=INVITE)',
	`representative_name`	VARCHAR(30)	NULL	COMMENT '대표자명(method=NTS)',
	`opened_on`	DATE	NULL	COMMENT '개업일자(method=NTS)',
	`nts_status`	VARCHAR(15)	NULL	COMMENT '국세청결과(MATCHED/MISMATCH/CLOSED/SUSPENDED)',
	`nts_checked_at`	DATETIME	NULL	COMMENT '국세청확인일시',
	`document_key`	VARCHAR(255)	NULL	COMMENT '사업자등록증S3경로',
	`document_delete_at`	DATETIME	NULL	COMMENT '등록증삭제예정일(심사 후 삭제)',
	`privacy_agreed_at`	DATETIME	NULL	COMMENT '개인정보수집동의일시',
	`requested_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '신청일시',
	`reviewed_at`	DATETIME	NULL	COMMENT '처리일시',
	`reviewed_by`	BIGINT	NULL	COMMENT '처리관리자ID',
	PRIMARY KEY (`verification_id`),
	UNIQUE KEY `uk_ov_invite` (`invite_id`),
	KEY `idx_ov_cafe_status` (`cafe_id`, `status`),
	KEY `idx_ov_user` (`user_id`, `status`),
	CONSTRAINT `chk_ov_method` CHECK ((method = 'INVITE' AND invite_id IS NOT NULL) OR (method = 'NTS' AND invite_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='점주인증';

-- =========================================================
-- 이벤트 · 타임딜 · 광고
-- =========================================================

CREATE TABLE IF NOT EXISTS `time_deals` (
	`deal_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '타임딜ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`price_id`	BIGINT	NOT NULL	COMMENT '대상메뉴가격ID(사이즈·온도 포함)',
	`original_price`	INT	NOT NULL	COMMENT '원가(등록시점)',
	`deal_price`	INT	NOT NULL	COMMENT '타임딜가격',
	`stock`	INT	NOT NULL	COMMENT '남은수량',
	`starts_at`	DATETIME	NOT NULL	COMMENT '시작일시',
	`ends_at`	DATETIME	NOT NULL	COMMENT '종료일시',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'ACTIVE'	COMMENT '상태(ACTIVE/ENDED/CANCELLED)',
	`created_by`	BIGINT	NOT NULL	COMMENT '등록점주ID',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	PRIMARY KEY (`deal_id`),
	KEY `idx_deals_cafe_period` (`cafe_id`, `status`, `ends_at`),
	CONSTRAINT `chk_deal_stock` CHECK (stock >= 0),
	CONSTRAINT `chk_deal_price` CHECK (deal_price >= 0 AND deal_price <= original_price),
	CONSTRAINT `chk_deal_period` CHECK (starts_at < ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='타임딜';

CREATE TABLE IF NOT EXISTS `events` (
	`event_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '이벤트ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`menu_id`	BIGINT	NULL	COMMENT '대상메뉴ID',
	`deal_id`	BIGINT	NULL	COMMENT '연결타임딜ID',
	`event_type`	VARCHAR(15)	NOT NULL	COMMENT '유형(NEW_MENU/DISCOUNT/TIME_DEAL/ETC)',
	`title`	VARCHAR(100)	NOT NULL	COMMENT '제목',
	`description`	TEXT	NULL	COMMENT '할인내용',
	`discount_rate`	INT	NULL	COMMENT '할인율(%)',
	`banner_key`	VARCHAR(255)	NULL	COMMENT '배너이미지경로',
	`source`	VARCHAR(10)	NOT NULL	COMMENT '출처(OWNER/COLLECTED)',
	`start_date`	DATE	NOT NULL	COMMENT '시작일',
	`end_date`	DATE	NOT NULL	COMMENT '종료일',
	`verified_at`	DATE	NULL	COMMENT '확인일(NULL=미확인)',
	`created_by`	BIGINT	NULL	COMMENT '등록자ID',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	PRIMARY KEY (`event_id`),
	KEY `idx_events_cafe_period` (`cafe_id`, `end_date`),
	CONSTRAINT `chk_events_period` CHECK (start_date <= end_date),
	CONSTRAINT `chk_events_rate` CHECK (discount_rate IS NULL OR discount_rate BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='이벤트';

CREATE TABLE IF NOT EXISTS `ad_requests` (
	`ad_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '광고신청ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`requested_by`	BIGINT	NOT NULL	COMMENT '신청점주ID',
	`event_id`	BIGINT	NULL	COMMENT '강조이벤트ID',
	`ad_slot`	VARCHAR(20)	NOT NULL	COMMENT '광고영역(MAP_TOP/LIST_TOP/EVENT_HIGHLIGHT)',
	`start_date`	DATE	NOT NULL	COMMENT '노출시작일',
	`end_date`	DATE	NOT NULL	COMMENT '노출종료일',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'REQUESTED'	COMMENT '상태(REQUESTED/ACTIVE/ENDED/REJECTED)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '신청일시',
	PRIMARY KEY (`ad_id`),
	KEY `idx_ads_slot_period` (`ad_slot`, `start_date`, `end_date`),
	CONSTRAINT `chk_ads_period` CHECK (start_date <= end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='광고신청';

-- =========================================================
-- 영수증 · 구매 · 쿠폰
-- =========================================================

CREATE TABLE IF NOT EXISTS `receipts` (
	`receipt_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '영수증ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`cafe_id`	BIGINT	NULL	COMMENT '매칭매장ID(미매칭시 NULL→REVIEW_REQUIRED)',
	`input_method`	VARCHAR(10)	NOT NULL	COMMENT '입력방식(CAMERA/ALBUM/MANUAL)',
	`image_key`	VARCHAR(255)	NULL	COMMENT 'S3이미지경로',
	`image_hash`	CHAR(64)	NULL	COMMENT '이미지해시(중복검사)',
	`store_name_raw`	VARCHAR(100)	NULL	COMMENT 'OCR매장명',
	`paid_at`	DATETIME	NOT NULL	COMMENT '결제일시',
	`total_amount`	INT	NOT NULL	COMMENT '결제금액',
	`transaction_ref`	VARCHAR(50)	NULL	COMMENT '거래식별정보(승인번호 등, 수기입력은 NULL 가능)',
	`status`	VARCHAR(20)	NOT NULL	DEFAULT 'PENDING'	COMMENT '처리상태(PENDING/CONFIRMED/REVIEW_REQUIRED/REJECTED) · 쿠폰인증·진행도는 CONFIRMED만 COUNT',
	`image_delete_at`	DATETIME	NULL	COMMENT '이미지삭제예정일',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	PRIMARY KEY (`receipt_id`),
	UNIQUE KEY `uk_receipts_dup` (`cafe_id`, `paid_at`, `total_amount`, `transaction_ref`),
	KEY `idx_receipts_hash` (`image_hash`),
	KEY `idx_receipts_user` (`user_id`, `paid_at`),
	KEY `idx_receipts_user_status` (`user_id`, `status`),
	CONSTRAINT `chk_receipts_amount` CHECK (total_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='영수증';

CREATE TABLE IF NOT EXISTS `purchase_requests` (
	`request_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '저장요청ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`idempotency_key`	VARCHAR(64)	NOT NULL	COMMENT '멱등키',
	`request_hash`	CHAR(64)	NOT NULL	COMMENT '요청본문해시(같은 키 다른 입력 → 409)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '요청일시',
	PRIMARY KEY (`request_id`),
	UNIQUE KEY `uk_purchase_requests_key` (`user_id`, `idempotency_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='구매저장요청(중복저장방지)';

CREATE TABLE IF NOT EXISTS `purchases` (
	`purchase_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '구매ID',
	`request_id`	BIGINT	NULL	COMMENT '저장요청ID(영수증·수기 저장, 앱주문은 NULL)',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`cafe_id`	BIGINT	NULL	COMMENT '매장ID(OCR 미매칭은 NULL, 매장명은 receipts.store_name_raw)',
	`receipt_id`	BIGINT	NULL	COMMENT '영수증ID(영수증·수기입력)',
	`order_id`	BIGINT	NULL	COMMENT '주문ID(앱주문)',
	`menu_id`	BIGINT	NULL	COMMENT '매칭메뉴ID',
	`menu_name_raw`	VARCHAR(100)	NOT NULL	COMMENT '영수증메뉴명(옵션 줄은 합쳐서 기록, 예: 아메리카노 + 샷 추가)',
	`size`	VARCHAR(20)	NULL	COMMENT '사이즈',
	`temperature`	VARCHAR(5)	NOT NULL	DEFAULT 'NONE'	COMMENT '온도(HOT/ICE/NONE)',
	`option_name`	VARCHAR(30)	NOT NULL	DEFAULT ''	COMMENT '옵션명(샷추가·시럽 등, 별도 잔으로 세지 않음)',
	`unit_price`	INT	NOT NULL	COMMENT '1잔단가(옵션 포함)',
	`quantity`	INT	NOT NULL	DEFAULT 1	COMMENT '수량(잔)',
	`amount`	INT	NOT NULL	COMMENT '금액',
	`match_status`	VARCHAR(12)	NOT NULL	COMMENT '매칭상태(MATCHED/NEEDS_CHECK)',
	`caffeine_mg`	DECIMAL(8, 3)	NULL	COMMENT '카페인(mg, 미매칭은 NULL)',
	`purchased_at`	DATETIME	NOT NULL	COMMENT '구매일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`purchase_id`),
	KEY `idx_purchases_user_date` (`user_id`, `purchased_at`),
	KEY `idx_purchases_receipt` (`receipt_id`),
	KEY `idx_purchases_order` (`order_id`),
	CONSTRAINT `chk_purchases_origin` CHECK (receipt_id IS NOT NULL OR order_id IS NOT NULL),
	CONSTRAINT `chk_purchases_qty` CHECK (quantity > 0 AND unit_price >= 0 AND amount = unit_price * quantity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='구매';

CREATE TABLE IF NOT EXISTS `price_reports` (
	`report_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '가격제보ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '제보자ID',
	`receipt_id`	BIGINT	NULL	COMMENT '근거영수증ID(없으면 메모로 제보)',
	`price_id`	BIGINT	NOT NULL	COMMENT '메뉴가격ID',
	`old_price`	INT	NOT NULL	COMMENT '기존가격',
	`reported_price`	INT	NOT NULL	COMMENT '제보가격',
	`note`	VARCHAR(255)	NULL	COMMENT '메모',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'PENDING'	COMMENT '상태(PENDING/APPLIED/REJECTED)',
	`processed_by`	BIGINT	NULL	COMMENT '처리점주ID',
	`processed_at`	DATETIME	NULL	COMMENT '처리일시',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '제보일시',
	PRIMARY KEY (`report_id`),
	KEY `idx_pr_price_status` (`price_id`, `status`),
	CONSTRAINT `chk_pr_price` CHECK (reported_price >= 0),
	CONSTRAINT `chk_pr_evidence` CHECK (receipt_id IS NOT NULL OR note IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='가격제보';

CREATE TABLE IF NOT EXISTS `coupons` (
	`coupon_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '쿠폰ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`coupon_type`	VARCHAR(15)	NOT NULL	COMMENT '종류(VERIFICATION/EVENT)',
	`event_id`	BIGINT	NULL	COMMENT '이벤트ID(이벤트쿠폰)',
	`cafe_id`	BIGINT	NULL	COMMENT '사용처매장ID(NULL=전체)',
	`title`	VARCHAR(50)	NOT NULL	COMMENT '쿠폰명',
	`issue_key`	VARCHAR(60)	NOT NULL	COMMENT '발급키(중복발급방지, 예: RECEIPT:{user_id}:{n번째} / EVENT:{event_id}:{user_id})',
	`discount_type`	VARCHAR(10)	NOT NULL	COMMENT '할인방식(FIXED/PERCENT/FREE_ITEM)',
	`discount_value`	INT	NOT NULL	DEFAULT 0	COMMENT '할인값(원 또는 %)',
	`min_spend`	INT	NOT NULL	DEFAULT 0	COMMENT '최소주문금액',
	`coupon_code`	VARCHAR(20)	NOT NULL	COMMENT '쿠폰번호(바코드)',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'ACTIVE'	COMMENT '상태(ACTIVE/USED/EXPIRED)',
	`issued_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '발급일시',
	`valid_until`	DATETIME	NOT NULL	COMMENT '유효기간',
	`used_at`	DATETIME	NULL	COMMENT '사용일시',
	`used_cafe_id`	BIGINT	NULL	COMMENT '사용매장ID',
	PRIMARY KEY (`coupon_id`),
	UNIQUE KEY `uk_coupons_code` (`coupon_code`),
	UNIQUE KEY `uk_coupons_issue` (`issue_key`),
	KEY `idx_coupons_user_status` (`user_id`, `status`),
	CONSTRAINT `chk_coupons_value` CHECK (discount_value >= 0 AND (discount_type <> 'PERCENT' OR discount_value <= 100)),
	CONSTRAINT `chk_coupons_used` CHECK ((status = 'USED') = (used_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='쿠폰';

-- =========================================================
-- 타임딜 주문 · 결제
-- =========================================================

CREATE TABLE IF NOT EXISTS `orders` (
	`order_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '주문ID',
	`order_no`	VARCHAR(30)	NOT NULL	COMMENT '주문번호(카카오페이 partner_order_id)',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`deal_id`	BIGINT	NULL	COMMENT '타임딜ID',
	`coupon_id`	BIGINT	NULL	COMMENT '사용쿠폰ID',
	`idempotency_key`	VARCHAR(64)	NOT NULL	COMMENT '주문생성멱등키(재시도 시 같은 주문 반환)',
	`request_hash`	CHAR(64)	NOT NULL	COMMENT '요청본문해시(같은 키 다른 입력 → 409)',
	`pickup_no`	VARCHAR(10)	NULL	COMMENT '픽업번호(A-142)',
	`pickup_option`	VARCHAR(10)	NOT NULL	COMMENT '픽업시간옵션(MIN10/MIN20/MIN30)',
	`pickup_at`	DATETIME	NULL	COMMENT '픽업예정시각',
	`request_note`	VARCHAR(200)	NULL	COMMENT '요청사항',
	`original_amount`	INT	NOT NULL	COMMENT '상품금액',
	`deal_discount`	INT	NOT NULL	DEFAULT 0	COMMENT '타임딜할인금액',
	`coupon_discount`	INT	NOT NULL	DEFAULT 0	COMMENT '쿠폰할인금액',
	`total_amount`	INT	NOT NULL	COMMENT '최종결제금액(서버계산값)',
	`stock_reserved`	TINYINT(1)	NOT NULL	DEFAULT 1	COMMENT '타임딜재고선점여부(만료·취소 시 0으로 되돌림)',
	`status`	VARCHAR(20)	NOT NULL	DEFAULT 'PENDING_PAYMENT'	COMMENT '주문상태(PENDING_PAYMENT/PAID/ACCEPTED/READY/PICKED_UP/REJECTED/CANCELLED/FAILED/EXPIRED)',
	`price_locked_until`	DATETIME	NOT NULL	COMMENT '가격유지만료시각',
	`accept_deadline`	DATETIME	NULL	COMMENT '매장수락기한(결제 후)',
	`cancel_reason`	VARCHAR(100)	NULL	COMMENT '취소사유',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '주문일시',
	`paid_at`	DATETIME	NULL	COMMENT '결제완료일시',
	`accepted_at`	DATETIME	NULL	COMMENT '매장수락일시',
	`completed_at`	DATETIME	NULL	COMMENT '픽업완료일시',
	`canceled_at`	DATETIME	NULL	COMMENT '취소일시',
	PRIMARY KEY (`order_id`),
	UNIQUE KEY `uk_orders_no` (`order_no`),
	UNIQUE KEY `uk_orders_request` (`user_id`, `idempotency_key`),
	KEY `idx_orders_user` (`user_id`, `created_at`),
	KEY `idx_orders_cafe_status` (`cafe_id`, `status`, `created_at`),
	KEY `idx_orders_deal_status` (`deal_id`, `status`),
	KEY `idx_orders_expire` (`status`, `price_locked_until`),
	CONSTRAINT `chk_orders_amount` CHECK (total_amount = original_amount - deal_discount - coupon_discount AND total_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='주문';

CREATE TABLE IF NOT EXISTS `order_items` (
	`order_item_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '주문상세ID',
	`order_id`	BIGINT	NOT NULL	COMMENT '주문ID',
	`menu_id`	BIGINT	NULL	COMMENT '메뉴ID',
	`item_name`	VARCHAR(100)	NOT NULL	COMMENT '주문당시메뉴명',
	`size`	VARCHAR(20)	NULL	COMMENT '사이즈',
	`temperature`	VARCHAR(5)	NOT NULL	DEFAULT 'NONE'	COMMENT '온도(HOT/ICE/NONE)',
	`option_name`	VARCHAR(30)	NOT NULL	DEFAULT ''	COMMENT '옵션명',
	`unit_price`	INT	NOT NULL	COMMENT '단가',
	`quantity`	INT	NOT NULL	DEFAULT 1	COMMENT '수량',
	`amount`	INT	NOT NULL	COMMENT '금액',
	PRIMARY KEY (`order_item_id`),
	KEY `idx_order_items_order` (`order_id`),
	CONSTRAINT `chk_oi_qty` CHECK (quantity > 0 AND amount = unit_price * quantity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='주문상세';

CREATE TABLE IF NOT EXISTS `order_status_histories` (
	`history_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '상태이력ID',
	`order_id`	BIGINT	NOT NULL	COMMENT '주문ID',
	`status`	VARCHAR(20)	NOT NULL	COMMENT '바뀐상태',
	`actor_id`	BIGINT	NULL	COMMENT '변경자ID(NULL=시스템: 만료·결제콜백)',
	`reason`	VARCHAR(100)	NOT NULL	COMMENT '사유',
	`created_at`	DATETIME(3)	NOT NULL	DEFAULT CURRENT_TIMESTAMP(3)	COMMENT '변경일시',
	PRIMARY KEY (`history_id`),
	KEY `idx_osh_order` (`order_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='주문상태변경이력';

CREATE TABLE IF NOT EXISTS `payments` (
	`payment_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '결제ID',
	`order_id`	BIGINT	NOT NULL	COMMENT '주문ID',
	`provider`	VARCHAR(10)	NOT NULL	DEFAULT 'KAKAOPAY'	COMMENT '결제사',
	`tid`	VARCHAR(30)	NOT NULL	COMMENT '결제사거래ID',
	`amount`	INT	NOT NULL	COMMENT '결제요청금액',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'READY'	COMMENT '결제상태(READY/APPROVED/CANCELLED/FAILED)',
	`method_type`	VARCHAR(10)	NULL	COMMENT '결제수단유형(MONEY/CARD)',
	`pg_token`	VARCHAR(200)	NULL	COMMENT '승인요청토큰(승인 처리 후 비움)',
	`callback_hash`	CHAR(64)	NULL	COMMENT '승인콜백해시(같은 콜백 중복 처리 방지)',
	`cancel_amount`	INT	NOT NULL	DEFAULT 0	COMMENT '취소금액',
	`fail_reason`	VARCHAR(255)	NULL	COMMENT '실패사유',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '요청일시',
	`approved_at`	DATETIME	NULL	COMMENT '승인일시',
	`canceled_at`	DATETIME	NULL	COMMENT '취소일시',
	PRIMARY KEY (`payment_id`),
	UNIQUE KEY `uk_payments_tid` (`tid`),
	UNIQUE KEY `uk_payments_callback` (`callback_hash`),
	KEY `idx_payments_order` (`order_id`),
	CONSTRAINT `chk_payments_amount` CHECK (amount >= 0 AND cancel_amount BETWEEN 0 AND amount)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='결제';

-- =========================================================
-- 리뷰 · 커뮤니티 · 모임
-- =========================================================

CREATE TABLE IF NOT EXISTS `reviews` (
	`review_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '리뷰ID',
	`user_id`	BIGINT	NULL	COMMENT '작성자ID(source=GENERATED는 NULL)',
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`receipt_id`	BIGINT	NULL	COMMENT '영수증ID',
	`source`	VARCHAR(10)	NOT NULL	DEFAULT 'USER'	COMMENT '출처(USER/GENERATED=시연용 AI 예시, 화면에 구분 표시)',
	`author_nickname`	VARCHAR(30)	NULL	COMMENT '표시이름(GENERATED용, USER는 users.nickname)',
	`rating`	TINYINT	NOT NULL	COMMENT '별점(1~5)',
	`content`	TEXT	NULL	COMMENT '내용',
	`is_receipt_verified`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '영수증인증여부',
	`like_count`	INT	NOT NULL	DEFAULT 0	COMMENT '좋아요수',
	`comment_count`	INT	NOT NULL	DEFAULT 0	COMMENT '댓글수',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'VISIBLE'	COMMENT '상태(VISIBLE/HIDDEN)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '작성일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`review_id`),
	UNIQUE KEY `uk_reviews_receipt` (`receipt_id`),
	KEY `idx_reviews_cafe` (`cafe_id`, `created_at`),
	KEY `idx_reviews_user` (`user_id`, `created_at`),
	CONSTRAINT `chk_reviews_rating` CHECK (rating BETWEEN 1 AND 5),
	CONSTRAINT `chk_reviews_source` CHECK ((source = 'USER' AND user_id IS NOT NULL) OR (source = 'GENERATED' AND user_id IS NULL AND author_nickname IS NOT NULL AND receipt_id IS NULL AND is_receipt_verified = 0)),
	CONSTRAINT `chk_reviews_verified` CHECK (is_receipt_verified = 0 OR receipt_id IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='리뷰';

CREATE TABLE IF NOT EXISTS `review_photos` (
	`photo_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '리뷰사진ID',
	`review_id`	BIGINT	NOT NULL	COMMENT '리뷰ID',
	`image_key`	VARCHAR(255)	NOT NULL	COMMENT 'S3이미지경로',
	`sort_order`	TINYINT	NOT NULL	DEFAULT 0	COMMENT '정렬순서',
	PRIMARY KEY (`photo_id`),
	UNIQUE KEY `uk_review_photos_order` (`review_id`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='리뷰사진';

CREATE TABLE IF NOT EXISTS `review_tags` (
	`review_id`	BIGINT	NOT NULL	COMMENT '리뷰ID',
	`tag_id`	INT	NOT NULL	COMMENT '태그ID',
	PRIMARY KEY (`review_id`, `tag_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='리뷰특징태그';

CREATE TABLE IF NOT EXISTS `review_summaries` (
	`cafe_id`	BIGINT	NOT NULL	COMMENT '매장ID',
	`summary`	TEXT	NOT NULL	COMMENT '요약문',
	`review_count`	INT	NOT NULL	COMMENT '근거리뷰수',
	`model`	VARCHAR(50)	NOT NULL	COMMENT '생성모델',
	`generated_at`	DATETIME	NOT NULL	COMMENT '생성일시',
	PRIMARY KEY (`cafe_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='리뷰AI요약';

CREATE TABLE IF NOT EXISTS `posts` (
	`post_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '게시글ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '작성자ID',
	`cafe_id`	BIGINT	NULL	COMMENT '관련매장ID',
	`post_type`	VARCHAR(10)	NOT NULL	COMMENT '유형(NEW_MENU/QUESTION)',
	`content`	TEXT	NOT NULL	COMMENT '내용',
	`like_count`	INT	NOT NULL	DEFAULT 0	COMMENT '좋아요수',
	`comment_count`	INT	NOT NULL	DEFAULT 0	COMMENT '댓글수',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '작성일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`post_id`),
	KEY `idx_posts_type_date` (`post_type`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='게시글';

CREATE TABLE IF NOT EXISTS `post_photos` (
	`photo_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '게시글사진ID',
	`post_id`	BIGINT	NOT NULL	COMMENT '게시글ID',
	`image_key`	VARCHAR(255)	NOT NULL	COMMENT 'S3이미지경로',
	`sort_order`	TINYINT	NOT NULL	DEFAULT 0	COMMENT '정렬순서',
	PRIMARY KEY (`photo_id`),
	UNIQUE KEY `uk_post_photos_order` (`post_id`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='게시글사진';

CREATE TABLE IF NOT EXISTS `comments` (
	`comment_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '댓글ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '작성자ID',
	`post_id`	BIGINT	NULL	COMMENT '게시글ID(리뷰ID와 둘 중 하나만)',
	`review_id`	BIGINT	NULL	COMMENT '리뷰ID(게시글ID와 둘 중 하나만)',
	`content`	VARCHAR(500)	NOT NULL	COMMENT '내용',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '작성일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`comment_id`),
	KEY `idx_comments_post` (`post_id`, `created_at`),
	KEY `idx_comments_review` (`review_id`, `created_at`),
	CONSTRAINT `chk_comments_target` CHECK ((post_id IS NULL) <> (review_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='댓글';

CREATE TABLE IF NOT EXISTS `likes` (
	`like_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '좋아요ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`post_id`	BIGINT	NULL	COMMENT '게시글ID(리뷰ID와 둘 중 하나만)',
	`review_id`	BIGINT	NULL	COMMENT '리뷰ID(게시글ID와 둘 중 하나만)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '일시',
	PRIMARY KEY (`like_id`),
	UNIQUE KEY `uk_likes_post` (`user_id`, `post_id`),
	UNIQUE KEY `uk_likes_review` (`user_id`, `review_id`),
	CONSTRAINT `chk_likes_target` CHECK ((post_id IS NULL) <> (review_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='좋아요';

CREATE TABLE IF NOT EXISTS `meetups` (
	`meetup_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '모임ID',
	`host_id`	BIGINT	NOT NULL	COMMENT '주최자ID',
	`cafe_id`	BIGINT	NULL	COMMENT '모임매장ID',
	`title`	VARCHAR(100)	NOT NULL	COMMENT '제목',
	`description`	TEXT	NULL	COMMENT '소개',
	`category`	VARCHAR(20)	NOT NULL	COMMENT '분류',
	`place_name`	VARCHAR(100)	NOT NULL	COMMENT '장소명',
	`address`	VARCHAR(255)	NULL	COMMENT '주소',
	`latitude`	DECIMAL(10, 7)	NULL	COMMENT '위도',
	`longitude`	DECIMAL(10, 7)	NULL	COMMENT '경도',
	`starts_at`	DATETIME	NOT NULL	COMMENT '모임일시',
	`capacity`	INT	NOT NULL	COMMENT '정원',
	`member_count`	INT	NOT NULL	DEFAULT 1	COMMENT '참여인원(주최자 포함)',
	`status`	VARCHAR(10)	NOT NULL	DEFAULT 'OPEN'	COMMENT '상태(OPEN/CLOSED/CANCELLED)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '생성일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`meetup_id`),
	KEY `idx_meetups_starts` (`status`, `starts_at`),
	CONSTRAINT `chk_meetups_capacity` CHECK (capacity > 0 AND member_count BETWEEN 1 AND capacity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='커피모임';

CREATE TABLE IF NOT EXISTS `meetup_members` (
	`meetup_id`	BIGINT	NOT NULL	COMMENT '모임ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`joined_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '참여일시',
	PRIMARY KEY (`meetup_id`, `user_id`),
	KEY `idx_meetup_members_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='모임참여자';

CREATE TABLE IF NOT EXISTS `meetup_messages` (
	`message_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '메시지ID',
	`meetup_id`	BIGINT	NOT NULL	COMMENT '모임ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '작성자ID',
	`content`	VARCHAR(500)	NOT NULL	COMMENT '내용',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '작성일시',
	PRIMARY KEY (`message_id`),
	KEY `idx_mm_meetup` (`meetup_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='모임대화';

-- =========================================================
-- 카페인 기록 · 코치
-- =========================================================

CREATE TABLE IF NOT EXISTS `caffeine_intake_requests` (
	`request_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '저장요청ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`idempotency_key`	VARCHAR(64)	NOT NULL	COMMENT '멱등키',
	`request_hash`	CHAR(64)	NOT NULL	COMMENT '요청본문해시(같은 키 다른 입력 → 409)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '요청일시',
	PRIMARY KEY (`request_id`),
	UNIQUE KEY `uk_caffeine_intake_requests_key` (`user_id`, `idempotency_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카페인기록저장요청';

CREATE TABLE IF NOT EXISTS `caffeine_intakes` (
	`intake_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '섭취기록ID',
	`request_id`	BIGINT	NOT NULL	COMMENT '저장요청ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`source`	VARCHAR(20)	NOT NULL	COMMENT '출처(MANUAL/NATURAL_LANGUAGE/ORDER/RECEIPT)',
	`menu_name`	VARCHAR(100)	NOT NULL	COMMENT '기록명(사용자 확인 / 주문은 주문상품명)',
	`price_id`	BIGINT	NULL	COMMENT '메뉴옵션ID(API의 menuId)',
	`order_id`	BIGINT	NULL	COMMENT '주문ID(source=ORDER)',
	`receipt_id`	BIGINT	NULL	COMMENT '영수증ID(source=RECEIPT)',
	`quantity`	INT	NOT NULL	COMMENT '실제마신양(잔·캔)',
	`label_caffeine_mg`	DECIMAL(8, 3)	NULL	COMMENT '사용자입력제품표기함량(1잔당)',
	`caffeine_mg`	DECIMAL(8, 3)	NULL	COMMENT '저장당시1잔당함량(0=확인된0, NULL=미확인)',
	`total_caffeine_mg`	DECIMAL(12, 3)	NULL	COMMENT 'caffeine_mg×quantity(미확인 NULL)',
	`consumed_at`	DATETIME	NOT NULL	COMMENT '섭취시각',
	`consumed_date`	DATE	NOT NULL	COMMENT '섭취일(Asia/Seoul 기준, 일일합계용)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '등록일시',
	`deleted_at`	DATETIME	NULL	COMMENT '삭제일시',
	PRIMARY KEY (`intake_id`),
	KEY `idx_caffeine_intakes_daily` (`user_id`, `consumed_date`),
	KEY `idx_caffeine_intakes_order` (`order_id`),
	KEY `idx_caffeine_intakes_receipt` (`receipt_id`),
	CONSTRAINT `chk_ci_quantity` CHECK (quantity > 0),
	CONSTRAINT `chk_ci_total` CHECK ((caffeine_mg IS NULL AND total_caffeine_mg IS NULL) OR (caffeine_mg IS NOT NULL AND total_caffeine_mg IS NOT NULL AND total_caffeine_mg = caffeine_mg * quantity)),
	CONSTRAINT `chk_ci_source` CHECK ((source = 'ORDER') = (order_id IS NOT NULL) AND (source = 'RECEIPT') = (receipt_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카페인섭취기록';

CREATE TABLE IF NOT EXISTS `caffeine_coach_settings` (
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`daily_limit_mg`	INT	NOT NULL	DEFAULT 400	COMMENT '내하루기준(400/300/200)',
	`remaining_alert`	TINYINT(1)	NOT NULL	DEFAULT 1	COMMENT '남은여유량알림(기준 80%)',
	`late_alert`	TINYINT(1)	NOT NULL	DEFAULT 1	COMMENT '늦은시간알림',
	`late_alert_time`	TIME	NOT NULL	DEFAULT '17:00:00'	COMMENT '늦은시간기준시각',
	`log_helper`	TINYINT(1)	NOT NULL	DEFAULT 0	COMMENT '기록도우미알림',
	`weekly_report`	TINYINT(1)	NOT NULL	DEFAULT 1	COMMENT '주간리포트알림',
	`quiet_start`	TIME	NOT NULL	DEFAULT '22:00:00'	COMMENT '방해금지시작',
	`quiet_end`	TIME	NOT NULL	DEFAULT '08:00:00'	COMMENT '방해금지종료',
	`max_alerts_per_day`	TINYINT	NOT NULL	DEFAULT 3	COMMENT '하루최대알림수',
	`updated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP	COMMENT '수정일시',
	PRIMARY KEY (`user_id`),
	CONSTRAINT `chk_ccs_limit` CHECK (daily_limit_mg IN (200, 300, 400)),
	CONSTRAINT `chk_ccs_alerts` CHECK (max_alerts_per_day BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카페인코치설정';

CREATE TABLE IF NOT EXISTS `caffeine_reports` (
	`report_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '리포트ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`period_type`	VARCHAR(5)	NOT NULL	COMMENT '기간(WEEK/MONTH)',
	`period_start`	DATE	NOT NULL	COMMENT '기간시작일',
	`stats`	JSON	NOT NULL	COMMENT '서버계산값(평균·초과일·요일/시간대별·미확인건수)',
	`summary_text`	TEXT	NULL	COMMENT '코치문장(AI, 숫자 검증 통과분)',
	`model`	VARCHAR(50)	NULL	COMMENT '문장생성모델(NULL=템플릿)',
	`generated_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '생성일시',
	PRIMARY KEY (`report_id`),
	UNIQUE KEY `uk_caffeine_reports_period` (`user_id`, `period_type`, `period_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카페인리포트';

CREATE TABLE IF NOT EXISTS `caffeine_coach_messages` (
	`message_id`	BIGINT	NOT NULL	AUTO_INCREMENT	COMMENT '메시지ID',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자ID',
	`role`	VARCHAR(10)	NOT NULL	COMMENT '발화자(USER/COACH)',
	`content`	VARCHAR(1000)	NOT NULL	COMMENT '내용',
	`context`	JSON	NULL	COMMENT '답변근거(오늘합계·여유량·추천price_id)',
	`created_at`	DATETIME	NOT NULL	DEFAULT CURRENT_TIMESTAMP	COMMENT '작성일시',
	PRIMARY KEY (`message_id`),
	KEY `idx_ccm_user` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='카페인코치대화';

-- =========================================================
-- 외래키
-- =========================================================

-- 회원 · 인증
ALTER TABLE `user_preferences` ADD CONSTRAINT `fk_user_preferences_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `fk_refresh_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `push_tokens` ADD CONSTRAINT `fk_push_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `notifications` ADD CONSTRAINT `fk_notifications_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `api_usage` ADD CONSTRAINT `fk_api_usage_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `api_call_attempts` ADD CONSTRAINT `fk_api_call_attempts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);

-- 매장 · 메뉴 · 가격
ALTER TABLE `cafes` ADD CONSTRAINT `fk_cafes_brand_id` FOREIGN KEY (`brand_id`) REFERENCES `brands` (`brand_id`);
ALTER TABLE `cafes` ADD CONSTRAINT `fk_cafes_owner_id` FOREIGN KEY (`owner_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `cafe_business_hours` ADD CONSTRAINT `fk_cafe_business_hours_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `cafe_tags` ADD CONSTRAINT `fk_cafe_tags_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `cafe_tags` ADD CONSTRAINT `fk_cafe_tags_tag_id` FOREIGN KEY (`tag_id`) REFERENCES `tags` (`tag_id`);
ALTER TABLE `favorite_cafes` ADD CONSTRAINT `fk_favorite_cafes_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `favorite_cafes` ADD CONSTRAINT `fk_favorite_cafes_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `view_logs` ADD CONSTRAINT `fk_view_logs_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `view_logs` ADD CONSTRAINT `fk_view_logs_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `menus` ADD CONSTRAINT `fk_menus_brand_id` FOREIGN KEY (`brand_id`) REFERENCES `brands` (`brand_id`);
ALTER TABLE `menu_prices` ADD CONSTRAINT `fk_menu_prices_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `menu_prices` ADD CONSTRAINT `fk_menu_prices_menu_id` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`);
ALTER TABLE `menu_option_caffeine` ADD CONSTRAINT `fk_menu_option_caffeine_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`);
ALTER TABLE `menu_price_histories` ADD CONSTRAINT `fk_menu_price_histories_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`);
ALTER TABLE `menu_price_histories` ADD CONSTRAINT `fk_menu_price_histories_changed_by` FOREIGN KEY (`changed_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `owner_menu_changes` ADD CONSTRAINT `fk_owner_menu_changes_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `owner_menu_changes` ADD CONSTRAINT `fk_owner_menu_changes_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`) ON DELETE SET NULL;
ALTER TABLE `owner_menu_changes` ADD CONSTRAINT `fk_owner_menu_changes_owner_id` FOREIGN KEY (`owner_id`) REFERENCES `users` (`user_id`);

-- 점주 인증
ALTER TABLE `owner_invite_codes` ADD CONSTRAINT `fk_owner_invite_codes_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `owner_invite_codes` ADD CONSTRAINT `fk_owner_invite_codes_issued_by` FOREIGN KEY (`issued_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `owner_invite_codes` ADD CONSTRAINT `fk_owner_invite_codes_used_by` FOREIGN KEY (`used_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `owner_invite_attempts` ADD CONSTRAINT `fk_owner_invite_attempts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `owner_verifications` ADD CONSTRAINT `fk_owner_verifications_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `owner_verifications` ADD CONSTRAINT `fk_owner_verifications_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `owner_verifications` ADD CONSTRAINT `fk_owner_verifications_invite_id` FOREIGN KEY (`invite_id`) REFERENCES `owner_invite_codes` (`invite_id`);
ALTER TABLE `owner_verifications` ADD CONSTRAINT `fk_owner_verifications_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`user_id`);

-- 이벤트 · 타임딜 · 광고
ALTER TABLE `time_deals` ADD CONSTRAINT `fk_time_deals_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `time_deals` ADD CONSTRAINT `fk_time_deals_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`);
ALTER TABLE `time_deals` ADD CONSTRAINT `fk_time_deals_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `events` ADD CONSTRAINT `fk_events_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `events` ADD CONSTRAINT `fk_events_menu_id` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`);
ALTER TABLE `events` ADD CONSTRAINT `fk_events_deal_id` FOREIGN KEY (`deal_id`) REFERENCES `time_deals` (`deal_id`);
ALTER TABLE `events` ADD CONSTRAINT `fk_events_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `ad_requests` ADD CONSTRAINT `fk_ad_requests_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `ad_requests` ADD CONSTRAINT `fk_ad_requests_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `ad_requests` ADD CONSTRAINT `fk_ad_requests_event_id` FOREIGN KEY (`event_id`) REFERENCES `events` (`event_id`);

-- 영수증 · 구매 · 쿠폰
ALTER TABLE `receipts` ADD CONSTRAINT `fk_receipts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `receipts` ADD CONSTRAINT `fk_receipts_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `purchase_requests` ADD CONSTRAINT `fk_purchase_requests_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_request_id` FOREIGN KEY (`request_id`) REFERENCES `purchase_requests` (`request_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_receipt_id` FOREIGN KEY (`receipt_id`) REFERENCES `receipts` (`receipt_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_order_id` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`);
ALTER TABLE `purchases` ADD CONSTRAINT `fk_purchases_menu_id` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`);
ALTER TABLE `price_reports` ADD CONSTRAINT `fk_price_reports_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `price_reports` ADD CONSTRAINT `fk_price_reports_receipt_id` FOREIGN KEY (`receipt_id`) REFERENCES `receipts` (`receipt_id`);
ALTER TABLE `price_reports` ADD CONSTRAINT `fk_price_reports_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`);
ALTER TABLE `price_reports` ADD CONSTRAINT `fk_price_reports_processed_by` FOREIGN KEY (`processed_by`) REFERENCES `users` (`user_id`);
ALTER TABLE `coupons` ADD CONSTRAINT `fk_coupons_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `coupons` ADD CONSTRAINT `fk_coupons_event_id` FOREIGN KEY (`event_id`) REFERENCES `events` (`event_id`);
ALTER TABLE `coupons` ADD CONSTRAINT `fk_coupons_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `coupons` ADD CONSTRAINT `fk_coupons_used_cafe_id` FOREIGN KEY (`used_cafe_id`) REFERENCES `cafes` (`cafe_id`);

-- 주문 · 결제
ALTER TABLE `orders` ADD CONSTRAINT `fk_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `orders` ADD CONSTRAINT `fk_orders_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `orders` ADD CONSTRAINT `fk_orders_deal_id` FOREIGN KEY (`deal_id`) REFERENCES `time_deals` (`deal_id`);
ALTER TABLE `orders` ADD CONSTRAINT `fk_orders_coupon_id` FOREIGN KEY (`coupon_id`) REFERENCES `coupons` (`coupon_id`);
ALTER TABLE `order_items` ADD CONSTRAINT `fk_order_items_order_id` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`);
ALTER TABLE `order_items` ADD CONSTRAINT `fk_order_items_menu_id` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`menu_id`);
ALTER TABLE `order_status_histories` ADD CONSTRAINT `fk_order_status_histories_order_id` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`);
ALTER TABLE `order_status_histories` ADD CONSTRAINT `fk_order_status_histories_actor_id` FOREIGN KEY (`actor_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `payments` ADD CONSTRAINT `fk_payments_order_id` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`);

-- 리뷰 · 커뮤니티 · 모임
ALTER TABLE `reviews` ADD CONSTRAINT `fk_reviews_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `reviews` ADD CONSTRAINT `fk_reviews_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `reviews` ADD CONSTRAINT `fk_reviews_receipt_id` FOREIGN KEY (`receipt_id`) REFERENCES `receipts` (`receipt_id`);
ALTER TABLE `review_photos` ADD CONSTRAINT `fk_review_photos_review_id` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`review_id`);
ALTER TABLE `review_tags` ADD CONSTRAINT `fk_review_tags_review_id` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`review_id`);
ALTER TABLE `review_tags` ADD CONSTRAINT `fk_review_tags_tag_id` FOREIGN KEY (`tag_id`) REFERENCES `tags` (`tag_id`);
ALTER TABLE `review_summaries` ADD CONSTRAINT `fk_review_summaries_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `posts` ADD CONSTRAINT `fk_posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `posts` ADD CONSTRAINT `fk_posts_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `post_photos` ADD CONSTRAINT `fk_post_photos_post_id` FOREIGN KEY (`post_id`) REFERENCES `posts` (`post_id`);
ALTER TABLE `comments` ADD CONSTRAINT `fk_comments_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `comments` ADD CONSTRAINT `fk_comments_post_id` FOREIGN KEY (`post_id`) REFERENCES `posts` (`post_id`);
ALTER TABLE `comments` ADD CONSTRAINT `fk_comments_review_id` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`review_id`);
ALTER TABLE `likes` ADD CONSTRAINT `fk_likes_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `likes` ADD CONSTRAINT `fk_likes_post_id` FOREIGN KEY (`post_id`) REFERENCES `posts` (`post_id`);
ALTER TABLE `likes` ADD CONSTRAINT `fk_likes_review_id` FOREIGN KEY (`review_id`) REFERENCES `reviews` (`review_id`);
ALTER TABLE `meetups` ADD CONSTRAINT `fk_meetups_host_id` FOREIGN KEY (`host_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `meetups` ADD CONSTRAINT `fk_meetups_cafe_id` FOREIGN KEY (`cafe_id`) REFERENCES `cafes` (`cafe_id`);
ALTER TABLE `meetup_members` ADD CONSTRAINT `fk_meetup_members_meetup_id` FOREIGN KEY (`meetup_id`) REFERENCES `meetups` (`meetup_id`);
ALTER TABLE `meetup_members` ADD CONSTRAINT `fk_meetup_members_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `meetup_messages` ADD CONSTRAINT `fk_meetup_messages_meetup_id` FOREIGN KEY (`meetup_id`) REFERENCES `meetups` (`meetup_id`);
ALTER TABLE `meetup_messages` ADD CONSTRAINT `fk_meetup_messages_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);

-- 카페인 기록 · 코치
ALTER TABLE `caffeine_intake_requests` ADD CONSTRAINT `fk_caffeine_intake_requests_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `caffeine_intakes` ADD CONSTRAINT `fk_caffeine_intakes_request_id` FOREIGN KEY (`request_id`) REFERENCES `caffeine_intake_requests` (`request_id`);
ALTER TABLE `caffeine_intakes` ADD CONSTRAINT `fk_caffeine_intakes_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `caffeine_intakes` ADD CONSTRAINT `fk_caffeine_intakes_price_id` FOREIGN KEY (`price_id`) REFERENCES `menu_prices` (`price_id`);
ALTER TABLE `caffeine_intakes` ADD CONSTRAINT `fk_caffeine_intakes_order_id` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`);
ALTER TABLE `caffeine_intakes` ADD CONSTRAINT `fk_caffeine_intakes_receipt_id` FOREIGN KEY (`receipt_id`) REFERENCES `receipts` (`receipt_id`);
ALTER TABLE `caffeine_coach_settings` ADD CONSTRAINT `fk_caffeine_coach_settings_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `caffeine_reports` ADD CONSTRAINT `fk_caffeine_reports_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
ALTER TABLE `caffeine_coach_messages` ADD CONSTRAINT `fk_caffeine_coach_messages_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`);
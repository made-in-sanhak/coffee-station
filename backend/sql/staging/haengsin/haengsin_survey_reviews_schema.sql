-- 수업 시연용 행신역 매장 리뷰 조회 테이블 (MySQL 8.4).
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS haengsin_survey_reviews (
    review_key BINARY(32) NOT NULL,
    source_group ENUM('seed', 'collected') NOT NULL,
    seed_cafe_id BIGINT NULL,
    cafe_name VARCHAR(100) NOT NULL,
    review_text TEXT NOT NULL,
    PRIMARY KEY (review_key),
    KEY ix_haengsin_review_name (cafe_name),
    KEY ix_haengsin_review_seed_cafe (seed_cafe_id),
    CONSTRAINT chk_haengsin_review_seed_id CHECK (
        (source_group = 'seed' AND seed_cafe_id IS NOT NULL)
        OR (source_group = 'collected' AND seed_cafe_id IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

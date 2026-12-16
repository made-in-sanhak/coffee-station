SET @add_review_deleted_at=IF((SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='community_reviews' AND column_name='deleted_at')=0,
 'ALTER TABLE community_reviews ADD COLUMN deleted_at TIMESTAMP(3) NULL','SELECT 1');
PREPARE review_deletion_statement FROM @add_review_deleted_at;
EXECUTE review_deletion_statement;
DEALLOCATE PREPARE review_deletion_statement;

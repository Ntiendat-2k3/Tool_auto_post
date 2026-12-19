-- Bỏ nhóm trang (bước 1/2): chép quy tắc và kho của nhóm xuống từng trang để
-- quy tắc/kho hiệu lực của mọi trang giữ nguyên, rồi xoá dữ liệu thuộc nhóm.
-- Quy tắc: chỉ chép quy tắc nhóm đang bật; trang có dòng riêng đang tắt thì
-- ghi đè (trước đây trang đó thực tế dùng quy tắc nhóm).
INSERT INTO "schedule_rules" ("owner_type", "owner_id", "rule", "enabled")
SELECT 'page', p."id", r."rule", true
FROM "pages" p
JOIN "schedule_rules" r
  ON r."owner_type" = 'group' AND r."owner_id" = p."group_id"::text AND r."enabled" = true
WHERE p."group_id" IS NOT NULL
ON CONFLICT ("owner_type", "owner_id") DO UPDATE
  SET "rule" = EXCLUDED."rule", "enabled" = true, "updated_at" = now()
  WHERE "schedule_rules"."enabled" = false;
--> statement-breakpoint
-- Kho: trang chưa có dòng gán riêng cho kind đó thì nhận bản sao của nhóm.
INSERT INTO "pool_assignments" (
  "owner_type", "owner_id", "kind", "pool_id", "mode", "link_pool_id",
  "comment_count", "image_mode", "image_pool_id", "image_count"
)
SELECT 'page', p."id", a."kind", a."pool_id", a."mode", a."link_pool_id",
  a."comment_count", a."image_mode", a."image_pool_id", a."image_count"
FROM "pages" p
JOIN "pool_assignments" a
  ON a."owner_type" = 'group' AND a."owner_id" = p."group_id"::text
WHERE p."group_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "schedule_rules" WHERE "owner_type" = 'group';
--> statement-breakpoint
DELETE FROM "pool_assignments" WHERE "owner_type" = 'group';
--> statement-breakpoint
UPDATE "bio_batches" SET "scope" = 'pages' WHERE "scope" = 'group';

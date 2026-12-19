-- Quy tắc và kho hiệu lực của mỗi trang khi còn nhóm (trang → nhóm → chung).
SELECT p."id",
  COALESCE(
    (SELECT r."rule" FROM "schedule_rules" r WHERE r."owner_type" = 'page' AND r."owner_id" = p."id" AND r."enabled"),
    (SELECT r."rule" FROM "schedule_rules" r WHERE r."owner_type" = 'group' AND r."owner_id" = p."group_id"::text AND r."enabled"),
    (SELECT s."value"::jsonb FROM "settings" s WHERE s."key" = 'default_rule')
  ) AS rule,
  (SELECT json_agg(x ORDER BY x."kind") FROM (
    SELECT k."kind", COALESCE(
      (SELECT to_jsonb(a) - 'owner_type' - 'owner_id' FROM "pool_assignments" a WHERE a."owner_type" = 'page' AND a."owner_id" = p."id" AND a."kind" = k."kind"),
      (SELECT to_jsonb(a) - 'owner_type' - 'owner_id' FROM "pool_assignments" a WHERE a."owner_type" = 'group' AND a."owner_id" = p."group_id"::text AND a."kind" = k."kind")
    ) AS assignment
    FROM (VALUES ('caption'), ('comment'), ('link')) AS k("kind")
  ) x) AS pools
FROM "pages" p
WHERE p."removed_at" IS NULL
ORDER BY p."id";

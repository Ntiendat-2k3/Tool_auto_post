-- Chuyển khung giờ cũ (page_slots) sang quy tắc hẹn lịch: mỗi trang một dòng fixed_slots.
-- Giữ nguyên bảng page_slots, sẽ xoá bằng migration riêng sau.
INSERT INTO "schedule_rules" ("owner_type", "owner_id", "rule", "enabled")
SELECT
  'page',
  s."page_id",
  jsonb_build_object(
    'type', 'fixed_slots',
    'slots', jsonb_agg(
      jsonb_build_object('timeOfDay', s."time_of_day", 'weekdays', to_jsonb(s."weekdays"))
      ORDER BY s."time_of_day", s."id"
    ),
    'firstPostImmediately', false,
    'quietHours', false
  ),
  true
FROM "page_slots" s
GROUP BY s."page_id"
ON CONFLICT ("owner_type", "owner_id") DO NOTHING;

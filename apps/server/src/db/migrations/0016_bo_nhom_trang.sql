-- Bỏ nhóm trang (bước 2/2): xoá khoá ngoại, cột group_id và bảng page_groups.
ALTER TABLE "bio_batches" DROP CONSTRAINT "bio_batches_group_id_page_groups_id_fk";--> statement-breakpoint
ALTER TABLE "pages" DROP CONSTRAINT "pages_group_id_page_groups_id_fk";--> statement-breakpoint
ALTER TABLE "bio_batches" DROP COLUMN "group_id";--> statement-breakpoint
ALTER TABLE "pages" DROP COLUMN "group_id";--> statement-breakpoint
ALTER TABLE "video_imports" DROP COLUMN "group_id";--> statement-breakpoint
DROP TABLE "page_groups";

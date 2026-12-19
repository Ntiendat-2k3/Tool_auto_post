ALTER TABLE "media" ADD COLUMN "removed_from_library_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_imports" ADD COLUMN "removed_at" timestamp with time zone;
ALTER TABLE "fb_post_stats" ADD COLUMN "kind" text DEFAULT 'text' NOT NULL;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "video_id" text;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "length_sec" real;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "viewers" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "plays" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "replays" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "follows_gained" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "view_time_ms" bigint;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "avg_watch_ms" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "views_3s" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "views_60s" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "retention" jsonb;
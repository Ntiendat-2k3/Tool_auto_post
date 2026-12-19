ALTER TABLE "fb_post_stats" ADD COLUMN "views_from_followers" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "views_from_non_followers" integer;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "views_by_distribution" jsonb;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "view_time_by_age_gender" jsonb;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "view_time_by_country" jsonb;
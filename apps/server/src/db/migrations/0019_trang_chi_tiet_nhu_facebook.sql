CREATE TABLE "fb_post_snapshots" (
	"post_id" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"views" integer,
	"viewers" integer,
	CONSTRAINT "fb_post_snapshots_post_id_at_pk" PRIMARY KEY("post_id","at")
);
--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "reactions_by_type" jsonb;--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD COLUMN "clicks" integer;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD COLUMN "views_3s" integer;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD COLUMN "view_time_ms" bigint;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD COLUMN "views_30s" integer;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD COLUMN "views_from_followers" integer;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD COLUMN "views_from_non_followers" integer;--> statement-breakpoint
ALTER TABLE "fb_post_snapshots" ADD CONSTRAINT "fb_post_snapshots_post_id_fb_post_stats_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."fb_post_stats"("id") ON DELETE cascade ON UPDATE no action;
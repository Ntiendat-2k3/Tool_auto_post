CREATE TABLE "fb_post_stats" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"created_time" timestamp with time zone NOT NULL,
	"message" text,
	"picture" text,
	"permalink" text,
	"views" integer,
	"reactions" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"shares" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_stats_daily" (
	"page_id" text NOT NULL,
	"day" date NOT NULL,
	"followers" integer,
	"views" integer,
	"reach" integer,
	"engagements" integer,
	"new_follows" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_stats_daily_page_id_day_pk" PRIMARY KEY("page_id","day")
);
--> statement-breakpoint
CREATE TABLE "page_stats_sync" (
	"page_id" text PRIMARY KEY NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "fb_post_stats" ADD CONSTRAINT "fb_post_stats_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD CONSTRAINT "page_stats_daily_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_stats_sync" ADD CONSTRAINT "page_stats_sync_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fb_post_stats_page_created_idx" ON "fb_post_stats" USING btree ("page_id","created_time");
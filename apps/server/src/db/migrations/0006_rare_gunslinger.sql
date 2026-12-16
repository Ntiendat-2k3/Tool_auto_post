CREATE TABLE "post_target_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_id" uuid NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"media_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"fb_comment_id" text,
	"posted_at" timestamp with time zone,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "comment_count" integer;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "image_mode" text;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "image_pool_id" uuid;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "image_count" integer;--> statement-breakpoint
ALTER TABLE "pool_items" ADD COLUMN "media_id" uuid;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "comments" jsonb;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "source_filename" text;--> statement-breakpoint
ALTER TABLE "post_target_comments" ADD CONSTRAINT "post_target_comments_target_id_post_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."post_targets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_target_comments" ADD CONSTRAINT "post_target_comments_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_target_comments_target_order_idx" ON "post_target_comments" USING btree ("target_id","order_index");--> statement-breakpoint
CREATE INDEX "post_target_comments_media_idx" ON "post_target_comments" USING btree ("media_id");--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD CONSTRAINT "pool_assignments_image_pool_id_content_pools_id_fk" FOREIGN KEY ("image_pool_id") REFERENCES "public"."content_pools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pool_items" ADD CONSTRAINT "pool_items_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pool_items_media_idx" ON "pool_items" USING btree ("media_id");--> statement-breakpoint
UPDATE "pool_assignments" pa
SET
  "mode" = COALESCE(cp."strategy", 'random'),
  "comment_count" = CASE
    WHEN COALESCE(cp."strategy", 'random') = 'random' THEN COALESCE(pa."comment_count", 1)
    ELSE pa."comment_count"
  END
FROM "content_pools" cp
WHERE pa."pool_id" = cp."id"
  AND pa."kind" = 'comment'
  AND pa."pool_id" IS NOT NULL
  AND pa."mode" IS NULL;--> statement-breakpoint
INSERT INTO "post_target_comments" ("target_id", "order_index", "text", "status", "posted_at")
SELECT
	pt."id",
	0,
	pt."rendered_comment",
	CASE
		WHEN pt."status" = 'published' AND pt."comment_due_at" IS NULL AND pt."comment_warning" IS NULL THEN 'posted'
		WHEN pt."status" = 'published' AND pt."comment_warning" IS NOT NULL THEN 'failed'
		WHEN pt."status" = 'cancelled' THEN 'cancelled'
		ELSE 'pending'
	END,
	CASE
		WHEN pt."status" = 'published' AND pt."comment_due_at" IS NULL AND pt."comment_warning" IS NULL THEN pt."published_at"
		ELSE NULL
	END
FROM "post_targets" pt
WHERE pt."rendered_comment" IS NOT NULL
	AND pt."rendered_comment" <> ''
	AND NOT EXISTS (
		SELECT 1 FROM "post_target_comments" c WHERE c."target_id" = pt."id"
	);

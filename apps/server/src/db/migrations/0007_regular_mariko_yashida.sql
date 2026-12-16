CREATE TABLE "bio_batch_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"page_id" text NOT NULL,
	"page_name" text NOT NULL,
	"previous_about" text,
	"next_about" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bio_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"group_id" uuid,
	"mode" text NOT NULL,
	"pool_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"total_count" integer NOT NULL,
	"done_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"undone_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "bio_batch_items" ADD CONSTRAINT "bio_batch_items_batch_id_bio_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."bio_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bio_batch_items" ADD CONSTRAINT "bio_batch_items_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bio_batches" ADD CONSTRAINT "bio_batches_group_id_page_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."page_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bio_batches" ADD CONSTRAINT "bio_batches_pool_id_content_pools_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."content_pools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bio_batch_items_batch_idx" ON "bio_batch_items" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "bio_batch_items_page_idx" ON "bio_batch_items" USING btree ("page_id");
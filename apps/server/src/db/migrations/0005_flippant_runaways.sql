ALTER TABLE "pool_assignments" ALTER COLUMN "pool_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "content_pools" ADD COLUMN "strategy" text DEFAULT 'random' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_pools" ADD COLUMN "linked_link_pool_id" uuid;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD COLUMN "link_pool_id" uuid;--> statement-breakpoint
ALTER TABLE "pool_items" ADD COLUMN "seq" integer;--> statement-breakpoint
ALTER TABLE "content_pools" ADD CONSTRAINT "content_pools_linked_link_pool_id_content_pools_id_fk" FOREIGN KEY ("linked_link_pool_id") REFERENCES "public"."content_pools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pool_assignments" ADD CONSTRAINT "pool_assignments_link_pool_id_content_pools_id_fk" FOREIGN KEY ("link_pool_id") REFERENCES "public"."content_pools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pool_items_pool_seq_uidx" ON "pool_items" USING btree ("pool_id","seq") WHERE "pool_items"."seq" is not null;--> statement-breakpoint
UPDATE "pool_assignments" SET "mode" = 'random' WHERE "kind" = 'caption' AND "pool_id" IS NOT NULL AND "mode" IS NULL;
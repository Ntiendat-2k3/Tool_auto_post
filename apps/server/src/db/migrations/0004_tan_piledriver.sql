ALTER TABLE "page_slots" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "page_slots" CASCADE;--> statement-breakpoint
ALTER TABLE "media" ALTER COLUMN "path" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "deleted_at" timestamp with time zone;
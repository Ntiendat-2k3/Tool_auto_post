CREATE TABLE "video_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sha256" text NOT NULL,
	"filename" text NOT NULL,
	"folder" text NOT NULL,
	"original_filename" text NOT NULL,
	"original_folder" text NOT NULL,
	"source_path" text NOT NULL,
	"path" text NOT NULL,
	"media_id" uuid,
	"page_id" text,
	"group_id" uuid,
	"kind" text NOT NULL,
	"caption" text,
	"caption_source" text,
	"reason" text,
	"stage" text NOT NULL,
	"lease" uuid NOT NULL,
	"lease_expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_imports_sha256_unique" UNIQUE("sha256"),
	CONSTRAINT "video_imports_media_id_unique" UNIQUE("media_id")
);
--> statement-breakpoint
ALTER TABLE "video_imports" ADD CONSTRAINT "video_imports_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_imports_created_id_idx" ON "video_imports" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "video_imports_lease_idx" ON "video_imports" USING btree ("stage","lease_expires_at");
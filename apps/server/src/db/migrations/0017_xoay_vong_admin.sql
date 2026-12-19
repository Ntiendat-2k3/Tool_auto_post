CREATE TABLE "fb_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"user_token" text,
	"status" text DEFAULT 'active' NOT NULL,
	"last_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_tokens" (
	"page_id" text NOT NULL,
	"account_id" text NOT NULL,
	"access_token" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_used_at" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "page_tokens_page_id_account_id_pk" PRIMARY KEY("page_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "published_by_account_id" text;--> statement-breakpoint
ALTER TABLE "page_tokens" ADD CONSTRAINT "page_tokens_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_tokens" ADD CONSTRAINT "page_tokens_account_id_fb_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."fb_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_targets" ADD CONSTRAINT "post_targets_published_by_account_id_fb_accounts_id_fk" FOREIGN KEY ("published_by_account_id") REFERENCES "public"."fb_accounts"("id") ON DELETE set null ON UPDATE no action;
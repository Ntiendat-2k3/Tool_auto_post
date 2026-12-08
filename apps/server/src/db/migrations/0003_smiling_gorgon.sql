CREATE TABLE "inbox_recent" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"file" text NOT NULL,
	"result" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);

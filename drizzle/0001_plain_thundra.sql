CREATE TABLE "items" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"is_cash" boolean NOT NULL
);
--> statement-breakpoint
CREATE INDEX "items_name_idx" ON "items" USING btree ("name");
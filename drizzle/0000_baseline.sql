CREATE TABLE "price_records" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_records_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"snapshot_id" integer NOT NULL,
	"slot" smallint NOT NULL,
	"item_name_raw" text NOT NULL,
	"name_truncated" boolean NOT NULL,
	"bundle_size" integer,
	"price" integer,
	"raw_price_text" text NOT NULL,
	"ocr_confidence" smallint NOT NULL,
	"sold_out" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scan_sessions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scan_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"source_window" text,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" bigint NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"image_hash" text NOT NULL,
	"shop_title" text,
	"seller_name" text,
	"visit_id" bigint
);
--> statement-breakpoint
CREATE TABLE "shop_visits" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shop_visits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"session_id" bigint NOT NULL,
	"shop_title" text NOT NULL,
	"seller_name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "price_records" ADD CONSTRAINT "price_records_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "public"."shop_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_snapshots" ADD CONSTRAINT "shop_snapshots_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."scan_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_snapshots" ADD CONSTRAINT "shop_snapshots_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "public"."shop_visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_visits" ADD CONSTRAINT "shop_visits_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."scan_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_records_item_name_idx" ON "price_records" USING btree ("item_name_raw");--> statement-breakpoint
CREATE INDEX "price_records_snapshot_id_idx" ON "price_records" USING btree ("snapshot_id");--> statement-breakpoint
CREATE INDEX "shop_snapshots_session_id_idx" ON "shop_snapshots" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "shop_snapshots_visit_id_idx" ON "shop_snapshots" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "shop_visits_session_id_idx" ON "shop_visits" USING btree ("session_id");
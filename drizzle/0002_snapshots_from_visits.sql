ALTER TABLE "shop_snapshots" DROP CONSTRAINT "shop_snapshots_session_id_fkey";
--> statement-breakpoint
DROP INDEX "shop_snapshots_session_id_idx";--> statement-breakpoint
ALTER TABLE "price_records" ALTER COLUMN "snapshot_id" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "shop_snapshots" ALTER COLUMN "id" SET DATA TYPE bigint;--> statement-breakpoint
-- Edited by hand: id was a serial, whose default and sequence must go before it can become an identity.
ALTER TABLE "shop_snapshots" ALTER COLUMN "id" DROP DEFAULT;--> statement-breakpoint
DROP SEQUENCE "shop_snapshots_id_seq";--> statement-breakpoint
ALTER TABLE "shop_snapshots" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (sequence name "shop_snapshots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
-- Edited by hand: continue numbering after the existing snapshots instead of at 1.
SELECT setval('shop_snapshots_id_seq', COALESCE((SELECT max("id") FROM "shop_snapshots"), 0) + 1, false);--> statement-breakpoint
ALTER TABLE "shop_snapshots" DROP COLUMN "session_id";--> statement-breakpoint
ALTER TABLE "shop_snapshots" DROP COLUMN "shop_title";--> statement-breakpoint
ALTER TABLE "shop_snapshots" DROP COLUMN "seller_name";--> statement-breakpoint
-- Edited by hand: drizzle-kit 0.31 recorded this in the snapshot but left the statement out.
ALTER TABLE "shop_snapshots" ALTER COLUMN "visit_id" SET NOT NULL;

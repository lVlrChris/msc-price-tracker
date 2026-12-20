CREATE TABLE "sync_documents" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"changed_at" timestamp (3) with time zone NOT NULL,
	"deleted" boolean NOT NULL,
	"sent" boolean NOT NULL,
	CONSTRAINT "sync_documents_kind_key_pk" PRIMARY KEY("kind","key")
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"kind" text PRIMARY KEY NOT NULL,
	"read_up_to" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD COLUMN "uid" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "shop_visits" ADD COLUMN "uid" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_uid_unique" UNIQUE("uid");--> statement-breakpoint
ALTER TABLE "shop_visits" ADD CONSTRAINT "shop_visits_uid_unique" UNIQUE("uid");--> statement-breakpoint
-- Edited by hand from here: drizzle-kit doesn't write functions or triggers.
-- Notes that a document changed. Nothing happens while sync is off for its kind (no row in
-- sync_state), or inside a transaction that asked for silence (withoutSync in electron/sync/).
-- The time is always later than the one before it: a change made after reading another device's
-- has to count as newer, even when that device's clock runs ahead.
CREATE FUNCTION sync_note(doc_kind text, doc_key text, gone boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF doc_key IS NULL
    OR current_setting('app.sync_silent', true) = 'on'
    OR NOT EXISTS (SELECT 1 FROM sync_state WHERE kind = doc_kind)
  THEN
    RETURN;
  END IF;
  INSERT INTO sync_documents AS known (kind, key, changed_at, deleted, sent)
  VALUES (doc_kind, doc_key, date_trunc('milliseconds', clock_timestamp()), gone, false)
  ON CONFLICT (kind, key) DO UPDATE SET
    changed_at = GREATEST(excluded.changed_at, known.changed_at + interval '1 millisecond'),
    deleted = excluded.deleted,
    sent = false;
END $$;--> statement-breakpoint
CREATE FUNCTION sync_shop_list() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('shop-list', OLD.item_id::text, true);
  ELSE
    PERFORM sync_note('shop-list', NEW.item_id::text, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON shop_list
FOR EACH ROW EXECUTE FUNCTION sync_shop_list();--> statement-breakpoint
-- A tab is one document with all its slots, so a slot that empties changes the tab.
CREATE FUNCTION sync_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('inventory-tab', OLD.owner || '/' || OLD.tab, false);
  ELSE
    PERFORM sync_note('inventory-tab', NEW.owner || '/' || NEW.tab, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON inventory_slots
FOR EACH ROW EXECUTE FUNCTION sync_inventory();--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON inventory_tabs
FOR EACH ROW EXECUTE FUNCTION sync_inventory();--> statement-breakpoint
CREATE FUNCTION sync_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('visit', OLD.uid::text, true);
  ELSE
    PERFORM sync_note('visit', NEW.uid::text, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON shop_visits
FOR EACH ROW EXECUTE FUNCTION sync_visit();--> statement-breakpoint
-- A snapshot or price changes its visit. When the visit itself is being deleted, it's gone by the
-- time its snapshots and prices follow: the key is null then, and sync_note ignores it.
CREATE FUNCTION sync_visit_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  visit bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN visit := OLD.visit_id; ELSE visit := NEW.visit_id; END IF;
  PERFORM sync_note('visit', (SELECT uid::text FROM shop_visits WHERE id = visit), false);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON shop_snapshots
FOR EACH ROW EXECUTE FUNCTION sync_visit_snapshot();--> statement-breakpoint
CREATE FUNCTION sync_visit_price() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  snapshot bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN snapshot := OLD.snapshot_id; ELSE snapshot := NEW.snapshot_id; END IF;
  PERFORM sync_note('visit', (
    SELECT v.uid::text FROM shop_snapshots s JOIN shop_visits v ON v.id = s.visit_id
    WHERE s.id = snapshot
  ), false);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON price_records
FOR EACH ROW EXECUTE FUNCTION sync_visit_price();

CREATE TABLE "price_fixes" (
	"uid" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_uid" uuid NOT NULL,
	"snapshot_index" integer NOT NULL,
	"row_index" integer NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"kind" text NOT NULL,
	"price" bigint,
	"bundle" integer,
	"excluded" boolean
);
--> statement-breakpoint
CREATE INDEX "price_fixes_visit_uid_idx" ON "price_fixes" USING btree ("visit_uid");--> statement-breakpoint
-- Edited by hand from here: drizzle-kit doesn't write functions or triggers. It notes what changed
-- for sync, like the ones in 0027_sync.sql.
CREATE FUNCTION sync_price_fix() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('price-fix', OLD.uid::text, true);
  ELSE
    PERFORM sync_note('price-fix', NEW.uid::text, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON price_fixes
FOR EACH ROW EXECUTE FUNCTION sync_price_fix();

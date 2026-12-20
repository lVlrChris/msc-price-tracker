ALTER TABLE "training_sessions" ADD COLUMN "uid" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_uid_unique" UNIQUE("uid");--> statement-breakpoint
-- Edited by hand from here: drizzle-kit doesn't write functions or triggers. They note what
-- changed for sync, like the ones in 0027_sync.sql.
CREATE FUNCTION sync_watchlist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('watchlist', OLD.item_id::text, true);
  ELSE
    PERFORM sync_note('watchlist', NEW.item_id::text, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON watchlist
FOR EACH ROW EXECUTE FUNCTION sync_watchlist();--> statement-breakpoint
-- The whole plan is one document. Never deleted: without any recipes it's an empty plan.
CREATE FUNCTION sync_craft_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM sync_note('craft-plan', 'plan', false);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON craft_list
FOR EACH ROW EXECUTE FUNCTION sync_craft_plan();--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON craft_itself
FOR EACH ROW EXECUTE FUNCTION sync_craft_plan();--> statement-breakpoint
CREATE FUNCTION sync_training() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_note('training', OLD.uid::text, true);
  ELSE
    PERFORM sync_note('training', NEW.uid::text, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON training_sessions
FOR EACH ROW EXECUTE FUNCTION sync_training();--> statement-breakpoint
-- What's in a session changes the session. When the session itself is being deleted, the key is null
-- by then, and sync_note ignores it.
CREATE FUNCTION sync_training_part() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  training bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN training := OLD.session_id; ELSE training := NEW.session_id; END IF;
  PERFORM sync_note(
    'training', (SELECT uid::text FROM training_sessions WHERE id = training), false
  );
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON exp_readings
FOR EACH ROW EXECUTE FUNCTION sync_training_part();--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON training_loot
FOR EACH ROW EXECUTE FUNCTION sync_training_part();--> statement-breakpoint
CREATE TRIGGER sync AFTER INSERT OR UPDATE OR DELETE ON training_used
FOR EACH ROW EXECUTE FUNCTION sync_training_part();

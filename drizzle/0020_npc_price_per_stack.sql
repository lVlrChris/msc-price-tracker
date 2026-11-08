-- 0019 split a throwing star's or bullet's NPC price over its stack. But a stack sells as one
-- item, to a shop or an NPC: forget those prices, so the next start fetches the whole one again.
UPDATE "items" SET "npc_price" = NULL WHERE "id" / 10000 IN (207, 233);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "npc_price" SET DATA TYPE integer;

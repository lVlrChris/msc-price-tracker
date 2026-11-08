ALTER TABLE "items" ALTER COLUMN "npc_price" SET DATA TYPE double precision;--> statement-breakpoint
-- Throwing stars and bullets were saved with the price of a full stack as the price of one.
-- Forget those, so the next start fetches them again and divides by the stack size.
UPDATE "items" SET "npc_price" = NULL WHERE "id" / 10000 IN (207, 233);

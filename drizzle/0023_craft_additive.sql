-- A recipe's Additive (catalyst) is optional, so the craft list leaves it out until you tick it.
ALTER TABLE "craft_list" ADD COLUMN "additive" boolean DEFAULT false NOT NULL;
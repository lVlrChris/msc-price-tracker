CREATE TABLE "craft_itself" (
	"item_id" integer PRIMARY KEY NOT NULL,
	"recipe_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "craft_list" (
	"recipe_id" integer PRIMARY KEY NOT NULL,
	"times" integer NOT NULL,
	"position" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipe_ingredients" (
	"recipe_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"count" integer NOT NULL,
	"additive" boolean NOT NULL,
	CONSTRAINT "recipe_ingredients_recipe_id_item_id_pk" PRIMARY KEY("recipe_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recipes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"profession_id" smallint NOT NULL,
	"profession" text NOT NULL,
	"tier" smallint NOT NULL,
	"recipe_index" smallint NOT NULL,
	"result_item_id" integer NOT NULL,
	"result_count" integer NOT NULL,
	"meso" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "craft_itself" ADD CONSTRAINT "craft_itself_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "craft_itself" ADD CONSTRAINT "craft_itself_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "craft_list" ADD CONSTRAINT "craft_list_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_result_item_id_items_id_fk" FOREIGN KEY ("result_item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "recipes_profession_tier_index_idx" ON "recipes" USING btree ("profession_id","tier","recipe_index");
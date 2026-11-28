CREATE TABLE "exp_readings" (
	"session_id" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"exp" bigint NOT NULL,
	"percent_hundredths" smallint NOT NULL,
	CONSTRAINT "exp_readings_session_id_at_pk" PRIMARY KEY("session_id","at")
);
--> statement-breakpoint
CREATE TABLE "training_sessions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "training_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"map_id" integer,
	"map_name_raw" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"exp_gained" bigint NOT NULL,
	"levels_gained" smallint NOT NULL,
	"deaths" smallint NOT NULL,
	"exp_lost" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exp_readings" ADD CONSTRAINT "exp_readings_session_id_training_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_sessions_map_idx" ON "training_sessions" USING btree ("map_id");
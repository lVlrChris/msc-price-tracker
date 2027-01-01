CREATE TABLE "place_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "place_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"uid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp (3) with time zone NOT NULL,
	"kind" text NOT NULL,
	"map_id" integer,
	"map_name_raw" text,
	"channel" smallint,
	"format" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "place_log_uid_unique" UNIQUE("uid")
);

CREATE TABLE "eqa_result" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"round_id" text NOT NULL,
	"test_id" text NOT NULL,
	"value" numeric(18, 6),
	"score" numeric(18, 6),
	"acceptable" boolean,
	"nonconformity_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "eqaResult_round_test_unique" UNIQUE("round_id","test_id")
);
--> statement-breakpoint
CREATE TABLE "eqa_round" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"scheme_id" text NOT NULL,
	"round_identifier" text NOT NULL,
	"sample_received_date" timestamp,
	"result_due_date" timestamp,
	"submitted_date" timestamp,
	"evaluation_received_date" timestamp,
	"report_storage_path" text,
	"report_filename" text,
	"report_original_name" text,
	"report_mime_type" text,
	"report_size" integer,
	"report_uploaded_by" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "eqaRound_scheme_identifier_unique" UNIQUE("scheme_id","round_identifier")
);
--> statement-breakpoint
CREATE TABLE "eqa_scheme" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider" text NOT NULL,
	"programme" text NOT NULL,
	"test_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enrolment_start" timestamp,
	"enrolment_end" timestamp,
	"cycle_frequency" "instrument_check_frequency",
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eqa_result" ADD CONSTRAINT "eqa_result_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_result" ADD CONSTRAINT "eqa_result_round_id_eqa_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."eqa_round"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_result" ADD CONSTRAINT "eqa_result_test_id_lab_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."lab_test"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_result" ADD CONSTRAINT "eqa_result_nonconformity_id_nonconformity_id_fk" FOREIGN KEY ("nonconformity_id") REFERENCES "public"."nonconformity"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_round" ADD CONSTRAINT "eqa_round_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_round" ADD CONSTRAINT "eqa_round_scheme_id_eqa_scheme_id_fk" FOREIGN KEY ("scheme_id") REFERENCES "public"."eqa_scheme"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_round" ADD CONSTRAINT "eqa_round_report_uploaded_by_user_id_fk" FOREIGN KEY ("report_uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_round" ADD CONSTRAINT "eqa_round_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_scheme" ADD CONSTRAINT "eqa_scheme_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eqa_scheme" ADD CONSTRAINT "eqa_scheme_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eqaResult_organizationId_idx" ON "eqa_result" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "eqaResult_roundId_idx" ON "eqa_result" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "eqaResult_testId_idx" ON "eqa_result" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "eqaRound_organizationId_idx" ON "eqa_round" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "eqaRound_schemeId_idx" ON "eqa_round" USING btree ("scheme_id");--> statement-breakpoint
CREATE INDEX "eqaScheme_organizationId_idx" ON "eqa_scheme" USING btree ("organization_id");
CREATE TYPE "public"."iqc_limit_source" AS ENUM('MANUFACTURER_INSERT', 'IN_LAB');--> statement-breakpoint
ALTER TYPE "public"."nonconformity_source" ADD VALUE 'IQC_REJECTION';--> statement-breakpoint
ALTER TYPE "public"."nonconformity_source" ADD VALUE 'EQA_UNACCEPTABLE';--> statement-breakpoint
CREATE TABLE "control_material" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"manufacturer" text,
	"lot" text NOT NULL,
	"expiry" timestamp,
	"level" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iqc_analyte_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"test_id" text NOT NULL,
	"instrument_id" text NOT NULL,
	"control_material_id" text NOT NULL,
	"level" text NOT NULL,
	"lot" text NOT NULL,
	"mean" numeric(18, 6) NOT NULL,
	"sd" numeric(18, 6) NOT NULL,
	"source" "iqc_limit_source" NOT NULL,
	"effective_date" timestamp NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"superseded_at" timestamp,
	"expected_frequency" "instrument_check_frequency",
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iqc_run" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"test_id" text NOT NULL,
	"instrument_id" text NOT NULL,
	"control_material_id" text NOT NULL,
	"limit_id" text NOT NULL,
	"level" text NOT NULL,
	"lot" text NOT NULL,
	"run_group_id" text NOT NULL,
	"value" numeric(18, 6) NOT NULL,
	"performed_at" timestamp DEFAULT now() NOT NULL,
	"operator_id" text,
	"severity" text,
	"violations" jsonb DEFAULT '[]'::jsonb,
	"nonconformity_id" text,
	"excluded_at" timestamp,
	"excluded_by" text,
	"exclusion_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "iqc_release_gate" text DEFAULT 'warn' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "iqc_sop_id" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "eqa_sop_id" text;--> statement-breakpoint
ALTER TABLE "control_material" ADD CONSTRAINT "control_material_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_material" ADD CONSTRAINT "control_material_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_analyte_limit" ADD CONSTRAINT "iqc_analyte_limit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_analyte_limit" ADD CONSTRAINT "iqc_analyte_limit_test_id_lab_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."lab_test"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_analyte_limit" ADD CONSTRAINT "iqc_analyte_limit_instrument_id_equipment_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_analyte_limit" ADD CONSTRAINT "iqc_analyte_limit_control_material_id_control_material_id_fk" FOREIGN KEY ("control_material_id") REFERENCES "public"."control_material"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_analyte_limit" ADD CONSTRAINT "iqc_analyte_limit_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_test_id_lab_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."lab_test"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_instrument_id_equipment_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_control_material_id_control_material_id_fk" FOREIGN KEY ("control_material_id") REFERENCES "public"."control_material"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_limit_id_iqc_analyte_limit_id_fk" FOREIGN KEY ("limit_id") REFERENCES "public"."iqc_analyte_limit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_operator_id_user_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_nonconformity_id_nonconformity_id_fk" FOREIGN KEY ("nonconformity_id") REFERENCES "public"."nonconformity"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iqc_run" ADD CONSTRAINT "iqc_run_excluded_by_user_id_fk" FOREIGN KEY ("excluded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "controlMaterial_organizationId_idx" ON "control_material" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "controlMaterial_lot_idx" ON "control_material" USING btree ("organization_id","lot");--> statement-breakpoint
CREATE INDEX "iqcAnalyteLimit_organizationId_idx" ON "iqc_analyte_limit" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "iqcAnalyteLimit_test_instrument_idx" ON "iqc_analyte_limit" USING btree ("test_id","instrument_id");--> statement-breakpoint
CREATE INDEX "iqcAnalyteLimit_current_idx" ON "iqc_analyte_limit" USING btree ("test_id","instrument_id","level","lot","superseded_at");--> statement-breakpoint
CREATE INDEX "iqcRun_organizationId_idx" ON "iqc_run" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "iqcRun_test_instrument_idx" ON "iqc_run" USING btree ("test_id","instrument_id");--> statement-breakpoint
CREATE INDEX "iqcRun_runGroupId_idx" ON "iqc_run" USING btree ("run_group_id");--> statement-breakpoint
CREATE INDEX "iqcRun_performedAt_idx" ON "iqc_run" USING btree ("performed_at");--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_iqc_sop_id_sop_id_fk" FOREIGN KEY ("iqc_sop_id") REFERENCES "public"."sop"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_eqa_sop_id_sop_id_fk" FOREIGN KEY ("eqa_sop_id") REFERENCES "public"."sop"("id") ON DELETE set null ON UPDATE no action;
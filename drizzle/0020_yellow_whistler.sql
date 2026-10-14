CREATE TYPE "public"."accession_reset" AS ENUM('DAILY', 'MONTHLY', 'YEARLY', 'NEVER');--> statement-breakpoint
CREATE TYPE "public"."lab_field_scope" AS ENUM('PATIENT', 'VISIT', 'SAMPLE');--> statement-breakpoint
CREATE TYPE "public"."lab_field_type" AS ENUM('TEXT', 'TEXTAREA', 'INTEGER', 'DECIMAL', 'SELECT', 'MULTISELECT', 'DATE', 'DATETIME', 'CHECKBOX', 'AUTO');--> statement-breakpoint
CREATE TYPE "public"."patient_sex" AS ENUM('MALE', 'FEMALE', 'UNKNOWN');--> statement-breakpoint
CREATE TYPE "public"."result_flag" AS ENUM('NORMAL', 'LOW', 'HIGH', 'CRITICAL_LOW', 'CRITICAL_HIGH', 'ABNORMAL', 'NOT_EVALUATED');--> statement-breakpoint
CREATE TABLE "lab_field_definition" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"scope" "lab_field_scope" NOT NULL,
	"sample_type_id" text,
	"label" text NOT NULL,
	"field_type" "lab_field_type" NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_id_counter" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"scope_key" text NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "labIdCounter_org_scope_unique" UNIQUE("organization_id","scope_key")
);
--> statement-breakpoint
CREATE TABLE "lab_id_template" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"pattern" text NOT NULL,
	"lab_short_name" text,
	"custom_text" text,
	"date_format" text DEFAULT 'YYYYMMDD' NOT NULL,
	"accession_digits" integer DEFAULT 5 NOT NULL,
	"accession_reset" "accession_reset" DEFAULT 'YEARLY' NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_sample_type" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"abbreviation" text NOT NULL,
	"description" text,
	"workflow_id" text,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "labSampleType_org_name_unique" UNIQUE("organization_id","name"),
	CONSTRAINT "labSampleType_org_abbrev_unique" UNIQUE("organization_id","abbreviation")
);
--> statement-breakpoint
CREATE TABLE "lab_test" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sample_type_id" text NOT NULL,
	"group_id" text,
	"parent_test_id" text,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"result_type" "lab_field_type" DEFAULT 'DECIMAL' NOT NULL,
	"unit" text,
	"precision" integer,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"abnormal_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference_ranges" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_routine" boolean DEFAULT true NOT NULL,
	"formula" text,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "labTest_sampleType_code_unique" UNIQUE("sample_type_id","code")
);
--> statement-breakpoint
CREATE TABLE "lab_test_group" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sample_type_id" text NOT NULL,
	"name" text NOT NULL,
	"is_panel" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"hospital_number" text,
	"full_name" text NOT NULL,
	"sex" "patient_sex" DEFAULT 'UNKNOWN' NOT NULL,
	"date_of_birth" date,
	"phone" text,
	"email" text,
	"address" text,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_visit" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"patient_id" text NOT NULL,
	"visit_date" timestamp DEFAULT now() NOT NULL,
	"referring_clinician" text,
	"ward" text,
	"clinical_notes" text,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sample_result" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sample_id" text NOT NULL,
	"test_id" text,
	"test_code" text NOT NULL,
	"test_name" text NOT NULL,
	"group_name" text,
	"unit" text,
	"result_type" "lab_field_type" NOT NULL,
	"value_numeric" real,
	"value_text" text,
	"value_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"flag" "result_flag" DEFAULT 'NOT_EVALUATED' NOT NULL,
	"range_low" real,
	"range_high" real,
	"range_critical_low" real,
	"range_critical_high" real,
	"range_label" text,
	"calculated" boolean DEFAULT false NOT NULL,
	"comment" text,
	"entered_by" text,
	"entered_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "sampleResult_sample_test_unique" UNIQUE("sample_id","test_code")
);
--> statement-breakpoint
ALTER TABLE "sample" ADD COLUMN "visit_id" text;--> statement-breakpoint
ALTER TABLE "sample" ADD COLUMN "sample_type_id" text;--> statement-breakpoint
ALTER TABLE "sample" ADD COLUMN "collected_at" timestamp;--> statement-breakpoint
ALTER TABLE "lab_field_definition" ADD CONSTRAINT "lab_field_definition_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_field_definition" ADD CONSTRAINT "lab_field_definition_sample_type_id_lab_sample_type_id_fk" FOREIGN KEY ("sample_type_id") REFERENCES "public"."lab_sample_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_field_definition" ADD CONSTRAINT "lab_field_definition_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_id_counter" ADD CONSTRAINT "lab_id_counter_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_id_template" ADD CONSTRAINT "lab_id_template_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_id_template" ADD CONSTRAINT "lab_id_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_sample_type" ADD CONSTRAINT "lab_sample_type_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_sample_type" ADD CONSTRAINT "lab_sample_type_workflow_id_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflow"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_sample_type" ADD CONSTRAINT "lab_sample_type_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test" ADD CONSTRAINT "lab_test_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test" ADD CONSTRAINT "lab_test_sample_type_id_lab_sample_type_id_fk" FOREIGN KEY ("sample_type_id") REFERENCES "public"."lab_sample_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test" ADD CONSTRAINT "lab_test_group_id_lab_test_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."lab_test_group"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test" ADD CONSTRAINT "lab_test_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test_group" ADD CONSTRAINT "lab_test_group_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_test_group" ADD CONSTRAINT "lab_test_group_sample_type_id_lab_sample_type_id_fk" FOREIGN KEY ("sample_type_id") REFERENCES "public"."lab_sample_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient" ADD CONSTRAINT "patient_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient" ADD CONSTRAINT "patient_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_visit" ADD CONSTRAINT "patient_visit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_visit" ADD CONSTRAINT "patient_visit_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_visit" ADD CONSTRAINT "patient_visit_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_result" ADD CONSTRAINT "sample_result_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_result" ADD CONSTRAINT "sample_result_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_result" ADD CONSTRAINT "sample_result_test_id_lab_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."lab_test"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_result" ADD CONSTRAINT "sample_result_entered_by_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "labFieldDefinition_org_scope_idx" ON "lab_field_definition" USING btree ("organization_id","scope");--> statement-breakpoint
CREATE INDEX "labFieldDefinition_sampleTypeId_idx" ON "lab_field_definition" USING btree ("sample_type_id");--> statement-breakpoint
CREATE INDEX "labIdTemplate_organizationId_idx" ON "lab_id_template" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "labSampleType_organizationId_idx" ON "lab_sample_type" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "labTest_sampleTypeId_idx" ON "lab_test" USING btree ("sample_type_id");--> statement-breakpoint
CREATE INDEX "labTest_groupId_idx" ON "lab_test" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "labTest_parentTestId_idx" ON "lab_test" USING btree ("parent_test_id");--> statement-breakpoint
CREATE INDEX "labTest_organizationId_idx" ON "lab_test" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "labTestGroup_sampleTypeId_idx" ON "lab_test_group" USING btree ("sample_type_id");--> statement-breakpoint
CREATE INDEX "labTestGroup_organizationId_idx" ON "lab_test_group" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "patient_organizationId_idx" ON "patient" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "patient_name_idx" ON "patient" USING btree ("organization_id","full_name");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_org_hospitalNumber_idx" ON "patient" USING btree ("organization_id","hospital_number");--> statement-breakpoint
CREATE INDEX "patientVisit_patientId_idx" ON "patient_visit" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "patientVisit_organizationId_idx" ON "patient_visit" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "sampleResult_sampleId_idx" ON "sample_result" USING btree ("sample_id");--> statement-breakpoint
CREATE INDEX "sampleResult_testId_idx" ON "sample_result" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "sampleResult_org_flag_idx" ON "sample_result" USING btree ("organization_id","flag");--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_visit_id_patient_visit_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."patient_visit"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_sample_type_id_lab_sample_type_id_fk" FOREIGN KEY ("sample_type_id") REFERENCES "public"."lab_sample_type"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sample_visitId_idx" ON "sample" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "sample_sampleTypeId_idx" ON "sample" USING btree ("sample_type_id");
CREATE TYPE "public"."sample_correction_status" AS ENUM('PENDING', 'RESOLVED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "sample_correction_request" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sample_id" text NOT NULL,
	"test_code" text,
	"test_name" text,
	"note" text NOT NULL,
	"status" "sample_correction_status" DEFAULT 'PENDING' NOT NULL,
	"requested_by" text NOT NULL,
	"requested_at" timestamp DEFAULT now() NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "sample_report_retraction" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sample_id" text NOT NULL,
	"retracted_signature_id" text,
	"reason" text NOT NULL,
	"retracted_by" text NOT NULL,
	"retracted_at" timestamp DEFAULT now() NOT NULL,
	"notice_sent_at" timestamp,
	"notice_sent_to" text
);
--> statement-breakpoint
ALTER TABLE "sample_correction_request" ADD CONSTRAINT "sample_correction_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_correction_request" ADD CONSTRAINT "sample_correction_request_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_correction_request" ADD CONSTRAINT "sample_correction_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_correction_request" ADD CONSTRAINT "sample_correction_request_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_report_retraction" ADD CONSTRAINT "sample_report_retraction_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_report_retraction" ADD CONSTRAINT "sample_report_retraction_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_report_retraction" ADD CONSTRAINT "sample_report_retraction_retracted_signature_id_electronic_signature_id_fk" FOREIGN KEY ("retracted_signature_id") REFERENCES "public"."electronic_signature"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_report_retraction" ADD CONSTRAINT "sample_report_retraction_retracted_by_user_id_fk" FOREIGN KEY ("retracted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sampleCorrectionRequest_sampleId_idx" ON "sample_correction_request" USING btree ("sample_id");--> statement-breakpoint
CREATE INDEX "sampleCorrectionRequest_organizationId_idx" ON "sample_correction_request" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "sampleReportRetraction_sampleId_idx" ON "sample_report_retraction" USING btree ("sample_id");--> statement-breakpoint
CREATE INDEX "sampleReportRetraction_organizationId_idx" ON "sample_report_retraction" USING btree ("organization_id");
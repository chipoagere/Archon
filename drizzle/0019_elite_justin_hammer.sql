CREATE TYPE "public"."instrument_check_frequency" AS ENUM('DAILY', 'WEEKDAYS', 'WEEKLY', 'MONTHLY');--> statement-breakpoint
CREATE TYPE "public"."instrument_check_kind" AS ENUM('NUMERIC', 'PASS_FAIL');--> statement-breakpoint
CREATE TYPE "public"."instrument_check_outcome" AS ENUM('PASS', 'MARGINAL', 'FAIL');--> statement-breakpoint
CREATE TABLE "instrument_check" (
	"id" text PRIMARY KEY NOT NULL,
	"equipment_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" "instrument_check_kind" DEFAULT 'NUMERIC' NOT NULL,
	"frequency" "instrument_check_frequency" DEFAULT 'DAILY' NOT NULL,
	"unit" text,
	"target_value" real,
	"tolerance" real,
	"reference_standard" text,
	"instructions" text,
	"quarantine_on_fail" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instrument_check_result" (
	"id" text PRIMARY KEY NOT NULL,
	"check_id" text NOT NULL,
	"equipment_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"check_date" date NOT NULL,
	"performed_at" timestamp DEFAULT now() NOT NULL,
	"value" real,
	"deviation" real,
	"outcome" "instrument_check_outcome" NOT NULL,
	"observation" text,
	"corrective_action" text,
	"notes" text,
	"quarantined" boolean DEFAULT false NOT NULL,
	"nonconformity_id" text,
	"performed_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "instrument_check" ADD CONSTRAINT "instrument_check_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check" ADD CONSTRAINT "instrument_check_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check" ADD CONSTRAINT "instrument_check_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check_result" ADD CONSTRAINT "instrument_check_result_check_id_instrument_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."instrument_check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check_result" ADD CONSTRAINT "instrument_check_result_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check_result" ADD CONSTRAINT "instrument_check_result_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check_result" ADD CONSTRAINT "instrument_check_result_nonconformity_id_nonconformity_id_fk" FOREIGN KEY ("nonconformity_id") REFERENCES "public"."nonconformity"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_check_result" ADD CONSTRAINT "instrument_check_result_performed_by_user_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instrumentCheck_equipmentId_idx" ON "instrument_check" USING btree ("equipment_id");--> statement-breakpoint
CREATE INDEX "instrumentCheck_organizationId_idx" ON "instrument_check" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "instrumentCheckResult_checkId_idx" ON "instrument_check_result" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "instrumentCheckResult_equipmentId_idx" ON "instrument_check_result" USING btree ("equipment_id");--> statement-breakpoint
CREATE INDEX "instrumentCheckResult_org_date_idx" ON "instrument_check_result" USING btree ("organization_id","check_date");
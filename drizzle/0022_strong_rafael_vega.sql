ALTER TABLE "lab_test" ADD COLUMN "requires_instrument" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "block_on_instrument_issue" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sample_result" ADD COLUMN "instrument_id" text;--> statement-breakpoint
ALTER TABLE "sample_result" ADD COLUMN "instrument_name" text;--> statement-breakpoint
ALTER TABLE "sample_result" ADD COLUMN "instrument_serial_number" text;--> statement-breakpoint
ALTER TABLE "sample_result" ADD COLUMN "instrument_calibration_overdue" boolean;--> statement-breakpoint
ALTER TABLE "sample_result" ADD COLUMN "instrument_check_overdue" boolean;--> statement-breakpoint
ALTER TABLE "sample_result" ADD CONSTRAINT "sample_result_instrument_id_equipment_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."equipment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sampleResult_instrumentId_idx" ON "sample_result" USING btree ("instrument_id");
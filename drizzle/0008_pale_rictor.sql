CREATE TYPE "public"."purchase_order_status" AS ENUM('DRAFT', 'SENT', 'ACKNOWLEDGED', 'RECEIVED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."research_role" AS ENUM('lead', 'contributor', 'viewer');--> statement-breakpoint
CREATE TABLE "compliance_scan" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"overall_score" integer NOT NULL,
	"framework_count" integer NOT NULL,
	"requirement_count" integer NOT NULL,
	"satisfied_count" integer NOT NULL,
	"partial_count" integer NOT NULL,
	"not_satisfied_count" integer NOT NULL,
	"manual_count" integer NOT NULL,
	"drift" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"trigger" text DEFAULT 'scheduled' NOT NULL,
	"systems_probed" integer DEFAULT 0 NOT NULL,
	"systems_unreachable" integer DEFAULT 0 NOT NULL,
	"external_failures" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connector_probe_result" (
	"id" text PRIMARY KEY NOT NULL,
	"connector_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"check_key" text NOT NULL,
	"capability" text NOT NULL,
	"status" text NOT NULL,
	"detail" text NOT NULL,
	"status_code" integer,
	"duration_ms" integer,
	"measured_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "connectorProbeResult_connector_check_unique" UNIQUE("connector_id","check_key")
);
--> statement-breakpoint
CREATE TABLE "monitor_device" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"environment_id" text,
	"name" text NOT NULL,
	"hardware" text,
	"location" text,
	"token_hash" text NOT NULL,
	"token_prefix" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"sample_interval_seconds" integer DEFAULT 300 NOT NULL,
	"offline_after_seconds" integer DEFAULT 1800 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp,
	"last_reading_at" timestamp,
	"firmware_version" text,
	"ip_address" text,
	"signal_strength" integer,
	"battery_percent" integer,
	"offline_alerted_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "monitor_device_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "organization_framework" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"framework_code" text NOT NULL,
	"rationale" text,
	"adopted_by" text,
	"adopted_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "organizationFramework_org_code_unique" UNIQUE("organization_id","framework_code")
);
--> statement-breakpoint
CREATE TABLE "purchase_order" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"reference" text NOT NULL,
	"stock_item_id" text NOT NULL,
	"supplier_id" text,
	"quantity" integer NOT NULL,
	"unit" text NOT NULL,
	"status" "purchase_order_status" DEFAULT 'DRAFT' NOT NULL,
	"automatic" boolean DEFAULT false NOT NULL,
	"triggered_at_quantity" integer,
	"sent_to" text,
	"sent_at" timestamp,
	"send_error" text,
	"received_at" timestamp,
	"received_by" text,
	"notes" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_member" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" "research_role" DEFAULT 'contributor' NOT NULL,
	"added_by" text,
	"added_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "researchMember_project_user_unique" UNIQUE("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "origin" text DEFAULT 'upload' NOT NULL;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "filters" jsonb;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "columns" jsonb;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "row_count" integer;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "format" text;--> statement-breakpoint
ALTER TABLE "data_set" ADD COLUMN "generated_at" timestamp;--> statement-breakpoint
ALTER TABLE "external_connector" ADD COLUMN "catalogue_id" text;--> statement-breakpoint
ALTER TABLE "external_connector" ADD COLUMN "compliance_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "external_connector" ADD COLUMN "write_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "external_connector" ADD COLUMN "allow_private_network" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "external_connector" ADD COLUMN "last_probed_at" timestamp;--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD COLUMN "kind" text DEFAULT 'threshold' NOT NULL;--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "monitor_reading" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "notebook_version" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "notebook_version" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "archived_by" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "archive_note" text;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "barcode" text;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "qr_token" text;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "auto_reorder" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "reorder_quantity" integer;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "last_reordered_at" timestamp;--> statement-breakpoint
ALTER TABLE "storage_unit" ADD COLUMN "grid_rows" integer;--> statement-breakpoint
ALTER TABLE "storage_unit" ADD COLUMN "grid_columns" integer;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "platform_role" text;--> statement-breakpoint
ALTER TABLE "compliance_scan" ADD CONSTRAINT "compliance_scan_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_probe_result" ADD CONSTRAINT "connector_probe_result_connector_id_external_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."external_connector"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_probe_result" ADD CONSTRAINT "connector_probe_result_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_device" ADD CONSTRAINT "monitor_device_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_device" ADD CONSTRAINT "monitor_device_environment_id_monitor_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."monitor_environment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_device" ADD CONSTRAINT "monitor_device_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_framework" ADD CONSTRAINT "organization_framework_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_framework" ADD CONSTRAINT "organization_framework_adopted_by_user_id_fk" FOREIGN KEY ("adopted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_received_by_user_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_member" ADD CONSTRAINT "research_member_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_member" ADD CONSTRAINT "research_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_member" ADD CONSTRAINT "research_member_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "complianceScan_organizationId_idx" ON "compliance_scan" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "complianceScan_createdAt_idx" ON "compliance_scan" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "connectorProbeResult_connectorId_idx" ON "connector_probe_result" USING btree ("connector_id");--> statement-breakpoint
CREATE INDEX "connectorProbeResult_organizationId_idx" ON "connector_probe_result" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "monitorDevice_organizationId_idx" ON "monitor_device" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "monitorDevice_environmentId_idx" ON "monitor_device" USING btree ("environment_id");--> statement-breakpoint
CREATE INDEX "organizationFramework_organizationId_idx" ON "organization_framework" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "purchaseOrder_organizationId_idx" ON "purchase_order" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "purchaseOrder_stockItemId_idx" ON "purchase_order" USING btree ("stock_item_id");--> statement-breakpoint
CREATE INDEX "researchMember_projectId_idx" ON "research_member" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "researchMember_userId_idx" ON "research_member" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD CONSTRAINT "monitor_alert_device_id_monitor_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."monitor_device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_reading" ADD CONSTRAINT "monitor_reading_device_id_monitor_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."monitor_device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_archived_by_user_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "monitorReading_deviceId_idx" ON "monitor_reading" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "notebook_version_notebookId_idx" ON "notebook_version" USING btree ("notebook_id");--> statement-breakpoint
CREATE INDEX "stockItem_organizationId_idx" ON "stock_item" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stockItem_org_barcode_idx" ON "stock_item" USING btree ("organization_id","barcode");--> statement-breakpoint
ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_qr_token_unique" UNIQUE("qr_token");
CREATE TYPE "public"."calibration_result" AS ENUM('PASS', 'PASS_WITH_ADJUSTMENT', 'FAIL', 'LIMITED_USE');--> statement-breakpoint
CREATE TYPE "public"."capa_action_status" AS ENUM('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."competency_status" AS ENUM('NOT_STARTED', 'IN_TRAINING', 'COMPETENT', 'EXPIRED', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."nonconformity_severity" AS ENUM('OBSERVATION', 'MINOR', 'MAJOR', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."nonconformity_source" AS ENUM('INTERNAL_AUDIT', 'EXTERNAL_AUDIT', 'CUSTOMER_COMPLAINT', 'STAFF_REPORT', 'EQUIPMENT_FAILURE', 'PROFICIENCY_TESTING', 'MANAGEMENT_REVIEW', 'DEVIATION', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."nonconformity_status" AS ENUM('OPEN', 'INVESTIGATING', 'ACTION_PLANNED', 'ACTION_IN_PROGRESS', 'PENDING_VERIFICATION', 'CLOSED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."signature_meaning" AS ENUM('AUTHORSHIP', 'REVIEW', 'APPROVAL', 'VERIFICATION', 'RESPONSIBILITY', 'WITNESS');--> statement-breakpoint
CREATE TYPE "public"."storage_unit_type" AS ENUM('BUILDING', 'ROOM', 'CABINET', 'FRIDGE', 'FREEZER', 'SHELF', 'RACK', 'BOX');--> statement-breakpoint
CREATE TABLE "api_key" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"key_prefix" text NOT NULL,
	"scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_used_at" timestamp,
	"expires_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "api_key_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "api_webhook" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"secret" text,
	"events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_triggered_at" timestamp,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_webhook_delivery" (
	"id" text PRIMARY KEY NOT NULL,
	"webhook_id" text NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status_code" integer,
	"response_body" text,
	"success" boolean DEFAULT false NOT NULL,
	"attempted_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calibration_record" (
	"id" text PRIMARY KEY NOT NULL,
	"equipment_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"performed_at" timestamp DEFAULT now() NOT NULL,
	"next_due_at" timestamp,
	"result" "calibration_result" DEFAULT 'PASS' NOT NULL,
	"performed_by_user_id" text,
	"performed_by_external" text,
	"certificate_number" text,
	"certificate_url" text,
	"traceable_to" text,
	"measurement_uncertainty" text,
	"tolerance_spec" text,
	"as_found_condition" text,
	"as_left_condition" text,
	"notes" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capa_action" (
	"id" text PRIMARY KEY NOT NULL,
	"nonconformity_id" text NOT NULL,
	"action_type" text DEFAULT 'CORRECTIVE' NOT NULL,
	"description" text NOT NULL,
	"status" "capa_action_status" DEFAULT 'PLANNED' NOT NULL,
	"assigned_to" text,
	"due_at" timestamp,
	"completed_at" timestamp,
	"completion_notes" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competency" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category" text,
	"required_sop_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revalidation_months" integer,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competency_record" (
	"id" text PRIMARY KEY NOT NULL,
	"competency_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" "competency_status" DEFAULT 'NOT_STARTED' NOT NULL,
	"training_completed_at" timestamp,
	"assessed_at" timestamp,
	"assessed_by" text,
	"assessment_notes" text,
	"evidence_url" text,
	"valid_until" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "competencyRecord_competency_user_unique" UNIQUE("competency_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "connector_endpoint" (
	"id" text PRIMARY KEY NOT NULL,
	"connector_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"direction" text NOT NULL,
	"resource_type" text NOT NULL,
	"body_template" jsonb,
	"field_mappings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"query_params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connector_sync_log" (
	"id" text PRIMARY KEY NOT NULL,
	"connector_id" text NOT NULL,
	"endpoint_id" text,
	"direction" text NOT NULL,
	"status" text NOT NULL,
	"status_code" integer,
	"request_url" text,
	"request_body" jsonb,
	"response_body" jsonb,
	"error_message" text,
	"records_affected" integer DEFAULT 0,
	"triggered_by" text,
	"executed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "electronic_signature" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" text NOT NULL,
	"user_id" text NOT NULL,
	"signer_name" text NOT NULL,
	"signer_email" text NOT NULL,
	"signer_role" text NOT NULL,
	"meaning" "signature_meaning" NOT NULL,
	"statement" text NOT NULL,
	"reason" text,
	"content_hash" text NOT NULL,
	"signing_method" text DEFAULT 'password' NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"signed_at" timestamp DEFAULT now() NOT NULL,
	"invalidated_at" timestamp,
	"invalidated_by" text,
	"invalidation_reason" text
);
--> statement-breakpoint
CREATE TABLE "evidence_pack" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"framework_id" text,
	"framework_name" text NOT NULL,
	"title" text NOT NULL,
	"period_start" timestamp,
	"period_end" timestamp,
	"readiness_score" real,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"audit_chain_head" text,
	"audit_chain_index" integer,
	"generated_by" text,
	"generated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_connector" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"base_url" text NOT NULL,
	"auth" jsonb NOT NULL,
	"default_headers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_sync_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_permissions" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"permissions" jsonb NOT NULL,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "member_permissions_member_id_unique" UNIQUE("member_id")
);
--> statement-breakpoint
CREATE TABLE "monitor_alert" (
	"id" text PRIMARY KEY NOT NULL,
	"environment_id" text NOT NULL,
	"parameter" text NOT NULL,
	"reading_id" text,
	"value" text NOT NULL,
	"threshold" text NOT NULL,
	"direction" text NOT NULL,
	"acknowledged" boolean DEFAULT false NOT NULL,
	"acknowledged_by" text,
	"acknowledged_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitor_environment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"location" text,
	"parameters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"storage_unit_id" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitor_reading" (
	"id" text PRIMARY KEY NOT NULL,
	"environment_id" text NOT NULL,
	"parameter" text NOT NULL,
	"value" text NOT NULL,
	"unit" text NOT NULL,
	"is_alert" boolean DEFAULT false NOT NULL,
	"recorded_by" text,
	"recorded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nonconformity" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"reference" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"severity" "nonconformity_severity" DEFAULT 'MINOR' NOT NULL,
	"status" "nonconformity_status" DEFAULT 'OPEN' NOT NULL,
	"source" "nonconformity_source" DEFAULT 'STAFF_REPORT' NOT NULL,
	"related_resource_type" text,
	"related_resource_id" text,
	"affected_requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"immediate_action" text,
	"root_cause" text,
	"root_cause_method" text,
	"detected_at" timestamp DEFAULT now() NOT NULL,
	"due_at" timestamp,
	"closed_at" timestamp,
	"reported_by" text,
	"assigned_to" text,
	"effectiveness_verified" boolean DEFAULT false NOT NULL,
	"effectiveness_notes" text,
	"verified_by" text,
	"verified_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "nonconformity_org_reference_unique" UNIQUE("organization_id","reference")
);
--> statement-breakpoint
CREATE TABLE "org_integration" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_tested_at" timestamp,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_equipment_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"equipment_id" text NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"notes" text,
	"assigned_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_stock_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"stock_item_id" text NOT NULL,
	"quantity_used" integer NOT NULL,
	"notes" text,
	"used_by" text,
	"used_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sop_completion" (
	"id" text PRIMARY KEY NOT NULL,
	"sop_id" text NOT NULL,
	"sample_stage_id" text,
	"user_id" text NOT NULL,
	"step_data" jsonb DEFAULT '{}'::jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "specimen_location" (
	"id" text PRIMARY KEY NOT NULL,
	"sample_id" text NOT NULL,
	"storage_unit_id" text NOT NULL,
	"position" text,
	"notes" text,
	"stored_by" text,
	"stored_at" timestamp DEFAULT now() NOT NULL,
	"removed_at" timestamp,
	"removed_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_unit" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"type" "storage_unit_type" NOT NULL,
	"parent_id" text,
	"location" text,
	"description" text,
	"capacity" integer,
	"temperature" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sample" DROP CONSTRAINT "sample_workflow_id_workflow_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "organization_id" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "previous_hash" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "entry_hash" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "chain_index" integer;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "requires_calibration" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "calibration_interval_months" integer;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "last_calibration_date" timestamp;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "next_calibration_date" timestamp;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "invite_code" text;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "updated_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "member" ADD COLUMN "updated_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "updated_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "sample" ADD COLUMN "assigned_to" text;--> statement-breakpoint
ALTER TABLE "sop" ADD COLUMN "sop_type" text DEFAULT 'file' NOT NULL;--> statement-breakpoint
ALTER TABLE "sop" ADD COLUMN "steps" jsonb DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "api_key" ADD CONSTRAINT "api_key_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_key" ADD CONSTRAINT "api_key_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_webhook" ADD CONSTRAINT "api_webhook_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_webhook" ADD CONSTRAINT "api_webhook_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_webhook_delivery" ADD CONSTRAINT "api_webhook_delivery_webhook_id_api_webhook_id_fk" FOREIGN KEY ("webhook_id") REFERENCES "public"."api_webhook"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_record" ADD CONSTRAINT "calibration_record_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_record" ADD CONSTRAINT "calibration_record_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_record" ADD CONSTRAINT "calibration_record_performed_by_user_id_user_id_fk" FOREIGN KEY ("performed_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_record" ADD CONSTRAINT "calibration_record_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capa_action" ADD CONSTRAINT "capa_action_nonconformity_id_nonconformity_id_fk" FOREIGN KEY ("nonconformity_id") REFERENCES "public"."nonconformity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capa_action" ADD CONSTRAINT "capa_action_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capa_action" ADD CONSTRAINT "capa_action_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency" ADD CONSTRAINT "competency_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency" ADD CONSTRAINT "competency_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_record" ADD CONSTRAINT "competency_record_competency_id_competency_id_fk" FOREIGN KEY ("competency_id") REFERENCES "public"."competency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_record" ADD CONSTRAINT "competency_record_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_record" ADD CONSTRAINT "competency_record_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_record" ADD CONSTRAINT "competency_record_assessed_by_user_id_fk" FOREIGN KEY ("assessed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_endpoint" ADD CONSTRAINT "connector_endpoint_connector_id_external_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."external_connector"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_sync_log" ADD CONSTRAINT "connector_sync_log_connector_id_external_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."external_connector"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_sync_log" ADD CONSTRAINT "connector_sync_log_endpoint_id_connector_endpoint_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."connector_endpoint"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_sync_log" ADD CONSTRAINT "connector_sync_log_triggered_by_user_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "electronic_signature" ADD CONSTRAINT "electronic_signature_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "electronic_signature" ADD CONSTRAINT "electronic_signature_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "electronic_signature" ADD CONSTRAINT "electronic_signature_invalidated_by_user_id_fk" FOREIGN KEY ("invalidated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_pack" ADD CONSTRAINT "evidence_pack_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_pack" ADD CONSTRAINT "evidence_pack_framework_id_compliance_framework_id_fk" FOREIGN KEY ("framework_id") REFERENCES "public"."compliance_framework"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_pack" ADD CONSTRAINT "evidence_pack_generated_by_user_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_connector" ADD CONSTRAINT "external_connector_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_connector" ADD CONSTRAINT "external_connector_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permissions" ADD CONSTRAINT "member_permissions_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permissions" ADD CONSTRAINT "member_permissions_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permissions" ADD CONSTRAINT "member_permissions_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD CONSTRAINT "monitor_alert_environment_id_monitor_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."monitor_environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD CONSTRAINT "monitor_alert_reading_id_monitor_reading_id_fk" FOREIGN KEY ("reading_id") REFERENCES "public"."monitor_reading"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_alert" ADD CONSTRAINT "monitor_alert_acknowledged_by_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_environment" ADD CONSTRAINT "monitor_environment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_environment" ADD CONSTRAINT "monitor_environment_storage_unit_id_storage_unit_id_fk" FOREIGN KEY ("storage_unit_id") REFERENCES "public"."storage_unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_environment" ADD CONSTRAINT "monitor_environment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_reading" ADD CONSTRAINT "monitor_reading_environment_id_monitor_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."monitor_environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitor_reading" ADD CONSTRAINT "monitor_reading_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nonconformity" ADD CONSTRAINT "nonconformity_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nonconformity" ADD CONSTRAINT "nonconformity_reported_by_user_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nonconformity" ADD CONSTRAINT "nonconformity_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nonconformity" ADD CONSTRAINT "nonconformity_verified_by_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_integration" ADD CONSTRAINT "org_integration_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_integration" ADD CONSTRAINT "org_integration_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_equipment_usage" ADD CONSTRAINT "project_equipment_usage_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_equipment_usage" ADD CONSTRAINT "project_equipment_usage_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_equipment_usage" ADD CONSTRAINT "project_equipment_usage_assigned_by_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_stock_usage" ADD CONSTRAINT "project_stock_usage_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_stock_usage" ADD CONSTRAINT "project_stock_usage_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_stock_usage" ADD CONSTRAINT "project_stock_usage_used_by_user_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_completion" ADD CONSTRAINT "sop_completion_sop_id_sop_id_fk" FOREIGN KEY ("sop_id") REFERENCES "public"."sop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_completion" ADD CONSTRAINT "sop_completion_sample_stage_id_sample_stage_id_fk" FOREIGN KEY ("sample_stage_id") REFERENCES "public"."sample_stage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_completion" ADD CONSTRAINT "sop_completion_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specimen_location" ADD CONSTRAINT "specimen_location_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specimen_location" ADD CONSTRAINT "specimen_location_storage_unit_id_storage_unit_id_fk" FOREIGN KEY ("storage_unit_id") REFERENCES "public"."storage_unit"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specimen_location" ADD CONSTRAINT "specimen_location_stored_by_user_id_fk" FOREIGN KEY ("stored_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specimen_location" ADD CONSTRAINT "specimen_location_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storage_unit" ADD CONSTRAINT "storage_unit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storage_unit" ADD CONSTRAINT "storage_unit_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apiKey_organizationId_idx" ON "api_key" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "apiWebhook_organizationId_idx" ON "api_webhook" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "apiWebhookDelivery_webhookId_idx" ON "api_webhook_delivery" USING btree ("webhook_id");--> statement-breakpoint
CREATE INDEX "calibrationRecord_equipmentId_idx" ON "calibration_record" USING btree ("equipment_id");--> statement-breakpoint
CREATE INDEX "calibrationRecord_organizationId_idx" ON "calibration_record" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "calibrationRecord_nextDueAt_idx" ON "calibration_record" USING btree ("next_due_at");--> statement-breakpoint
CREATE INDEX "capaAction_nonconformityId_idx" ON "capa_action" USING btree ("nonconformity_id");--> statement-breakpoint
CREATE INDEX "competency_organizationId_idx" ON "competency" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "competencyRecord_organizationId_idx" ON "competency_record" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "competencyRecord_userId_idx" ON "competency_record" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "connectorEndpoint_connectorId_idx" ON "connector_endpoint" USING btree ("connector_id");--> statement-breakpoint
CREATE INDEX "connectorSyncLog_connectorId_idx" ON "connector_sync_log" USING btree ("connector_id");--> statement-breakpoint
CREATE INDEX "electronicSignature_organizationId_idx" ON "electronic_signature" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "electronicSignature_resource_idx" ON "electronic_signature" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE INDEX "electronicSignature_userId_idx" ON "electronic_signature" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "evidencePack_organizationId_idx" ON "evidence_pack" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "externalConnector_organizationId_idx" ON "external_connector" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "memberPermissions_memberId_idx" ON "member_permissions" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "memberPermissions_organizationId_idx" ON "member_permissions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "monitorAlert_environmentId_idx" ON "monitor_alert" USING btree ("environment_id");--> statement-breakpoint
CREATE INDEX "monitorEnvironment_organizationId_idx" ON "monitor_environment" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "monitorReading_environmentId_idx" ON "monitor_reading" USING btree ("environment_id");--> statement-breakpoint
CREATE INDEX "monitorReading_recordedAt_idx" ON "monitor_reading" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "nonconformity_organizationId_idx" ON "nonconformity" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "nonconformity_status_idx" ON "nonconformity" USING btree ("status");--> statement-breakpoint
CREATE INDEX "orgIntegration_organizationId_idx" ON "org_integration" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "projectEquipmentUsage_projectId_idx" ON "project_equipment_usage" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "projectEquipmentUsage_equipmentId_idx" ON "project_equipment_usage" USING btree ("equipment_id");--> statement-breakpoint
CREATE INDEX "projectStockUsage_projectId_idx" ON "project_stock_usage" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "projectStockUsage_stockItemId_idx" ON "project_stock_usage" USING btree ("stock_item_id");--> statement-breakpoint
CREATE INDEX "sopCompletion_sopId_idx" ON "sop_completion" USING btree ("sop_id");--> statement-breakpoint
CREATE INDEX "sopCompletion_sampleStageId_idx" ON "sop_completion" USING btree ("sample_stage_id");--> statement-breakpoint
CREATE INDEX "sopCompletion_userId_idx" ON "sop_completion" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "specimenLocation_sampleId_idx" ON "specimen_location" USING btree ("sample_id");--> statement-breakpoint
CREATE INDEX "specimenLocation_storageUnitId_idx" ON "specimen_location" USING btree ("storage_unit_id");--> statement-breakpoint
CREATE INDEX "storageUnit_organizationId_idx" ON "storage_unit" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "storageUnit_parentId_idx" ON "storage_unit" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_workflow_id_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflow"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auditLog_organizationId_idx" ON "audit_log" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "auditLog_userId_idx" ON "audit_log" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auditLog_timestamp_idx" ON "audit_log" USING btree ("timestamp");--> statement-breakpoint
CREATE INDEX "auditLog_resource_idx" ON "audit_log" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auditLog_org_chainIndex_idx" ON "audit_log" USING btree ("organization_id","chain_index");
CREATE TYPE "public"."protocol_execution_status" AS ENUM('IN_PROGRESS', 'COMPLETED', 'ABORTED');--> statement-breakpoint
CREATE TYPE "public"."sample_stage_status" AS ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."sample_status" AS ENUM('IN_PROGRESS', 'COMPLETED', 'ON_HOLD');--> statement-breakpoint
CREATE TABLE "protocol_execution" (
	"id" text PRIMARY KEY NOT NULL,
	"template_id" text NOT NULL,
	"sample_stage_id" text,
	"project_id" text NOT NULL,
	"status" "protocol_execution_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"step_data" jsonb DEFAULT '{}'::jsonb,
	"executed_by" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "protocol_template" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"organization_id" text NOT NULL,
	"created_by" text,
	"is_global" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sample" (
	"id" text PRIMARY KEY NOT NULL,
	"external_id" text NOT NULL,
	"project_id" text NOT NULL,
	"workflow_id" text NOT NULL,
	"current_stage" text NOT NULL,
	"status" "sample_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sample_attachment" (
	"id" text PRIMARY KEY NOT NULL,
	"sample_stage_id" text NOT NULL,
	"filename" text NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"storage_path" text NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sample_stage" (
	"id" text PRIMARY KEY NOT NULL,
	"sample_id" text NOT NULL,
	"stage_key" text NOT NULL,
	"status" "sample_stage_status" DEFAULT 'PENDING' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb,
	"notes" text,
	"started_by" text,
	"started_at" timestamp,
	"completed_by" text,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sop" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category" text,
	"file_url" text,
	"file_name" text,
	"file_mime_type" text,
	"version" text DEFAULT 'v1.0',
	"organization_id" text NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workflow" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"organization_id" text NOT NULL,
	"stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "protocol_execution" ADD CONSTRAINT "protocol_execution_template_id_protocol_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."protocol_template"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_execution" ADD CONSTRAINT "protocol_execution_sample_stage_id_sample_stage_id_fk" FOREIGN KEY ("sample_stage_id") REFERENCES "public"."sample_stage"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_execution" ADD CONSTRAINT "protocol_execution_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_execution" ADD CONSTRAINT "protocol_execution_executed_by_user_id_fk" FOREIGN KEY ("executed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_template" ADD CONSTRAINT "protocol_template_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_template" ADD CONSTRAINT "protocol_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_workflow_id_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflow"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_attachment" ADD CONSTRAINT "sample_attachment_sample_stage_id_sample_stage_id_fk" FOREIGN KEY ("sample_stage_id") REFERENCES "public"."sample_stage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_attachment" ADD CONSTRAINT "sample_attachment_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_stage" ADD CONSTRAINT "sample_stage_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_stage" ADD CONSTRAINT "sample_stage_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_stage" ADD CONSTRAINT "sample_stage_completed_by_user_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop" ADD CONSTRAINT "sop_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop" ADD CONSTRAINT "sop_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow" ADD CONSTRAINT "workflow_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow" ADD CONSTRAINT "workflow_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "protocolExecution_templateId_idx" ON "protocol_execution" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "protocolExecution_projectId_idx" ON "protocol_execution" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "protocolExecution_sampleStageId_idx" ON "protocol_execution" USING btree ("sample_stage_id");--> statement-breakpoint
CREATE INDEX "protocolTemplate_organizationId_idx" ON "protocol_template" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "sample_projectId_idx" ON "sample" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "sample_workflowId_idx" ON "sample" USING btree ("workflow_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sample_externalId_projectId_idx" ON "sample" USING btree ("external_id","project_id");--> statement-breakpoint
CREATE INDEX "sampleAttachment_sampleStageId_idx" ON "sample_attachment" USING btree ("sample_stage_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sampleStage_sampleId_stageKey_idx" ON "sample_stage" USING btree ("sample_id","stage_key");--> statement-breakpoint
CREATE INDEX "sop_organizationId_idx" ON "sop" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "workflow_organizationId_idx" ON "workflow" USING btree ("organization_id");
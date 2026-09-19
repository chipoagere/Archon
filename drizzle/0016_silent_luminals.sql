CREATE TABLE "compliance_ai_finding" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"source_label" text NOT NULL,
	"severity" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"framework_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"dismissed_by" text,
	"dismissed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "complianceAiFinding_org_source_title_unique" UNIQUE("organization_id","source_type","source_id","title")
);
--> statement-breakpoint
CREATE TABLE "connector_custom_check" (
	"id" text PRIMARY KEY NOT NULL,
	"connector_id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"capability" text NOT NULL,
	"description" text NOT NULL,
	"path" text NOT NULL,
	"method" text DEFAULT 'GET' NOT NULL,
	"query" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"evaluator_kind" text NOT NULL,
	"present_text" text,
	"empty_text" text,
	"absent_text" text,
	"proposed_by" text DEFAULT 'ai' NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"approved_by" text,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "connectorCustomCheck_connector_key_unique" UNIQUE("connector_id","key")
);
--> statement-breakpoint
ALTER TABLE "compliance_ai_finding" ADD CONSTRAINT "compliance_ai_finding_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_ai_finding" ADD CONSTRAINT "compliance_ai_finding_dismissed_by_user_id_fk" FOREIGN KEY ("dismissed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_custom_check" ADD CONSTRAINT "connector_custom_check_connector_id_external_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."external_connector"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_custom_check" ADD CONSTRAINT "connector_custom_check_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "complianceAiFinding_organizationId_idx" ON "compliance_ai_finding" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "connectorCustomCheck_connectorId_idx" ON "connector_custom_check" USING btree ("connector_id");
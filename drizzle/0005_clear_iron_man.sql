CREATE TABLE "compliance_check" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"framework_id" text NOT NULL,
	"overall_status" text DEFAULT 'NOT_ASSESSED' NOT NULL,
	"notes" text,
	"reviewed_by" text,
	"reviewed_at" timestamp,
	"next_review_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "complianceCheck_org_framework_unique" UNIQUE("organization_id","framework_id")
);
--> statement-breakpoint
CREATE TABLE "compliance_framework" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"category" text DEFAULT 'custom' NOT NULL,
	"version" text DEFAULT '1.0' NOT NULL,
	"requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_built_in" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_item_status" (
	"id" text PRIMARY KEY NOT NULL,
	"check_id" text NOT NULL,
	"requirement_key" text NOT NULL,
	"status" text DEFAULT 'NOT_ASSESSED' NOT NULL,
	"evidence" text,
	"notes" text,
	"updated_by" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "complianceItemStatus_check_req_unique" UNIQUE("check_id","requirement_key")
);
--> statement-breakpoint
ALTER TABLE "compliance_check" ADD CONSTRAINT "compliance_check_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_check" ADD CONSTRAINT "compliance_check_framework_id_compliance_framework_id_fk" FOREIGN KEY ("framework_id") REFERENCES "public"."compliance_framework"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_check" ADD CONSTRAINT "compliance_check_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_framework" ADD CONSTRAINT "compliance_framework_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_framework" ADD CONSTRAINT "compliance_framework_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_item_status" ADD CONSTRAINT "compliance_item_status_check_id_compliance_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."compliance_check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_item_status" ADD CONSTRAINT "compliance_item_status_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "complianceCheck_organizationId_idx" ON "compliance_check" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "complianceFramework_organizationId_idx" ON "compliance_framework" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "complianceItemStatus_checkId_idx" ON "compliance_item_status" USING btree ("check_id");
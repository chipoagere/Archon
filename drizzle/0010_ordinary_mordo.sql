CREATE TABLE "sample_folder" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"color" text DEFAULT '#64748b' NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "sampleFolder_project_name_unique" UNIQUE("project_id","name")
);
--> statement-breakpoint
ALTER TABLE "sample" ADD COLUMN "folder_id" text;--> statement-breakpoint
ALTER TABLE "sample_folder" ADD CONSTRAINT "sample_folder_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_folder" ADD CONSTRAINT "sample_folder_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_folder" ADD CONSTRAINT "sample_folder_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sampleFolder_projectId_idx" ON "sample_folder" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "sampleFolder_organizationId_idx" ON "sample_folder" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_folder_id_sample_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."sample_folder"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sample_folderId_idx" ON "sample" USING btree ("folder_id");
ALTER TABLE "invitation" ADD COLUMN "project_id" text;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "research_role" "research_role";--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_projectId_idx" ON "invitation" USING btree ("project_id");
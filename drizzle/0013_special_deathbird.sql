CREATE TABLE "licence_reminder" (
	"id" text PRIMARY KEY NOT NULL,
	"licence_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"milestone" text NOT NULL,
	"sent_to" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "licenceReminder_licence_milestone_unique" UNIQUE("licence_id","milestone")
);
--> statement-breakpoint
ALTER TABLE "licence_reminder" ADD CONSTRAINT "licence_reminder_licence_id_licence_id_fk" FOREIGN KEY ("licence_id") REFERENCES "public"."licence"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licence_reminder" ADD CONSTRAINT "licence_reminder_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "licenceReminder_organizationId_idx" ON "licence_reminder" USING btree ("organization_id");
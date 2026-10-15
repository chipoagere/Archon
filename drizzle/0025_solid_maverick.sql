CREATE TYPE "public"."management_review_action_status" AS ENUM('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "management_review" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"review_date" timestamp NOT NULL,
	"chair_user_id" text NOT NULL,
	"attendee_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attendee_free_text" text,
	"agenda_inputs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decisions" text,
	"minutes" text,
	"snapshot" jsonb,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "management_review_action" (
	"id" text PRIMARY KEY NOT NULL,
	"review_id" text NOT NULL,
	"description" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"due_date" timestamp NOT NULL,
	"status" "management_review_action_status" DEFAULT 'PLANNED' NOT NULL,
	"closed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "management_review" ADD CONSTRAINT "management_review_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "management_review" ADD CONSTRAINT "management_review_chair_user_id_user_id_fk" FOREIGN KEY ("chair_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "management_review" ADD CONSTRAINT "management_review_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "management_review_action" ADD CONSTRAINT "management_review_action_review_id_management_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."management_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "management_review_action" ADD CONSTRAINT "management_review_action_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "managementReview_organizationId_idx" ON "management_review" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "managementReviewAction_reviewId_idx" ON "management_review_action" USING btree ("review_id");
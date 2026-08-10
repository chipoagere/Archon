CREATE TABLE "quote_request" (
	"id" text PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"contact_name" text NOT NULL,
	"email" text NOT NULL,
	"laboratory" text NOT NULL,
	"country" text,
	"message" text,
	"organization_id" text,
	"status" text DEFAULT 'new' NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quote_request" ADD CONSTRAINT "quote_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quoteRequest_status_idx" ON "quote_request" USING btree ("status");--> statement-breakpoint
CREATE INDEX "quoteRequest_createdAt_idx" ON "quote_request" USING btree ("created_at");
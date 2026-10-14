CREATE TABLE "audit_anchor" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"chain_index" integer,
	"head_hash" text,
	"message" text NOT NULL,
	"signature" text NOT NULL,
	"public_key_fingerprint" text NOT NULL,
	"anchored_at" timestamp DEFAULT now() NOT NULL,
	"anchored_by" text
);
--> statement-breakpoint
CREATE TABLE "audit_anchor_key" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"public_key" text NOT NULL,
	"private_key_encrypted" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "audit_anchor_key_organization_id_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "contact_address" text;--> statement-breakpoint
ALTER TABLE "audit_anchor" ADD CONSTRAINT "audit_anchor_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_anchor" ADD CONSTRAINT "audit_anchor_anchored_by_user_id_fk" FOREIGN KEY ("anchored_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_anchor_key" ADD CONSTRAINT "audit_anchor_key_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auditAnchor_organizationId_idx" ON "audit_anchor" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "auditAnchor_org_anchoredAt_idx" ON "audit_anchor" USING btree ("organization_id","anchored_at");
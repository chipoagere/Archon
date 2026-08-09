CREATE TABLE "payment_order" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider" text NOT NULL,
	"tier" text NOT NULL,
	"months" integer DEFAULT 12 NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_reference" text,
	"poll_url" text,
	"licence_id" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"paid_at" timestamp,
	"failure_reason" text
);
--> statement-breakpoint
CREATE TABLE "pilot_code" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"display_code" text NOT NULL,
	"max_redemptions" integer NOT NULL,
	"redemption_count" integer DEFAULT 0 NOT NULL,
	"tier" text NOT NULL,
	"duration_days" integer NOT NULL,
	"note" text,
	"disabled_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pilot_code_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "pilot_code_redemption" (
	"id" text PRIMARY KEY NOT NULL,
	"pilot_code_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"licence_id" text,
	"redeemed_by" text,
	"redeemed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pilotRedemption_organization_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pilot_code_redemption" ADD CONSTRAINT "pilot_code_redemption_pilot_code_id_pilot_code_id_fk" FOREIGN KEY ("pilot_code_id") REFERENCES "public"."pilot_code"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pilot_code_redemption" ADD CONSTRAINT "pilot_code_redemption_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pilot_code_redemption" ADD CONSTRAINT "pilot_code_redemption_redeemed_by_user_id_fk" FOREIGN KEY ("redeemed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paymentOrder_organizationId_idx" ON "payment_order" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "paymentOrder_status_idx" ON "payment_order" USING btree ("status");--> statement-breakpoint
CREATE INDEX "pilotCode_code_idx" ON "pilot_code" USING btree ("code");--> statement-breakpoint
CREATE INDEX "pilotRedemption_pilotCodeId_idx" ON "pilot_code_redemption" USING btree ("pilot_code_id");
CREATE TABLE "stock_alert" (
	"id" text PRIMARY KEY NOT NULL,
	"stock_item_id" text NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"threshold" text NOT NULL,
	"direction" text NOT NULL,
	"acknowledged" boolean DEFAULT false NOT NULL,
	"acknowledged_by" text,
	"acknowledged_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "expiry_date" timestamp;--> statement-breakpoint
ALTER TABLE "stock_item" ADD COLUMN "expiry_alert_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_alert" ADD CONSTRAINT "stock_alert_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_alert" ADD CONSTRAINT "stock_alert_acknowledged_by_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stockAlert_stockItemId_idx" ON "stock_alert" USING btree ("stock_item_id");
CREATE TYPE "public"."notebook_type" AS ENUM('FOLDER', 'ENTRY');--> statement-breakpoint
ALTER TABLE "notebook" ALTER COLUMN "content" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notebook" ADD COLUMN "type" "notebook_type" DEFAULT 'ENTRY' NOT NULL;--> statement-breakpoint
ALTER TABLE "notebook" ADD COLUMN "parent_id" text;--> statement-breakpoint
CREATE INDEX "notebook_parentId_idx" ON "notebook" USING btree ("parent_id");
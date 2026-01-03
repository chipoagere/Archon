CREATE TYPE "public"."project_status" AS ENUM('Active', 'Archived', 'Completed');--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "status" "project_status" DEFAULT 'Active' NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "is_starred" boolean DEFAULT false NOT NULL;
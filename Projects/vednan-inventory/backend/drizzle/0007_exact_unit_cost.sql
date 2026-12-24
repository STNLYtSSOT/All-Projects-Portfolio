ALTER TABLE "batches" ALTER COLUMN "unit_cost" SET DATA TYPE numeric(20, 8);--> statement-breakpoint
ALTER TABLE "invoice_lines" ALTER COLUMN "unit_cost" SET DATA TYPE numeric(20, 8);

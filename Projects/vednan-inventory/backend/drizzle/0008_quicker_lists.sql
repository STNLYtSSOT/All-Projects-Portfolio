DROP INDEX "invoices_register_date_idx";--> statement-breakpoint
DROP INDEX "stock_levels_product_idx";--> statement-breakpoint
CREATE INDEX "invoices_register_newest_idx" ON "invoices" USING btree ("register","invoice_date" DESC NULLS LAST,"created_at" DESC,"id");--> statement-breakpoint
CREATE INDEX "issues_newest_idx" ON "issues" USING btree ("issued_at" DESC,"id");--> statement-breakpoint
CREATE INDEX "payments_newest_idx" ON "payments" USING btree ("paid_on" DESC NULLS LAST,"created_at" DESC,"id");--> statement-breakpoint
CREATE INDEX "stock_levels_product_location_idx" ON "stock_levels" USING btree ("product_id","location_id");--> statement-breakpoint
CREATE INDEX "stock_levels_in_stock_idx" ON "stock_levels" USING btree ("product_id") WHERE "stock_levels"."on_hand" > 0;
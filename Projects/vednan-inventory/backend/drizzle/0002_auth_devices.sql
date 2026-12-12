DROP INDEX "devices_hash_uq";--> statement-breakpoint
DROP INDEX "devices_user_idx";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_pending_enc" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_last_step" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "devices_user_hash_uq" ON "devices" USING btree ("user_id","device_hash");--> statement-breakpoint
CREATE INDEX "devices_hash_idx" ON "devices" USING btree ("device_hash");
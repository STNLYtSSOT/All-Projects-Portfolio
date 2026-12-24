CREATE TABLE "location_minimums" (
	"product_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"min_level" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "location_minimums_pk" PRIMARY KEY("product_id","location_id"),
	CONSTRAINT "location_minimums_level" CHECK ("location_minimums"."min_level" >= 0)
);
--> statement-breakpoint
CREATE TABLE "void_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"payment_id" uuid,
	"reason" text NOT NULL,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "void_requests_not_self_approved" CHECK ("void_requests"."decided_by" IS NULL OR "void_requests"."created_by" IS NULL OR "void_requests"."decided_by" <> "void_requests"."created_by"),
	CONSTRAINT "void_requests_decided" CHECK ("void_requests"."status" = 'pending' OR ("void_requests"."decided_by" IS NOT NULL AND "void_requests"."decided_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "location_minimums" ADD CONSTRAINT "location_minimums_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_minimums" ADD CONSTRAINT "location_minimums_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_minimums" ADD CONSTRAINT "location_minimums_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_requests" ADD CONSTRAINT "void_requests_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_requests" ADD CONSTRAINT "void_requests_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_requests" ADD CONSTRAINT "void_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_requests" ADD CONSTRAINT "void_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "void_requests_status_idx" ON "void_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "void_requests_invoice_idx" ON "void_requests" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "void_requests_invoice_pending_uq" ON "void_requests" USING btree ("invoice_id") WHERE "void_requests"."status" = 'pending' AND "void_requests"."payment_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "void_requests_payment_pending_uq" ON "void_requests" USING btree ("payment_id") WHERE "void_requests"."status" = 'pending' AND "void_requests"."payment_id" IS NOT NULL;
import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddBookingsPaymentsRentalsPayouts1791000007000 implements MigrationInterface {
  name = "AddBookingsPaymentsRentalsPayouts1791000007000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."booking_status" AS ENUM (
        'PENDING', 'AWAITING_PAYMENT', 'REJECTED', 'CONFIRMED', 'CANCELLED', 'EXPIRED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."payment_method" AS ENUM (
        'CARD_3DS', 'KASPI_QR', 'HALYK_QR', 'KASPI_RED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."payment_status" AS ENUM (
        'PENDING', 'REQUIRES_3DS', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."rental_status" AS ENUM (
        'UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."payout_status" AS ENUM (
        'HELD', 'PAID_OUT'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "bookings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "listing_id" uuid NOT NULL,
        "tenant_id" uuid NOT NULL,
        "owner_id" uuid NOT NULL,
        "start_date" date NOT NULL,
        "end_date" date NOT NULL,
        "months" smallint NOT NULL,
        "price_monthly_snapshot" integer NOT NULL,
        "discount_rate" double precision NOT NULL DEFAULT 0,
        "discount_amount" integer NOT NULL DEFAULT 0,
        "total_amount" integer NOT NULL,
        "status" "public"."booking_status" NOT NULL DEFAULT 'PENDING',
        "instant_booking" boolean NOT NULL DEFAULT false,
        "contract_accepted_at" TIMESTAMP WITH TIME ZONE,
        "save_payment_method" boolean NOT NULL DEFAULT false,
        "auto_renew" boolean NOT NULL DEFAULT false,
        "tenant_full_name" character varying(120),
        "tenant_iin" character varying(12),
        "tenant_phone" character varying(32),
        "decision_at" TIMESTAMP WITH TIME ZONE,
        "decision_note" character varying(300),
        CONSTRAINT "PK_bookings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_bookings_listing" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_bookings_tenant" FOREIGN KEY ("tenant_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_bookings_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_bookings_listing_dates" ON "bookings" ("listing_id", "start_date", "end_date")`);
    await queryRunner.query(`CREATE INDEX "IDX_bookings_tenant" ON "bookings" ("tenant_id", "created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_bookings_owner" ON "bookings" ("owner_id", "status")`);

    await queryRunner.query(`
      CREATE TABLE "payments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "booking_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "method" "public"."payment_method" NOT NULL,
        "status" "public"."payment_status" NOT NULL DEFAULT 'PENDING',
        "amount" integer NOT NULL,
        "currency" character varying(8) NOT NULL DEFAULT 'KZT',
        "idempotency_key" character varying(120) NOT NULL,
        "test_token" character varying(120),
        "card_mask" character varying(80),
        "failure_reason" character varying(160),
        "qr_expires_at" TIMESTAMP WITH TIME ZONE,
        "paid_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_payments" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_payments_idempotency" UNIQUE ("idempotency_key"),
        CONSTRAINT "FK_payments_booking" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_payments_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_payments_booking" ON "payments" ("booking_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_payments_user" ON "payments" ("user_id", "created_at")`);

    await queryRunner.query(`
      CREATE TABLE "rentals" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "booking_id" uuid NOT NULL,
        "listing_id" uuid NOT NULL,
        "tenant_id" uuid NOT NULL,
        "owner_id" uuid NOT NULL,
        "start_date" date NOT NULL,
        "end_date" date NOT NULL,
        "months" smallint NOT NULL,
        "paid_amount" integer NOT NULL,
        "payment_method_mask" character varying(80) NOT NULL,
        "access_type" character varying(16) NOT NULL,
        "access_code" character varying(32) NOT NULL,
        "status" "public"."rental_status" NOT NULL DEFAULT 'UPCOMING',
        "save_payment_method" boolean NOT NULL DEFAULT false,
        "auto_renew" boolean NOT NULL DEFAULT false,
        "contract_accepted_at" TIMESTAMP WITH TIME ZONE,
        "completed_at" TIMESTAMP WITH TIME ZONE,
        "reminder_3d_sent_at" TIMESTAMP WITH TIME ZONE,
        "review_invited_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_rentals" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_rentals_booking" UNIQUE ("booking_id"),
        CONSTRAINT "FK_rentals_booking" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_rentals_listing" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_rentals_tenant" FOREIGN KEY ("tenant_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_rentals_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_rentals_tenant_dates" ON "rentals" ("tenant_id", "start_date", "end_date")`);
    await queryRunner.query(`CREATE INDEX "IDX_rentals_owner_status" ON "rentals" ("owner_id", "status")`);
    await queryRunner.query(`CREATE INDEX "IDX_rentals_listing_dates" ON "rentals" ("listing_id", "start_date", "end_date")`);

    await queryRunner.query(`
      CREATE TABLE "receipts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "rental_id" uuid NOT NULL,
        "receipt_number" character varying(32) NOT NULL,
        "amount" integer NOT NULL,
        "currency" character varying(8) NOT NULL DEFAULT 'KZT',
        "payment_method_mask" character varying(80) NOT NULL,
        "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "tenant_address_snapshot" character varying(250),
        "payload_json" jsonb NOT NULL,
        CONSTRAINT "PK_receipts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_receipts_rental" UNIQUE ("rental_id"),
        CONSTRAINT "UQ_receipts_number" UNIQUE ("receipt_number"),
        CONSTRAINT "FK_receipts_rental" FOREIGN KEY ("rental_id") REFERENCES "rentals"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "payout_methods" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "user_id" uuid NOT NULL,
        "iban" character varying(34) NOT NULL,
        "bank_name" character varying(120) NOT NULL,
        "recipient_name" character varying(120) NOT NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_payout_methods" PRIMARY KEY ("id"),
        CONSTRAINT "FK_payout_methods_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_payout_methods_user" ON "payout_methods" ("user_id")`);

    await queryRunner.query(`
      CREATE TABLE "payouts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "rental_id" uuid NOT NULL,
        "owner_id" uuid NOT NULL,
        "payout_method_id" uuid,
        "gross_amount" integer NOT NULL,
        "platform_fee" integer NOT NULL DEFAULT 0,
        "net_amount" integer NOT NULL,
        "status" "public"."payout_status" NOT NULL DEFAULT 'HELD',
        "held_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "released_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_payouts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_payouts_rental" UNIQUE ("rental_id"),
        CONSTRAINT "FK_payouts_rental" FOREIGN KEY ("rental_id") REFERENCES "rentals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_payouts_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_payouts_method" FOREIGN KEY ("payout_method_id") REFERENCES "payout_methods"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_payouts_owner_status" ON "payouts" ("owner_id", "status")`);

    // Add FK from reviews.rental_id -> rentals(id) as specified in docs/contracts.md
    await queryRunner.query(`
      ALTER TABLE "reviews"
      ADD CONSTRAINT "FK_reviews_rental"
      FOREIGN KEY ("rental_id") REFERENCES "rentals"("id") ON DELETE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT IF EXISTS "FK_reviews_rental"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payouts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payout_methods"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "receipts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "rentals"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "bookings"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."payout_status"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."rental_status"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."payment_status"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."payment_method"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."booking_status"`);
  }
}

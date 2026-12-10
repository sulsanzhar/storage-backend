import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddAccountsChatNotifications1791000006000 implements MigrationInterface {
  name = "AddAccountsChatNotifications1791000006000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'MODERATOR'`);
    await queryRunner.query(`ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'SUPPORT'`);

    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "phone_verified" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "city" character varying(80) NOT NULL DEFAULT 'Almaty',
        ADD COLUMN IF NOT EXISTS "terms_accepted_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "last_seen_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."otp_purpose" AS ENUM ('LOGIN', 'PASSWORD_RESET', 'PHONE_CHANGE')
    `);
    await queryRunner.query(`
      CREATE TABLE "otp_codes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "phone" character varying(20) NOT NULL,
        "purpose" "public"."otp_purpose" NOT NULL,
        "user_id" uuid,
        "code_hash" character varying(64) NOT NULL,
        "demo_code" character varying(10),
        "attempts" integer NOT NULL DEFAULT 0,
        "max_attempts" integer NOT NULL DEFAULT 5,
        "expires_at" TIMESTAMPTZ NOT NULL,
        "consumed_at" TIMESTAMPTZ,
        CONSTRAINT "PK_otp_codes_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_otp_codes_phone_purpose" ON "otp_codes" ("phone", "purpose")`,
    );

    await queryRunner.query(`
      CREATE TYPE "public"."social_provider" AS ENUM ('GOOGLE', 'APPLE', 'TELEGRAM')
    `);
    await queryRunner.query(`
      CREATE TABLE "social_identities" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "user_id" uuid NOT NULL,
        "provider" "public"."social_provider" NOT NULL,
        "provider_user_id" character varying(128) NOT NULL,
        "username" character varying(80),
        "email" character varying(254),
        CONSTRAINT "UQ_social_provider_user" UNIQUE ("provider", "provider_user_id"),
        CONSTRAINT "PK_social_identities_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_social_identities_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_social_identities_user" ON "social_identities" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TYPE "public"."media_scope" AS ENUM ('AVATAR', 'CHAT_ATTACHMENT', 'LISTING', 'REVIEW')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."media_visibility" AS ENUM ('PUBLIC', 'PRIVATE')
    `);
    await queryRunner.query(`
      CREATE TABLE "media_files" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "owner_user_id" uuid NOT NULL,
        "scope" "public"."media_scope" NOT NULL,
        "visibility" "public"."media_visibility" NOT NULL DEFAULT 'PRIVATE',
        "chat_id" uuid,
        "original_name" character varying(255) NOT NULL,
        "mime_type" character varying(120) NOT NULL,
        "size_bytes" bigint NOT NULL,
        "storage_path" character varying(255) NOT NULL,
        CONSTRAINT "PK_media_files_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_media_files_owner" ON "media_files" ("owner_user_id")`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_media_files_chat" ON "media_files" ("chat_id")`);

    await queryRunner.query(`CREATE TYPE "public"."chat_kind" AS ENUM ('LISTING', 'SUPPORT')`);
    await queryRunner.query(`
      CREATE TABLE "chats" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "kind" "public"."chat_kind" NOT NULL DEFAULT 'LISTING',
        "listing_id" character varying(64),
        "booking_id" character varying(64),
        "listing_snapshot" jsonb,
        CONSTRAINT "PK_chats_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_chats_listing_id" ON "chats" ("listing_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_chats_booking_id" ON "chats" ("booking_id")`);

    await queryRunner.query(`
      CREATE TYPE "public"."chat_participant_role" AS ENUM ('RENTER', 'OWNER', 'SUPPORT', 'MODERATOR')
    `);
    await queryRunner.query(`
      CREATE TABLE "chat_participants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "chat_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "participant_role" "public"."chat_participant_role" NOT NULL DEFAULT 'RENTER',
        "archived" boolean NOT NULL DEFAULT false,
        "deleted_for_user_at" TIMESTAMPTZ,
        "draft" text NOT NULL DEFAULT '',
        "last_read_message_id" uuid,
        "last_read_at" TIMESTAMPTZ,
        CONSTRAINT "UQ_chat_participants_chat_user" UNIQUE ("chat_id", "user_id"),
        CONSTRAINT "PK_chat_participants_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_participants_chat" FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_participants_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_participants_user" ON "chat_participants" ("user_id")`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."chat_message_sender_type" AS ENUM ('USER', 'SYSTEM')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."chat_system_message_kind" AS ENUM ('INFO', 'OK', 'PAY', 'DATE')`,
    );
    await queryRunner.query(`
      CREATE TABLE "chat_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "chat_id" uuid NOT NULL,
        "sender_user_id" uuid,
        "sender_type" "public"."chat_message_sender_type" NOT NULL DEFAULT 'USER',
        "system_kind" "public"."chat_system_message_kind",
        "event_id" character varying(160),
        "body" text NOT NULL DEFAULT '',
        "attachment_media_id" uuid,
        "attachment_name" character varying(255),
        "attachment_mime" character varying(120),
        "attachment_size" bigint,
        CONSTRAINT "UQ_chat_messages_event_id" UNIQUE ("event_id"),
        CONSTRAINT "PK_chat_messages_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_messages_chat" FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_messages_chat_created" ON "chat_messages" ("chat_id", "created_at")`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."chat_report_status" AS ENUM ('OPEN', 'REVIEWED', 'CLOSED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "chat_reports" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "chat_id" uuid NOT NULL,
        "reporter_user_id" uuid NOT NULL,
        "reason" character varying(300) NOT NULL,
        "details" text,
        "status" "public"."chat_report_status" NOT NULL DEFAULT 'OPEN',
        CONSTRAINT "PK_chat_reports_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_reports_chat" FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."notification_kind" AS ENUM ('REQUEST', 'MESSAGE', 'PUBLISHED', 'REJECTED', 'RENT', 'REVIEW', 'SYSTEM')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."notification_category" AS ENUM ('RENTALS', 'LISTINGS', 'MESSAGES', 'SYSTEM')
    `);
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "user_id" uuid NOT NULL,
        "event_id" character varying(160),
        "kind" "public"."notification_kind" NOT NULL,
        "category" "public"."notification_category" NOT NULL,
        "title" character varying(200) NOT NULL,
        "body" text NOT NULL,
        "action_label" character varying(80),
        "action_to" character varying(255),
        "action_primary" boolean NOT NULL DEFAULT false,
        "is_read" boolean NOT NULL DEFAULT false,
        "read_at" TIMESTAMPTZ,
        "delivery_channels" jsonb NOT NULL DEFAULT '[]'::jsonb,
        CONSTRAINT "UQ_notifications_user_event" UNIQUE ("user_id", "event_id"),
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_user_read" ON "notifications" ("user_id", "is_read")`,
    );

    await queryRunner.query(`
      CREATE TABLE "notification_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "user_id" uuid NOT NULL,
        "matrix" jsonb NOT NULL,
        "telegram_connected" boolean NOT NULL DEFAULT false,
        "telegram_username" character varying(64),
        CONSTRAINT "UQ_notification_settings_user" UNIQUE ("user_id"),
        CONSTRAINT "PK_notification_settings_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "domain_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "event_id" character varying(160) NOT NULL,
        "event_type" character varying(100) NOT NULL,
        "source_module" character varying(60) NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        CONSTRAINT "UQ_domain_events_event_id" UNIQUE ("event_id"),
        CONSTRAINT "PK_domain_events_id" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "domain_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notification_settings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notifications"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."notification_category"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."notification_kind"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_reports"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."chat_report_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_messages"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."chat_system_message_kind"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."chat_message_sender_type"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_participants"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."chat_participant_role"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chats"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."chat_kind"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "media_files"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."media_visibility"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."media_scope"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "social_identities"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."social_provider"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "otp_codes"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."otp_purpose"`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "deleted_at",
        DROP COLUMN IF EXISTS "last_seen_at",
        DROP COLUMN IF EXISTS "terms_accepted_at",
        DROP COLUMN IF EXISTS "city",
        DROP COLUMN IF EXISTS "phone_verified"
    `);
  }
}

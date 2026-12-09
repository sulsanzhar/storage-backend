import { type MigrationInterface, type QueryRunner } from "typeorm";

/**
 * Amirzhan: owner wizard, media, versioned 3D and moderation.
 * Additive only — the shared `listings` contract (AddListingsContract) is extended, never edited.
 */
export class ExtendListingsForOwner1791000006000 implements MigrationInterface {
  name = "ExtendListingsForOwner1791000006000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "listings"
        ADD COLUMN "draft_step" smallint NOT NULL DEFAULT 0,
        ADD COLUMN "wizard_form" jsonb NOT NULL DEFAULT '{}',
        ADD COLUMN "owner_contacts" jsonb NOT NULL DEFAULT '{}',
        ADD COLUMN "media_ids" uuid array NOT NULL DEFAULT '{}',
        ADD COLUMN "rejection_reasons" text array NOT NULL DEFAULT '{}',
        ADD COLUMN "moderator_comment" text,
        ADD COLUMN "moderated_by" uuid,
        ADD COLUMN "moderated_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN "submitted_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN "hidden_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN "rights_confirmed_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN "was_published" boolean NOT NULL DEFAULT false,
        ADD COLUMN "deleted_at" TIMESTAMP WITH TIME ZONE
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_listings_status_submitted" ON "listings" ("status", "submitted_at")`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."media_purpose" AS ENUM('listing', 'review', 'assistant', 'avatar', 'chat')`,
    );
    await queryRunner.query(`
      CREATE TABLE "media" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "owner_id" uuid NOT NULL,
        "purpose" "public"."media_purpose" NOT NULL,
        "listing_id" uuid,
        "mime_type" character varying(100) NOT NULL,
        "size_bytes" integer NOT NULL,
        "original_name" character varying(255) NOT NULL,
        "storage_key" character varying(255) NOT NULL,
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_media_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_media_owner_id" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_media_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_media_owner_id" ON "media" ("owner_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_media_listing_id" ON "media" ("listing_id")`);

    await queryRunner.query(`
      CREATE TABLE "listing_models" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "listing_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "input_key" character varying(64) NOT NULL,
        "inputs" jsonb NOT NULL,
        "room" jsonb NOT NULL,
        "fixtures" jsonb NOT NULL DEFAULT '[]',
        "source" character varying(8) NOT NULL,
        "ai_model" character varying(120),
        "ai_error" text,
        "summary" text,
        "seen" text array NOT NULL DEFAULT '{}',
        "created_by" uuid,
        CONSTRAINT "PK_listing_models_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_listing_models_version" UNIQUE ("listing_id", "version"),
        CONSTRAINT "CHK_listing_models_source" CHECK ("source" IN ('ai', 'cv')),
        CONSTRAINT "FK_listing_models_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "listing_moderation_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "listing_id" uuid NOT NULL,
        "moderator_id" uuid,
        "decision" character varying(16) NOT NULL,
        "reasons" text array NOT NULL DEFAULT '{}',
        "comment" text NOT NULL DEFAULT '',
        "model_version" integer,
        CONSTRAINT "PK_listing_moderation_log_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_listing_moderation_decision" CHECK ("decision" IN ('approved', 'rejected')),
        CONSTRAINT "FK_listing_moderation_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_listing_moderation_moderator_id" FOREIGN KEY ("moderator_id") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_listing_moderation_listing" ON "listing_moderation_log" ("listing_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "listing_moderation_log"`);
    await queryRunner.query(`DROP TABLE "listing_models"`);
    await queryRunner.query(`DROP TABLE "media"`);
    await queryRunner.query(`DROP TYPE "public"."media_purpose"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_listings_status_submitted"`);
    await queryRunner.query(`
      ALTER TABLE "listings"
        DROP COLUMN "deleted_at",
        DROP COLUMN "was_published",
        DROP COLUMN "rights_confirmed_at",
        DROP COLUMN "hidden_at",
        DROP COLUMN "submitted_at",
        DROP COLUMN "moderated_at",
        DROP COLUMN "moderated_by",
        DROP COLUMN "moderator_comment",
        DROP COLUMN "rejection_reasons",
        DROP COLUMN "media_ids",
        DROP COLUMN "owner_contacts",
        DROP COLUMN "wizard_form",
        DROP COLUMN "draft_step"
    `);
  }
}

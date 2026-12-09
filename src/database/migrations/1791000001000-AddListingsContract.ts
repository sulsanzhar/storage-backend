import { type MigrationInterface, type QueryRunner } from "typeorm";

export class AddListingsContract1791000001000 implements MigrationInterface {
  name = "AddListingsContract1791000001000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."listing_status" AS ENUM('DRAFT', 'MODERATION', 'PUBLISHED', 'REJECTED', 'HIDDEN')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."listing_type" AS ENUM('GARAGE', 'BOX', 'PANTRY', 'CONTAINER', 'ROOM', 'BASEMENT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."listing_access_type" AS ENUM('SELF', 'CALL')`,
    );
    await queryRunner.query(
      `CREATE TABLE "listings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "owner_id" uuid NOT NULL,
        "status" "public"."listing_status" NOT NULL DEFAULT 'DRAFT',
        "type" "public"."listing_type" NOT NULL,
        "title" character varying(160) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "city" character varying(80) NOT NULL DEFAULT 'Almaty',
        "district" character varying(80) NOT NULL,
        "address" character varying(200) NOT NULL,
        "lat" double precision NOT NULL,
        "lng" double precision NOT NULL,
        "area" double precision NOT NULL,
        "ceiling_height" double precision,
        "price_monthly" integer NOT NULL,
        "min_term_months" smallint NOT NULL DEFAULT 1,
        "amenities" text array NOT NULL DEFAULT '{}',
        "access_type" "public"."listing_access_type" NOT NULL DEFAULT 'SELF',
        "instant_booking" boolean NOT NULL DEFAULT false,
        "verified" boolean NOT NULL DEFAULT false,
        "cover_url" character varying(500),
        "photo_urls" text array NOT NULL DEFAULT '{}',
        "room_3d" jsonb,
        "published_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_listings_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_listings_owner_id" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_listings_status_city" ON "listings" ("status", "city")`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_listings_lat_lng" ON "listings" ("lat", "lng")`);
    await queryRunner.query(`CREATE INDEX "IDX_listings_owner_id" ON "listings" ("owner_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_listings_owner_id"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_listings_lat_lng"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_listings_status_city"`);
    await queryRunner.query(`DROP TABLE "listings"`);
    await queryRunner.query(`DROP TYPE "public"."listing_access_type"`);
    await queryRunner.query(`DROP TYPE "public"."listing_type"`);
    await queryRunner.query(`DROP TYPE "public"."listing_status"`);
  }
}

import { type MigrationInterface, type QueryRunner } from "typeorm";

export class AddCatalogStats1791000002000 implements MigrationInterface {
  name = "AddCatalogStats1791000002000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "listing_stats" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "listing_id" uuid NOT NULL,
        "views_count" integer NOT NULL DEFAULT 0,
        "favorites_count" integer NOT NULL DEFAULT 0,
        "reviews_count" integer NOT NULL DEFAULT 0,
        "rating_sum" double precision NOT NULL DEFAULT 0,
        "is_demo" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_listing_stats_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_listing_stats_listing_id" UNIQUE ("listing_id"),
        CONSTRAINT "FK_listing_stats_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "listing_stats"`);
  }
}

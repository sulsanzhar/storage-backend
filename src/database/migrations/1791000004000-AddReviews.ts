import { type MigrationInterface, type QueryRunner } from "typeorm";

export class AddReviews1791000004000 implements MigrationInterface {
  name = "AddReviews1791000004000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "reviews" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "rental_id" uuid NOT NULL,
        "listing_id" uuid NOT NULL,
        "author_id" uuid NOT NULL,
        "rating" smallint NOT NULL,
        "tags" text array NOT NULL DEFAULT '{}',
        "text" character varying(1000),
        "photo_media_ids" uuid array NOT NULL DEFAULT '{}',
        CONSTRAINT "PK_reviews_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_reviews_rental_id" UNIQUE ("rental_id"),
        CONSTRAINT "CHK_reviews_rating_range" CHECK ("rating" >= 1 AND "rating" <= 5),
        CONSTRAINT "FK_reviews_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_reviews_author_id" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_reviews_listing_created" ON "reviews" ("listing_id", "created_at" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_reviews_listing_created"`);
    await queryRunner.query(`DROP TABLE "reviews"`);
  }
}

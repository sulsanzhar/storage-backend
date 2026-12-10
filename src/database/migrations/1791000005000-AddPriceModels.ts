import { type MigrationInterface, type QueryRunner } from "typeorm";

export class AddPriceModels1791000005000 implements MigrationInterface {
  name = "AddPriceModels1791000005000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "price_models" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "version" integer NOT NULL,
        "lambda" double precision NOT NULL,
        "feature_names" text array NOT NULL,
        "weights" double precision array NOT NULL,
        "scaler_mean" double precision array NOT NULL,
        "scaler_std" double precision array NOT NULL,
        "sample_size" integer NOT NULL,
        "sample_fingerprint" character varying(128) NOT NULL,
        "mae" double precision NOT NULL,
        "r2" double precision NOT NULL,
        "is_active" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_price_models_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_price_models_version" UNIQUE ("version")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_price_models_active" ON "price_models" ("is_active") WHERE "is_active" = true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_price_models_active"`);
    await queryRunner.query(`DROP TABLE "price_models"`);
  }
}

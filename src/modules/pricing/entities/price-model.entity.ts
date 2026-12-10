import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";

@Entity("price_models")
@Index("UQ_price_models_active", ["isActive"], { unique: true, where: `"is_active" = true` })
export class PriceModel extends BaseEntity {
  @Column({ type: "integer", unique: true })
  version!: number;

  @Column({ type: "double precision" })
  lambda!: number;

  @Column({ name: "feature_names", type: "text", array: true })
  featureNames!: string[];

  @Column({ type: "double precision", array: true })
  weights!: number[];

  @Column({ name: "scaler_mean", type: "double precision", array: true })
  scalerMean!: number[];

  @Column({ name: "scaler_std", type: "double precision", array: true })
  scalerStd!: number[];

  @Column({ name: "sample_size", type: "integer" })
  sampleSize!: number;

  @Column({ name: "sample_fingerprint", type: "varchar", length: 128 })
  sampleFingerprint!: string;

  @Column({ type: "double precision" })
  mae!: number;

  @Column({ type: "double precision" })
  r2!: number;

  @Column({ name: "is_active", type: "boolean", default: false })
  isActive!: boolean;
}

import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { User } from "../../users/entities/user.entity";
import { SocialProvider } from "../enums/social-provider.enum";

@Entity("social_identities")
@Unique(["provider", "providerUserId"])
export class SocialIdentity extends BaseEntity {
  @Index()
  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: User;

  @Column({ type: "enum", enum: SocialProvider, enumName: "social_provider" })
  provider!: SocialProvider;

  @Column({ name: "provider_user_id", type: "varchar", length: 128 })
  providerUserId!: string;

  @Column({ type: "varchar", length: 80, nullable: true })
  username!: string | null;

  @Column({ type: "varchar", length: 254, nullable: true })
  email!: string | null;
}

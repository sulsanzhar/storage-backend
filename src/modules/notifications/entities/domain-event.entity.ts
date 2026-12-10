import { Column, Entity, Unique } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";

@Entity("domain_events")
@Unique(["eventId"])
export class DomainEvent extends BaseEntity {
  @Column({ name: "event_id", type: "varchar", length: 160 })
  eventId!: string;

  @Column({ name: "event_type", type: "varchar", length: 100 })
  eventType!: string;

  @Column({ name: "source_module", type: "varchar", length: 60 })
  sourceModule!: string;

  @Column({ type: "jsonb", default: () => "'{}'::jsonb" })
  payload!: object;
}

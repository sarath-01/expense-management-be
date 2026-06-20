import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

@Entity("bank_accounts")
export class BankAccount {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  name!: string;

  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  balance!: string;

  @Column({ type: "varchar", length: 16, default: "bank" })
  kind!: "bank" | "cash";

  @Column({ type: "varchar", length: 16, nullable: true })
  color?: string;

  @Column({ type: "int", default: 0 })
  sortOrder!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

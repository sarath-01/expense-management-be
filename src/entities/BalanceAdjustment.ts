import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from "typeorm";

@Entity("balance_adjustments")
export class BalanceAdjustment {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column("uuid")
  bankAccountId!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "date" })
  occurredOn!: string;

  @Column({ type: "text", nullable: true })
  note?: string;

  @Column({ type: "uuid", nullable: true })
  lentMoneyId?: string;

  @Column({ type: "varchar", length: 32, default: "manual" })
  source!: "manual" | "lent_repayment" | "loan_payment" | "expense";

  @CreateDateColumn()
  createdAt!: Date;
}

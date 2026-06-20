import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

@Entity("lent_money")
export class LentMoney {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  personName!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amountLent!: string;

  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  amountRepaid!: string;

  @Column({ type: "date", nullable: true })
  lentOn?: string;

  @Column({ type: "text", nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

@Entity("lent_repayments")
export class LentRepayment {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column("uuid")
  lentMoneyId!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "date" })
  paidOn!: string;

  @Column({ type: "uuid", nullable: true })
  bankAccountId?: string;

  @Column({ type: "text", nullable: true })
  note?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

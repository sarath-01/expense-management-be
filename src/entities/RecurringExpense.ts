import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

export type Frequency = "monthly" | "quarterly" | "yearly" | "custom";

@Entity("recurring_expenses")
export class RecurringExpense {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  name!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "varchar", length: 16 })
  frequency!: Frequency;

  /** When frequency=custom, fire every N months */
  @Column({ type: "int", nullable: true })
  intervalMonths?: number;

  /** YYYY-MM-01 — first occurrence */
  @Column({ type: "date" })
  startMonth!: string;

  /** Optional end month (null = forever) */
  @Column({ type: "date", nullable: true })
  endMonth?: string;

  @Column({ type: "uuid", nullable: true })
  defaultBankAccountId?: string;

  @Column({ type: "varchar", length: 32, nullable: true })
  category?: string;

  @Column({ type: "text", nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

/** Marks a specific recurring instance as paid in a given month */
@Entity("recurring_payments")
export class RecurringPayment {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column("uuid")
  recurringExpenseId!: string;

  @Index()
  @Column({ type: "date" })
  forMonth!: string;

  @Column({ type: "date" })
  paidOn!: string;

  @Column({ type: "uuid", nullable: true })
  bankAccountId?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

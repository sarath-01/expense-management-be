import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from "typeorm";

@Entity("daily_expenses")
export class DailyExpense {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column({ type: "date" })
  spentOn!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "varchar", length: 64 })
  category!: string;

  @Column({ type: "uuid", nullable: true })
  bankAccountId?: string;

  @Column({ type: "uuid", nullable: true })
  creditCardId?: string;

  @Column({ type: "text", nullable: true })
  note?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

@Entity("expense_categories")
export class ExpenseCategory {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  name!: string;

  @Column({ type: "varchar", length: 16, nullable: true })
  color?: string;

  @Column({ type: "varchar", length: 32, nullable: true })
  icon?: string;
}

/** Ad-hoc one-off month expenses (like "iPhone first installment") that
 *  appear in the Monthly View alongside EMIs but aren't recurring. */
@Entity("monthly_extras")
export class MonthlyExtra {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column({ type: "date" })
  forMonth!: string;

  @Column()
  name!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "boolean", default: false })
  paid!: boolean;

  @Column({ type: "date", nullable: true })
  paidOn?: string;

  @Column({ type: "uuid", nullable: true })
  bankAccountId?: string;

  @Column({ type: "text", nullable: true })
  note?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

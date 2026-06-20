import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from "typeorm";

export type LoanType =
  | "Loan"
  | "Chit Fund"
  | "Home Loan"
  | "Education Loan"
  | "Personal Loan"
  | "Product EMI"
  | "Subscription EMI"
  | "Reimbursable";

export type LoanStatus = "Active" | "Completed";

@Entity("loans")
export class Loan {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  name!: string;

  @Column({ type: "varchar", length: 32 })
  type!: LoanType;

  @Column({ type: "varchar", length: 16, default: "Active" })
  status!: LoanStatus;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  emiAmount!: string;

  @Column({ type: "int" })
  totalInstallments!: number;

  /** YYYY-MM-01 — the month installment #1 is due */
  @Column({ type: "date" })
  startMonth!: string;

  /** YYYY-MM-01 — auto-derived = startMonth + (totalInstallments - 1) months */
  @Column({ type: "date" })
  endMonth!: string;

  /** Optional: which bank/card the EMI auto-debits from (default for marking paid) */
  @Column({ type: "uuid", nullable: true })
  defaultBankAccountId?: string;

  /** Optional: which credit card this EMI is billed to (so it appears on that card's bill) */
  @Column({ type: "uuid", nullable: true })
  creditCardId?: string;

  @Column({ type: "text", nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

/**
 * A loan is divided into one or more phases. Each phase covers a range of
 * installment numbers (1-indexed, inclusive) and defines who pays what
 * percentage. The user is always identified by the special participant
 * name "__me__".
 *
 * Examples:
 *  - Simple solo loan: 1 phase, 1..N, [{ name: "__me__", pct: 100 }]
 *  - Car loan split:   1 phase, 1..84, [{ name: "__me__", pct: 50.43 }, { name: "Brother", pct: 49.57 }]
 *    (or store fixed amounts — see participantAmounts override below)
 *  - CRED-2 (friend pays first 12 of 24):
 *      Phase 1: 1..12, [{ "__me__": 52.13 }, { "Friend": 47.87 }]
 *      Phase 2: 13..24, [{ "__me__": 100 }]
 *  - KSFE (50 months, 3 phases): see seed.
 *  - Reimbursable (brother's mobile): 1 phase, [{ "Brother": 100 }] — me=0.
 */
export interface PhaseParticipant {
  name: string;       // "__me__" or any human name
  pct?: number;       // 0..100 — share of the EMI for this phase
  amount?: number;    // optional fixed-amount override (in INR). If set, ignored pct.
}

@Entity("loan_phases")
export class LoanPhase {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  loanId!: string;

  @Column({ type: "int" })
  startInstallment!: number;

  @Column({ type: "int" })
  endInstallment!: number;

  /** JSON array of participant shares for this phase. */
  @Column({ type: "jsonb" })
  participants!: PhaseParticipant[];

  @Column({ type: "int", default: 0 })
  sortOrder!: number;
}

/**
 * One pre-generated row per installment. Marking paid is O(1).
 * "myShare" is denormalized at row creation for fast monthly-view queries.
 */
@Entity("loan_schedule")
export class LoanScheduleItem {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  loanId!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column({ type: "int" })
  installmentNumber!: number;

  /** YYYY-MM-01 */
  @Index()
  @Column({ type: "date" })
  dueMonth!: string;

  @Column({ type: "numeric", precision: 14, scale: 2 })
  amountDue!: string;

  /** Denormalized: this user's share of amountDue for this installment */
  @Column({ type: "numeric", precision: 14, scale: 2 })
  myShare!: string;

  /** Denormalized: JSON snapshot of participant -> amount for this installment */
  @Column({ type: "jsonb" })
  shareBreakdown!: Record<string, number>;

  @Column({ type: "boolean", default: false })
  paid!: boolean;

  @Column({ type: "date", nullable: true })
  paidOn?: string;

  @Column({ type: "uuid", nullable: true })
  paidFromBankAccountId?: string;
}

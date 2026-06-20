import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

@Entity("credit_cards")
export class CreditCard {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Column()
  name!: string;

  @Column({ type: "varchar", length: 16, nullable: true })
  color?: string;

  @Column({ type: "int", default: 0 })
  sortOrder!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

@Entity("credit_card_transactions")
export class CreditCardTransaction {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column("uuid")
  userId!: string;

  @Index()
  @Column("uuid")
  creditCardId!: string;

  /** YYYY-MM-01 — billing month this txn rolls into */
  @Index()
  @Column({ type: "date" })
  billingMonth!: string;

  @Column({ type: "date", nullable: true })
  txnDate?: string;

  @Column({ type: "text", nullable: true })
  description?: string;

  /** May be negative for refunds/cashback */
  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: "varchar", length: 32, nullable: true })
  category?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

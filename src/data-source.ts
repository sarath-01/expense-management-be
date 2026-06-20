import "reflect-metadata";
import { DataSource } from "typeorm";
import * as dotenv from "dotenv";

import { User } from "./entities/User";
import { BankAccount } from "./entities/BankAccount";
import { BalanceAdjustment } from "./entities/BalanceAdjustment";
import { LentMoney, LentRepayment } from "./entities/LentMoney";
import { Loan, LoanPhase, LoanScheduleItem } from "./entities/Loan";
import { CreditCard, CreditCardTransaction } from "./entities/CreditCard";
import { RecurringExpense, RecurringPayment } from "./entities/RecurringExpense";
import { DailyExpense, ExpenseCategory, MonthlyExtra } from "./entities/DailyExpense";

dotenv.config();

export const AppDataSource = new DataSource({
  type: "postgres",
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  username: process.env.DB_USERNAME || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  database: process.env.DB_DATABASE || "expense_tracker",
  // synchronize=true is fine for this project (single-user, dev). For prod, switch to migrations.
  synchronize: true,
  logging: false,
  entities: [
    User,
    BankAccount,
    BalanceAdjustment,
    LentMoney,
    LentRepayment,
    Loan,
    LoanPhase,
    LoanScheduleItem,
    CreditCard,
    CreditCardTransaction,
    RecurringExpense,
    RecurringPayment,
    DailyExpense,
    ExpenseCategory,
    MonthlyExtra,
  ],
});

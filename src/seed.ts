import "reflect-metadata";
import bcrypt from "bcryptjs";
import { AppDataSource } from "./data-source";
import { User } from "./entities/User";
import { BankAccount } from "./entities/BankAccount";
import { LentMoney } from "./entities/LentMoney";
import { CreditCard } from "./entities/CreditCard";
import { RecurringExpense } from "./entities/RecurringExpense";
import { Loan, LoanPhase, LoanScheduleItem, LoanType, PhaseParticipant } from "./entities/Loan";
import { ExpenseCategory } from "./entities/DailyExpense";
import { addMonths } from "./utils/dates";
import { buildSchedule, ME } from "./utils/loanSchedule";

const DEMO_EMAIL = "demo@expense.local";
const DEMO_PASSWORD = "demo1234";

async function main() {
  await AppDataSource.initialize();
  console.log("[seed] connected");

  // ---- User -----------------------------------------------------------------
  const userRepo = AppDataSource.getRepository(User);
  let user = await userRepo.findOne({ where: { email: DEMO_EMAIL } });
  if (!user) {
    user = userRepo.create({
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
      name: "Demo User",
      monthlySalary: "109675.00",
    });
    await userRepo.save(user);
    console.log("[seed] created user");
  } else {
    user.monthlySalary = "109675.00";
    await userRepo.save(user);
    console.log("[seed] user already existed");
  }
  const userId = user.id;

  // Wipe prior demo data so seed is idempotent
  await AppDataSource.getRepository(LoanScheduleItem).delete({ userId });
  await AppDataSource.getRepository(LoanPhase).createQueryBuilder()
    .delete()
    .where(`"loanId" IN (SELECT id FROM loans WHERE "userId" = :uid)`, { uid: userId })
    .execute();
  await AppDataSource.getRepository(Loan).delete({ userId });
  await AppDataSource.getRepository(BankAccount).delete({ userId });
  await AppDataSource.getRepository(LentMoney).delete({ userId });
  await AppDataSource.getRepository(CreditCard).delete({ userId });
  await AppDataSource.getRepository(RecurringExpense).delete({ userId });
  await AppDataSource.getRepository(ExpenseCategory).delete({ userId });

  // ---- Banks ----------------------------------------------------------------
  const bankRepo = AppDataSource.getRepository(BankAccount);
  const banks = await bankRepo.save([
    bankRepo.create({ userId, name: "HDFC", balance: "27892.00", kind: "bank", color: "indigo", sortOrder: 0 }),
    bankRepo.create({ userId, name: "SBI", balance: "2000.00", kind: "bank", color: "blue", sortOrder: 1 }),
    bankRepo.create({ userId, name: "PNB", balance: "2000.00", kind: "bank", color: "amber", sortOrder: 2 }),
    bankRepo.create({ userId, name: "In Hand", balance: "0.00", kind: "cash", color: "emerald", sortOrder: 3 }),
  ]);
  const HDFC = banks[0].id;

  // ---- Lent -----------------------------------------------------------------
  const lentRepo = AppDataSource.getRepository(LentMoney);
  await lentRepo.save([
    lentRepo.create({ userId, personName: "Vibin", amountLent: "6300.00" }),
    lentRepo.create({ userId, personName: "Lalu", amountLent: "38400.00" }),
    lentRepo.create({ userId, personName: "Sathi", amountLent: "45000.00" }),
    lentRepo.create({ userId, personName: "Nandu", amountLent: "3000.00" }),
  ]);

  // ---- Credit Cards ---------------------------------------------------------
  const cardRepo = AppDataSource.getRepository(CreditCard);
  const cards = await cardRepo.save([
    cardRepo.create({ userId, name: "HDFC", color: "indigo", sortOrder: 0 }),
    cardRepo.create({ userId, name: "ICICI", color: "rose", sortOrder: 1 }),
    cardRepo.create({ userId, name: "ONE", color: "violet", sortOrder: 2 }),
    cardRepo.create({ userId, name: "SBI", color: "blue", sortOrder: 3 }),
  ]);
  const HDFC_CARD = cards[0].id;
  const ICICI_CARD = cards[1].id;

  // ---- Recurring expenses ---------------------------------------------------
  const recRepo = AppDataSource.getRepository(RecurringExpense);
  await recRepo.save([
    recRepo.create({
      userId,
      name: "Rent",
      amount: "7250.00",
      frequency: "monthly",
      startMonth: "2023-01-01",
      defaultBankAccountId: HDFC,
      category: "Housing",
    }),
    recRepo.create({
      userId,
      name: "LIC",
      amount: "3502.00",
      frequency: "quarterly",
      startMonth: "2023-01-01",
      defaultBankAccountId: HDFC,
      category: "Insurance",
    }),
  ]);

  // ---- Categories -----------------------------------------------------------
  const catRepo = AppDataSource.getRepository(ExpenseCategory);
  await catRepo.save(
    ["Food", "Travel", "Groceries", "Personal", "Subscriptions", "Other"].map((name) =>
      catRepo.create({ userId, name })
    )
  );

  // ---- Loans (the centerpiece) ---------------------------------------------
  await createLoan(userId, {
    name: "Car Loan",
    type: "Loan",
    emi: 11700,
    tenure: 84,
    startMonth: "2023-06-01",
    paidSoFar: 34, // current = 35 of 84 means 34 already paid
    phases: [{ start: 1, end: 84, parts: [{ name: ME, amount: 5900 }, { name: "Brother", amount: 5800 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "KSFE Chitty",
    type: "Chit Fund",
    emi: 20000,
    tenure: 50,
    startMonth: "2022-10-01",
    paidSoFar: 42, // current = 43 of 50
    phases: [
      { start: 1, end: 30, parts: [{ name: ME, pct: 50 }, { name: "Lalu", pct: 50 }] },
      { start: 31, end: 35, parts: [{ name: ME, pct: 50 }, { name: "Anisha", pct: 25 }, { name: "Sreenath", pct: 25 }] },
      { start: 36, end: 50, parts: [{ name: ME, pct: 75 }, { name: "Sreenath", pct: 25 }] },
    ],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "Linkage Home Loan",
    type: "Home Loan",
    emi: 10000,
    tenure: 22,
    startMonth: "2024-08-01", // current = 21 of 22 around Apr 2026 → started ~Aug 2024
    paidSoFar: 20,
    phases: [{ start: 1, end: 22, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "GYM EMI (ICICI)",
    type: "Product EMI",
    emi: 1730.84,
    tenure: 6,
    startMonth: "2026-03-01",
    paidSoFar: 1, // current = 2 of 6
    phases: [{ start: 1, end: 6, parts: [{ name: ME, pct: 100 }] }],
    cardId: ICICI_CARD,
  });

  await createLoan(userId, {
    name: "HDFC Mobile EMI (Brother)",
    type: "Reimbursable",
    emi: 3576,
    tenure: 9,
    startMonth: "2025-09-01", // current = 8 of 9 around Apr 2026
    paidSoFar: 7,
    phases: [{ start: 1, end: 9, parts: [{ name: "Brother", pct: 100 }] }],
    cardId: HDFC_CARD,
  });

  await createLoan(userId, {
    name: "HDFC Friend EMI",
    type: "Reimbursable",
    emi: 3388,
    tenure: 18,
    startMonth: "2026-04-01", // current = 1 of 18
    paidSoFar: 0,
    phases: [{ start: 1, end: 18, parts: [{ name: "Friend", pct: 100 }] }],
    cardId: HDFC_CARD,
  });

  await createLoan(userId, {
    name: "1% Subscription",
    type: "Subscription EMI",
    emi: 1367,
    tenure: 12,
    startMonth: "2025-06-01",
    paidSoFar: 10, // current = 11 of 12
    phases: [{ start: 1, end: 12, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "Parents Phone EMI",
    type: "Product EMI",
    emi: 1878,
    tenure: 12,
    startMonth: "2025-12-01",
    paidSoFar: 4, // current = 5 of 12
    phases: [{ start: 1, end: 12, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "Mattress EMI",
    type: "Product EMI",
    emi: 1690,
    tenure: 6,
    startMonth: "2026-04-01",
    paidSoFar: 0, // current = 1 of 6
    phases: [{ start: 1, end: 6, parts: [{ name: ME, pct: 50 }, { name: "Roommate", pct: 50 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "CRED-1",
    type: "Personal Loan",
    emi: 7034,
    tenure: 36,
    startMonth: "2024-03-01",
    paidSoFar: 25, // current = 26 of 36
    phases: [{ start: 1, end: 36, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  // CRED-2 — friend pays first 12 of 24
  await createLoan(userId, {
    name: "CRED-2",
    type: "Personal Loan",
    emi: 5013,
    tenure: 24,
    startMonth: "2025-10-01",
    paidSoFar: 6, // current = 7 of 24
    phases: [
      { start: 1, end: 12, parts: [{ name: ME, amount: 2613 }, { name: "Friend", amount: 2400 }] },
      { start: 13, end: 24, parts: [{ name: ME, pct: 100 }] },
    ],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "CRED-3",
    type: "Personal Loan",
    emi: 4211,
    tenure: 24,
    startMonth: "2026-02-01",
    paidSoFar: 2, // current = 3 of 24
    phases: [{ start: 1, end: 24, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  await createLoan(userId, {
    name: "PNB Education Loan",
    type: "Education Loan",
    emi: 5500,
    tenure: 52,
    startMonth: "2025-06-01", // current = 11 of 52 around Apr 2026
    paidSoFar: 10,
    phases: [{ start: 1, end: 52, parts: [{ name: ME, pct: 100 }] }],
    bankId: HDFC,
  });

  console.log("[seed] done. login:", DEMO_EMAIL, "/", DEMO_PASSWORD);
  process.exit(0);
}

interface PhaseSpec {
  start: number;
  end: number;
  parts: PhaseParticipant[];
}

interface LoanSpec {
  name: string;
  type: string;
  emi: number;
  tenure: number;
  startMonth: string;
  paidSoFar: number;
  phases: PhaseSpec[];
  bankId?: string;
  cardId?: string;
}

async function createLoan(userId: string, spec: LoanSpec) {
  const loanRepo = AppDataSource.getRepository(Loan);
  const phaseRepo = AppDataSource.getRepository(LoanPhase);
  const itemRepo = AppDataSource.getRepository(LoanScheduleItem);

  const loan = loanRepo.create({
    userId,
    name: spec.name,
    type: spec.type as LoanType,
    status: "Active",
    emiAmount: spec.emi.toFixed(2),
    totalInstallments: spec.tenure,
    startMonth: spec.startMonth,
    endMonth: addMonths(spec.startMonth, spec.tenure - 1),
    defaultBankAccountId: spec.bankId,
    creditCardId: spec.cardId,
  });
  await loanRepo.save(loan);

  const phases = await phaseRepo.save(
    spec.phases.map((p, idx) =>
      phaseRepo.create({
        loanId: loan.id,
        startInstallment: p.start,
        endInstallment: p.end,
        participants: p.parts,
        sortOrder: idx,
      })
    )
  );

  const items = buildSchedule({
    loanId: loan.id,
    userId,
    emi: spec.emi,
    totalInstallments: spec.tenure,
    startMonth: spec.startMonth,
    phases,
  });
  for (let i = 0; i < spec.paidSoFar && i < items.length; i++) {
    (items[i] as any).paid = true;
    (items[i] as any).paidOn = (items[i] as any).dueMonth;
  }
  await itemRepo.save(items as any);
  console.log(`[seed] loan ${spec.name} (${spec.tenure}mo, paid ${spec.paidSoFar})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

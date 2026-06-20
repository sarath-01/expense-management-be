import { Router } from "express";
import { Between } from "typeorm";
import { AppDataSource } from "../data-source";
import { User } from "../entities/User";
import { Loan, LoanScheduleItem } from "../entities/Loan";
import { RecurringExpense, RecurringPayment } from "../entities/RecurringExpense";
import { CreditCard, CreditCardTransaction } from "../entities/CreditCard";
import { MonthlyExtra, DailyExpense } from "../entities/DailyExpense";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { addMonths, monthsBetween, parseMonth } from "../utils/dates";

const router = Router();
router.use(authMiddleware);

interface MonthlyLine {
  kind: "loan" | "recurring" | "extra" | "card";
  refId: string;
  installmentId?: string;
  name: string;
  totalAmount: number;
  myShare: number;
  shareBreakdown?: Record<string, number>;
  installmentLabel?: string; // e.g., "36 of 84"
  paid: boolean;
  paidOn?: string;
  bankAccountId?: string;
  note?: string;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const month = (req.query.month as string) || new Date().toISOString().slice(0, 7) + "-01";
    const monthEnd = addMonths(month, 1);

    const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
    const salary = user ? Number(user.monthlySalary) : 0;

    // 1) Loan installments due in this month
    const loanItems = await AppDataSource.getRepository(LoanScheduleItem).find({
      where: { userId, dueMonth: month },
    });
    const loanIds = [...new Set(loanItems.map((i) => i.loanId))];
    const loans =
      loanIds.length > 0
        ? await AppDataSource.getRepository(Loan).find({ where: loanIds.map((id) => ({ id, userId })) })
        : [];
    const loansById: Record<string, Loan> = Object.fromEntries(loans.map((l) => [l.id, l]));

    const lines: MonthlyLine[] = [];
    for (const it of loanItems) {
      const loan = loansById[it.loanId];
      if (!loan) continue;
      lines.push({
        kind: "loan",
        refId: loan.id,
        installmentId: it.id,
        name: loan.name,
        totalAmount: Number(it.amountDue),
        myShare: Number(it.myShare),
        shareBreakdown: it.shareBreakdown,
        installmentLabel: `${it.installmentNumber} of ${loan.totalInstallments}`,
        paid: it.paid,
        paidOn: it.paidOn,
        bankAccountId: it.paidFromBankAccountId,
      });
    }

    // 2) Recurring expenses active this month
    const recurring = await AppDataSource.getRepository(RecurringExpense).find({ where: { userId } });
    const recurringPaid = await AppDataSource.getRepository(RecurringPayment).find({
      where: { userId, forMonth: month },
    });
    const paidRecurringIds = new Set(recurringPaid.map((p) => p.recurringExpenseId));

    for (const r of recurring) {
      if (!isDueInMonth(r, month)) continue;
      lines.push({
        kind: "recurring",
        refId: r.id,
        name: r.name,
        totalAmount: Number(r.amount),
        myShare: Number(r.amount),
        paid: paidRecurringIds.has(r.id),
        bankAccountId: r.defaultBankAccountId,
        note: r.category,
      });
    }

    // 3) Monthly extras
    const extras = await AppDataSource.getRepository(MonthlyExtra).find({
      where: { userId, forMonth: month },
    });
    for (const e of extras) {
      lines.push({
        kind: "extra",
        refId: e.id,
        name: e.name,
        totalAmount: Number(e.amount),
        myShare: Number(e.amount),
        paid: e.paid,
        paidOn: e.paidOn,
        bankAccountId: e.bankAccountId,
        note: e.note,
      });
    }

    // 4) Credit card bills as one line per card (sum of txns for the month).
    //    Note: reimbursable EMIs are stored as Loans with myShare=0, so the
    //    user's expense already excludes them. The card's bill total here is
    //    the SUM of card txns only — EMIs that auto-debit to the card live in
    //    the loan section above to keep things clear (otherwise we'd double-count).
    const cards = await AppDataSource.getRepository(CreditCard).find({ where: { userId } });
    if (cards.length > 0) {
      const txns = await AppDataSource.getRepository(CreditCardTransaction).find({
        where: { userId, billingMonth: month },
      });
      const byCard: Record<string, number> = {};
      for (const t of txns) {
        byCard[t.creditCardId] = (byCard[t.creditCardId] || 0) + Number(t.amount);
      }
      for (const c of cards) {
        const total = byCard[c.id] || 0;
        if (total === 0) continue;
        lines.push({
          kind: "card",
          refId: c.id,
          name: `${c.name} card bill`,
          totalAmount: total,
          myShare: total,
          paid: false,
        });
      }
    }

    const myExpensesTotal = lines.reduce((s, l) => s + l.myShare, 0);
    const myPaidSoFar = lines.filter((l) => l.paid).reduce((s, l) => s + l.myShare, 0);

    // Daily expenses for this month — counted separately on the dashboard
    const dailyTotal = await AppDataSource.getRepository(DailyExpense)
      .createQueryBuilder("d")
      .select("COALESCE(SUM(d.amount), 0)", "sum")
      .where("d.userId = :userId AND d.spentOn >= :start AND d.spentOn < :end", {
        userId,
        start: month,
        end: monthEnd,
      })
      .getRawOne<{ sum: string }>();

    res.json({
      month,
      salary,
      lines,
      totals: {
        myExpenses: myExpensesTotal,
        myPaidSoFar,
        expectedBalance: salary - myExpensesTotal,
        balanceAfterPaid: salary - myPaidSoFar,
        dailyExpenses: Number(dailyTotal?.sum || 0),
      },
    });
  })
);

function isDueInMonth(r: RecurringExpense, month: string): boolean {
  if (r.startMonth > month) return false;
  if (r.endMonth && r.endMonth < month) return false;
  const offset = monthsBetween(r.startMonth, month);
  if (offset < 0) return false;
  switch (r.frequency) {
    case "monthly":
      return true;
    case "quarterly":
      return offset % 3 === 0;
    case "yearly":
      return offset % 12 === 0;
    case "custom":
      return r.intervalMonths ? offset % r.intervalMonths === 0 : false;
  }
}

export default router;

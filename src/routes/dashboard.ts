import { Router } from "express";
import { In, MoreThanOrEqual } from "typeorm";
import { AppDataSource } from "../data-source";
import { User } from "../entities/User";
import { BankAccount } from "../entities/BankAccount";
import { LentMoney } from "../entities/LentMoney";
import { Loan, LoanScheduleItem } from "../entities/Loan";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { currentMonth } from "../utils/dates";

const router = Router();
router.use(authMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
    const banks = await AppDataSource.getRepository(BankAccount).find({
      where: { userId },
      order: { sortOrder: "ASC", createdAt: "ASC" },
    });
    const lent = await AppDataSource.getRepository(LentMoney).find({ where: { userId } });
    const loans = await AppDataSource.getRepository(Loan).find({ where: { userId, status: "Active" } });

    const totalBank = banks.reduce((s, b) => s + Number(b.balance), 0);
    const totalLent = lent.reduce((s, l) => s + (Number(l.amountLent) - Number(l.amountRepaid)), 0);

    let totalLoanBalance = 0;
    let myLoanBalance = 0;
    const activeLoanCards: any[] = [];

    if (loans.length > 0) {
      const ids = loans.map((l) => l.id);
      const items = await AppDataSource.getRepository(LoanScheduleItem).find({ where: { loanId: In(ids) } });
      for (const loan of loans) {
        const its = items.filter((i) => i.loanId === loan.id);
        const total = its.reduce((s, i) => s + Number(i.amountDue), 0);
        const myTotal = its.reduce((s, i) => s + Number(i.myShare), 0);
        const paid = its.filter((i) => i.paid);
        const totalPaid = paid.reduce((s, i) => s + Number(i.amountDue), 0);
        const myPaid = paid.reduce((s, i) => s + Number(i.myShare), 0);
        totalLoanBalance += total - totalPaid;
        myLoanBalance += myTotal - myPaid;
        activeLoanCards.push({
          id: loan.id,
          name: loan.name,
          type: loan.type,
          emiAmount: Number(loan.emiAmount),
          totalInstallments: loan.totalInstallments,
          currentInstallment: paid.length,
          progressPct: its.length ? (paid.length / its.length) * 100 : 0,
        });
      }
    }

    const month = currentMonth();
    const monthItems = await AppDataSource.getRepository(LoanScheduleItem).find({
      where: { userId, dueMonth: month },
    });
    const expectedFromLoans = monthItems.reduce((s, i) => s + Number(i.myShare), 0);

    res.json({
      user: { name: user?.name, email: user?.email, monthlySalary: Number(user?.monthlySalary || 0) },
      totals: {
        totalBank,
        totalLent,
        totalLoanBalance,
        myLoanBalance,
        netWorth: totalBank + totalLent - myLoanBalance,
      },
      banks: banks.map((b) => ({ ...b, balance: Number(b.balance) })),
      lent: lent.map((l) => {
        const a = Number(l.amountLent);
        const r = Number(l.amountRepaid);
        return {
          id: l.id,
          personName: l.personName,
          amountLent: a,
          amountRepaid: r,
          balance: a - r,
          progressPct: a > 0 ? (r / a) * 100 : 0,
        };
      }),
      activeLoans: activeLoanCards,
      currentMonth: month,
      thisMonth: {
        salary: Number(user?.monthlySalary || 0),
        expectedFromLoans,
      },
    });
  })
);

export default router;

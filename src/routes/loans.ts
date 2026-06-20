import { Router } from "express";
import { z } from "zod";
import { In } from "typeorm";
import { AppDataSource } from "../data-source";
import { Loan, LoanPhase, LoanScheduleItem, LoanType, PhaseParticipant } from "../entities/Loan";
import { BankAccount } from "../entities/BankAccount";
import { BalanceAdjustment } from "../entities/BalanceAdjustment";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";
import { addMonths } from "../utils/dates";
import { buildSchedule, ME } from "../utils/loanSchedule";

const router = Router();
router.use(authMiddleware);

const participantSchema: z.ZodType<PhaseParticipant> = z.object({
  name: z.string().min(1),
  pct: z.number().min(0).max(100).optional(),
  amount: z.number().nonnegative().optional(),
});

const phaseSchema = z.object({
  startInstallment: z.number().int().positive(),
  endInstallment: z.number().int().positive(),
  participants: z.array(participantSchema).min(1),
});

const loanCreateSchema = z.object({
  name: z.string().min(1),
  type: z.string(),
  emiAmount: z.number().positive(),
  totalInstallments: z.number().int().positive(),
  startMonth: z.string(),
  status: z.enum(["Active", "Completed"]).default("Active"),
  defaultBankAccountId: z.string().uuid().nullable().optional(),
  creditCardId: z.string().uuid().nullable().optional(),
  notes: z.string().optional(),
  phases: z.array(phaseSchema).min(1),
  /** Optional: # of installments already paid before this loan was added.
   *  We pre-mark schedule rows 1..paidSoFar as paid (no bank adjustment). */
  paidSoFar: z.number().int().min(0).optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const status = req.query.status as string | undefined;
    const where: any = { userId };
    if (status) where.status = status;
    const loans = await AppDataSource.getRepository(Loan).find({ where, order: { createdAt: "ASC" } });
    if (loans.length === 0) return res.json({ loans: [] });

    const ids = loans.map((l) => l.id);
    const allItems = await AppDataSource.getRepository(LoanScheduleItem).find({
      where: { loanId: In(ids) },
    });

    const out = loans.map((loan) => {
      const items = allItems.filter((i) => i.loanId === loan.id);
      const totalAmount = items.reduce((s, i) => s + Number(i.amountDue), 0);
      const myTotal = items.reduce((s, i) => s + Number(i.myShare), 0);
      const paidItems = items.filter((i) => i.paid);
      const myPaid = paidItems.reduce((s, i) => s + Number(i.myShare), 0);
      const totalPaid = paidItems.reduce((s, i) => s + Number(i.amountDue), 0);
      const currentInstallment = paidItems.length;
      return {
        ...loan,
        emiAmount: Number(loan.emiAmount),
        totalAmount,
        myTotal,
        totalPaid,
        myPaid,
        balance: totalAmount - totalPaid,
        myBalance: myTotal - myPaid,
        currentInstallment,
        progressPct: items.length > 0 ? (paidItems.length / items.length) * 100 : 0,
      };
    });
    res.json({ loans: out });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const loan = await AppDataSource.getRepository(Loan).findOne({
      where: { id: req.params.id, userId },
    });
    if (!loan) throw httpError(404, "Loan not found");
    const phases = await AppDataSource.getRepository(LoanPhase).find({
      where: { loanId: loan.id },
      order: { sortOrder: "ASC" },
    });
    const items = await AppDataSource.getRepository(LoanScheduleItem).find({
      where: { loanId: loan.id },
      order: { installmentNumber: "ASC" },
    });

    // Per-participant totals across the whole schedule
    const totalsByParticipant: Record<string, number> = {};
    for (const it of items) {
      for (const [name, amount] of Object.entries(it.shareBreakdown || {})) {
        totalsByParticipant[name] = (totalsByParticipant[name] || 0) + Number(amount);
      }
    }

    const totalAmount = items.reduce((s, i) => s + Number(i.amountDue), 0);
    const myTotal = items.reduce((s, i) => s + Number(i.myShare), 0);
    const paidItems = items.filter((i) => i.paid);
    const myPaid = paidItems.reduce((s, i) => s + Number(i.myShare), 0);
    const totalPaid = paidItems.reduce((s, i) => s + Number(i.amountDue), 0);

    res.json({
      loan: {
        ...loan,
        emiAmount: Number(loan.emiAmount),
        totalAmount,
        myTotal,
        totalPaid,
        myPaid,
        balance: totalAmount - totalPaid,
        myBalance: myTotal - myPaid,
        currentInstallment: paidItems.length,
        progressPct: items.length ? (paidItems.length / items.length) * 100 : 0,
        totalsByParticipant,
      },
      phases,
      schedule: items.map((i) => ({
        ...i,
        amountDue: Number(i.amountDue),
        myShare: Number(i.myShare),
      })),
    });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const data = loanCreateSchema.parse(req.body);

    // Validate phases cover 1..totalInstallments without gaps/overlap.
    const phasesSorted = [...data.phases].sort((a, b) => a.startInstallment - b.startInstallment);
    if (phasesSorted[0].startInstallment !== 1) {
      throw httpError(400, "First phase must start at installment 1");
    }
    for (let i = 0; i < phasesSorted.length; i++) {
      const p = phasesSorted[i];
      if (p.endInstallment < p.startInstallment) throw httpError(400, "Phase end must be >= start");
      if (i > 0 && phasesSorted[i].startInstallment !== phasesSorted[i - 1].endInstallment + 1) {
        throw httpError(400, "Phases must be contiguous");
      }
    }
    if (phasesSorted[phasesSorted.length - 1].endInstallment !== data.totalInstallments) {
      throw httpError(400, "Last phase must end at totalInstallments");
    }

    const endMonth = addMonths(data.startMonth, data.totalInstallments - 1);

    await AppDataSource.transaction(async (manager) => {
      const loanRepo = manager.getRepository(Loan);
      const phaseRepo = manager.getRepository(LoanPhase);
      const itemRepo = manager.getRepository(LoanScheduleItem);

      const loan = loanRepo.create({
        userId,
        name: data.name,
        type: data.type as LoanType,
        status: data.status,
        emiAmount: data.emiAmount.toFixed(2),
        totalInstallments: data.totalInstallments,
        startMonth: data.startMonth,
        endMonth,
        defaultBankAccountId: data.defaultBankAccountId || undefined,
        creditCardId: data.creditCardId || undefined,
        notes: data.notes,
      });
      await loanRepo.save(loan);

      const phaseEntities = phasesSorted.map((p, idx) =>
        phaseRepo.create({
          loanId: loan.id,
          startInstallment: p.startInstallment,
          endInstallment: p.endInstallment,
          participants: p.participants,
          sortOrder: idx,
        })
      );
      await phaseRepo.save(phaseEntities);

      const scheduleItems = buildSchedule({
        loanId: loan.id,
        userId,
        emi: data.emiAmount,
        totalInstallments: data.totalInstallments,
        startMonth: data.startMonth,
        phases: phaseEntities,
      });

      // Mark first N as paid if paidSoFar specified.
      if (data.paidSoFar && data.paidSoFar > 0) {
        for (let i = 0; i < Math.min(data.paidSoFar, scheduleItems.length); i++) {
          (scheduleItems[i] as any).paid = true;
          (scheduleItems[i] as any).paidOn = (scheduleItems[i] as any).dueMonth;
        }
      }

      await itemRepo.save(scheduleItems as any);
      res.status(201).json({ loanId: loan.id });
    });
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      name: z.string().optional(),
      status: z.enum(["Active", "Completed"]).optional(),
      notes: z.string().optional(),
      defaultBankAccountId: z.string().uuid().nullable().optional(),
      creditCardId: z.string().uuid().nullable().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(Loan);
    const loan = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!loan) throw httpError(404, "Loan not found");
    Object.assign(loan, data);
    await repo.save(loan);
    res.json({ loan });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(Loan);
    const loan = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!loan) throw httpError(404, "Loan not found");
    await AppDataSource.transaction(async (m) => {
      await m.getRepository(LoanScheduleItem).delete({ loanId: loan.id });
      await m.getRepository(LoanPhase).delete({ loanId: loan.id });
      await m.getRepository(Loan).remove(loan);
    });
    res.status(204).send();
  })
);

/** Mark/unmark a single installment as paid */
router.post(
  "/:loanId/installments/:installmentId/pay",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      paid: z.boolean(),
      paidOn: z.string().optional(),
      bankAccountId: z.string().uuid().nullable().optional(),
    });
    const data = schema.parse(req.body);
    const itemRepo = AppDataSource.getRepository(LoanScheduleItem);
    const item = await itemRepo.findOne({
      where: { id: req.params.installmentId, loanId: req.params.loanId, userId },
    });
    if (!item) throw httpError(404, "Installment not found");

    const wasPaid = item.paid;
    item.paid = data.paid;
    item.paidOn = data.paid ? data.paidOn || new Date().toISOString().slice(0, 10) : undefined;
    item.paidFromBankAccountId = data.paid ? data.bankAccountId || undefined : undefined;
    await itemRepo.save(item);

    // Bank deduction logic: if paying for the first time, deduct user's share.
    if (data.paid && !wasPaid && data.bankAccountId) {
      const bankRepo = AppDataSource.getRepository(BankAccount);
      const bank = await bankRepo.findOne({ where: { id: data.bankAccountId, userId } });
      if (bank) {
        const myShare = Number(item.myShare);
        if (myShare > 0) {
          bank.balance = (Number(bank.balance) - myShare).toFixed(2);
          await bankRepo.save(bank);
          const adjRepo = AppDataSource.getRepository(BalanceAdjustment);
          await adjRepo.save(
            adjRepo.create({
              userId,
              bankAccountId: bank.id,
              amount: (-myShare).toFixed(2),
              occurredOn: item.paidOn!,
              note: `EMI #${item.installmentNumber} on loan ${req.params.loanId}`,
              source: "loan_payment",
            })
          );
        }
      }
    }
    res.json({ item: { ...item, amountDue: Number(item.amountDue), myShare: Number(item.myShare) } });
  })
);

export default router;

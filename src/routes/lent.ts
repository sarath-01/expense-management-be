import { Router } from "express";
import { z } from "zod";
import { AppDataSource } from "../data-source";
import { LentMoney, LentRepayment } from "../entities/LentMoney";
import { BankAccount } from "../entities/BankAccount";
import { BalanceAdjustment } from "../entities/BalanceAdjustment";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";

const router = Router();
router.use(authMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const items = await AppDataSource.getRepository(LentMoney).find({
      where: { userId },
      order: { createdAt: "ASC" },
    });
    const enriched = items.map((it) => {
      const lent = Number(it.amountLent);
      const repaid = Number(it.amountRepaid);
      return {
        ...it,
        amountLent: lent,
        amountRepaid: repaid,
        balance: lent - repaid,
        progressPct: lent > 0 ? Math.min(100, (repaid / lent) * 100) : 0,
      };
    });
    res.json({
      lent: enriched,
      totalOutstanding: enriched.reduce((s, it) => s + it.balance, 0),
    });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      personName: z.string().min(1),
      amountLent: z.number().nonnegative(),
      lentOn: z.string().optional(),
      notes: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(LentMoney);
    const item = repo.create({
      userId,
      personName: data.personName,
      amountLent: data.amountLent.toFixed(2),
      lentOn: data.lentOn,
      notes: data.notes,
    });
    await repo.save(item);
    res.status(201).json({ item: { ...item, amountLent: Number(item.amountLent), amountRepaid: 0, balance: Number(item.amountLent) } });
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      personName: z.string().optional(),
      amountLent: z.number().nonnegative().optional(),
      notes: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(LentMoney);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    if (data.personName !== undefined) item.personName = data.personName;
    if (data.amountLent !== undefined) item.amountLent = data.amountLent.toFixed(2);
    if (data.notes !== undefined) item.notes = data.notes;
    await repo.save(item);
    res.json({ item });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(LentMoney);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    await repo.remove(item);
    res.status(204).send();
  })
);

router.post(
  "/:id/repay",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      amount: z.number().positive(),
      paidOn: z.string(),
      bankAccountId: z.string().uuid().optional(),
      note: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const lentRepo = AppDataSource.getRepository(LentMoney);
    const lent = await lentRepo.findOne({ where: { id: req.params.id, userId } });
    if (!lent) throw httpError(404, "Lent record not found");

    const repayRepo = AppDataSource.getRepository(LentRepayment);
    const repayment = repayRepo.create({
      userId,
      lentMoneyId: lent.id,
      amount: data.amount.toFixed(2),
      paidOn: data.paidOn,
      bankAccountId: data.bankAccountId,
      note: data.note,
    });
    await repayRepo.save(repayment);

    lent.amountRepaid = (Number(lent.amountRepaid) + data.amount).toFixed(2);
    await lentRepo.save(lent);

    // If a bank account was specified, credit it.
    if (data.bankAccountId) {
      const bankRepo = AppDataSource.getRepository(BankAccount);
      const bank = await bankRepo.findOne({ where: { id: data.bankAccountId, userId } });
      if (bank) {
        bank.balance = (Number(bank.balance) + data.amount).toFixed(2);
        await bankRepo.save(bank);
        const adjRepo = AppDataSource.getRepository(BalanceAdjustment);
        await adjRepo.save(
          adjRepo.create({
            userId,
            bankAccountId: bank.id,
            amount: data.amount.toFixed(2),
            occurredOn: data.paidOn,
            note: `Repayment from ${lent.personName}` + (data.note ? ` — ${data.note}` : ""),
            lentMoneyId: lent.id,
            source: "lent_repayment",
          })
        );
      }
    }

    res.status(201).json({ repayment: { ...repayment, amount: Number(repayment.amount) }, lent });
  })
);

router.get(
  "/:id/repayments",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repayments = await AppDataSource.getRepository(LentRepayment).find({
      where: { userId, lentMoneyId: req.params.id },
      order: { paidOn: "DESC" },
    });
    res.json({ repayments: repayments.map((r) => ({ ...r, amount: Number(r.amount) })) });
  })
);

export default router;

import { Router } from "express";
import { z } from "zod";
import { AppDataSource } from "../data-source";
import { RecurringExpense, RecurringPayment } from "../entities/RecurringExpense";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";

const router = Router();
router.use(authMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const items = await AppDataSource.getRepository(RecurringExpense).find({
      where: { userId },
      order: { createdAt: "ASC" },
    });
    res.json({ items: items.map((i) => ({ ...i, amount: Number(i.amount) })) });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      name: z.string().min(1),
      amount: z.number().nonnegative(),
      frequency: z.enum(["monthly", "quarterly", "yearly", "custom"]),
      intervalMonths: z.number().int().positive().optional(),
      startMonth: z.string(),
      endMonth: z.string().optional(),
      category: z.string().optional(),
      defaultBankAccountId: z.string().uuid().optional(),
      notes: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(RecurringExpense);
    const item = repo.create({
      userId,
      name: data.name,
      amount: data.amount.toFixed(2),
      frequency: data.frequency,
      intervalMonths: data.intervalMonths,
      startMonth: data.startMonth,
      endMonth: data.endMonth,
      category: data.category,
      defaultBankAccountId: data.defaultBankAccountId,
      notes: data.notes,
    });
    await repo.save(item);
    res.status(201).json({ item: { ...item, amount: Number(item.amount) } });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(RecurringExpense);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    await repo.remove(item);
    res.status(204).send();
  })
);

router.post(
  "/:id/pay",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      forMonth: z.string(),
      paidOn: z.string(),
      bankAccountId: z.string().uuid().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(RecurringPayment);
    const existing = await repo.findOne({
      where: { userId, recurringExpenseId: req.params.id, forMonth: data.forMonth },
    });
    if (existing) throw httpError(409, "Already paid for this month");
    const payment = repo.create({
      userId,
      recurringExpenseId: req.params.id,
      forMonth: data.forMonth,
      paidOn: data.paidOn,
      bankAccountId: data.bankAccountId,
    });
    await repo.save(payment);
    res.status(201).json({ payment });
  })
);

router.delete(
  "/:id/pay/:month",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(RecurringPayment);
    const payment = await repo.findOne({
      where: { userId, recurringExpenseId: req.params.id, forMonth: req.params.month },
    });
    if (!payment) throw httpError(404, "Payment not found");
    await repo.remove(payment);
    res.status(204).send();
  })
);

export default router;

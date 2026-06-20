import { Router } from "express";
import { z } from "zod";
import { Between } from "typeorm";
import { AppDataSource } from "../data-source";
import { DailyExpense, ExpenseCategory, MonthlyExtra } from "../entities/DailyExpense";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";
import { addMonths } from "../utils/dates";

const router = Router();
router.use(authMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const month = (req.query.month as string) || undefined;
    const category = (req.query.category as string) || undefined;
    const where: any = { userId };
    if (month) {
      const next = addMonths(month, 1);
      where.spentOn = Between(month, next);
    }
    if (category) where.category = category;
    const items = await AppDataSource.getRepository(DailyExpense).find({
      where,
      order: { spentOn: "DESC", createdAt: "DESC" },
    });
    res.json({
      items: items.map((i) => ({ ...i, amount: Number(i.amount) })),
      total: items.reduce((s, i) => s + Number(i.amount), 0),
    });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      spentOn: z.string(),
      amount: z.number().nonnegative(),
      category: z.string().min(1),
      bankAccountId: z.string().uuid().optional(),
      creditCardId: z.string().uuid().optional(),
      note: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(DailyExpense);
    const item = repo.create({
      userId,
      spentOn: data.spentOn,
      amount: data.amount.toFixed(2),
      category: data.category,
      bankAccountId: data.bankAccountId,
      creditCardId: data.creditCardId,
      note: data.note,
    });
    await repo.save(item);
    res.status(201).json({ item: { ...item, amount: Number(item.amount) } });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(DailyExpense);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    await repo.remove(item);
    res.status(204).send();
  })
);

// Categories
router.get(
  "/categories",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const cats = await AppDataSource.getRepository(ExpenseCategory).find({
      where: { userId },
      order: { name: "ASC" },
    });
    res.json({ categories: cats });
  })
);

router.post(
  "/categories",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({ name: z.string().min(1), color: z.string().optional(), icon: z.string().optional() });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(ExpenseCategory);
    const c = repo.create({ userId, ...data });
    await repo.save(c);
    res.status(201).json({ category: c });
  })
);

// Monthly extras (one-off expenses for a month, like "iPhone 1st installment")
router.get(
  "/extras",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const month = (req.query.month as string) || undefined;
    const where: any = { userId };
    if (month) where.forMonth = month;
    const items = await AppDataSource.getRepository(MonthlyExtra).find({
      where,
      order: { createdAt: "ASC" },
    });
    res.json({ items: items.map((i) => ({ ...i, amount: Number(i.amount) })) });
  })
);

router.post(
  "/extras",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      forMonth: z.string(),
      name: z.string().min(1),
      amount: z.number().nonnegative(),
      bankAccountId: z.string().uuid().optional(),
      note: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(MonthlyExtra);
    const item = repo.create({
      userId,
      forMonth: data.forMonth,
      name: data.name,
      amount: data.amount.toFixed(2),
      bankAccountId: data.bankAccountId,
      note: data.note,
    });
    await repo.save(item);
    res.status(201).json({ item: { ...item, amount: Number(item.amount) } });
  })
);

router.post(
  "/extras/:id/pay",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({ paid: z.boolean(), paidOn: z.string().optional() });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(MonthlyExtra);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    item.paid = data.paid;
    item.paidOn = data.paid ? data.paidOn || new Date().toISOString().slice(0, 10) : undefined;
    await repo.save(item);
    res.json({ item: { ...item, amount: Number(item.amount) } });
  })
);

router.delete(
  "/extras/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(MonthlyExtra);
    const item = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!item) throw httpError(404, "Not found");
    await repo.remove(item);
    res.status(204).send();
  })
);

export default router;

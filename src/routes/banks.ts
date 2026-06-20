import { Router } from "express";
import { z } from "zod";
import { AppDataSource } from "../data-source";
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
    const accounts = await AppDataSource.getRepository(BankAccount).find({
      where: { userId },
      order: { sortOrder: "ASC", createdAt: "ASC" },
    });
    res.json({
      accounts: accounts.map((a) => ({ ...a, balance: Number(a.balance) })),
      total: accounts.reduce((s, a) => s + Number(a.balance), 0),
    });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      name: z.string().min(1),
      balance: z.number().default(0),
      kind: z.enum(["bank", "cash"]).default("bank"),
      color: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(BankAccount);
    const account = repo.create({
      userId,
      name: data.name,
      balance: data.balance.toFixed(2),
      kind: data.kind,
      color: data.color,
    });
    await repo.save(account);
    res.status(201).json({ account: { ...account, balance: Number(account.balance) } });
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      name: z.string().optional(),
      color: z.string().optional(),
      sortOrder: z.number().int().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(BankAccount);
    const account = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!account) throw httpError(404, "Account not found");
    Object.assign(account, data);
    await repo.save(account);
    res.json({ account: { ...account, balance: Number(account.balance) } });
  })
);

router.post(
  "/:id/adjust",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      amount: z.number(), // can be + or -
      occurredOn: z.string(),
      note: z.string().optional(),
      lentMoneyId: z.string().uuid().optional(),
      source: z.enum(["manual", "lent_repayment", "loan_payment", "expense"]).default("manual"),
    });
    const data = schema.parse(req.body);
    const accountRepo = AppDataSource.getRepository(BankAccount);
    const account = await accountRepo.findOne({ where: { id: req.params.id, userId } });
    if (!account) throw httpError(404, "Account not found");
    const adjRepo = AppDataSource.getRepository(BalanceAdjustment);
    const adj = adjRepo.create({
      userId,
      bankAccountId: account.id,
      amount: data.amount.toFixed(2),
      occurredOn: data.occurredOn,
      note: data.note,
      lentMoneyId: data.lentMoneyId,
      source: data.source,
    });
    await adjRepo.save(adj);
    account.balance = (Number(account.balance) + data.amount).toFixed(2);
    await accountRepo.save(account);
    res.status(201).json({
      adjustment: { ...adj, amount: Number(adj.amount) },
      account: { ...account, balance: Number(account.balance) },
    });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(BankAccount);
    const account = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!account) throw httpError(404, "Account not found");
    await repo.remove(account);
    res.status(204).send();
  })
);

router.get(
  "/:id/adjustments",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const adjustments = await AppDataSource.getRepository(BalanceAdjustment).find({
      where: { userId, bankAccountId: req.params.id },
      order: { occurredOn: "DESC", createdAt: "DESC" },
      take: 200,
    });
    res.json({
      adjustments: adjustments.map((a) => ({ ...a, amount: Number(a.amount) })),
    });
  })
);

export default router;

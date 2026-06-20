import { Router } from "express";
import { z } from "zod";
import { AppDataSource } from "../data-source";
import { CreditCard, CreditCardTransaction } from "../entities/CreditCard";
import { authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";

const router = Router();
router.use(authMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const cards = await AppDataSource.getRepository(CreditCard).find({
      where: { userId },
      order: { sortOrder: "ASC", createdAt: "ASC" },
    });
    res.json({ cards });
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({ name: z.string().min(1), color: z.string().optional() });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(CreditCard);
    const card = repo.create({ userId, ...data });
    await repo.save(card);
    res.status(201).json({ card });
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({ name: z.string().optional(), color: z.string().optional() });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(CreditCard);
    const card = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!card) throw httpError(404, "Card not found");
    Object.assign(card, data);
    await repo.save(card);
    res.json({ card });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(CreditCard);
    const card = await repo.findOne({ where: { id: req.params.id, userId } });
    if (!card) throw httpError(404, "Card not found");
    await repo.remove(card);
    res.status(204).send();
  })
);

router.get(
  "/:id/bill",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const month = (req.query.month as string) || new Date().toISOString().slice(0, 7) + "-01";
    const txns = await AppDataSource.getRepository(CreditCardTransaction).find({
      where: { userId, creditCardId: req.params.id, billingMonth: month },
      order: { txnDate: "ASC", createdAt: "ASC" },
    });
    const total = txns.reduce((s, t) => s + Number(t.amount), 0);
    res.json({
      transactions: txns.map((t) => ({ ...t, amount: Number(t.amount) })),
      total,
      month,
    });
  })
);

router.post(
  "/:id/transactions",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      billingMonth: z.string(),
      txnDate: z.string().optional(),
      description: z.string().optional(),
      amount: z.number(),
      category: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(CreditCardTransaction);
    const txn = repo.create({
      userId,
      creditCardId: req.params.id,
      billingMonth: data.billingMonth,
      txnDate: data.txnDate,
      description: data.description,
      amount: data.amount.toFixed(2),
      category: data.category,
    });
    await repo.save(txn);
    res.status(201).json({ transaction: { ...txn, amount: Number(txn.amount) } });
  })
);

/** Bulk paste — accept lines like "260", "374 grocery", "-7.50 cashback" */
router.post(
  "/:id/transactions/bulk",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      billingMonth: z.string(),
      lines: z.array(
        z.object({
          amount: z.number(),
          description: z.string().optional(),
          txnDate: z.string().optional(),
          category: z.string().optional(),
        })
      ),
      replaceExisting: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(CreditCardTransaction);
    if (data.replaceExisting) {
      await repo.delete({ userId, creditCardId: req.params.id, billingMonth: data.billingMonth });
    }
    const created = data.lines.map((l) =>
      repo.create({
        userId,
        creditCardId: req.params.id,
        billingMonth: data.billingMonth,
        txnDate: l.txnDate,
        description: l.description,
        amount: l.amount.toFixed(2),
        category: l.category,
      })
    );
    await repo.save(created);
    const total = created.reduce((s, t) => s + Number(t.amount), 0);
    res.status(201).json({ count: created.length, total });
  })
);

router.delete(
  "/:cardId/transactions/:txnId",
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const repo = AppDataSource.getRepository(CreditCardTransaction);
    const txn = await repo.findOne({
      where: { id: req.params.txnId, creditCardId: req.params.cardId, userId },
    });
    if (!txn) throw httpError(404, "Transaction not found");
    await repo.remove(txn);
    res.status(204).send();
  })
);

export default router;

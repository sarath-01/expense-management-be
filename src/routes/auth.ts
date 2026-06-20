import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AppDataSource } from "../data-source";
import { User } from "../entities/User";
import { signToken, authMiddleware, AuthedRequest } from "../middleware/auth";
import { asyncHandler, httpError } from "../middleware/errorHandler";

const router = Router();

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().optional(),
});

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { email, password, name } = credentialsSchema.parse(req.body);
    const repo = AppDataSource.getRepository(User);
    const existing = await repo.findOne({ where: { email } });
    if (existing) throw httpError(409, "Email already registered");
    const passwordHash = await bcrypt.hash(password, 10);
    const user = repo.create({ email, passwordHash, name });
    await repo.save(user);
    const token = signToken(user.id);
    res.status(201).json({ token, user: publicUser(user) });
  })
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = credentialsSchema.parse(req.body);
    const repo = AppDataSource.getRepository(User);
    const user = await repo.findOne({ where: { email } });
    if (!user) throw httpError(401, "Invalid email or password");
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw httpError(401, "Invalid email or password");
    const token = signToken(user.id);
    res.json({ token, user: publicUser(user) });
  })
);

router.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
    if (!user) throw httpError(404, "User not found");
    res.json({ user: publicUser(user) });
  })
);

router.patch(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).userId;
    const schema = z.object({
      name: z.string().optional(),
      monthlySalary: z.number().nonnegative().optional(),
    });
    const data = schema.parse(req.body);
    const repo = AppDataSource.getRepository(User);
    const user = await repo.findOne({ where: { id: userId } });
    if (!user) throw httpError(404, "User not found");
    if (data.name !== undefined) user.name = data.name;
    if (data.monthlySalary !== undefined) user.monthlySalary = data.monthlySalary.toFixed(2);
    await repo.save(user);
    res.json({ user: publicUser(user) });
  })
);

function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    monthlySalary: Number(u.monthlySalary),
  };
}

export default router;

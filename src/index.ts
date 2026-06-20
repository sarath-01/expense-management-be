import "reflect-metadata";
import express from "express";
import cors from "cors";
import * as dotenv from "dotenv";
import { AppDataSource } from "./data-source";
import authRoutes from "./routes/auth";
import bankRoutes from "./routes/banks";
import lentRoutes from "./routes/lent";
import loanRoutes from "./routes/loans";
import cardRoutes from "./routes/cards";
import recurringRoutes from "./routes/recurring";
import dailyRoutes from "./routes/dailyExpenses";
import monthlyRoutes from "./routes/monthly";
import dashboardRoutes from "./routes/dashboard";
import { errorHandler } from "./middleware/errorHandler";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || "http://localhost:3000").split(","),
    credentials: true,
  })
);
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use("/api/auth", authRoutes);
app.use("/api/banks", bankRoutes);
app.use("/api/lent", lentRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/cards", cardRoutes);
app.use("/api/recurring", recurringRoutes);
app.use("/api/daily", dailyRoutes);
app.use("/api/monthly", monthlyRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use(errorHandler);

AppDataSource.initialize()
  .then(() => {
    console.log("[db] connected to postgres");
    app.listen(PORT, () => console.log(`[server] http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("[db] init failed", err);
    process.exit(1);
  });

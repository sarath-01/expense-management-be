import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: "Validation failed", issues: err.issues });
  }
  if (err?.status && err?.message) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error("[error]", err);
  return res.status(500).json({ error: "Internal server error" });
}

export function asyncHandler<T extends (req: any, res: any, next: any) => Promise<any>>(fn: T) {
  return (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);
}

export function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

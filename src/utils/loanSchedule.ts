import { LoanPhase, LoanScheduleItem, PhaseParticipant } from "../entities/Loan";
import { addMonths } from "./dates";

export const ME = "__me__";

/** Compute one installment's split given the active phase. */
export function computeSplit(emi: number, participants: PhaseParticipant[]): {
  myShare: number;
  breakdown: Record<string, number>;
} {
  // If any participant has a fixed `amount`, treat all amounts as authoritative
  // and the remainder is allocated to the user (or the remaining pct holders).
  const hasFixed = participants.some((p) => typeof p.amount === "number");

  const breakdown: Record<string, number> = {};

  if (hasFixed) {
    let allocated = 0;
    const pctHolders: PhaseParticipant[] = [];
    for (const p of participants) {
      if (typeof p.amount === "number") {
        breakdown[p.name] = round2(p.amount);
        allocated += p.amount;
      } else {
        pctHolders.push(p);
      }
    }
    const remainder = Math.max(0, emi - allocated);
    if (pctHolders.length > 0) {
      const totalPct = pctHolders.reduce((s, p) => s + (p.pct || 0), 0) || 1;
      for (const p of pctHolders) {
        breakdown[p.name] = round2((remainder * (p.pct || 0)) / totalPct);
      }
    } else if (remainder > 0) {
      // Stuff leftover onto __me__ if nobody else is configured for it
      breakdown[ME] = round2((breakdown[ME] || 0) + remainder);
    }
  } else {
    const totalPct = participants.reduce((s, p) => s + (p.pct || 0), 0) || 100;
    for (const p of participants) {
      breakdown[p.name] = round2((emi * (p.pct || 0)) / totalPct);
    }
  }

  // Reconcile rounding drift onto the user's row (if present), else first participant.
  const sum = Object.values(breakdown).reduce((s, v) => s + v, 0);
  const drift = round2(emi - sum);
  if (drift !== 0) {
    if (breakdown[ME] !== undefined) breakdown[ME] = round2(breakdown[ME] + drift);
    else {
      const firstKey = Object.keys(breakdown)[0];
      if (firstKey) breakdown[firstKey] = round2(breakdown[firstKey] + drift);
    }
  }

  return { myShare: round2(breakdown[ME] || 0), breakdown };
}

export function findPhaseFor(installment: number, phases: LoanPhase[]): LoanPhase | undefined {
  return phases.find((p) => installment >= p.startInstallment && installment <= p.endInstallment);
}

/** Generate the full schedule for a loan. */
export function buildSchedule(args: {
  loanId: string;
  userId: string;
  emi: number;
  totalInstallments: number;
  startMonth: string;
  phases: LoanPhase[];
}): Partial<LoanScheduleItem>[] {
  const { loanId, userId, emi, totalInstallments, startMonth, phases } = args;
  const items: Partial<LoanScheduleItem>[] = [];
  for (let n = 1; n <= totalInstallments; n++) {
    const phase = findPhaseFor(n, phases);
    if (!phase) {
      throw new Error(`No phase covers installment ${n}. Phases must cover 1..${totalInstallments}.`);
    }
    const { myShare, breakdown } = computeSplit(emi, phase.participants);
    items.push({
      loanId,
      userId,
      installmentNumber: n,
      dueMonth: addMonths(startMonth, n - 1),
      amountDue: emi.toFixed(2),
      myShare: myShare.toFixed(2),
      shareBreakdown: breakdown,
      paid: false,
    });
  }
  return items;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

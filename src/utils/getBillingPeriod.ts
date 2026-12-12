import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import {
  getCycleForDate,
  getLastClosedCycle,
} from "./cardInvoices";

/**
 * Períodos de fatura derivados da fonte única de regra
 * (`cardInvoices.ts`, B22) — este módulo só adapta o formato que as
 * telas já consumiam. Todas as datas são civis (meia-noite UTC).
 */

function asCard(closingDay: number, dueDay?: number): ICreditCard {
  return {
    id: "",
    userId: "",
    name: "",
    creditLimit: 0,
    closingDay,
    dueDay: dueDay ?? closingDay,
    color: "",
    updatedAt: new Date(),
  };
}

/** Ciclo aberto atual: [start, end) com end no próximo fechamento. */
export function getBillingPeriod(
  closingDay: number,
  ref: Date = new Date()
): { start: Date; end: Date } {
  const cycle = getCycleForDate(asCard(closingDay), ref);
  return { start: cycle.start, end: cycle.end };
}

export function getBillingPeriods(
  closingDay: number,
  dueDay?: number,
  ref: Date = new Date()
): {
  closed: { start: Date; end: Date; dueDate: Date };
  open: { start: Date; end: Date };
} {
  const card = asCard(closingDay, dueDay);
  const closed = getLastClosedCycle(card, ref);
  const open = getCycleForDate(card, ref);
  return {
    closed: { start: closed.start, end: closed.end, dueDate: closed.dueDate },
    open: { start: open.start, end: open.end },
  };
}

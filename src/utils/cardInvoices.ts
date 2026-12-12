import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import {
  civilFromDate,
  compareCivil,
  occurrenceDate,
  todayCivil,
} from "./civilDate";
import { fromCents, toCents } from "./money";
import {
  expandOccurrencesBetween,
} from "@/domain/usecases/transaction/occurrences";

/**
 * Fonte única da regra de fatura de cartão (B9+B22).
 *
 * Um ciclo fecha no `closingDay` (exclusivo) e vence no `dueDay` do
 * mês do fechamento (ou do seguinte, se dueDay < closingDay). A
 * chave do ciclo é o mês de fechamento, `AAAA-MM`.
 *
 * Pagamentos de fatura têm vínculo explícito (`invoiceCardId` +
 * `invoiceCycle`); pagamentos legados, identificados só pela
 * descrição "Fatura {nome}", continuam reconhecidos como fallback
 * (quitando a última fatura fechada na data do pagamento). O ciclo
 * só é considerado quitado quando o valor pago cobre o total das
 * compras do ciclo — pagamento parcial deixa saldo devedor, e
 * dívida de ciclos antigos nunca some: ciclos são processados em
 * ordem, com excedente de pagamento carregado para o ciclo seguinte.
 */

export interface InvoiceCycle {
  start: Date; // inclusivo (data civil)
  end: Date; // exclusivo — dia de fechamento (data civil)
  dueDate: Date; // data civil
  /** Chave do ciclo: mês de fechamento `AAAA-MM`. */
  key: string;
}

export type InvoiceCycleStatus = "open" | "closed" | "overdue" | "paid";

/** Resíduo de arredondamento perdoado por ciclo, em centavos. */
const ROUNDING_TOLERANCE_CENTS = 10;

export interface InvoiceCycleSummary extends InvoiceCycle {
  cardId: string;
  total: number;
  paid: number;
  remaining: number;
  status: InvoiceCycleStatus;
  partiallyPaid: boolean;
}

function cycleKeyOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function cycleFromEnd(card: ICreditCard, endYear: number, endMonth: number): InvoiceCycle {
  const end = occurrenceDate(endYear, endMonth, card.closingDay);
  const start =
    endMonth === 1
      ? occurrenceDate(endYear - 1, 12, card.closingDay)
      : occurrenceDate(endYear, endMonth - 1, card.closingDay);
  const dueOffset = card.dueDay >= card.closingDay ? 0 : 1;
  const dueTotal = endYear * 12 + (endMonth - 1) + dueOffset;
  const dueDate = occurrenceDate(
    Math.floor(dueTotal / 12),
    (dueTotal % 12) + 1,
    card.dueDay
  );
  return { start, end, dueDate, key: cycleKeyOf(endYear, endMonth) };
}

/** Ciclo de fatura ao qual uma data (compra/parcela) pertence. */
export function getCycleForDate(card: ICreditCard, date: Date): InvoiceCycle {
  const { year, month, day } = civilFromDate(date);
  // No dia do fechamento ou depois, cai na fatura que fecha no mês seguinte
  const total = year * 12 + (month - 1) + (day >= card.closingDay ? 1 : 0);
  return cycleFromEnd(card, Math.floor(total / 12), (total % 12) + 1);
}

/** Última fatura já fechada na data de referência. */
export function getLastClosedCycle(card: ICreditCard, ref: Date): InvoiceCycle {
  const start = getCycleForDate(card, ref).start;
  const { year, month } = civilFromDate(start);
  return cycleFromEnd(card, year, month);
}

/** Ciclo a partir da chave `AAAA-MM` gravada em `invoiceCycle`. */
export function getCycleByKey(card: ICreditCard, key: string): InvoiceCycle | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return cycleFromEnd(card, year, month);
}

export class CardInvoiceResolver {
  private readonly cards = new Map<string, ICreditCard>();
  private readonly byInvoiceDescription = new Map<string, ICreditCard>();
  private readonly summaries = new Map<string, InvoiceCycleSummary>();
  private readonly today: Date;

  constructor(
    cards: ICreditCard[],
    allTransactions: ITransaction[],
    today: Date = new Date()
  ) {
    this.today = todayCivil(today);
    for (const card of cards) {
      this.cards.set(card.id, card);
      this.byInvoiceDescription.set(`Fatura ${card.name}`, card);
    }
    for (const card of cards) {
      this.buildCycles(card, allTransactions);
    }
  }

  private buildCycles(card: ICreditCard, allTransactions: ITransaction[]): void {
    const totalsCents = new Map<string, number>();
    const paidCents = new Map<string, number>();
    const cycles = new Map<string, InvoiceCycle>();

    const ensureCycle = (cycle: InvoiceCycle) => {
      cycles.set(cycle.key, cycle);
      if (!totalsCents.has(cycle.key)) totalsCents.set(cycle.key, 0);
      if (!paidCents.has(cycle.key)) paidCents.set(cycle.key, 0);
    };

    // Compras do cartão: ocorrências até o mês civil atual e além,
    // para ciclos futuros existirem nos resumos (compra datada após o
    // próximo fechamento não pode sumir das telas — C2). O limite por
    // transação é o maior mês entre o atual, o do vencimento da
    // transação e, em parcelamentos, o da última parcela registrada.
    // Fixas virtuais futuras continuam limitadas ao mês atual (o
    // vencimento de uma fixa é o seu início, então o limite segue
    // finito e igual ao comportamento anterior para fixas em curso).
    const now = civilFromDate(this.today);
    const monthIndex = (year: number, month: number) => year * 12 + (month - 1);
    for (const tx of allTransactions) {
      if (tx.creditCardId !== card.id) continue;
      if (tx.type !== TransactionTypes.WITHDRAW) continue;
      const start = civilFromDate(tx.dueDate);
      let endIndex = Math.max(
        monthIndex(now.year, now.month),
        monthIndex(start.year, start.month)
      );
      if (tx.kind === TransactionKind.INSTALLMENT) {
        for (const entry of tx.paymentHistory ?? []) {
          const entryCivil = civilFromDate(entry.dueDate);
          endIndex = Math.max(
            endIndex,
            monthIndex(entryCivil.year, entryCivil.month)
          );
        }
      }
      const occurrences = expandOccurrencesBetween(
        tx,
        { year: start.year, month: start.month },
        { year: Math.floor(endIndex / 12), month: (endIndex % 12) + 1 }
      );
      for (const occurrence of occurrences) {
        const cycle = getCycleForDate(card, occurrence.dueDate);
        ensureCycle(cycle);
        totalsCents.set(
          cycle.key,
          (totalsCents.get(cycle.key) ?? 0) + toCents(occurrence.amount)
        );
      }
    }

    // Pagamentos de fatura (vínculo explícito ou legado por descrição).
    for (const tx of allTransactions) {
      const paymentCard = this.cardOfInvoicePayment(tx);
      if (!paymentCard || paymentCard.id !== card.id) continue;
      const paidEntries = (tx.paymentHistory ?? []).filter((p) => p.isPaid);
      if (paidEntries.length === 0) continue;

      let cycle: InvoiceCycle | null = null;
      if (tx.invoiceCycle) {
        cycle = getCycleByKey(card, tx.invoiceCycle);
      }
      if (!cycle) {
        const paidOn = paidEntries[0].paidAt ?? tx.dueDate;
        cycle = getLastClosedCycle(card, paidOn);
      }
      ensureCycle(cycle);
      const amountCents = paidEntries.reduce(
        (sum, p) => sum + toCents(p.amount),
        0
      );
      paidCents.set(cycle.key, (paidCents.get(cycle.key) ?? 0) + amountCents);
    }

    // Processa em ordem cronológica carregando excedente (pagamento
    // maior que o ciclo abate o ciclo seguinte, como no cartão real).
    const ordered = [...cycles.values()].sort((a, b) =>
      compareCivil(a.end, b.end)
    );
    let carryCents = 0;
    for (const cycle of ordered) {
      const total = totalsCents.get(cycle.key) ?? 0;
      const paid = (paidCents.get(cycle.key) ?? 0) + carryCents;
      // Tolerância de arredondamento: parcelamentos legados (divisão
      // em float anterior à Etapa 2) podem somar alguns centavos a
      // mais que o total da fatura paga ao banco. Um resíduo de até
      // R$ 0,10 com pagamento existente é resíduo de arredondamento,
      // não dívida — sem isso, ciclos quitados ficam "parciais" para
      // sempre e o ciclo pagável trava num resíduo antigo.
      const rawRemaining = total - paid;
      const remaining =
        paid > 0 && rawRemaining <= ROUNDING_TOLERANCE_CENTS
          ? 0
          : Math.max(rawRemaining, 0);
      carryCents = Math.max(paid - total, 0);

      const closed = compareCivil(cycle.end, this.today) <= 0;
      const status: InvoiceCycleStatus =
        remaining === 0
          ? "paid"
          : !closed
            ? "open"
            : compareCivil(cycle.dueDate, this.today) < 0
              ? "overdue"
              : "closed";

      this.summaries.set(`${card.id}|${cycle.key}`, {
        ...cycle,
        cardId: card.id,
        total: fromCents(total),
        // Com o resíduo perdoado, o ciclo quitado exibe pago = total.
        paid: fromCents(remaining === 0 && paid > 0 ? total : Math.min(paid, total)),
        remaining: fromCents(remaining),
        status,
        partiallyPaid: paid > 0 && remaining > 0,
      });
    }
  }

  private cardOfInvoicePayment(tx: ITransaction): ICreditCard | undefined {
    if (tx.type !== TransactionTypes.WITHDRAW) return undefined;
    if (tx.invoiceCardId) {
      return this.cards.get(tx.invoiceCardId);
    }
    if (tx.creditCardId) return undefined;
    return this.byInvoiceDescription.get(tx.description ?? "");
  }

  /** É um pagamento de fatura (vínculo explícito ou legado "Fatura X"). */
  isInvoicePayment(tx: ITransaction): boolean {
    return !!this.cardOfInvoicePayment(tx);
  }

  /** Resumo do ciclo ao qual a data pertence (com totais e saldo). */
  getCycleSummary(cardId: string, date: Date): InvoiceCycleSummary | null {
    const card = this.cards.get(cardId);
    if (!card) return null;
    const cycle = getCycleForDate(card, date);
    return (
      this.summaries.get(`${cardId}|${cycle.key}`) ?? {
        ...cycle,
        cardId,
        total: 0,
        paid: 0,
        remaining: 0,
        status:
          compareCivil(cycle.end, this.today) <= 0 ? "closed" : "open",
        partiallyPaid: false,
      }
    );
  }

  /** Ciclo com saldo devedor para essa data, ou null se quitado. */
  getUnsettledCycle(cardId: string, date: Date): InvoiceCycleSummary | null {
    const summary = this.getCycleSummary(cardId, date);
    if (!summary || summary.remaining <= 0) return null;
    return summary;
  }

  /** Compra cuja fatura está integralmente quitada. */
  isResolved(cardId: string, date: Date): boolean {
    if (!this.cards.has(cardId)) return false;
    return this.getUnsettledCycle(cardId, date) === null;
  }

  /** Resumo do ciclo aberto atual (o que contém hoje). */
  getOpenCycleSummary(cardId: string): InvoiceCycleSummary | null {
    return this.getCycleSummary(cardId, this.today);
  }

  /** Resumo da última fatura fechada (mesmo sem movimento). */
  getLastClosedCycleSummary(cardId: string): InvoiceCycleSummary | null {
    const card = this.cards.get(cardId);
    if (!card) return null;
    const lastClosed = getLastClosedCycle(card, this.today);
    return this.getCycleSummary(cardId, lastClosed.start);
  }

  /** Todos os ciclos do cartão com movimento, em ordem cronológica. */
  listCycles(cardId: string): InvoiceCycleSummary[] {
    return [...this.summaries.values()]
      .filter((s) => s.cardId === cardId)
      .sort((a, b) => compareCivil(a.end, b.end));
  }

  /**
   * Ciclo que o botão "Pagar fatura" deve quitar: o ciclo fechado
   * mais antigo com saldo devedor (dívida antiga não some atrás da
   * fatura nova). Sem dívida fechada, a última fatura fechada.
   */
  getPayableCycle(cardId: string): InvoiceCycleSummary | null {
    const card = this.cards.get(cardId);
    if (!card) return null;
    const closedWithDebt = this.listCycles(cardId).find(
      (s) => s.remaining > 0 && compareCivil(s.end, this.today) <= 0
    );
    if (closedWithDebt) return closedWithDebt;
    const lastClosed = getLastClosedCycle(card, this.today);
    return this.getCycleSummary(cardId, lastClosed.start);
  }
}

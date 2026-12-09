import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";

export interface InvoiceCycle {
  start: Date; // inclusivo
  end: Date; // exclusivo (dia de fechamento)
  dueDate: Date;
}

const cycleFromEnd = (card: ICreditCard, end: Date): InvoiceCycle => {
  const start = new Date(
    end.getFullYear(),
    end.getMonth() - 1,
    card.closingDay
  );
  // Mesma regra do getBillingPeriods: vence no mês do fechamento ou no seguinte
  const dueOffset = card.dueDay >= card.closingDay ? 0 : 1;
  const dueDate = new Date(
    end.getFullYear(),
    end.getMonth() + dueOffset,
    card.dueDay
  );
  return { start, end, dueDate };
};

/** Ciclo de fatura ao qual uma data (compra/parcela) pertence. */
export const getCycleForDate = (
  card: ICreditCard,
  date: Date
): InvoiceCycle => {
  const d = new Date(date);
  // No dia do fechamento ou depois, cai na fatura que fecha no mês seguinte
  const offset = d.getDate() >= card.closingDay ? 1 : 0;
  return cycleFromEnd(
    card,
    new Date(d.getFullYear(), d.getMonth() + offset, card.closingDay)
  );
};

/** Última fatura já fechada na data de referência (a que o botão "Pagar" quita). */
export const getLastClosedCycle = (
  card: ICreditCard,
  ref: Date
): InvoiceCycle => cycleFromEnd(card, getCycleForDate(card, ref).start);

const cycleKey = (cardId: string, end: Date) =>
  `${cardId}|${end.getFullYear()}-${end.getMonth()}`;

export class CardInvoiceResolver {
  private readonly cards = new Map<string, ICreditCard>();
  private readonly byInvoiceDescription = new Map<string, ICreditCard>();
  private readonly settled = new Set<string>();
  // Ciclos com fechamento anterior a este não podem mais ser pagos pelo app
  private readonly oldestPayableEnd = new Map<string, number>();

  constructor(
    cards: ICreditCard[],
    allTransactions: ITransaction[],
    today: Date = new Date()
  ) {
    for (const c of cards) {
      this.cards.set(c.id, c);
      this.byInvoiceDescription.set(`Fatura ${c.name}`, c);
      this.oldestPayableEnd.set(
        c.id,
        getLastClosedCycle(c, today).end.getTime()
      );
    }

    for (const t of allTransactions) {
      const card = this.cardOfInvoicePayment(t);
      if (!card) continue;
      const rec = t.paymentHistory?.[0];
      if (!rec?.isPaid) continue;

      const raw = new Date(rec.paidAt ?? t.dueDate);
      const paidOn = isNaN(raw.getTime()) ? new Date(t.dueDate) : raw;
      // O pagamento quita a última fatura fechada na data em que foi feito
      this.settled.add(cycleKey(card.id, getLastClosedCycle(card, paidOn).end));
    }
  }

  private cardOfInvoicePayment(t: ITransaction): ICreditCard | undefined {
    if (t.creditCardId || t.type !== TransactionTypes.WITHDRAW)
      return undefined;
    return this.byInvoiceDescription.get(t.description ?? "");
  }

  /** É a transação "Fatura X" (liquidação do cartão, não um gasto novo). */
  isInvoicePayment(t: ITransaction): boolean {
    return !!this.cardOfInvoicePayment(t);
  }

  /** Ciclo ainda em aberto/pendente para essa data, ou null se já resolvido. */
  getUnsettledCycle(cardId: string, date: Date): InvoiceCycle | null {
    const card = this.cards.get(cardId);
    if (!card) return null;
    const cycle = getCycleForDate(card, date);
    if (cycle.end.getTime() < (this.oldestPayableEnd.get(cardId) ?? 0)) {
      return null;
    }
    if (this.settled.has(cycleKey(cardId, cycle.end))) return null;
    return cycle;
  }

  /** Compra cuja fatura já foi paga (ou é antiga demais para ser paga). */
  isResolved(cardId: string, date: Date): boolean {
    if (!this.cards.has(cardId)) return false;
    return this.getUnsettledCycle(cardId, date) === null;
  }
}

import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { expandOccurrencesBetween } from "@/domain/usecases/transaction/occurrences";
import {
  CardInvoiceResolver,
  InvoiceCycle,
} from "./cardInvoices";
import { civilFromDate, compareCivil, todayCivil } from "./civilDate";
import { fromCents, toCents } from "./money";
import { recurrenceMarker } from "./transactionMeta";

/**
 * Leituras de exibição do cartão derivadas da fonte única de fatura
 * (`CardInvoiceResolver`): lançamentos por ciclo, total comprometido
 * do limite e progresso de parcelamentos. Página de Cartões e widget
 * consomem estas funções em vez de recalcular regras por conta
 * própria (auditoria C1–C6).
 */

export interface BillEntry {
  txId: string;
  description: string;
  amount: number;
  date: Date;
  categoryId: string;
  installment?: { current: number; total: number };
  /** Marcador discreto da linha: "fixa", "4/5" ou ausente. */
  marker?: string;
}

const MONTHS_SHORT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

/** Data civil curta pt-BR, ex.: "25/nov" (getters UTC, sem deslocar o dia). */
export function fmtCivilDate(date: Date): string {
  const { month, day } = civilFromDate(date);
  return `${String(day).padStart(2, "0")}/${MONTHS_SHORT[month - 1]}`;
}

/** Rótulo do período do ciclo, ex.: "15/out → 15/nov". */
export function cyclePeriodLabel(cycle: InvoiceCycle): string {
  return `${fmtCivilDate(cycle.start)} → ${fmtCivilDate(cycle.end)}`;
}

/**
 * Lançamentos do cartão cujas ocorrências caem em
 * [cycle.start, cycle.end), respeitando parcelas excluídas. Usa a
 * mesma expansão de ocorrências do resolver, então o total dos
 * lançamentos fecha com o `total` do summary do ciclo — inclusive
 * para ciclos futuros.
 */
export function entriesForCycle(
  transactions: ITransaction[],
  cardId: string,
  cycle: InvoiceCycle,
  today: Date = todayCivil()
): BillEntry[] {
  const entries: BillEntry[] = [];
  const from = civilFromDate(cycle.start);
  // Último dia dentro do ciclo (end é exclusivo).
  const lastInside = civilFromDate(new Date(cycle.end.getTime() - 1));
  const monthIndex = (year: number, month: number) => year * 12 + (month - 1);
  const nowCivil = civilFromDate(today);

  for (const tx of transactions) {
    if (tx.creditCardId !== cardId) continue;
    if (tx.type !== TransactionTypes.WITHDRAW) continue;

    // Espelha o limite de expansão do resolver: ocorrências virtuais
    // de FIXED só existem até o mês atual (ou o mês de início, se
    // futura), para a soma dos lançamentos fechar com o total do
    // summary também em ciclos futuros.
    let endIndex = monthIndex(lastInside.year, lastInside.month);
    if (tx.kind === TransactionKind.FIXED) {
      const startCivil = civilFromDate(tx.dueDate);
      endIndex = Math.min(
        endIndex,
        Math.max(
          monthIndex(nowCivil.year, nowCivil.month),
          monthIndex(startCivil.year, startCivil.month)
        )
      );
    }
    if (endIndex < monthIndex(from.year, from.month)) continue;

    const occurrences = expandOccurrencesBetween(
      tx,
      { year: from.year, month: from.month },
      { year: Math.floor(endIndex / 12), month: (endIndex % 12) + 1 }
    );
    for (const occurrence of occurrences) {
      if (compareCivil(occurrence.dueDate, cycle.start) < 0) continue;
      if (compareCivil(occurrence.dueDate, cycle.end) >= 0) continue;
      entries.push({
        txId: tx.id,
        description: tx.description || "Sem descrição",
        amount: occurrence.amount,
        date: occurrence.dueDate,
        categoryId: tx.categoryId || "uncategorized",
        installment:
          tx.kind === TransactionKind.INSTALLMENT &&
          occurrence.installmentNumber !== undefined
            ? {
                current: occurrence.installmentNumber,
                total:
                  tx.recurrence?.installmentsCount ?? tx.paymentHistory.length,
              }
            : undefined,
        marker:
          recurrenceMarker({
            ...tx,
            installmentsNumber: occurrence.installmentNumber,
          }) ?? undefined,
      });
    }
  }

  return entries.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * Total comprometido do limite: soma do saldo devedor (`remaining`)
 * de todos os ciclos — dívida fechada, ciclo aberto e ciclos
 * futuros. Pagamento parcial libera só o que foi pago.
 */
export function committedForCard(
  resolver: CardInvoiceResolver,
  cardId: string
): number {
  const cents = resolver
    .listCycles(cardId)
    .reduce((sum, cycle) => sum + toCents(cycle.remaining), 0);
  return fromCents(cents);
}

export interface InstallmentProgress {
  /** Parcelas quitadas (pagas diretamente ou com a fatura quitada). */
  paidCount: number;
  /** Primeira parcela ainda não quitada (1-based); = total se todas quitadas. */
  currentInstallment: number;
  /** Total de parcelas válidas (excluídas não contam). */
  total: number;
  /** Parcelas restantes (total − paidCount). */
  remaining: number;
  /** Vencimento da última parcela válida, ou null sem parcelas. */
  endDate: Date | null;
}

/**
 * Progresso de um parcelamento derivado do resolver: uma ocorrência
 * conta como quitada se foi paga diretamente (`isPaid`) ou se o
 * ciclo dela está integralmente quitado no resolver. Pagamento
 * parcial da fatura não quita parcela nenhuma do ciclo.
 */
export function installmentProgress(
  tx: ITransaction,
  resolver: CardInvoiceResolver
): InstallmentProgress {
  const excluded = new Set(tx.recurrence?.excludedInstallments ?? []);
  const valid = (tx.paymentHistory ?? []).filter(
    (_, idx) => !excluded.has(idx + 1)
  );
  const total = valid.length;

  const isSettled = (entry: (typeof valid)[number]) =>
    entry.isPaid ||
    (tx.creditCardId !== undefined &&
      resolver.isResolved(tx.creditCardId, entry.dueDate));

  const paidCount = valid.filter(isSettled).length;
  const firstUnsettled = valid.findIndex((entry) => !isSettled(entry));
  const currentInstallment =
    firstUnsettled >= 0 ? firstUnsettled + 1 : total;

  const last = valid[valid.length - 1];
  return {
    paidCount,
    currentInstallment: total === 0 ? 0 : currentInstallment,
    total,
    remaining: Math.max(total - paidCount, 0),
    endDate: last ? last.dueDate : null,
  };
}

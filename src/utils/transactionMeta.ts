import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { civilFromDate } from "./civilDate";

/**
 * Metadados discretos da linha de transação (formato aprovado):
 * só a categoria e, quando aplicável, o marcador — `Moradia | fixa`,
 * `Lazer | 4/5`, `Mercado` (comum). A conta/cartão não entra na linha
 * fechada; continua no detalhe expandido. Transferência não tem
 * categoria, então a linha mostra só "Transferência" (origem →
 * destino fica no detalhe).
 *
 * A derivação do marcador cobre os formatos que os dados podem ter:
 * - `kind` FIXED/INSTALLMENT (formato atual);
 * - parcelamento sem `recurrence.installmentsCount` gravado — o total
 *   sai do tamanho do `paymentHistory`;
 * - ocorrência sem `installmentsNumber` (listas que recebem a
 *   transação bruta) — a parcela atual sai do registro de pagamento
 *   do mesmo mês civil do vencimento exibido;
 * - fixa legada reconhecida por `excludedFixeds` mesmo sem `kind`.
 *
 * Transação comum nunca ganha marcador, e parcelamento de 1x é
 * tratado como compra à vista (sem marcador).
 */
export type MetaTransaction = Pick<
  ITransaction,
  "kind" | "type" | "recurrence" | "paymentHistory" | "dueDate" | "creditCardId"
> & { installmentsNumber?: number };

export interface InstallmentProgress {
  current: number;
  total: number;
}

export function installmentProgress(
  tx: MetaTransaction
): InstallmentProgress | null {
  const count = tx.recurrence?.installmentsCount;
  const hasCount = Number.isInteger(count) && (count as number) >= 1;
  const isInstallment =
    tx.kind === TransactionKind.INSTALLMENT || (hasCount && (count as number) > 1);
  if (!isInstallment) return null;

  const total = hasCount ? (count as number) : tx.paymentHistory?.length ?? 0;
  if (total <= 1) return null;

  let current = tx.installmentsNumber;
  if (!current || current < 1) {
    const { year, month } = civilFromDate(tx.dueDate);
    const index = (tx.paymentHistory ?? []).findIndex((payment) => {
      const p = civilFromDate(payment.dueDate);
      return p.year === year && p.month === month;
    });
    current = index >= 0 ? index + 1 : 1;
  }

  return { current: Math.min(Math.max(current, 1), total), total };
}

/** "fixa", "4/5" ou null para transação comum. */
export function recurrenceMarker(tx: MetaTransaction): string | null {
  const isFixed =
    tx.kind === TransactionKind.FIXED ||
    (tx.recurrence?.excludedFixeds?.length ?? 0) > 0;
  if (isFixed) return "fixa";

  const progress = installmentProgress(tx);
  return progress ? `${progress.current}/${progress.total}` : null;
}

/**
 * Partes da linha de metadados: categoria + marcador ("fixa"/"4/5"),
 * sem conta nem cartão. Transferência (sem categoria) mostra só
 * "Transferência".
 */
export function transactionMetaParts(
  tx: MetaTransaction,
  categoryName: string
): string[] {
  const marker = recurrenceMarker(tx);

  if (tx.type === TransactionTypes.TRANSFER) {
    return ["Transferência", ...(marker ? [marker] : [])];
  }

  const category = categoryName.trim();
  return [...(category ? [category] : []), ...(marker ? [marker] : [])];
}

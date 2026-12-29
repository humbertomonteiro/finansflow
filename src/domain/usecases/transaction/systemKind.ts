import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import {
  ITransaction,
  SystemKind,
} from "@/domain/interfaces/transaction/ITransaction";

/**
 * Lançamentos de sistema: mexem no saldo, mas não são receita nem
 * despesa do usuário — ajuste/saldo inicial/reconciliação só
 * explicam o saldo, fatura liquida compras já contadas e
 * transferência move entre contas próprias. Métricas, gastos por
 * categoria e metas os excluem; o ledger derivado os inclui
 * (exceto transferência, que entra nos dois lados).
 *
 * Documentos novos gravam `systemKind`. Legados são reconhecidos
 * na leitura: sem categoria + descrição conhecida do app, vínculo
 * de fatura ou tipo transferência. Um lançamento comum sem
 * categoria (categoria removida) NÃO é sistema e continua
 * aparecendo como "Sem categoria".
 */
const LEGACY_DESCRIPTIONS: Record<string, SystemKind> = {
  "ajuste de saldo": "balance_adjustment",
  "saldo inicial": "opening_balance",
  "reconciliação de saldo": "reconciliation",
};

export function resolveSystemKind(
  tx: Pick<
    ITransaction,
    "systemKind" | "categoryId" | "description" | "type" | "invoiceCardId"
  >
): SystemKind | undefined {
  if (tx.systemKind) return tx.systemKind;
  if (tx.type === TransactionTypes.TRANSFER) return "transfer";
  if (tx.invoiceCardId) return "invoice_payment";
  if (!tx.categoryId && tx.description) {
    return LEGACY_DESCRIPTIONS[tx.description.trim().toLowerCase()];
  }
  return undefined;
}

export function isSystemTransaction(
  tx: Parameters<typeof resolveSystemKind>[0]
): boolean {
  return resolveSystemKind(tx) !== undefined;
}

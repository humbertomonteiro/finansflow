import { TransactionKind } from "../../enums/transaction/TransactionKind";
import { TransactionTypes } from "../../enums/transaction/TransactionTypes";
import { IPaymentHistory } from "../../interfaces/transaction/IPaymentHistory";
import { IRecurrence } from "./IRecurrence";

/** Marcador estrutural de lançamento de sistema (ver systemKind.ts). */
export type SystemKind =
  | "balance_adjustment"
  | "opening_balance"
  | "reconciliation"
  | "invoice_payment"
  | "transfer";

export interface ITransaction {
  id: string;
  /**
   * UID do dono (Firebase Auth), denormalizado para queries e regras
   * owner-only. Opcional no tipo apenas para tolerar documentos
   * legados anteriores à migração; toda transação nova grava o campo.
   */
  userId?: string;
  amount: number;
  type: TransactionTypes;
  dueDate: Date;
  description?: string;
  categoryId: string;
  accountId?: string;
  creditCardId?: string;
  targetAccountId?: string;
  /**
   * Vínculo explícito de pagamento de fatura (B9): cartão cuja fatura
   * este lançamento quita. Presente apenas em pagamentos de fatura;
   * pagamentos legados são reconhecidos pela descrição (fallback).
   */
  invoiceCardId?: string;
  /**
   * Ciclo da fatura quitada, no formato `AAAA-MM` do mês de fechamento
   * do ciclo (ver CardInvoiceResolver). Acompanha `invoiceCardId`.
   */
  invoiceCycle?: string;
  /**
   * Presente apenas em lançamentos de sistema. Ausente em
   * documentos legados — a leitura infere pela descrição/vínculo
   * (resolveSystemKind), sem migração de dados.
   */
  systemKind?: SystemKind;
  kind: TransactionKind;
  recurrence: IRecurrence;
  paymentHistory: IPaymentHistory[];
}

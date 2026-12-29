"use client";

import { useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { createTransactionController } from "@/controllers/transaction/CreateTransactionController";
import { payerTransactionController } from "@/controllers/transaction/PayerTransactionController";
import { InvoiceCycleSummary } from "@/utils/cardInvoices";
import { cyclePeriodLabel, fmtCivilDate } from "@/utils/cardBillEntries";
import { Modal } from "./Modal";
import { formatMoneyInput, maskMoneyInput, parseMoneyInput } from "@/utils/money";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Modal de pagamento de fatura (compartilhado entre página de
 * Cartões e widget). Paga o ciclo pagável do resolver — a dívida
 * fechada mais antiga — com valor editável para pagamento parcial;
 * o vínculo gravado é `invoiceCardId` + `invoiceCycle` desse ciclo.
 */
export function PayInvoiceModal({
  card,
  cycle,
  onClose,
}: {
  card: ICreditCard;
  cycle: InvoiceCycleSummary;
  onClose: () => void;
}) {
  const { accounts, addTransaction, refreshAccounts } = useUser();
  const [accountId, setAccountId] = useState(accounts?.[0]?.id ?? "");
  const [amount, setAmount] = useState(formatMoneyInput(cycle.remaining));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedAmount = parseMoneyInput(amount);
  const isPartial =
    !Number.isNaN(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount < cycle.remaining;

  const handlePay = async () => {
    if (!accountId) {
      setError("Selecione uma conta.");
      return;
    }
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError("Informe um valor válido maior que zero.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const today = new Date();
      const tx = await createTransactionController({
        accountId,
        type: TransactionTypes.WITHDRAW,
        kind: TransactionKind.SIMPLE,
        description: `Fatura ${card.name}`,
        amount: parsedAmount,
        dueDate: today,
        categoryId: "",
        systemKind: "invoice_payment",
        invoiceCardId: card.id,
        invoiceCycle: cycle.key,
        recurrence: {},
      });
      const paidTx = await payerTransactionController(
        tx.id,
        today.getFullYear(),
        today.getMonth() + 1,
        accountId
      );
      addTransaction(paidTx ?? tx);
      await refreshAccounts();
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao registrar pagamento.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Pagar fatura · ${card.name}`} onClose={onClose} maxWidthClass="max-w-sm">
        <div
          className="rounded-sm p-4 text-center"
          style={{ background: "var(--bg-overlay)" }}
        >
          <p className="text-[13px] mb-1" style={{ color: "var(--text-muted)" }}>
            Fatura {cyclePeriodLabel(cycle)} · vence {fmtCivilDate(cycle.dueDate)}
          </p>
          <p className="text-2xl font-bold" style={{ color: "var(--red)" }}>
            {fmt(cycle.remaining)}
          </p>
          {cycle.paid > 0 && (
            <p className="text-[13px] mt-1" style={{ color: "var(--text-muted)" }}>
              Já pago {fmt(cycle.paid)} de {fmt(cycle.total)}
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor="pay-invoice-amount"
            className="text-[13px] mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Valor do pagamento (R$)
          </label>
          <input
            id="pay-invoice-amount"
            className="input w-full"
            inputMode="numeric"
            value={amount}
            aria-describedby={isPartial ? "pay-invoice-partial-hint" : undefined}
            onChange={(e) => setAmount(maskMoneyInput(e.target.value))}
          />
          {isPartial && (
            <p id="pay-invoice-partial-hint" className="text-[13px] mt-1" style={{ color: "var(--text-muted)" }}>
              Pagamento parcial: restarão {fmt(cycle.remaining - parsedAmount)}{" "}
              nesta fatura.
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor="pay-invoice-account"
            className="text-[13px] mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Debitar da conta
          </label>
          <select
            id="pay-invoice-account"
            className="input w-full"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            {(accounts ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {fmt(a.balance)}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
            {error}
          </p>
        )}
        <button
          onClick={handlePay}
          disabled={loading}
          className="button button-primary w-full"
        >
          {loading
            ? "Registrando..."
            : `Pagar ${Number.isNaN(parsedAmount) ? "" : fmt(parsedAmount)}`}
        </button>
    </Modal>
  );
}

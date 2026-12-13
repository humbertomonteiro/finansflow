"use client";

import { useRef, useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { useAmountInput } from "@/app/hooks/useAmountInput";
import { createTransferController } from "@/controllers/transaction/CreateTransferController";
import { payerTransactionController } from "@/controllers/transaction/PayerTransactionController";
import {
  FiX,
  FiCheck,
  FiAlertCircle,
  FiLoader,
  FiArrowRight,
} from "react-icons/fi";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";

interface FormErrors {
  amount?: string;
  fromAccountId?: string;
  toAccountId?: string;
  dueDate?: string;
}

export const FormAddTransfer = ({ onClose }: { onClose: () => void }) => {
  const { accounts, addTransaction, updateTransaction, refreshAccounts } =
    useUser();
  const amountInput = useAmountInput();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, onClose);

  const focusFirstError = (errs: FormErrors) => {
    const order: [keyof FormErrors, string][] = [
      ["amount", "transfer-amount"],
      ["fromAccountId", "transfer-from-account"],
      ["toAccountId", "transfer-to-account"],
      ["dueDate", "transfer-date"],
    ];
    const first = order.find(([key]) => errs[key]);
    if (first)
      requestAnimationFrame(() => document.getElementById(first[1])?.focus());
  };

  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [markAsPaid, setMarkAsPaid] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const formData = new FormData(e.currentTarget);
    const fromAccountId = String(formData.get("fromAccountId") || "");
    const toAccountId = String(formData.get("toAccountId") || "");
    const dueDate = String(formData.get("dueDate") || "");
    const description = String(formData.get("description") || "").trim();
    const amount = amountInput.parseAmount();

    const newErrors: FormErrors = {};
    if (!amount || isNaN(amount) || amount <= 0)
      newErrors.amount = "Informe um valor válido maior que zero";
    if (!fromAccountId)
      newErrors.fromAccountId = "Selecione a conta de origem";
    if (!toAccountId)
      newErrors.toAccountId = "Selecione a conta de destino";
    if (fromAccountId && toAccountId && fromAccountId === toAccountId)
      newErrors.toAccountId = "Conta de destino deve ser diferente da origem";
    if (!dueDate) newErrors.dueDate = "Data é obrigatória";

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      focusFirstError(newErrors);
      return;
    }

    setErrors({});
    setIsLoading(true);

    const dueDateString = new Date(dueDate).toISOString().split("T")[0];
    const [year, month, day] = dueDateString.split("-").map(Number);
    const dueDateObj = new Date(year, month - 1, day);

    try {
      const transfer = await createTransferController({
        amount,
        fromAccountId,
        toAccountId,
        dueDate: dueDateObj,
        description: description || "Transferência",
      });

      if (transfer) {
        addTransaction(transfer);

        if (markAsPaid) {
          try {
            const paidTx = await payerTransactionController(
              transfer.id,
              year,
              month,
              fromAccountId
            );
            if (paidTx) {
              updateTransaction(paidTx);
              await refreshAccounts();
            }
          } catch (err) {
            console.warn("Não foi possível confirmar a transferência:", err);
          }
        }
      }

      setSuccessMessage(
        markAsPaid
          ? "Transferência registrada e confirmada!"
          : "Transferência registrada!"
      );
      setTimeout(() => onClose(), 1000);
    } catch (err) {
      console.error(err);
      setErrorMessage("Ocorreu um erro ao registrar a transferência.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-transfer-title"
      className="flex flex-col gap-2 py-6 px-2 overflow-y-auto max-w-[500px] mx-auto rounded-xl fixed top-[48px] bottom-[60px] left-0 right-0 z-30 md:left-auto md:top-0 md:bottom-0 md:border md:w-[500px] md:h-auto md:rounded-none md:shadow-none"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border-default)" }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-2 mb-4">
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
            style={{ background: "var(--accent-dim)", border: "1px solid var(--border-accent)" }}
          >
            <FiArrowRight className="h-3.5 w-3.5" style={{ color: "var(--accent-light)" }} />
          </div>
          <h2 id="add-transfer-title" className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
            Nova Transferência
          </h2>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          className="h-11 w-11 flex items-center justify-center rounded-md cursor-pointer transition-all btn-neutral"
          onClick={onClose}
          disabled={isLoading}
        >
          <FiX className="h-7 w-7" aria-hidden />
        </button>
      </div>

      {/* Feedback */}
      {successMessage && (
        <div
          role="status"
          className="mx-2 flex items-center gap-2 p-3 rounded-sm text-sm"
          style={{ background: "var(--green-dim)", border: "1px solid var(--green-border)", color: "var(--green)" }}
        >
          <FiCheck className="h-4 w-4 shrink-0" aria-hidden /> {successMessage}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="mx-2 flex items-center gap-2 p-3 rounded-sm text-sm"
          style={{ background: "var(--red-dim)", border: "1px solid var(--red-border)", color: "var(--red)" }}
        >
          <FiAlertCircle className="h-4 w-4 shrink-0" aria-hidden /> {errorMessage}
        </div>
      )}

      <form
        className="flex flex-col gap-4 overflow-x-hidden px-2 w-full"
        onSubmit={handleSubmit}
        noValidate
      >
        {/* Valor */}
        <div>
          <label htmlFor="transfer-amount" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
            Valor <span aria-hidden style={{ color: "var(--red)" }}>*</span>
          </label>
          <input
            id="transfer-amount"
            aria-required="true"
            aria-invalid={!!errors.amount}
            aria-describedby={errors.amount ? "transfer-amount-error" : undefined}
            className={`input money ${errors.amount ? "border-red-500 focus:border-red-400" : ""}`}
            type="text"
            inputMode="decimal"
            placeholder="Ex: 1.500,00"
            value={amountInput.raw}
            onChange={amountInput.handleChange}
            disabled={isLoading}
          />
          {errors.amount && (
            <p id="transfer-amount-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
              <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.amount}
            </p>
          )}
        </div>

        {/* Conta de origem */}
        <div>
          <label htmlFor="transfer-from-account" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
            De (conta de origem) <span aria-hidden style={{ color: "var(--red)" }}>*</span>
          </label>
          <select
            id="transfer-from-account"
            aria-required="true"
            aria-invalid={!!errors.fromAccountId}
            aria-describedby={errors.fromAccountId ? "transfer-from-account-error" : undefined}
            className={`input ${errors.fromAccountId ? "border-red-500" : ""}`}
            name="fromAccountId"
            disabled={isLoading}
          >
            <option value="">Selecione a conta de origem</option>
            {accounts?.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          {errors.fromAccountId && (
            <p id="transfer-from-account-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
              <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.fromAccountId}
            </p>
          )}
        </div>

        {/* Seta visual */}
        <div className="flex items-center justify-center gap-2 -my-1">
          <div className="flex-1 h-px" style={{ background: "var(--border-subtle)" }} />
          <div
            className="flex items-center justify-center w-7 h-7 rounded-full shrink-0"
            style={{ background: "var(--accent-dim)", border: "1px solid var(--border-accent)" }}
          >
            <FiArrowRight className="h-3.5 w-3.5" style={{ color: "var(--accent-light)" }} />
          </div>
          <div className="flex-1 h-px" style={{ background: "var(--border-subtle)" }} />
        </div>

        {/* Conta de destino */}
        <div>
          <label htmlFor="transfer-to-account" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
            Para (conta de destino) <span aria-hidden style={{ color: "var(--red)" }}>*</span>
          </label>
          <select
            id="transfer-to-account"
            aria-required="true"
            aria-invalid={!!errors.toAccountId}
            aria-describedby={errors.toAccountId ? "transfer-to-account-error" : undefined}
            className={`input ${errors.toAccountId ? "border-red-500" : ""}`}
            name="toAccountId"
            disabled={isLoading}
          >
            <option value="">Selecione a conta de destino</option>
            {accounts?.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          {errors.toAccountId && (
            <p id="transfer-to-account-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
              <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.toAccountId}
            </p>
          )}
        </div>

        {/* Data */}
        <div>
          <label htmlFor="transfer-date" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
            Data <span aria-hidden style={{ color: "var(--red)" }}>*</span>
          </label>
          <input
            id="transfer-date"
            aria-required="true"
            aria-invalid={!!errors.dueDate}
            aria-describedby={errors.dueDate ? "transfer-date-error" : undefined}
            className={`input max-w-[100%] ${errors.dueDate ? "border-red-500" : ""}`}
            type="date"
            name="dueDate"
            disabled={isLoading}
          />
          {errors.dueDate && (
            <p id="transfer-date-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
              <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.dueDate}
            </p>
          )}
        </div>

        {/* Descrição (opcional) */}
        <div>
          <label htmlFor="transfer-description" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>Descrição (opcional)</label>
          <input
            id="transfer-description"
            className="input"
            type="text"
            placeholder="Ex: Reserva de emergência, Poupança..."
            name="description"
            disabled={isLoading}
          />
        </div>

        {/* Toggle "já foi transferido" */}
        <button
          type="button"
          role="switch"
          aria-checked={markAsPaid}
          disabled={isLoading}
          className="flex w-full text-left items-center justify-between px-3 py-3 rounded-md cursor-pointer transition-all"
          style={{
            background: markAsPaid
              ? "rgba(139,92,246,0.1)"
              : "rgba(255,255,255,0.04)",
            border: markAsPaid
              ? "1px solid rgba(139,92,246,0.3)"
              : "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
          }}
          onClick={() => setMarkAsPaid((p) => !p)}
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium" style={{ color: "var(--text-primary, #f0f4ff)" }}>
              Já foi transferido
            </span>
            <span className="text-[13px]" style={{ color: "var(--text-muted, #475569)" }}>
              {markAsPaid
                ? "Saldos das contas serão atualizados agora"
                : "Marcar como pendente por ora"}
            </span>
          </span>
          <span
            aria-hidden
            className="w-10 h-5 rounded-full relative transition-all duration-200 shrink-0"
            style={{
              background: markAsPaid ? "var(--accent, #7c3aed)" : "rgba(255,255,255,0.12)",
            }}
          >
            <span
              className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all duration-200"
              style={{ left: markAsPaid ? "calc(100% - 18px)" : "2px" }}
            />
          </span>
        </button>

        {/* Submit */}
        <button
          className="button min-h-[45px] font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: "var(--accent)" }}
          type="submit"
          disabled={isLoading}
        >
          {isLoading ? (
            <span className="flex items-center gap-2">
              <FiLoader className="h-4 w-4 animate-spin" />
              {markAsPaid ? "Registrando e confirmando..." : "Registrando..."}
            </span>
          ) : (
            "Registrar Transferência"
          )}
        </button>
      </form>
    </div>
  );
};

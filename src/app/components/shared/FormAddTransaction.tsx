"use client";

import React, { useRef, useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { useAmountInput } from "@/app/hooks/useAmountInput";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { IRecurrence } from "@/domain/interfaces/transaction/IRecurrence";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { createTransactionController } from "@/controllers/transaction/CreateTransactionController";
import { createTransferController } from "@/controllers/transaction/CreateTransferController";
import { payerTransactionController } from "@/controllers/transaction/PayerTransactionController";
import { FiX, FiCheck, FiAlertCircle, FiLoader, FiArrowRight } from "react-icons/fi";
import { getCycleForDate } from "@/utils/cardInvoices";
import { cyclePeriodLabel } from "@/utils/cardBillEntries";
import { civilFromDate, compareCivil, todayCivil } from "@/utils/civilDate";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";
import { ConfirmDialog } from "./ConfirmDialog";
import { multiplyMoney } from "@/utils/money";

interface FormErrors {
  description?: string;
  amount?: string;
  dueDate?: string;
  categoryId?: string;
  accountId?: string;
  fromAccountId?: string;
  toAccountId?: string;
}

export const FormAddTransaction = ({ onClose }: { onClose: () => void }) => {
  const { categories, accounts, creditCards, addTransaction, updateTransaction, refreshAccounts } = useUser();

  const [showInstallment, setShowInstallment] = useState(true);
  const [type, setType] = useState<TransactionTypes>(TransactionTypes.DEPOSIT);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [markAsPaid, setMarkAsPaid] = useState(false);
  const [futureCyclePrompt, setFutureCyclePrompt] = useState<{
    message: string;
    pending: {
      newTransaction: Omit<ITransaction, "id" | "paymentHistory">;
      year: number;
      month: number;
      accountId?: string;
      creditCardId?: string;
    };
  } | null>(null);
  const [selectedSource, setSelectedSource] = useState(""); // "acc_<id>" | "cc_<id>"
  const [installments, setInstallments] = useState(1);

  const amountInput = useAmountInput();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, onClose);

  // Após erro de validação, leva o foco ao primeiro campo inválido.
  const focusFirstError = (errs: FormErrors) => {
    const order: [keyof FormErrors, string][] = [
      ["amount", "tx-amount"],
      ["description", "tx-description"],
      ["dueDate", isTransfer ? "tx-transfer-date" : "tx-date"],
      ["categoryId", "tx-category"],
      ["accountId", "tx-source"],
      ["fromAccountId", "tx-from-account"],
      ["toAccountId", "tx-to-account"],
    ];
    const first = order.find(([key]) => errs[key]);
    if (first) {
      requestAnimationFrame(() =>
        document.getElementById(first[1])?.focus()
      );
    }
  };

  // Data padrão dos campos de data: hoje (fuso local), no formato do input.
  const todayInputValue = (() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  })();

  const isTransfer = type === TransactionTypes.TRANSFER;
  const isInstallment = !isTransfer && showInstallment && installments > 1;
  const installmentAmount = amountInput.parseAmount();
  const installmentTotal =
    isInstallment && installmentAmount > 0
      ? multiplyMoney(installmentAmount, installments)
      : NaN;
  const fmtBRL = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const isDeposit = type === TransactionTypes.DEPOSIT;
  const isCreditCardSelected = selectedSource.startsWith("cc_");

  const handleTypeChange = (selected: TransactionTypes) => {
    setType(selected);
    setErrors({});
    setMarkAsPaid(false);
    setSelectedSource("");
  };

  const getKindAndRecurrence = (
    isFixed: boolean,
    installments: number
  ): { kind: TransactionKind; recurrence: IRecurrence } => {
    if (isFixed) return { kind: TransactionKind.FIXED, recurrence: {} };
    if (showInstallment && installments > 1)
      return { kind: TransactionKind.INSTALLMENT, recurrence: { installmentsCount: installments } };
    return { kind: TransactionKind.SIMPLE, recurrence: {} };
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const formData = new FormData(e.currentTarget);
    const amount = amountInput.parseAmount();
    const dueDate = String(formData.get("dueDate") || "");

    // ── Transferência ────────────────────────────────────────────────
    if (isTransfer) {
      const fromAccountId = String(formData.get("fromAccountId") || "");
      const toAccountId = String(formData.get("toAccountId") || "");
      const description = String(formData.get("description") || "").trim();

      const newErrors: FormErrors = {};
      if (!amount || isNaN(amount) || amount <= 0)
        newErrors.amount = "Informe um valor válido maior que zero";
      if (!fromAccountId) newErrors.fromAccountId = "Selecione a conta de origem";
      if (!toAccountId) newErrors.toAccountId = "Selecione a conta de destino";
      if (fromAccountId && toAccountId && fromAccountId === toAccountId)
        newErrors.toAccountId = "Conta de destino deve ser diferente da origem";
      if (!dueDate) newErrors.dueDate = "Data é obrigatória";

      if (Object.keys(newErrors).length > 0) { setErrors(newErrors); focusFirstError(newErrors); return; }
      setErrors({});
      setIsLoading(true);

      const dueDateString = new Date(dueDate).toISOString().split("T")[0];
      const [y, m, d] = dueDateString.split("-").map(Number);
      const dueDateObj = new Date(y, m - 1, d);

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
              const paidTx = await payerTransactionController(transfer.id, y, m, fromAccountId);
              if (paidTx) { updateTransaction(paidTx); await refreshAccounts(); }
            } catch (err) {
              console.warn("Não foi possível confirmar a transferência:", err);
            }
          }
        }

        setSuccessMessage(markAsPaid ? "Transferência registrada e confirmada!" : "Transferência registrada!");
        setTimeout(() => onClose(), 1000);
      } catch (err) {
        console.error(err);
        setErrorMessage("Ocorreu um erro ao registrar a transferência.");
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // ── Receita / Despesa ────────────────────────────────────────────
    const description = String(formData.get("description") || "").trim();
    const categoryId = String(formData.get("categoryId") || "");
    const isFixed = formData.get("fixed") === "on";
    const installmentsCount = installments;

    let accountId: string | undefined;
    let creditCardId: string | undefined;
    if (selectedSource.startsWith("acc_")) {
      accountId = selectedSource.slice(4);
    } else if (selectedSource.startsWith("cc_")) {
      creditCardId = selectedSource.slice(3);
    }

    const newErrors: FormErrors = {};
    if (!description.trim()) newErrors.description = "Descrição é obrigatória";
    else if (description.trim().length < 3) newErrors.description = "Descrição deve ter ao menos 3 caracteres";
    if (!amount || isNaN(amount) || amount <= 0) newErrors.amount = "Informe um valor válido maior que zero";
    if (!dueDate)
      newErrors.dueDate = creditCardId
        ? "Data da compra é obrigatória"
        : "Data de vencimento é obrigatória";
    if (!categoryId) newErrors.categoryId = "Selecione uma categoria";
    if (!selectedSource) newErrors.accountId = "Selecione uma conta ou cartão";

    if (Object.keys(newErrors).length > 0) { setErrors(newErrors); focusFirstError(newErrors); return; }
    setErrors({});

    const { kind, recurrence } = getKindAndRecurrence(isFixed, installmentsCount);
    // Parcelado: o valor digitado é o da parcela; o total gravado é
    // parcela × quantidade, em centavos exatos.
    const totalAmount =
      kind === TransactionKind.INSTALLMENT
        ? multiplyMoney(amount, installmentsCount)
        : amount;
    const dueDateString = new Date(dueDate).toISOString().split("T")[0];
    const [year, month, day] = dueDateString.split("-").map(Number);

    const newTransaction: Omit<ITransaction, "id" | "paymentHistory"> = {
      type,
      amount: totalAmount,
      dueDate: new Date(year, month - 1, day),
      categoryId,
      ...(accountId && { accountId }),
      ...(creditCardId && { creditCardId }),
      description,
      recurrence,
      kind,
    };

    // Compra no cartão datada além do ciclo aberto atual: confirma,
    // informando em qual fatura ela cairá (evita o erro de ano que
    // fazia a compra "sumir" das telas do cartão).
    if (creditCardId) {
      const card = creditCards?.find((c) => c.id === creditCardId);
      if (card) {
        const purchaseDate = new Date(year, month - 1, day);
        const chosenCycle = getCycleForDate(card, purchaseDate);
        const openCycle = getCycleForDate(card, todayCivil());
        if (compareCivil(chosenCycle.end, openCycle.end) > 0) {
          const closing = civilFromDate(chosenCycle.end);
          const monthNames = [
            "janeiro", "fevereiro", "março", "abril", "maio", "junho",
            "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
          ];
          setFutureCyclePrompt({
            message:
              `Essa compra cairá na fatura de ${monthNames[closing.month - 1]}/${closing.year} ` +
              `(ciclo ${cyclePeriodLabel(chosenCycle)}), que ainda não é a fatura atual. ` +
              `Confira se a data está certa.`,
            pending: { newTransaction, year, month, accountId, creditCardId },
          });
          return;
        }
      }
    }

    await submitTransaction({ newTransaction, year, month, accountId, creditCardId });
  };

  const submitTransaction = async ({
    newTransaction,
    year,
    month,
    accountId,
    creditCardId,
  }: {
    newTransaction: Omit<ITransaction, "id" | "paymentHistory">;
    year: number;
    month: number;
    accountId?: string;
    creditCardId?: string;
  }) => {
    setIsLoading(true);

    try {
      const created = await createTransactionController(newTransaction);

      if (created) {
        addTransaction(created);
        if (markAsPaid && !creditCardId) {
          try {
            const paidTx = await payerTransactionController(created.id, year, month, accountId);
            if (paidTx) { updateTransaction(paidTx); await refreshAccounts(); }
          } catch (err) {
            console.warn("Não foi possível marcar como pago:", err);
          }
        }
      }

      const label = isDeposit ? "Receita" : "Despesa";
      setSuccessMessage(
        markAsPaid
          ? `${label} adicionada e marcada como ${isDeposit ? "recebida" : "paga"}!`
          : `${label} adicionada com sucesso!`
      );
      setTimeout(() => onClose(), 1000);
    } catch (error) {
      console.error(error);
      setErrorMessage("Ocorreu um erro ao adicionar a transação. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  // Cor ativa por tipo, via tokens (receita = verde-limão do status,
  // despesa = vermelho, transferência = accent esmeralda)
  const activeStyle: React.CSSProperties = isDeposit
    ? { background: "var(--green)", color: "var(--on-green)" }
    : isTransfer
    ? { background: "var(--accent)", color: "#fff" }
    : { background: "var(--red)", color: "var(--on-red)" };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-transaction-title"
      className="fixed inset-0 z-40 flex flex-col overflow-hidden md:left-auto md:w-[500px] md:border-l"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border-default)" }}
    >
      {/* Cabeçalho próprio (mobile em tela cheia; desktop painel lateral) */}
      <div
        className="shrink-0 flex items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <h2 id="add-transaction-title" className="text-[22px] font-bold" style={{ color: "var(--text-primary)" }}>Adicionar Transação</h2>
        <button
          type="button"
          aria-label="Fechar"
          className="h-11 w-11 flex items-center justify-center rounded-full cursor-pointer transition-all btn-neutral"
          onClick={onClose}
          disabled={isLoading}
        >
          <FiX className="h-6 w-6" aria-hidden />
        </button>
      </div>

      <form className="flex-1 min-h-0 flex flex-col" onSubmit={handleSubmit} noValidate>
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-clip px-5 py-5 flex flex-col gap-5 [&>*]:min-w-0">

      {/* Feedback */}
      {successMessage && (
        <div
          role="status"
          className="flex items-center gap-2 p-3.5 rounded-sm text-sm"
          style={{ background: "var(--green-dim)", border: "1px solid var(--green-border)", color: "var(--green)" }}
        >
          <FiCheck className="h-4 w-4 shrink-0" aria-hidden /> {successMessage}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3.5 rounded-sm text-sm"
          style={{ background: "var(--red-dim)", border: "1px solid var(--red-border)", color: "var(--red)" }}
        >
          <FiAlertCircle className="h-4 w-4 shrink-0" aria-hidden /> {errorMessage}
        </div>
      )}

      {/* Seletor de tipo — 3 botões */}
      <div role="radiogroup" aria-label="Tipo de transação" className="flex items-center gap-2">
        {[
          {
            t: TransactionTypes.DEPOSIT,
            label: "Receita",
            active: { background: "var(--green)", color: "var(--on-green)" } as React.CSSProperties,
          },
          {
            t: TransactionTypes.WITHDRAW,
            label: "Despesa",
            active: { background: "var(--red)", color: "var(--on-red)" } as React.CSSProperties,
          },
          {
            t: TransactionTypes.TRANSFER,
            label: "Transferência",
            active: { background: "var(--accent)", color: "#fff" } as React.CSSProperties,
          },
        ].map(({ t, label, active }) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            disabled={isLoading}
            className="button button-type-selector flex-1 font-semibold transition-all min-h-[48px]"
            style={
              type === t
                ? active
                : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
            }
            onClick={() => handleTypeChange(t)}
          >
            {label}
          </button>
        ))}
      </div>


        {/* ── Campos comuns: Valor e Data ── */}
        <div>
          <label htmlFor="tx-amount" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
            {isInstallment ? "Valor da parcela" : "Valor"}{" "}
            <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <input
            id="tx-amount"
            aria-required="true"
            aria-invalid={!!errors.amount}
            aria-describedby={errors.amount ? "tx-amount-error" : undefined}
            className={`input money ${errors.amount ? "border-red-500 focus:border-red-400" : ""}`}
            type="text"
            inputMode="numeric"
            placeholder="0,00"
            value={amountInput.raw}
            onChange={amountInput.handleChange}
            disabled={isLoading}
          />
          {errors.amount && (
            <p id="tx-amount-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
              <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.amount}
            </p>
          )}
        </div>

        {/* ── Campos exclusivos: Receita/Despesa ── */}
        {!isTransfer && (
          <>
            <div>
              <label htmlFor="tx-description" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Descrição <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <input
                id="tx-description"
                aria-required="true"
                aria-invalid={!!errors.description}
                aria-describedby={errors.description ? "tx-description-error" : undefined}
                className={`input ${errors.description ? "border-red-500 focus:border-red-400" : ""}`}
                type="text"
                placeholder="Ex: Salário, Mercado, Netflix..."
                name="description"
                disabled={isLoading}
              />
              {errors.description && (
                <p id="tx-description-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.description}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                {isCreditCardSelected ? "Data da compra" : "Data de vencimento"}{" "}
                <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <input
                id="tx-date"
                aria-required="true"
                aria-invalid={!!errors.dueDate}
                aria-describedby={[isCreditCardSelected ? "tx-date-hint" : null, errors.dueDate ? "tx-date-error" : null].filter(Boolean).join(" ") || undefined}
                className={`input ${errors.dueDate ? "border-red-500" : ""}`}
                type="date"
                name="dueDate"
                defaultValue={todayInputValue}
                disabled={isLoading}
              />
              {isCreditCardSelected && (
                <p id="tx-date-hint" className="text-[13px] mt-1.5 ml-1" style={{ color: "var(--text-muted)" }}>
                  É a data da compra que define em qual fatura ela entra.
                </p>
              )}
              {errors.dueDate && (
                <p id="tx-date-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.dueDate}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-category" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Categoria <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <select
                id="tx-category"
                aria-required="true"
                aria-invalid={!!errors.categoryId}
                aria-describedby={errors.categoryId ? "tx-category-error" : undefined}
                className={`input ${errors.categoryId ? "border-red-500" : ""}`}
                name="categoryId"
                disabled={isLoading}
              >
                <option value="">Selecione uma categoria</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {errors.categoryId && (
                <p id="tx-category-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.categoryId}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-source" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                {isDeposit ? "Conta" : "Conta / Cartão"} <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <select
                id="tx-source"
                aria-required="true"
                aria-invalid={!!errors.accountId}
                aria-describedby={errors.accountId ? "tx-source-error" : undefined}
                className={`input ${errors.accountId ? "border-red-500" : ""}`}
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
                disabled={isLoading}
              >
                <option value="">Selecione uma conta</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={`acc_${a.id}`}>{a.name}</option>
                ))}
                {!isDeposit && creditCards && creditCards.length > 0 && (
                  <optgroup label="Cartões de Crédito">
                    {creditCards.map((c) => (
                      <option key={c.id} value={`cc_${c.id}`}>💳 {c.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              {errors.accountId && (
                <p id="tx-source-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.accountId}
                </p>
              )}
            </div>

            {showInstallment && (
              <div>
                <label htmlFor="tx-installments" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>Número de parcelas</label>
                <select
                  id="tx-installments"
                  className="input"
                  name="installments"
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  disabled={isLoading}
                >
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n === 1 ? "À vista" : `${n}x`}</option>
                  ))}
                </select>
                {isInstallment && installmentAmount > 0 && (
                  <p className="text-[13px] mt-1.5 ml-1" style={{ color: "var(--text-muted)" }}>
                    {installments}x de {fmtBRL(installmentAmount)} · Total{" "}
                    <span style={{ color: "var(--text-secondary)" }}>
                      {fmtBRL(installmentTotal)}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div>
              <p className="text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>Transação recorrente/fixa?</p>
              <div className="flex items-center gap-2 ml-2">
                <input
                  type="checkbox"
                  name="fixed"
                  id="fixed"
                  disabled={isLoading}
                  onChange={() => setShowInstallment((p) => !p)}
                />
                <label htmlFor="fixed" className="text-base cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                  Sim, é uma transação fixa mensal
                </label>
              </div>
            </div>
          </>
        )}

        {/* ── Campos exclusivos: Transferência ── */}
        {isTransfer && (
          <>
            <div>
              <label htmlFor="tx-from-account" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                De (conta de origem) <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <select
                id="tx-from-account"
                aria-required="true"
                aria-invalid={!!errors.fromAccountId}
                aria-describedby={errors.fromAccountId ? "tx-from-account-error" : undefined}
                className={`input ${errors.fromAccountId ? "border-red-500" : ""}`}
                name="fromAccountId"
                disabled={isLoading}
              >
                <option value="">Selecione a conta de origem</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              {errors.fromAccountId && (
                <p id="tx-from-account-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.fromAccountId}
                </p>
              )}
            </div>

            {/* Seta visual */}
            <div className="flex items-center gap-2 -my-1">
              <div className="flex-1 h-px" style={{ background: "var(--border-subtle)" }} />
              <div
                className="flex items-center justify-center w-7 h-7 rounded-full shrink-0"
                style={{ background: "var(--accent-dim)", border: "1px solid var(--border-accent)" }}
              >
                <FiArrowRight className="h-3.5 w-3.5" style={{ color: "var(--accent-light)" }} />
              </div>
              <div className="flex-1 h-px" style={{ background: "var(--border-subtle)" }} />
            </div>

            <div>
              <label htmlFor="tx-to-account" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Para (conta de destino) <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <select
                id="tx-to-account"
                aria-required="true"
                aria-invalid={!!errors.toAccountId}
                aria-describedby={errors.toAccountId ? "tx-to-account-error" : undefined}
                className={`input ${errors.toAccountId ? "border-red-500" : ""}`}
                name="toAccountId"
                disabled={isLoading}
              >
                <option value="">Selecione a conta de destino</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              {errors.toAccountId && (
                <p id="tx-to-account-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.toAccountId}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-transfer-date" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Data <span aria-hidden style={{ color: "var(--red)" }}>*</span>
              </label>
              <input
                id="tx-transfer-date"
                aria-required="true"
                aria-invalid={!!errors.dueDate}
                aria-describedby={errors.dueDate ? "tx-transfer-date-error" : undefined}
                className={`input ${errors.dueDate ? "border-red-500" : ""}`}
                type="date"
                name="dueDate"
                defaultValue={todayInputValue}
                disabled={isLoading}
              />
              {errors.dueDate && (
                <p id="tx-transfer-date-error" className="text-[13px] mt-1.5 ml-1 flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {errors.dueDate}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-transfer-description" className="block text-[13px] font-medium ml-1 mb-1.5" style={{ color: "var(--text-secondary)" }}>Descrição (opcional)</label>
              <input
                id="tx-transfer-description"
                className="input"
                type="text"
                placeholder="Ex: Reserva de emergência, Poupança..."
                name="description"
                disabled={isLoading}
              />
            </div>
          </>
        )}

        {/* Toggle já pago/recebido/transferido — hidden for credit card purchases */}
        {isCreditCardSelected && (
          <p className="text-[13px] px-3.5 py-3 rounded-sm" style={{ background: "rgba(255,255,255,0.04)", color: "var(--text-muted)" }}>
            Compras no cartão são registradas na fatura. Pague a fatura em Cartões.
          </p>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={markAsPaid}
          disabled={isLoading}
          className={`flex w-full text-left items-center justify-between px-3 py-3 rounded-md cursor-pointer transition-all ${isCreditCardSelected ? "hidden" : ""}`}
          style={{
            background: markAsPaid
              ? isDeposit
                ? "var(--green-dim)"
                : isTransfer
                ? "rgba(139,92,246,0.1)"
                : "var(--red-dim)"
              : "rgba(255,255,255,0.04)",
            border: markAsPaid
              ? isDeposit
                ? "1px solid var(--green-border)"
                : isTransfer
                ? "1px solid rgba(139,92,246,0.3)"
                : "1px solid var(--red-border)"
              : "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
          }}
          onClick={() => setMarkAsPaid((p) => !p)}
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-base font-medium" style={{ color: "var(--text-primary, #f0f4ff)" }}>
              {isDeposit ? "Já recebi este valor" : isTransfer ? "Já foi transferido" : "Já paguei esta conta"}
            </span>
            <span className="text-[13px]" style={{ color: "var(--text-muted, #475569)" }}>
              {markAsPaid
                ? isTransfer
                  ? "Saldos das contas serão atualizados agora"
                  : isDeposit
                  ? "Será marcada como recebida ao salvar"
                  : "Será marcada como paga ao salvar"
                : "Marcar como pendente por ora"}
            </span>
          </span>
          <span
            aria-hidden
            className="w-10 h-5 rounded-full relative transition-all duration-200 shrink-0"
            style={{
              background: markAsPaid
                ? isDeposit
                  ? "var(--green, #22c55e)"
                  : isTransfer
                  ? "var(--accent, #7c3aed)"
                  : "var(--red, #ef4444)"
                : "rgba(255,255,255,0.12)",
            }}
          >
            <span
              className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all duration-200"
              style={{ left: markAsPaid ? "calc(100% - 18px)" : "2px" }}
            />
          </span>
        </button>

      </div>

      {/* Ação primária fixa no rodapé, acima da área segura */}
      <div
        className="shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        style={{
          borderTop: "1px solid var(--border-subtle)",
          background: "var(--bg-surface)",
        }}
      >
        <button
          className="button w-full min-h-[52px] text-base font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          style={activeStyle}
          type="submit"
          disabled={isLoading}
        >
          {isLoading ? (
            <span className="flex items-center gap-2">
              <FiLoader className="h-4 w-4 animate-spin" />
              {markAsPaid
                ? isTransfer ? "Registrando e confirmando..." : "Salvando e marcando..."
                : "Salvando..."}
            </span>
          ) : isDeposit ? "Adicionar Receita"
            : isTransfer ? "Registrar Transferência"
            : "Adicionar Despesa"}
        </button>
      </div>
      </form>

      {futureCyclePrompt && (
        <ConfirmDialog
          title="Compra em fatura futura"
          description={futureCyclePrompt.message}
          confirmLabel="Continuar mesmo assim"
          cancelLabel="Voltar e corrigir"
          destructive={false}
          loading={isLoading}
          onConfirm={async () => {
            const { pending } = futureCyclePrompt;
            setFutureCyclePrompt(null);
            await submitTransaction(pending);
          }}
          onCancel={() => setFutureCyclePrompt(null)}
        />
      )}
    </div>
  );
};

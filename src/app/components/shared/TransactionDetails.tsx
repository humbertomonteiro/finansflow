"use client";

import { useState, useEffect, useId, useRef } from "react";
import {
  civilDateString,
  formatCivilDate,
  isInCivilMonth,
  parseCivilDateString,
} from "@/utils/civilDate";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";
import { createPortal } from "react-dom";
import { useUser } from "@/app/hooks/useUser";
import { useAmountInput } from "@/app/hooks/useAmountInput";
import { multiplyMoney, parseMoneyInput } from "@/utils/money";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { ICategory } from "@/domain/interfaces/category/ICategory";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  FiEdit2,
  FiTrash2,
  FiX,
  FiCheck,
  FiAlertTriangle,
  FiInfo,
  FiChevronRight,
  FiZap,
} from "react-icons/fi";
import { MdRepeat } from "react-icons/md";
import {
  editTransactionController,
  EditScope,
  EditPayload,
  planTransactionEdit,
  editAccountDeltas,
} from "@/controllers/transaction/EditTransactionController";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { resolveSystemKind } from "@/domain/usecases/transaction/systemKind";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { settleInstallmentsController } from "@/controllers/transaction/SettleInstallmentsController";
import { IAccount } from "@/domain/interfaces/account/IAccount";

// ── Tipos ───────────────────────────────────────────────────────
interface TransactionDetailsProps {
  transaction: ITransaction | null;
  isOpen: boolean;
  onClose: () => void;
}

type ModalStep = "view" | "edit_choose_scope" | "edit_form" | "delete_scope" | "settle";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ── Sub-componentes fora do pai ─────────────────────────────────
// REGRA: nunca defina componentes dentro de outros componentes.
// Toda vez que o pai re-renderiza (ex: ao digitar num input), os
// componentes filhos definidos inline são tratados como tipos novos
// pelo React, que os desmonta e remonta — perdendo foco e estado local.
// Mover para fora garante identidade estável entre renders.

interface ScopeOptionProps {
  title: string;
  description: string;
  scope: EditScope;
  selected: EditScope;
  onSelect: (s: EditScope) => void;
  warn?: boolean;
}

function ScopeOption({
  title,
  description,
  scope,
  selected,
  onSelect,
  warn = false,
}: ScopeOptionProps) {
  const active = selected === scope;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={() => onSelect(scope)}
      className="w-full text-left p-3.5 rounded-md transition-all cursor-pointer"
      style={{
        background: active ? "var(--accent-dim)" : "var(--bg-overlay)",
        border: active
          ? "1px solid var(--border-accent)"
          : "1px solid var(--border-subtle)",
      }}
    >
      <div className="flex items-start gap-3">
        <div
          className="w-4 h-4 rounded-[5px] border-2 mt-0.5 shrink-0 flex items-center justify-center"
          style={{
            borderColor: active ? "var(--accent)" : "var(--border-strong)",
            background: active ? "var(--accent)" : "transparent",
          }}
        >
          {active && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
        </div>
        <div>
          <p
            className="text-sm font-medium"
            style={{
              color: warn && active ? "var(--yellow)" : "var(--text-primary)",
            }}
          >
            {title}
          </p>
          <p className="text-[13px] mt-0.5" style={{ color: "var(--text-muted)" }}>
            {description}
          </p>
        </div>
      </div>
    </button>
  );
}

interface DeleteOptionProps {
  label: string;
  sublabel?: string;
  onClick: () => void;
  variant: "neutral" | "danger";
}

function DeleteOption({
  label,
  sublabel,
  onClick,
  variant,
}: DeleteOptionProps) {
  return (
    <button
      onClick={onClick}
      className="w-full h-auto min-h-[44px] rounded-md text-sm font-medium transition-all cursor-pointer text-left px-4 py-3 flex flex-col gap-0.5"
      style={
        variant === "danger"
          ? {
              background: "var(--red-dim)",
              color: "var(--red)",
              border: "1px solid var(--red-border)",
            }
          : {
              background: "var(--bg-overlay)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-default)",
            }
      }
      onMouseEnter={(e) => {
        if (variant === "neutral")
          e.currentTarget.style.borderColor = "var(--border-strong)";
      }}
      onMouseLeave={(e) => {
        if (variant === "neutral")
          e.currentTarget.style.borderColor = "var(--border-default)";
      }}
    >
      {label}
      {sublabel && (
        <span
          className="text-[13px] font-normal"
          style={{ color: "var(--text-muted)", display: "block" }}
        >
          {sublabel}
        </span>
      )}
    </button>
  );
}

// Props explícitas para ScopeChoiceScreen e EditFormScreen
interface ScopeChoiceScreenProps {
  editScope: EditScope;
  setEditScope: (s: EditScope) => void;
  onContinue: () => void;
  isInstallment: boolean;
  year: number;
  month: number;
}

function ScopeChoiceScreen({
  editScope,
  setEditScope,
  onContinue,
  isInstallment,
  year,
  month,
}: ScopeChoiceScreenProps) {
  return (
    <div className="px-5 py-4 flex flex-col gap-3">
      <p
        id="tx-edit-scope-label"
        className="type-label"
        style={{ color: "var(--text-muted)" }}
      >
        O que você quer alterar?
      </p>
      <div role="radiogroup" aria-labelledby="tx-edit-scope-label" className="flex flex-col gap-3">

      <ScopeOption
        title={`Desta ocorrência em diante (${format(
          new Date(year, month - 1),
          "MMM/yyyy",
          { locale: ptBR }
        )})`}
        description="Data, conta de origem ou valor valem desta ocorrência em diante. Meses anteriores, inclusive já resolvidos, ficam como estão."
        scope={EditScope.FORWARD}
        selected={editScope}
        onSelect={setEditScope}
      />

      <ScopeOption
        title={`Só ${format(new Date(year, month - 1), "MMM/yyyy", {
          locale: ptBR,
        })}`}
        description="Altera apenas o valor desta ocorrência. Os outros meses não mudam."
        scope={EditScope.CURRENT_MONTH}
        selected={editScope}
        onSelect={setEditScope}
      />

      <ScopeOption
        title="Descrição ou categoria"
        description="Corrige nome ou categoria sem mudar valores, datas ou conta. Aplica em todos os meses."
        scope={EditScope.SINGLE}
        selected={editScope}
        onSelect={setEditScope}
      />

      <ScopeOption
        title="Toda a série (todas as ocorrências)"
        description={
          isInstallment
            ? "Data, conta e valor valem para todas as parcelas, inclusive as já resolvidas. Os saldos das contas são recalculados."
            : "Data, conta e valor valem para todas as ocorrências, inclusive as já resolvidas. Os saldos das contas são recalculados."
        }
        scope={EditScope.ALL}
        selected={editScope}
        onSelect={setEditScope}
        warn
      />
      </div>

      <button
        onClick={onContinue}
        className="button button-primary w-full mt-2"
      >
        Continuar <FiChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

interface EditFormScreenProps {
  editScope: EditScope;
  isInstallment: boolean;
  isFixed: boolean;
  editedDesc: string;
  setEditedDesc: (v: string) => void;
  editedAmount: string;
  setEditedAmount: (v: number) => void;
  onAmountChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  editedCategory: string;
  setEditedCategory: (v: string) => void;
  editedDate: string;
  setEditedDate: (v: string) => void;
  editedAccount: string;
  setEditedAccount: (v: string) => void;
  accounts: IAccount[] | null;
  showAccountField: boolean;
  categories: ICategory[] | null;
  installmentsCount?: number;
  year: number;
  month: number;
}

function EditFormScreen({
  editScope,
  isInstallment,
  isFixed,
  editedDesc,
  setEditedDesc,
  editedAmount,
  onAmountChange,
  editedCategory,
  setEditedCategory,
  editedDate,
  setEditedDate,
  editedAccount,
  setEditedAccount,
  accounts,
  showAccountField,
  categories,
  installmentsCount,
  year,
  month,
}: EditFormScreenProps) {
  const showAmountField = editScope !== EditScope.SINGLE;
  const showDateField =
    editScope === EditScope.ALL || editScope === EditScope.FORWARD;

  return (
    <div className="px-5 py-4 flex flex-col gap-4">
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-sm text-[13px]"
        style={{
          background: "var(--accent-dim)",
          color: "var(--accent-light)",
        }}
      >
        <FiInfo className="h-3.5 w-3.5 shrink-0" />
        {editScope === EditScope.SINGLE && "Alterando: descrição e categoria"}
        {editScope === EditScope.CURRENT_MONTH &&
          `Alterando: apenas ${format(new Date(year, month - 1), "MMM/yyyy", {
            locale: ptBR,
          })}`}
        {editScope === EditScope.FORWARD &&
          `Alterando: desta ocorrência em diante (${format(
            new Date(year, month - 1),
            "MMM/yyyy",
            { locale: ptBR }
          )}) — meses anteriores preservados`}
        {editScope === EditScope.ALL &&
          "Alterando: toda a série, inclusive ocorrências já resolvidas"}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="tx-edit-description"
          className="type-label"
          style={{ color: "var(--text-muted)" }}
        >
          Descrição
        </label>
        <input
          id="tx-edit-description"
          className="input"
          value={editedDesc}
          onChange={(e) => setEditedDesc(e.target.value)}
          placeholder="Ex: Aluguel, Supermercado..."
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="tx-edit-category"
          className="type-label"
          style={{ color: "var(--text-muted)" }}
        >
          Categoria
        </label>
        <select
          id="tx-edit-category"
          className="input"
          value={editedCategory}
          onChange={(e) => setEditedCategory(e.target.value)}
        >
          {editedCategory === "" && <option value="">Sem categoria</option>}
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {showDateField && (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="tx-edit-date"
            className="type-label"
            style={{ color: "var(--text-muted)" }}
          >
            Data de vencimento
          </label>
          <input
            id="tx-edit-date"
            type="date"
            value={editedDate}
            onChange={(e) => setEditedDate(e.target.value)}
            className="input"
          />
          {(isFixed || isInstallment) && (
            <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              {editScope === EditScope.FORWARD
                ? "Muda o dia de vencimento desta ocorrência em diante. O mês de cada ocorrência não muda, para não duplicar."
                : "Muda o dia de vencimento de toda a série. O mês de cada ocorrência não muda, para não duplicar."}
            </p>
          )}
        </div>
      )}

      {showAccountField && (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="tx-edit-account"
            className="type-label"
            style={{ color: "var(--text-muted)" }}
          >
            Conta de origem
          </label>
          <select
            id="tx-edit-account"
            className="input"
            value={editedAccount}
            onChange={(e) => setEditedAccount(e.target.value)}
          >
            {accounts?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {fmt(a.balance)}
              </option>
            ))}
          </select>
          {(isFixed || isInstallment) && (
            <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              {editScope === EditScope.FORWARD
                ? "Vale desta ocorrência em diante; meses anteriores ficam na conta atual."
                : "Vale para toda a série, inclusive ocorrências já resolvidas."}
            </p>
          )}
        </div>
      )}

      {showAmountField && (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="tx-edit-amount"
            className="type-label"
            style={{ color: "var(--text-muted)" }}
          >
            {editScope === EditScope.CURRENT_MONTH
              ? `Valor de ${format(new Date(year, month - 1), "MMM/yyyy", { locale: ptBR })}`
              : editScope === EditScope.FORWARD
              ? isInstallment
                ? "Valor por parcela desta em diante"
                : "Valor mensal desta em diante"
              : isInstallment
              ? "Valor por parcela (toda a série)"
              : isFixed
              ? "Valor mensal (toda a série)"
              : "Valor"}
          </label>
          <div className="relative">
            <span
              className="absolute left-3 top-1/2 -translate-y-1/2 text-sm"
              style={{ color: "var(--text-muted)" }}
            >
              R$
            </span>
            <input
              id="tx-edit-amount"
              className="input money"
              style={{ paddingLeft: "2.25rem" }}
              type="text"
              inputMode="numeric"
              placeholder="0,00"
              value={editedAmount}
              onChange={onAmountChange}
            />
          </div>
          {isInstallment &&
            editScope === EditScope.ALL &&
            installmentsCount && (
              <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                {installmentsCount}x de{" "}
                <span style={{ color: "var(--text-secondary)" }}>
                  {fmt(parseMoneyInput(editedAmount) || 0)}
                </span>{" "}
                · Total{" "}
                <span style={{ color: "var(--text-secondary)" }}>
                  {fmt(
                    parseMoneyInput(editedAmount) > 0
                      ? multiplyMoney(
                          parseMoneyInput(editedAmount),
                          installmentsCount
                        )
                      : 0
                  )}
                </span>
              </p>
            )}
        </div>
      )}
    </div>
  );
}

// ── Modal de quitação antecipada ────────────────────────────────
interface SettleModalProps {
  remainingCount: number;
  remainingTotal: number;
  accounts: IAccount[];
  onConfirm: (amount: number, accountId: string) => Promise<void>;
}

function SettleModal({
  remainingCount,
  remainingTotal,
  accounts,
  onConfirm,
}: SettleModalProps) {
  const amountInput = useAmountInput();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAmount = amountInput.reset;
  useEffect(() => {
    resetAmount(remainingTotal);
  }, [remainingTotal, resetAmount]);

  const settlementAmount = amountInput.parseAmount();
  const discount = remainingTotal - settlementAmount;

  const handleConfirm = async () => {
    if (settlementAmount <= 0) {
      setError("Informe um valor válido.");
      return;
    }
    if (!accountId) {
      setError("Selecione uma conta.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onConfirm(settlementAmount, accountId);
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao quitar parcelamento.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="px-5 py-4 flex flex-col gap-4">
      <div
        className="flex items-center justify-between p-4 rounded-sm"
        style={{
          background: "var(--bg-overlay)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div>
          <p className="text-[13px] mb-0.5" style={{ color: "var(--text-muted)" }}>
            Parcelas restantes
          </p>
          <p
            className="text-sm font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {remainingCount}x
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] mb-0.5" style={{ color: "var(--text-muted)" }}>
            Total pendente
          </p>
          <p
            className="text-sm font-semibold"
            style={{ color: "var(--red)" }}
          >
            {fmt(remainingTotal)}
          </p>
        </div>
      </div>

      <div>
        <label
          htmlFor="tx-settle-amount"
          className="text-[13px] mb-1 block"
          style={{ color: "var(--text-muted)" }}
        >
          Valor de quitação
        </label>
        <div className="relative">
          <span
            className="absolute left-3 top-1/2 -translate-y-1/2 text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            R$
          </span>
          <input
            id="tx-settle-amount"
            className="input money"
            style={{ paddingLeft: "2.25rem" }}
            type="text"
            inputMode="numeric"
            placeholder="0,00"
            value={amountInput.raw}
            onChange={amountInput.handleChange}
          />
        </div>
        {discount > 0.005 && (
          <p className="text-[13px] mt-1" style={{ color: "var(--green)" }}>
            {fmt(discount)} de desconto
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="tx-settle-account"
          className="text-[13px] mb-1 block"
          style={{ color: "var(--text-muted)" }}
        >
          Debitar da conta
        </label>
        <select
          id="tx-settle-account"
          className="input w-full"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
        >
          {accounts.map((a) => (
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

      <div
        className="text-[13px] p-3 rounded-sm"
        style={{
          background: "var(--accent-dim)",
          color: "var(--accent-light)",
        }}
      >
        As parcelas restantes serão encerradas e um pagamento único de{" "}
        <strong>{fmt(settlementAmount)}</strong> será registrado como pago.
      </div>

      <button
        onClick={handleConfirm}
        disabled={loading}
        className="button button-primary w-full"
      >
        {loading ? "Quitando..." : `Confirmar quitação · ${fmt(settlementAmount)}`}
      </button>
    </div>
  );
}

// ── Componente principal ────────────────────────────────────────
export const TransactionDetails = ({
  transaction,
  isOpen,
  onClose,
}: TransactionDetailsProps) => {
  const {
    categories,
    removeTransaction,
    updateTransaction,
    addTransaction,
    year,
    month,
    allTransactions,
    accounts,
    refreshAccounts,
    refreshTransactions,
  } = useUser();

  const [step, setStep] = useState<ModalStep>("view");
  const [isSaving, setIsSaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [editScope, setEditScope] = useState<EditScope>(EditScope.SINGLE);
  const [editedDesc, setEditedDesc] = useState("");
  const amountInput = useAmountInput();
  const [editedCategory, setEditedCategory] = useState("");
  const [editedDate, setEditedDate] = useState("");
  const [editedAccount, setEditedAccount] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    payload: EditPayload;
    deltas: { accountId: string; delta: number }[];
    resolvedInScope: number;
  } | null>(null);
  const initialEditRef = useRef({ amount: 0, date: "", account: "" });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Inicializa o formulário uma vez por transação aberta. O guarda por
  // id (ref) mantém a semântica original — trocar de mês com o modal
  // aberto não apaga a edição em andamento — sem omitir dependências.
  const initializedForRef = useRef<string | null>(null);
  const resetAmount = amountInput.reset;
  useEffect(() => {
    if (!transaction) return;
    if (initializedForRef.current === transaction.id) return;
    initializedForRef.current = transaction.id;
    setStep("view");
    setEditedDesc(transaction.description ?? "");
    const initAmount = (() => {
      if (transaction.kind === TransactionKind.FIXED) {
        const entry = transaction.paymentHistory.find((p) =>
          isInCivilMonth(p.dueDate, year, month)
        );
        return entry?.amount ?? transaction.amount;
      }
      if (transaction.kind === TransactionKind.INSTALLMENT) {
        return transaction.paymentHistory[0]?.amount ?? transaction.amount;
      }
      return transaction.amount;
    })();
    setEditedCategory(transaction.categoryId);
    setEditScope(EditScope.SINGLE);
    resetAmount(initAmount);
    setEditedDate(civilDateString(transaction.dueDate));
    setEditedAccount(transaction.accountId ?? "");
    setSaveError(null);
    setPendingConfirm(null);
    initialEditRef.current = {
      amount: initAmount,
      date: civilDateString(transaction.dueDate),
      account: transaction.accountId ?? "",
    };
  }, [transaction, year, month, resetAmount]);

  useEffect(() => {
    if (isOpen) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (step !== "view") setStep("view");
        else onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [step, onClose]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(dialogRef, onClose);

  if (!isOpen || !transaction || !mounted) return null;

  const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
  const isSimple = transaction.kind === TransactionKind.SIMPLE;
  const isFixed = transaction.kind === TransactionKind.FIXED;
  const isInstallment = transaction.kind === TransactionKind.INSTALLMENT;
  const isRecurring = isFixed || isInstallment;

  // Transação completa (a prop é a ocorrência do mês navegado):
  // quitação, contagem de resolvidas e prévia de saldos usam ela.
  const fullTx =
    allTransactions?.find((t) => t.id === transaction.id) ?? null;
  const systemKind = resolveSystemKind(transaction);
  const isSystemEntry =
    systemKind === "balance_adjustment" ||
    systemKind === "opening_balance" ||
    systemKind === "reconciliation";
  const settleExcluded = new Set<number>(fullTx?.recurrence?.excludedInstallments ?? []);
  const settleRemainingEntries =
    fullTx?.paymentHistory.filter((p, i) => !p.isPaid && !settleExcluded.has(i + 1)) ?? [];
  const remainingCount = settleRemainingEntries.length;
  const remainingTotal = settleRemainingEntries.reduce((s, p) => s + p.amount, 0);
  const canSettle = isInstallment && remainingCount > 0;

  // Para FIXED: mostra o amount do mês atual (pode ter sido editado com CURRENT_MONTH).
  // Para INSTALLMENT: mantém paymentHistory[0].amount (valor por parcela).
  // Para SIMPLE: usa transaction.amount diretamente.
  const displayAmount = isFixed
    ? (transaction.paymentHistory.find((p) =>
        isInCivilMonth(p.dueDate, year, month)
      )?.amount ?? transaction.amount)
    : isInstallment
    ? (transaction.paymentHistory[0]?.amount ?? transaction.amount)
    : transaction.amount;

  const getCategoryName = (id: string) =>
    categories?.find((c) => c.id === id)?.name ?? "Sem categoria";

  const buildPayload = (): EditPayload => {
    const payload: EditPayload = {
      description: editedDesc,
      categoryId: editedCategory,
    };
    const initial = initialEditRef.current;
    if (editScope === EditScope.CURRENT_MONTH) {
      payload.amount = amountInput.parseAmount();
      return payload;
    }
    if (editScope === EditScope.SINGLE) return payload;
    // FORWARD/ALL: só envia o que mudou, para não achatar valores
    // diferentes entre ocorrências ao trocar só conta ou data.
    const parsedAmount = amountInput.parseAmount();
    if (parsedAmount !== initial.amount) {
      payload.amount =
        isInstallment && editScope === EditScope.ALL
          ? multiplyMoney(
              parsedAmount,
              fullTx?.paymentHistory.length ??
                transaction.recurrence?.installmentsCount ??
                1
            )
          : parsedAmount;
    }
    if (editedDate && editedDate !== initial.date) {
      payload.dueDate = parseCivilDateString(editedDate);
    }
    if (
      !transaction.creditCardId &&
      editedAccount &&
      editedAccount !== initial.account
    ) {
      payload.accountId = editedAccount;
    }
    return payload;
  };

  const doSave = async (payload: EditPayload) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const needsYearMonth =
        editScope === EditScope.FORWARD ||
        editScope === EditScope.CURRENT_MONTH;
      const updated = await editTransactionController(
        transaction.id,
        payload,
        editScope,
        needsYearMonth ? year : undefined,
        needsYearMonth ? month : undefined
      );
      updateTransaction(updated);
      // Split de série e saldos recalculados: recarrega dos dois
      // lados para nenhuma tela ficar com valor fantasma.
      await Promise.all([refreshTransactions(), refreshAccounts()]);
      setPendingConfirm(null);
      if (editScope === EditScope.FORWARD || editScope === EditScope.ALL) {
        onClose();
      } else {
        setStep("view");
      }
    } catch (e) {
      setPendingConfirm(null);
      setSaveError(
        e instanceof Error ? e.message : "Erro ao salvar a edição."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    if (!transaction) return;
    const payload = buildPayload();

    // Aviso explícito com antes/depois quando a edição muda a
    // distribuição de saldo entre contas ou toca ocorrência já
    // resolvida (conta, data ou valor).
    if (
      fullTx &&
      (editScope === EditScope.FORWARD || editScope === EditScope.ALL)
    ) {
      try {
        const before = Transaction.fromData(fullTx);
        const parts = planTransactionEdit(
          before,
          payload,
          editScope,
          editScope === EditScope.FORWARD ? year : undefined,
          editScope === EditScope.FORWARD ? month : undefined
        );
        const deltas = editAccountDeltas(before, parts);
        const chosenIndex = year * 12 + (month - 1);
        const resolvedInScope = fullTx.paymentHistory.filter((entry) => {
          if (!entry.isPaid) return false;
          if (editScope === EditScope.ALL) return true;
          const entryIndex =
            entry.dueDate.getUTCFullYear() * 12 + entry.dueDate.getUTCMonth();
          return entryIndex >= chosenIndex;
        }).length;
        const touchesResolved =
          resolvedInScope > 0 &&
          (payload.accountId !== undefined ||
            payload.dueDate !== undefined ||
            payload.amount !== undefined);
        if (deltas.length > 0 || touchesResolved) {
          setPendingConfirm({ payload, deltas, resolvedInScope });
          return;
        }
      } catch (e) {
        setSaveError(
          e instanceof Error ? e.message : "Erro ao preparar a edição."
        );
        return;
      }
    }
    await doSave(payload);
  };

  const handleDelete = async (scope: TransactionRemovalScope) => {
    if (!transaction) return;
    try {
      await removeTransaction(transaction.id, scope, year, month);
      onClose();
    } catch {
      // O erro já vira toast no contexto; mantém os detalhes abertos.
    }
  };

  const handleSettle = async (amount: number, accountId: string) => {
    const { updatedTx, settlementTx } = await settleInstallmentsController(
      transaction.id,
      amount,
      accountId
    );
    updateTransaction(updatedTx);
    addTransaction(settlementTx);
    await refreshAccounts();
    onClose();
  };

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: "rgba(7,11,20,0.85)", backdropFilter: "blur(6px)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-clip rounded-2xl animate-fade-in-scale outline-none"
        style={{
          background: "var(--bg-elevated)",
          border: "1px solid var(--border-strong)",
          boxShadow: "var(--shadow-elevated), 0 0 60px rgba(0,0,0,0.6)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4"
          style={{ borderBottom: "1px solid var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2.5">
            {step !== "view" && (
              <button
                type="button"
                aria-label="Voltar"
                onClick={() =>
                  step === "edit_form"
                    ? setStep(isSimple ? "view" : "edit_choose_scope")
                    : setStep("view")
                }
                className="w-10 h-10 rounded-md flex items-center justify-center cursor-pointer"
                style={{
                  color: "var(--text-muted)",
                  transform: "rotate(180deg)",
                }}
              >
                <FiChevronRight className="h-4 w-4" aria-hidden />
              </button>
            )}
            <div
              className="w-2 h-2 rounded-full"
              style={{ background: isDeposit ? "var(--green)" : "var(--red)" }}
            />
            <h2
              id={titleId}
              className="text-base font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {step === "view" && "Detalhes"}
              {step === "edit_choose_scope" && "Editar transação"}
              {step === "edit_form" && "Editar transação"}
              {step === "delete_scope" && "Excluir transação"}
              {step === "settle" && "Quitar parcelamento"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="w-10 h-10 rounded-md flex items-center justify-center transition-all cursor-pointer"
            style={{ color: "var(--text-muted)" }}
            onMouseEnter={(e) =>
              (e.currentTarget.style.background = "var(--bg-hover)")
            }
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
          >
            <FiX className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* Conteúdo */}
        {step === "view" && (
          <div className="px-5 py-4 flex flex-col gap-4">
            <div
              className="flex items-center justify-between p-4 rounded-sm"
              style={{
                background: isDeposit ? "var(--green-dim)" : "var(--red-dim)",
                border: `1px solid ${
                  isDeposit ? "var(--green-dim)" : "var(--red-dim)"
                }`,
              }}
            >
              <div>
                <p
                  className="text-[13px] mb-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {isDeposit ? "Receita" : "Despesa"}
                  {isInstallment &&
                    transaction.recurrence.installmentsCount && (
                      <span>
                        {" "}
                        · {transaction.paymentHistory.length}/
                        {transaction.recurrence.installmentsCount}x
                      </span>
                    )}
                  {isFixed && <span> · Fixo mensal</span>}
                </p>
                <p
                  className="money text-2xl font-semibold"
                  style={{ color: isDeposit ? "var(--green)" : "var(--red)" }}
                >
                  {isDeposit ? "+" : "-"}
                  {fmt(displayAmount)}
                </p>
                {isInstallment && transaction.paymentHistory[0] && (
                  <p
                    className="text-[13px] mt-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Total: {fmt(transaction.amount)}
                  </p>
                )}
              </div>
              <span
                className="badge"
                style={
                  transaction.paymentHistory[0]?.isPaid
                    ? { background: "var(--green-dim)", color: "var(--green)" }
                    : {
                        background: "var(--yellow-dim)",
                        color: "var(--yellow)",
                      }
                }
              >
                {transaction.paymentHistory[0]?.isPaid ? "✓ Pago" : "Pendente"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  label: "Descrição",
                  value: transaction.description || "—",
                  full: true,
                },
                {
                  label: "Categoria",
                  value: getCategoryName(transaction.categoryId),
                },
                {
                  label: "Vencimento",
                  value: formatCivilDate(transaction.dueDate),
                },
                {
                  label: "Conta de origem",
                  value: transaction.creditCardId
                    ? "Cartão de crédito"
                    : (accounts?.find((a) => a.id === transaction.accountId)
                        ?.name ?? "—"),
                },
                {
                  label: "Recorrência",
                  value: isSimple
                    ? "Simples"
                    : isFixed
                    ? "Fixo"
                    : `${transaction.paymentHistory.length}/${transaction.recurrence.installmentsCount}x`,
                },
              ].map(({ label, value, full }) => (
                <div key={label} className={full ? "col-span-2" : ""}>
                  <p
                    className="type-label mb-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {label}
                  </p>
                  <p
                    className="text-sm"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </div>

            {isRecurring && (
              <div
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-[13px]"
                style={{
                  background: "var(--accent-dim)",
                  color: "var(--accent-light)",
                }}
              >
                <MdRepeat className="h-3.5 w-3.5 shrink-0" />
                {isFixed
                  ? "Transação recorrente — aparece todo mês automaticamente"
                  : `Parcelado em ${transaction.recurrence.installmentsCount}x — cada parcela é um mês`}
              </div>
            )}
          </div>
        )}

        {step === "edit_choose_scope" && (
          <ScopeChoiceScreen
            editScope={editScope}
            setEditScope={setEditScope}
            onContinue={() => setStep("edit_form")}
            isInstallment={isInstallment}
            year={year}
            month={month}
          />
        )}

        {step === "edit_form" && (
          <EditFormScreen
            editScope={editScope}
            isInstallment={isInstallment}
            isFixed={isFixed}
            editedDesc={editedDesc}
            setEditedDesc={setEditedDesc}
            editedAmount={amountInput.raw}
            setEditedAmount={() => {}}
            onAmountChange={amountInput.handleChange}
            editedCategory={editedCategory}
            setEditedCategory={setEditedCategory}
            editedDate={editedDate}
            setEditedDate={setEditedDate}
            editedAccount={editedAccount}
            setEditedAccount={setEditedAccount}
            accounts={accounts}
            showAccountField={
              !transaction.creditCardId &&
              (editScope === EditScope.FORWARD || editScope === EditScope.ALL)
            }
            categories={categories}
            installmentsCount={transaction.recurrence.installmentsCount}
            year={year}
            month={month}
          />
        )}

        {step === "delete_scope" && (
          <div className="px-5 py-4 flex flex-col gap-2">
            <div className="flex items-center gap-3 mb-2">
              <div
                className="w-9 h-9 rounded-md flex items-center justify-center shrink-0"
                style={{ background: "var(--red-dim)" }}
              >
                <FiAlertTriangle
                  className="h-4 w-4"
                  style={{ color: "var(--red)" }}
                />
              </div>
              <div>
                <p
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Excluir transação
                </p>
                <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                  {transaction.description || "Sem descrição"}
                </p>
              </div>
            </div>
            {!isSimple && (
              <>
                <DeleteOption
                  label="Apenas esta ocorrência"
                  sublabel={`Remove só ${format(
                    new Date(year, month - 1),
                    "MMMM/yyyy",
                    { locale: ptBR }
                  )}`}
                  onClick={() =>
                    handleDelete(TransactionRemovalScope.CURRENT_MONTH)
                  }
                  variant="neutral"
                />
                <DeleteOption
                  label="Esta e todas as seguintes"
                  sublabel="Remove a partir deste mês em diante"
                  onClick={() =>
                    handleDelete(TransactionRemovalScope.FROM_MONTH_ONWARD)
                  }
                  variant="neutral"
                />
              </>
            )}
            <DeleteOption
              label={isSimple ? "Confirmar exclusão" : "Todas as ocorrências"}
              sublabel={
                isSimple ? undefined : "Remove completamente do histórico"
              }
              onClick={() => handleDelete(TransactionRemovalScope.ALL)}
              variant="danger"
            />
            <p
              className="text-[13px] text-center"
              style={{ color: "var(--text-muted)" }}
            >
              Depois de excluir, você poderá desfazer por alguns segundos.
            </p>
            <button
              onClick={() => setStep("view")}
              className="w-full mt-1 text-[13px] underline underline-offset-2 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
            >
              Cancelar
            </button>
          </div>
        )}

        {step === "settle" && canSettle && (
          <SettleModal
            remainingCount={remainingCount}
            remainingTotal={remainingTotal}
            accounts={accounts ?? []}
            onConfirm={handleSettle}
          />
        )}

        {/* Footer */}
        <div
          className="flex items-center justify-between px-5 py-4 gap-3"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          {step === "view" && (
            <>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (isSystemEntry) {
                      setEditScope(EditScope.SINGLE);
                      setStep("edit_form");
                    } else if (isSimple) {
                      setEditScope(EditScope.ALL);
                      setStep("edit_form");
                    } else {
                      setEditScope(EditScope.FORWARD);
                      setStep("edit_choose_scope");
                    }
                  }}
                  className="w-10 h-10 rounded-md flex items-center justify-center transition-all cursor-pointer"
                  style={{
                    background: "var(--bg-overlay)",
                    color: "var(--text-secondary)",
                    border: "1px solid var(--border-subtle)",
                  }}
                  aria-label="Editar transação"
                  title="Editar"
                >
                  <FiEdit2 className="h-4 w-4" aria-hidden />
                </button>
                <button
                  onClick={() => setStep("delete_scope")}
                  className="w-10 h-10 rounded-md flex items-center justify-center transition-all cursor-pointer"
                  style={{
                    background: "var(--red-dim)",
                    color: "var(--red)",
                    border: "1px solid var(--red-border)",
                  }}
                  aria-label="Excluir transação"
                  title="Excluir"
                >
                  <FiTrash2 className="h-4 w-4" aria-hidden />
                </button>
                {canSettle && (
                  <button
                    onClick={() => setStep("settle")}
                    className="flex items-center gap-1.5 text-[13px] px-3 h-9 rounded-md transition-all cursor-pointer"
                    style={{
                      background: "var(--accent-dim)",
                      color: "var(--accent-light)",
                      border: "1px solid var(--border-accent)",
                    }}
                    title="Quitar parcelamento antecipado"
                  >
                    <FiZap className="h-3.5 w-3.5" />
                    Quitar
                  </button>
                )}
              </div>
              <button
                onClick={onClose}
                className="button button-ghost h-9 px-4 text-sm"
              >
                Fechar
              </button>
            </>
          )}

          {step === "edit_form" && (
            <>
              {saveError && (
                <p role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
                  {saveError}
                </p>
              )}
              <button
                onClick={() => setStep(isSimple || isSystemEntry ? "view" : "edit_choose_scope")}
                className="button button-ghost h-9 px-4 text-sm"
              >
                Voltar
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="button button-primary h-9 px-5 text-sm"
              >
                {isSaving ? (
                  "Salvando..."
                ) : (
                  <>
                    <FiCheck className="h-3.5 w-3.5" /> Salvar
                  </>
                )}
              </button>
            </>
          )}

          {(step === "edit_choose_scope" || step === "delete_scope" || step === "settle") && (
            <button
              onClick={() => setStep("view")}
              className="button button-ghost h-9 px-4 text-sm"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {createPortal(modal, document.body)}
      {pendingConfirm && (
        <ConfirmDialog
          title="Vai mudar a distribuição de saldo entre as contas"
          description={
            <span className="flex flex-col gap-2">
              <span>
                {editScope === EditScope.ALL
                  ? "Alterar toda a série"
                  : "Alterar desta ocorrência em diante"}{" "}
                muda conta, data ou valor de{" "}
                {pendingConfirm.resolvedInScope}{" "}
                {pendingConfirm.resolvedInScope === 1
                  ? "ocorrência já resolvida"
                  : "ocorrências já resolvidas"}
                . Os saldos das contas afetadas serão recalculados
                assim:
              </span>
              {pendingConfirm.deltas.map(({ accountId, delta }) => {
                const account = accounts?.find((a) => a.id === accountId);
                const beforeBalance = account?.balance ?? 0;
                return (
                  <span key={accountId}>
                    <strong>{account?.name ?? "Conta"}</strong>:{" "}
                    {fmt(beforeBalance)} → {fmt(beforeBalance + delta)}
                  </span>
                );
              })}
              {pendingConfirm.deltas.length === 0 && (
                <span>
                  O saldo total de cada conta não muda; só a data das
                  ocorrências resolvidas muda de dia/mês.
                </span>
              )}
            </span>
          }
          confirmLabel="Confirmar e recalcular saldos"
          destructive={false}
          loading={isSaving}
          onConfirm={() => doSave(pendingConfirm.payload)}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </>
  );
};

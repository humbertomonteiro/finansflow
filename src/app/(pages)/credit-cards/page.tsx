"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/app/components/shared/PageStates";
import { formatCivilMonthShortYear } from "@/utils/civilDate";
import { useUser } from "@/app/hooks/useUser";
import { Title } from "@/app/components/shared/Title";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import {
  InvoiceCycleSummary,
} from "@/utils/cardInvoices";
import {
  BillEntry,
  committedForCard,
  cyclePeriodLabel,
  entriesForCycle,
  fmtCivilDate,
  installmentProgress,
} from "@/utils/cardBillEntries";
import { compareCivil, todayCivil } from "@/utils/civilDate";
import { PayInvoiceModal } from "@/app/components/shared/PayInvoiceModal";
import { Modal } from "@/app/components/shared/Modal";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { BsCreditCard2Front } from "react-icons/bs";
import {
  FiChevronDown,
  FiChevronUp,
  FiChevronLeft,
  FiChevronRight,
  FiPlus,
  FiTrash2,
  FiEdit2,
  FiCheck,
    FiCreditCard,
} from "react-icons/fi";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { formatMoneyInput, maskMoneyInput, multiplyMoney, parseMoneyInput } from "@/utils/money";
import { CategoryExpensesChart } from "@/app/components/shared/CategoryExpensesChart";
import { ICategory } from "@/domain/interfaces/category/ICategory";
import type { CategoryExpensesSummary } from "@/domain/usecases/transaction/CalculateCategoryExpensesUsecase";

const CARD_COLORS = [
  { hex: "#7c3aed", label: "Roxo" },
  { hex: "#2563eb", label: "Azul" },
  { hex: "#16a34a", label: "Verde" },
  { hex: "#dc2626", label: "Vermelho" },
  { hex: "#d97706", label: "Âmbar" },
  { hex: "#0e7490", label: "Ciano" },
];

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtMonth = (d: Date) => formatCivilMonthShortYear(d);

// ── Modal editar cartão ───────────────────────────────────────────────────────
function EditCardModal({
  card,
  onClose,
}: {
  card: ICreditCard;
  onClose: () => void;
}) {
  const { updateCreditCard } = useUser();
  const [name, setName] = useState(card.name);
  const [limit, setLimit] = useState(formatMoneyInput(card.creditLimit));
  const [closingDay, setClosingDay] = useState(String(card.closingDay));
  const [dueDay, setDueDay] = useState(String(card.dueDay));
  const [color, setColor] = useState(card.color);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!name.trim() || name.trim().length < 3) {
      setError("Nome deve ter ao menos 3 caracteres.");
      return;
    }
    const lim = parseMoneyInput(limit);
    if (isNaN(lim) || lim <= 0) {
      setError("Informe um limite válido maior que zero.");
      return;
    }
    const cd = Number(closingDay);
    if (!cd || cd < 1 || cd > 28) {
      setError("Dia de fechamento deve ser entre 1 e 28.");
      return;
    }
    const dd = Number(dueDay);
    if (!dd || dd < 1 || dd > 28) {
      setError("Dia de vencimento deve ser entre 1 e 28.");
      return;
    }
    setLoading(true);
    try {
      await updateCreditCard(card.id, {
        name: name.trim(),
        creditLimit: lim,
        closingDay: cd,
        dueDay: dd,
        color,
      });
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao editar cartão.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Editar cartão" onClose={onClose} maxWidthClass="max-w-sm">
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label
              htmlFor="edit-card-name"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Nome
            </label>
            <input
              className="input w-full"
              placeholder="Ex: Nubank, Itaú..."
              id="edit-card-name"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-card-error" : undefined}
            value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="edit-card-limit"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Limite (R$)
            </label>
            <input
              className="input w-full"
              placeholder="0,00"
              id="edit-card-limit"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-card-error" : undefined}
            value={limit}
              onChange={(e) => setLimit(maskMoneyInput(e.target.value))}
            />
          </div>
          <div>
            <label
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Cor
            </label>
            <div role="radiogroup" aria-label="Cor do cartão" className="flex gap-1 flex-wrap">
              {CARD_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  role="radio"
                  aria-checked={color === c.hex}
                  aria-label={`Cor ${c.label}`}
                  onClick={() => setColor(c.hex)}
                  className="w-10 h-10 rounded-full flex items-center justify-center transition-all"
                  title={c.label}
                >
                  <span
                    aria-hidden
                    className="w-6 h-6 rounded-full border-2"
                    style={{
                      background: c.hex,
                      borderColor: color === c.hex ? "white" : "transparent",
                    }}
                  />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label
              htmlFor="edit-card-closing"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Dia fechamento
            </label>
            <input
              className="input w-full"
              placeholder="1–28"
              id="edit-card-closing"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-card-error" : undefined}
            value={closingDay}
              onChange={(e) => setClosingDay(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="edit-card-due"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Dia vencimento
            </label>
            <input
              className="input w-full"
              placeholder="1–28"
              id="edit-card-due"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-card-error" : undefined}
            value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p id="edit-card-error" role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
            {error}
          </p>
        )}

        <button
          onClick={handleSubmit}
          disabled={loading}
          className="button button-primary w-full"
        >
          {loading ? "Salvando..." : "Salvar alterações"}
        </button>
    </Modal>
  );
}

// ── Linha de lançamento expansível (mesma anatomia da transação) ─────────────
// Fechada: descrição 16px, metadados categoria + marcador (1/3, fixa)
// sem o nome do cartão, e valor 16px; a própria
// linha expande (sem botão de seta). Expandida: descrição completa,
// tipo, cartão, data, categoria, parcela e ações de 44px.
function BillEntryRow({
  entry,
  categoryName,
  cardName,
  expanded,
  onToggle,
  onEditTx,
  onDeleteTx,
}: {
  entry: BillEntry;
  categoryName: string;
  cardName: string;
  expanded: boolean;
  onToggle: () => void;
  onEditTx: (txId: string) => void;
  onDeleteTx: (txId: string) => void;
}) {
  const detailRows: { label: string; value: string }[] = [
    { label: "Tipo", value: "Compra de cartão" },
    { label: "Cartão", value: cardName },
    { label: "Data da compra", value: fmtCivilDate(entry.date) },
    { label: "Categoria", value: categoryName },
    ...(entry.installment
      ? [
          {
            label: "Parcela",
            value: `${entry.installment.current} de ${entry.installment.total}`,
          },
          {
            label: "Total do parcelamento",
            value: fmt(entry.amount * entry.installment.total),
          },
        ]
      : []),
    ...(entry.marker === "fixa"
      ? [{ label: "Recorrência", value: "Fixa mensal" }]
      : []),
  ];

  return (
    <div style={{ borderBottom: "1px solid var(--border-subtle)" }}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={`${expanded ? "Recolher" : "Expandir"} detalhes de ${entry.description}`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="flex items-center gap-3 py-3.5 min-h-[56px] cursor-pointer rounded-md"
        onClick={onToggle}
      >
        <div className="flex-1 min-w-0">
          <p
            className="text-base font-semibold truncate leading-snug"
            style={{ color: "var(--text-primary)" }}
          >
            {entry.description}
          </p>
          <p className="type-meta flex flex-wrap items-baseline gap-x-1.5 leading-snug">
            {[categoryName, ...(entry.marker ? [entry.marker] : [])].map(
              (part, i) => (
                <span key={i} className="flex items-baseline gap-x-1.5">
                  {i > 0 && (
                    <span aria-hidden style={{ color: "var(--text-muted)" }}>
                      |
                    </span>
                  )}
                  <span className="whitespace-nowrap">{part}</span>
                </span>
              )
            )}
          </p>
        </div>
        <p
          className="shrink-0 text-base font-semibold tabular-nums"
          style={{ color: "var(--red)" }}
        >
          -{fmt(entry.amount)}
        </p>
      </div>

      {expanded && (
        <div className="pb-5 pt-2 animate-[fadeIn_0.15s_ease-out]">
          <div className="max-w-xl flex flex-col gap-4">
            {/* Descrição completa, sem truncar */}
            <div className="flex flex-col gap-1">
              <p
                className="text-[13px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Descrição
              </p>
              <p
                className="text-base leading-relaxed break-words"
                style={{ color: "var(--text-primary)" }}
              >
                {entry.description}
              </p>
            </div>
            {/* Detalhes em duas colunas (também no mobile):
                campo ausente não ocupa célula e a grade reflui */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-8">
              {detailRows.map((row) => (
                <div key={row.label} className="flex flex-col gap-1 min-w-0">
                  <dt
                    className="text-[13px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {row.label}
                  </dt>
                  <dd
                    className="text-[15px] font-medium break-words"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onEditTx(entry.txId)}
                className="button button-ghost min-h-[44px]"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => onDeleteTx(entry.txId)}
                className="button min-h-[44px]"
                style={{
                  background: "var(--red-dim)",
                  color: "var(--red)",
                  border: "1px solid var(--red-border)",
                }}
              >
                Apagar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Chip de status do ciclo ───────────────────────────────────────────────────
function CycleStatusChip({ cycle }: { cycle: InvoiceCycleSummary }) {
  if (cycle.status === "paid") {
    return (
      <span
        className="flex items-center gap-1 text-[13px] font-semibold px-3 py-1.5 rounded-full"
        style={{ background: "var(--green-dim)", color: "var(--green)" }}
      >
        <FiCheck className="h-3 w-3" />
        Paga
      </span>
    );
  }
  if (cycle.partiallyPaid) {
    return (
      <span
        className="text-[13px] px-3 py-1.5 rounded-full"
        style={{ background: "var(--red-dim)", color: "var(--red)" }}
      >
        Parcial
      </span>
    );
  }
  if (cycle.status === "overdue") {
    return (
      <span
        className="text-[13px] px-3 py-1.5 rounded-full"
        style={{ background: "var(--red-dim)", color: "var(--red)" }}
      >
        Vencida
      </span>
    );
  }
  if (cycle.status === "open") {
    return (
      <span
        className="text-[13px] px-3 py-1.5 rounded-full"
        style={{
          background: "var(--bg-overlay)",
          color: "var(--text-secondary)",
        }}
      >
        Em aberto
      </span>
    );
  }
  return (
    <span
      className="text-[13px] px-3 py-1.5 rounded-full"
      style={{ background: "var(--red-dim)", color: "var(--red)" }}
    >
      Fechada
    </span>
  );
}

// ── Gráfico de categorias do ciclo selecionado ────────────────────────────────
function CycleCategoryChart({
  card,
  cycle,
  transactions,
  categories,
}: {
  card: ICreditCard;
  cycle: InvoiceCycleSummary;
  transactions: ITransaction[];
  categories: ICategory[];
}) {
  const cardExpenses = useMemo<CategoryExpensesSummary>(() => {
    const byCategory: Record<string, { name: string; amount: number }> = {};
    for (const entry of entriesForCycle(transactions, card.id, cycle)) {
      const cat = categories.find((c) => c.id === entry.categoryId);
      const catName = cat?.name ?? "Sem categoria";
      if (!byCategory[entry.categoryId])
        byCategory[entry.categoryId] = { name: catName, amount: 0 };
      byCategory[entry.categoryId].amount += entry.amount;
    }
    const totalExpenses = Object.values(byCategory).reduce(
      (s, c) => s + c.amount,
      0
    );
    const expenses = Object.entries(byCategory)
      .map(([categoryId, { name, amount }]) => ({
        categoryId,
        categoryName: name,
        amount,
        percentage: totalExpenses > 0 ? (amount / totalExpenses) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
    return { expenses, totalExpenses };
  }, [transactions, card.id, categories, cycle]);

  if (cardExpenses.expenses.length === 0) return null;

  return (
    <div
      className="px-5 py-4 flex flex-col gap-3"
      style={{ borderTop: "1px solid var(--border-subtle)" }}
    >
      <h3
        className="text-base font-semibold"
        style={{ color: "var(--text-primary)" }}
      >
        Gastos por categoria
      </h3>
      <CategoryExpensesChart dataCategoryExpenses={cardExpenses} />
    </div>
  );
}

// ── Parcelas em andamento (recolhível) ────────────────────────────────────────
function InstallmentsSection({
  card,
  transactions,
  onDeleteTx,
  onEditTx,
}: {
  card: ICreditCard;
  transactions: ITransaction[];
  onDeleteTx: (txId: string) => void;
  onEditTx: (txId: string) => void;
}) {
  const { cardInvoices } = useUser();
  const [open, setOpen] = useState(false);

  const installmentTxs = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.creditCardId === card.id &&
          t.kind === TransactionKind.INSTALLMENT &&
          t.type === TransactionTypes.WITHDRAW
      ),
    [transactions, card.id]
  );

  const summaryItems = useMemo(
    () =>
      installmentTxs.map((t) => {
        const progress = installmentProgress(t, cardInvoices);
        return {
          id: t.id,
          description: t.description || "Sem descrição",
          amountPerInstallment:
            t.paymentHistory[0]?.amount ??
            (progress.total > 0 ? t.amount / progress.total : t.amount),
          ...progress,
        };
      }),
    [installmentTxs, cardInvoices]
  );

  // Previsão por ciclo de fatura, do ciclo aberto em diante.
  const cycleRows = useMemo(() => {
    const today = todayCivil();
    return cardInvoices
      .listCycles(card.id)
      .filter((cycle) => compareCivil(cycle.end, today) > 0)
      .map((cycle) => {
        const items = entriesForCycle(transactions, card.id, cycle).filter(
          (entry) => entry.installment !== undefined
        );
        return {
          cycle,
          items,
          total: items.reduce((sum, e) => sum + e.amount, 0),
        };
      })
      .filter((row) => row.items.length > 0);
  }, [cardInvoices, card.id, transactions]);

  if (installmentTxs.length === 0) return null;

  const actionButtons = (txId: string) => (
    <span className="flex items-center gap-1 shrink-0">
      <button
        onClick={() => onEditTx(txId)}
        className="w-10 h-10 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
        style={{ background: "var(--bg-overlay)" }}
        title="Editar"
        aria-label="Editar parcelamento"
      >
        <FiEdit2 className="h-3 w-3" style={{ color: "var(--text-muted)" }} />
      </button>
      <button
        onClick={() => onDeleteTx(txId)}
        className="w-10 h-10 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
        style={{ background: "var(--red-dim)" }}
        title="Apagar"
        aria-label="Apagar parcelamento"
      >
        <FiTrash2 className="h-3 w-3" style={{ color: "var(--red)" }} />
      </button>
    </span>
  );

  return (
    <div style={{ borderTop: "1px solid var(--border-subtle)" }}>
      <button
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-5 py-3 text-base transition-all min-h-[44px]"
        style={{ color: "var(--text-secondary)" }}
      >
        <span>
          Parcelas em andamento · {installmentTxs.length} parcelamento
          {installmentTxs.length !== 1 ? "s" : ""}
        </span>
        {open ? (
          <FiChevronUp className="h-4 w-4" />
        ) : (
          <FiChevronDown className="h-4 w-4" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-4 flex flex-col gap-4">
          {summaryItems.map((item) => {
            const pct =
              item.total > 0
                ? Math.min((item.paidCount / item.total) * 100, 100)
                : 0;
            return (
              <div key={item.id} className="flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p
                    className="text-base font-semibold leading-snug"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {item.description}
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <p
                      className="text-base font-semibold tabular-nums"
                      style={{ color: "var(--red)" }}
                    >
                      {fmt(item.amountPerInstallment)}
                      <span
                        className="text-[13px] font-normal ml-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        /mês
                      </span>
                    </p>
                    {actionButtons(item.id)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div
                    className="flex-1 h-1.5 rounded-full overflow-hidden"
                    style={{ background: "var(--bg-overlay)" }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, background: card.color }}
                    />
                  </div>
                  <span
                    className="text-[13px] whitespace-nowrap tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    parcela {item.currentInstallment} de {item.total} ·{" "}
                    {item.remaining} restante
                    {item.remaining !== 1 ? "s" : ""}
                    {item.endDate ? ` · termina ${fmtMonth(item.endDate)}` : ""}
                  </span>
                </div>
              </div>
            );
          })}

          {cycleRows.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="type-label">Previsão de parcelas por fatura</p>
              {cycleRows.map((row) => (
                <div key={row.cycle.key}>
                  <div className="flex items-center justify-between mb-1">
                    <p
                      className="text-[13px] font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {cyclePeriodLabel(row.cycle)}
                    </p>
                    <p
                      className="text-[13px] font-semibold tabular-nums"
                      style={{ color: "var(--red)" }}
                    >
                      -{fmt(row.total)}
                    </p>
                  </div>
                  <div className="flex flex-col gap-0.5 pl-3">
                    {row.items.map((item, i) => (
                      <div
                        key={`${item.txId}-${i}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <p className="type-meta">
                          {item.description}{" "}
                          <span style={{ color: "var(--text-disabled)" }}>
                            {item.installment?.current}/
                            {item.installment?.total}x
                          </span>
                        </p>
                        <span className="flex items-center gap-2">
                          <p className="type-detail-value">
                            -{fmt(item.amount)}
                          </p>
                          {actionButtons(item.txId)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Seção do cartão: cabeçalho, pagamento, ciclos e parcelas ──────────────────
function CreditCardSection({
  card,
  transactions,
  categories,
  onDelete,
  onEdit,
  onPay,
  onDeleteTx,
  onEditTx,
}: {
  card: ICreditCard;
  transactions: ITransaction[];
  categories: ICategory[];
  onDelete: () => void;
  onEdit: () => void;
  onPay: (cycle: InvoiceCycleSummary) => void;
  onDeleteTx: (txId: string) => void;
  onEditTx: (txId: string) => void;
}) {
  const { cardInvoices } = useUser();

  const openSummary = cardInvoices.getOpenCycleSummary(card.id);
  const payable = cardInvoices.getPayableCycle(card.id);
  const hasPayable = !!payable && payable.remaining > 0;

  // Ciclos navegáveis: os com movimento (incl. futuros) + o aberto.
  const cycles = useMemo<InvoiceCycleSummary[]>(() => {
    const byKey = new Map<string, InvoiceCycleSummary>();
    for (const cycle of cardInvoices.listCycles(card.id)) {
      byKey.set(cycle.key, cycle);
    }
    if (openSummary) byKey.set(openSummary.key, openSummary);
    return [...byKey.values()].sort((a, b) => compareCivil(a.end, b.end));
  }, [cardInvoices, card.id, openSummary]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Accordion dos lançamentos: um expandido por vez
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);
  const selectedIndex = useMemo(() => {
    const bySelected = cycles.findIndex((c) => c.key === selectedKey);
    if (bySelected >= 0) return bySelected;
    const byOpen = cycles.findIndex((c) => c.key === openSummary?.key);
    return byOpen >= 0 ? byOpen : Math.max(cycles.length - 1, 0);
  }, [cycles, selectedKey, openSummary]);

  const cycle = cycles[selectedIndex] ?? null;

  const entries = useMemo<BillEntry[]>(
    () => (cycle ? entriesForCycle(transactions, card.id, cycle) : []),
    [transactions, card.id, cycle]
  );

  const totalCommitted = committedForCard(cardInvoices, card.id);
  const usagePercent =
    card.creditLimit > 0
      ? Math.min((totalCommitted / card.creditLimit) * 100, 100)
      : 0;
  const available = Math.max(0, card.creditLimit - totalCommitted);
  const statusColor =
    usagePercent >= 90
      ? "var(--red)"
      : usagePercent >= 70
      ? "var(--yellow)"
      : "var(--green)";

  const canPrev = selectedIndex > 0;
  const canNext = selectedIndex < cycles.length - 1;
  const navButtonStyle = (enabled: boolean) => ({
    background: enabled ? "var(--bg-overlay)" : "transparent",
    color: enabled ? "var(--text-secondary)" : "var(--text-disabled)",
    cursor: enabled ? "pointer" : "not-allowed",
  });

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Cabeçalho compacto */}
      <div
        className="p-5 flex flex-col gap-3"
        style={{
          background: `linear-gradient(135deg, ${card.color}22 0%, ${card.color}08 100%)`,
          borderBottom: `1px solid ${card.color}33`,
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-md flex items-center justify-center"
              style={{
                background: card.color + "33",
                border: `1px solid ${card.color}66`,
              }}
            >
              <BsCreditCard2Front
                className="h-5 w-5"
                style={{ color: card.color }}
              />
            </div>
            <div>
              <p
                className="font-semibold text-base"
                style={{ color: "var(--text-primary)" }}
              >
                {card.name}
              </p>
              <p className="type-meta">
                Fecha dia {card.closingDay} · Vence dia {card.dueDay}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onEdit}
              className="w-11 h-11 rounded-md flex items-center justify-center transition-all opacity-60 hover:opacity-100"
              style={{
                background: "var(--bg-overlay)",
                border: "1px solid transparent",
              }}
              title="Editar cartão"
              aria-label="Editar cartão"
            >
              <FiEdit2
                className="h-3.5 w-3.5"
                style={{ color: "var(--text-muted)" }}
              />
            </button>
            <button
              onClick={onDelete}
              className="w-11 h-11 rounded-md flex items-center justify-center transition-all opacity-60 hover:opacity-100"
              style={{
                background: "var(--red-dim)",
                border: "1px solid transparent",
              }}
              title="Remover cartão"
              aria-label="Remover cartão"
            >
              <FiTrash2
                className="h-3.5 w-3.5"
                style={{ color: "var(--red)" }}
              />
            </button>
          </div>
        </div>

        {/* Limite: único lugar com comprometido/disponível */}
        <div>
          <div
            role="progressbar"
            aria-label={`Limite comprometido do cartão ${card.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(usagePercent)}
            className="h-1.5 rounded-full overflow-hidden"
            style={{ background: "var(--bg-overlay)" }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${usagePercent}%`, background: statusColor }}
            />
          </div>
          <p className="type-meta mt-1.5">
            {usagePercent.toFixed(0)}% comprometido · {fmt(available)}{" "}
            disponível de {fmt(card.creditLimit)}
          </p>
        </div>
      </div>

      {/* Banner de pagamento (só quando há algo a pagar) */}
      {hasPayable && payable ? (
        <div
          className="px-5 py-3 flex items-center justify-between gap-3"
          style={{
            background: "var(--red-dim)",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div className="min-w-0">
            <p
              className="text-[13px] font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Fatura {cyclePeriodLabel(payable)} ·{" "}
              {payable.status === "overdue"
                ? `vencida em ${fmtCivilDate(payable.dueDate)}`
                : `vence ${fmtCivilDate(payable.dueDate)}`}
            </p>
            <p
              className="money text-xl font-semibold mt-1"
              style={{ color: "var(--text-primary)" }}
            >
              {fmt(payable.remaining)}
              {payable.partiallyPaid && (
                <span
                  className="text-[13px] font-normal ml-2"
                  style={{ color: "var(--text-muted)" }}
                >
                  pago {fmt(payable.paid)} de {fmt(payable.total)}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSelectedKey(payable.key)}
              className="text-sm px-3 min-h-[44px] rounded-md font-medium transition-all cursor-pointer"
              style={{
                background: "var(--bg-overlay)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              Ver lançamentos
            </button>
            <button
              onClick={() => onPay(payable)}
              className="text-sm px-4 min-h-[44px] rounded-md font-semibold transition-all cursor-pointer"
              style={{
                background: "var(--accent-dim)",
                color: "var(--accent-light)",
                border: "1px solid var(--border-accent)",
              }}
            >
              Pagar
            </button>
          </div>
        </div>
      ) : (
        openSummary && (
          <p
            className="px-5 py-3 text-[13px]"
            style={{
              color: "var(--text-muted)",
              borderBottom: "1px solid var(--border-subtle)",
            }}
          >
            Nada a pagar · próxima fatura fecha{" "}
            {fmtCivilDate(openSummary.end)}
          </p>
        )
      )}

      {/* Navegador de ciclos */}
      {cycle && (
        <>
          <div
            className="px-5 py-3 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <button
              onClick={() =>
                canPrev && setSelectedKey(cycles[selectedIndex - 1].key)
              }
              disabled={!canPrev}
              className="w-11 h-11 rounded-md flex items-center justify-center transition-all"
              style={navButtonStyle(canPrev)}
              title="Fatura anterior"
              aria-label="Fatura anterior"
            >
              <FiChevronLeft className="h-4 w-4" />
            </button>
            <span className="flex items-center gap-2">
              <span
                aria-live="polite"
                className="text-base font-semibold text-center"
                style={{ color: "var(--text-primary)" }}
              >
                {cyclePeriodLabel(cycle)}
              </span>
              <CycleStatusChip cycle={cycle} />
            </span>
            <button
              onClick={() =>
                canNext && setSelectedKey(cycles[selectedIndex + 1].key)
              }
              disabled={!canNext}
              className="w-11 h-11 rounded-md flex items-center justify-center transition-all"
              style={navButtonStyle(canNext)}
              title="Próxima fatura"
              aria-label="Próxima fatura"
            >
              <FiChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Total do ciclo selecionado (uma única vez) */}
          <div
            className="px-5 py-3 flex items-center justify-between gap-3"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <div className="min-w-0">
              <p className="type-label">Total do ciclo</p>
              <p
                className="money text-[28px] font-semibold leading-none mt-1.5"
                style={{ color: "var(--text-primary)" }}
              >
                {fmt(cycle.total)}
              </p>
              {cycle.paid > 0 && cycle.remaining > 0 && (
                <p
                  className="type-meta mt-1.5"
                >
                  Pago {fmt(cycle.paid)} · restam {fmt(cycle.remaining)}
                </p>
              )}
            </div>
            <p className="type-meta">
              {cycle.status === "open"
                ? `fecha ${fmtCivilDate(cycle.end)}`
                : `vence ${fmtCivilDate(cycle.dueDate)}`}
            </p>
          </div>

          {/* Lançamentos do ciclo selecionado */}
          <div className="px-5 pb-2 flex flex-col gap-0 max-h-80 overflow-y-auto">
            {entries.length === 0 ? (
              <EmptyState
                compact
                icon={
                  <FiCreditCard
                    className="h-5 w-5"
                    style={{ color: "var(--accent-light)" }}
                  />
                }
                title="Nenhum lançamento neste ciclo"
                description="Compras feitas neste período aparecem aqui."
              />
            ) : (
              entries.map((entry, i) => {
                const entryKey = `${entry.txId}-${i}`;
                return (
                  <BillEntryRow
                    key={entryKey}
                    entry={entry}
                    categoryName={
                      categories.find((c) => c.id === entry.categoryId)
                        ?.name ?? "Sem categoria"
                    }
                    cardName={card.name}
                    expanded={expandedEntry === entryKey}
                    onToggle={() =>
                      setExpandedEntry((prev) =>
                        prev === entryKey ? null : entryKey
                      )
                    }
                    onEditTx={onEditTx}
                    onDeleteTx={onDeleteTx}
                  />
                );
              })
            )}
          </div>

          {/* Categorias do ciclo selecionado */}
          <CycleCategoryChart
            card={card}
            cycle={cycle}
            transactions={transactions}
            categories={categories}
          />
        </>
      )}

      {/* Parcelas em andamento */}
      <InstallmentsSection
        card={card}
        transactions={transactions}
        onDeleteTx={onDeleteTx}
        onEditTx={onEditTx}
      />
    </div>
  );
}

// ── Modal editar transação ────────────────────────────────────────────────────
function EditTransactionModal({
  txId,
  transactions,
  categories,
  onClose,
}: {
  txId: string;
  transactions: ITransaction[];
  categories: ICategory[];
  onClose: () => void;
}) {
  const { editTransaction } = useUser();
  const tx = transactions.find((t) => t.id === txId);

  const isInstallment = tx?.kind === TransactionKind.INSTALLMENT;
  const installmentsCount = tx?.recurrence?.installmentsCount ?? 1;
  const perInstallmentAmount = tx
    ? tx.paymentHistory[0]?.amount ?? tx.amount / installmentsCount
    : 0;
  const initialAmount = formatMoneyInput(
    isInstallment ? perInstallmentAmount : tx?.amount ?? 0
  );

  const [description, setDescription] = useState(tx?.description ?? "");
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? "");
  const [amount, setAmount] = useState(initialAmount);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!tx) return null;

  const handleSubmit = async () => {
    setError(null);
    const parsed = parseMoneyInput(amount);
    if (isNaN(parsed) || parsed <= 0) {
      setError("Informe um valor válido.");
      return;
    }
    const payloadAmount = isInstallment ? multiplyMoney(parsed, installmentsCount) : parsed;
    setLoading(true);
    try {
      await editTransaction(txId, {
        description: description.trim() || tx.description,
        categoryId,
        amount: payloadAmount,
      });
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao editar transação.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Editar transação" onClose={onClose} maxWidthClass="max-w-sm">
        {isInstallment && (
          <p
            className="text-[13px] px-3 py-2.5 rounded-sm"
            style={{ background: "var(--bg-overlay)", color: "var(--text-muted)" }}
          >
            Parcelamento {installmentsCount}x · O valor é o da parcela; alterar atualiza todas as parcelas, inclusive as já pagas.
          </p>
        )}

        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="edit-tx-description" className="text-[13px] font-medium mb-1.5 block" style={{ color: "var(--text-muted)" }}>
              Descrição
            </label>
            <input
              id="edit-tx-description"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-tx-error" : undefined}
              className="input w-full"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="edit-tx-amount" className="text-[13px] font-medium mb-1.5 block" style={{ color: "var(--text-muted)" }}>
              {isInstallment ? `Valor por parcela (R$)` : "Valor (R$)"}
            </label>
            <input
              id="edit-tx-amount"
              inputMode="numeric"
              aria-invalid={!!error}
              aria-describedby={error ? "edit-tx-error" : undefined}
              className="input w-full"
              placeholder="0,00"
              value={amount}
              onChange={(e) => setAmount(maskMoneyInput(e.target.value))}
            />
          </div>

          <div>
            <label htmlFor="edit-tx-category" className="text-[13px] font-medium mb-1.5 block" style={{ color: "var(--text-muted)" }}>
              Categoria
            </label>
            <select
              id="edit-tx-category"
              className="input w-full"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p id="edit-tx-error" role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
            {error}
          </p>
        )}

        <button
          onClick={handleSubmit}
          disabled={loading}
          className="button button-primary w-full"
        >
          {loading ? "Salvando..." : "Salvar alterações"}
        </button>
    </Modal>
  );
}

// ── Formulário de criação de cartão ──────────────────────────────────────────
function CreateCardForm({ onCreated }: { onCreated: () => void }) {
  const { addCreditCard } = useUser();
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [color, setColor] = useState(CARD_COLORS[0].hex);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!name.trim() || name.trim().length < 3) {
      setError("Nome deve ter ao menos 3 caracteres.");
      return;
    }
    const lim = parseMoneyInput(limit);
    if (isNaN(lim) || lim <= 0) {
      setError("Informe um limite válido maior que zero.");
      return;
    }
    const cd = Number(closingDay);
    if (!cd || cd < 1 || cd > 28) {
      setError("Dia de fechamento deve ser entre 1 e 28.");
      return;
    }
    const dd = Number(dueDay);
    if (!dd || dd < 1 || dd > 28) {
      setError("Dia de vencimento deve ser entre 1 e 28.");
      return;
    }
    setLoading(true);
    try {
      await addCreditCard({
        name: name.trim(),
        creditLimit: lim,
        closingDay: cd,
        dueDay: dd,
        color,
      });
      onCreated();
      setName("");
      setLimit("");
      setClosingDay("");
      setDueDay("");
      setColor(CARD_COLORS[0].hex);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : undefined)?.includes("2 cartões")
          ? "Limite de 2 cartões atingido."
          : (e instanceof Error ? e.message : undefined) ?? "Erro ao criar cartão."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-4"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <p
        className="text-base font-semibold"
        style={{ color: "var(--text-primary)" }}
      >
        Novo cartão
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label
            htmlFor="new-card-name"
            className="text-[13px] font-medium mb-1.5 block"
            style={{ color: "var(--text-muted)" }}
          >
            Nome
          </label>
          <input
            className="input w-full"
            placeholder="Ex: Nubank, Itaú..."
            id="new-card-name"
            aria-invalid={!!error}
            aria-describedby={error ? "new-card-error" : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label
            htmlFor="new-card-limit"
            className="text-[13px] font-medium mb-1.5 block"
            style={{ color: "var(--text-muted)" }}
          >
            Limite (R$)
          </label>
          <input
            className="input w-full"
            placeholder="0,00"
            id="new-card-limit"
            aria-invalid={!!error}
            aria-describedby={error ? "new-card-error" : undefined}
            value={limit}
            onChange={(e) => setLimit(maskMoneyInput(e.target.value))}
          />
        </div>
        <div>
          <label
            className="text-[13px] font-medium mb-1.5 block"
            style={{ color: "var(--text-muted)" }}
          >
            Cor
          </label>
          <div role="radiogroup" aria-label="Cor do cartão" className="flex gap-1 flex-wrap">
            {CARD_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                role="radio"
                aria-checked={color === c.hex}
                aria-label={`Cor ${c.label}`}
                onClick={() => setColor(c.hex)}
                className="w-10 h-10 rounded-full flex items-center justify-center transition-all"
                title={c.label}
              >
                <span
                  aria-hidden
                  className="w-6 h-6 rounded-full border-2"
                  style={{
                    background: c.hex,
                    borderColor: color === c.hex ? "white" : "transparent",
                  }}
                />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label
            htmlFor="new-card-closing"
            className="text-[13px] font-medium mb-1.5 block"
            style={{ color: "var(--text-muted)" }}
          >
            Dia fechamento
          </label>
          <input
            className="input w-full"
            placeholder="1–28"
            id="new-card-closing"
            aria-invalid={!!error}
            aria-describedby={error ? "new-card-error" : undefined}
            value={closingDay}
            onChange={(e) => setClosingDay(e.target.value)}
          />
        </div>
        <div>
          <label
            htmlFor="new-card-due"
            className="text-[13px] font-medium mb-1.5 block"
            style={{ color: "var(--text-muted)" }}
          >
            Dia vencimento
          </label>
          <input
            className="input w-full"
            placeholder="1–28"
            id="new-card-due"
            aria-invalid={!!error}
            aria-describedby={error ? "new-card-error" : undefined}
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <p id="new-card-error" role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}

      <button
        onClick={handleSubmit}
        disabled={loading}
        className="button button-primary w-full"
      >
        <FiPlus className="h-4 w-4" />
        {loading ? "Criando..." : "Criar cartão"}
      </button>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function CreditCardsPage() {
  const { creditCards, allTransactions, deleteCreditCard, categories, removeTransaction } =
    useUser();
  const transactions = allTransactions ?? [];
  const [showForm, setShowForm] = useState(false);
  const [paying, setPaying] = useState<{
    card: ICreditCard;
    cycle: InvoiceCycleSummary;
  } | null>(null);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<ICreditCard | null>(null);
  const [confirmingCardDelete, setConfirmingCardDelete] = useState<{
    id: string;
    name: string;
    purchases: number;
  } | null>(null);
  const [confirmingTxDelete, setConfirmingTxDelete] =
    useState<ITransaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (cardId: string, cardName: string) => {
    const purchases = transactions.filter(
      (t) => t.creditCardId === cardId
    ).length;
    setConfirmingCardDelete({ id: cardId, name: cardName, purchases });
  };

  const handleConfirmCardDelete = async () => {
    if (!confirmingCardDelete) return;
    setDeleting(true);
    try {
      await deleteCreditCard(confirmingCardDelete.id);
      setConfirmingCardDelete(null);
    } catch {
      // O erro (ex.: compras vinculadas) já vira toast no contexto.
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteTx = (txId: string) => {
    const tx = transactions.find((t) => t.id === txId);
    if (tx) setConfirmingTxDelete(tx);
  };

  const handleConfirmTxDelete = async () => {
    if (!confirmingTxDelete) return;
    setDeleting(true);
    try {
      await removeTransaction(
        confirmingTxDelete.id,
        TransactionRemovalScope.ALL
      );
      setConfirmingTxDelete(null);
    } catch {
      // O erro já vira toast no contexto; mantém o diálogo aberto.
    } finally {
      setDeleting(false);
    }
  };

  const canAdd = (creditCards?.length ?? 0) < 2;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Title navigateMonth={false}>Cartões</Title>
        {canAdd && !showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 text-sm px-4 min-h-[44px] rounded-md transition-all button button-primary"
          >
            <FiPlus className="h-3.5 w-3.5" />
            Novo cartão
          </button>
        )}
      </div>

      {showForm && <CreateCardForm onCreated={() => setShowForm(false)} />}

      {!creditCards || creditCards.length === 0 ? (
        !showForm && (
          <EmptyState
            icon={
              <BsCreditCard2Front
                className="h-6 w-6"
                style={{ color: "var(--accent-light)" }}
              />
            }
            title="Nenhum cartão cadastrado"
            description="Adicione até 2 cartões de crédito para acompanhar as faturas."
            actionLabel="Adicionar cartão"
            onAction={() => setShowForm(true)}
          />
        )
      ) : (
        <div className="flex flex-col gap-6">
          {creditCards.map((card) => (
            <CreditCardSection
              key={card.id}
              card={card}
              transactions={transactions}
              categories={categories ?? []}
              onDelete={() => handleDelete(card.id, card.name)}
              onEdit={() => setEditingCard(card)}
              onPay={(cycle) => setPaying({ card, cycle })}
              onDeleteTx={handleDeleteTx}
              onEditTx={(txId) => setEditingTxId(txId)}
            />
          ))}
        </div>
      )}

      {paying && (
        <PayInvoiceModal
          card={paying.card}
          cycle={paying.cycle}
          onClose={() => setPaying(null)}
        />
      )}

      {editingTxId && (
        <EditTransactionModal
          txId={editingTxId}
          transactions={transactions}
          categories={categories ?? []}
          onClose={() => setEditingTxId(null)}
        />
      )}

      {editingCard && (
        <EditCardModal
          card={editingCard}
          onClose={() => setEditingCard(null)}
        />
      )}

      {confirmingCardDelete && (
        <ConfirmDialog
          title={`Apagar o cartão "${confirmingCardDelete.name}"?`}
          description={
            confirmingCardDelete.purchases > 0 ? (
              <>
                Este cartão possui {confirmingCardDelete.purchases}{" "}
                {confirmingCardDelete.purchases === 1
                  ? "compra vinculada"
                  : "compras vinculadas"}
                . Remova as compras antes de excluir o cartão, para não
                perder o histórico.
              </>
            ) : (
              <>O cartão será apagado. Esta ação não pode ser desfeita.</>
            )
          }
          confirmLabel="Apagar cartão"
          confirmDisabled={confirmingCardDelete.purchases > 0}
          loading={deleting}
          onConfirm={handleConfirmCardDelete}
          onCancel={() => setConfirmingCardDelete(null)}
        />
      )}

      {confirmingTxDelete && (
        <ConfirmDialog
          title={`Apagar "${confirmingTxDelete.description}"?`}
          description={
            confirmingTxDelete.kind === TransactionKind.INSTALLMENT ? (
              <>
                Todas as {confirmingTxDelete.recurrence.installmentsCount}x
                parcelas ({fmt(confirmingTxDelete.amount)} no total) serão
                apagadas. Você poderá desfazer logo em seguida.
              </>
            ) : (
              <>
                A compra de {fmt(confirmingTxDelete.amount)} será apagada da
                fatura. Você poderá desfazer logo em seguida.
              </>
            )
          }
          confirmLabel="Apagar"
          loading={deleting}
          onConfirm={handleConfirmTxDelete}
          onCancel={() => setConfirmingTxDelete(null)}
        />
      )}
    </div>
  );
}

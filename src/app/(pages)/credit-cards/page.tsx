"use client";

import { useMemo, useState } from "react";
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
import { BsCreditCard2Front } from "react-icons/bs";
import {
  FiChevronDown,
  FiChevronUp,
  FiChevronLeft,
  FiChevronRight,
  FiCalendar,
  FiPlus,
  FiTrash2,
  FiEdit2,
  FiCheck,
  FiX,
} from "react-icons/fi";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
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

const fmtMonth = (d: Date) => format(d, "MMM/yy", { locale: ptBR });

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
  const [limit, setLimit] = useState(String(card.creditLimit));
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
    const lim = Number(limit.replace(",", ".").replace(/[^\d.]/g, ""));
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-4"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
            Editar cartão
          </p>
          <button onClick={onClose}>
            <FiX className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label
              className="text-xs mb-1 block"
              style={{ color: "var(--text-muted)" }}
            >
              Nome
            </label>
            <input
              className="input w-full"
              placeholder="Ex: Nubank, Itaú..."
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label
              className="text-xs mb-1 block"
              style={{ color: "var(--text-muted)" }}
            >
              Limite (R$)
            </label>
            <input
              className="input w-full"
              placeholder="5000"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </div>
          <div>
            <label
              className="text-xs mb-1 block"
              style={{ color: "var(--text-muted)" }}
            >
              Cor
            </label>
            <div className="flex gap-2 flex-wrap">
              {CARD_COLORS.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => setColor(c.hex)}
                  className="w-6 h-6 rounded-full border-2 transition-all"
                  style={{
                    background: c.hex,
                    borderColor: color === c.hex ? "white" : "transparent",
                  }}
                  title={c.label}
                />
              ))}
            </div>
          </div>
          <div>
            <label
              className="text-xs mb-1 block"
              style={{ color: "var(--text-muted)" }}
            >
              Dia fechamento
            </label>
            <input
              className="input w-full"
              placeholder="1–28"
              value={closingDay}
              onChange={(e) => setClosingDay(e.target.value)}
            />
          </div>
          <div>
            <label
              className="text-xs mb-1 block"
              style={{ color: "var(--text-muted)" }}
            >
              Dia vencimento
            </label>
            <input
              className="input w-full"
              placeholder="1–28"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p className="text-xs" style={{ color: "var(--red)" }}>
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
      </div>
    </div>
  );
}

// ── Linha de lançamento (compartilhada entre fatura e histórico) ─────────────
function BillEntryRow({
  entry,
  onEditTx,
  onDeleteTx,
}: {
  entry: BillEntry;
  onEditTx: (txId: string) => void;
  onDeleteTx: (txId: string) => void;
}) {
  return (
    <div
      className="flex items-center justify-between py-2.5 border-b last:border-b-0"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div>
        <div className="flex items-center gap-1.5">
          <p
            className="text-sm font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            {entry.description}
          </p>
          {entry.installment && (
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
              style={{
                background: "var(--bg-overlay)",
                color: "var(--text-muted)",
              }}
            >
              {entry.installment.current}/{entry.installment.total}x
            </span>
          )}
        </div>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          {fmtCivilDate(entry.date)}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <p className="text-sm font-semibold" style={{ color: "var(--red)" }}>
          -{fmt(entry.amount)}
        </p>
        <button
          onClick={() => onEditTx(entry.txId)}
          className="w-6 h-6 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
          style={{ background: "var(--bg-overlay)" }}
          title="Editar"
        >
          <FiEdit2 className="h-3 w-3" style={{ color: "var(--text-muted)" }} />
        </button>
        <button
          onClick={() => onDeleteTx(entry.txId)}
          className="w-6 h-6 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
          style={{ background: "var(--red-dim)" }}
          title="Apagar"
        >
          <FiTrash2 className="h-3 w-3" style={{ color: "var(--red)" }} />
        </button>
      </div>
    </div>
  );
}

// ── Fatura do cartão ──────────────────────────────────────────────────────────
function CardBillView({
  card,
  transactions,
  onDelete,
  onEdit,
  onPay,
  onDeleteTx,
  onEditTx,
}: {
  card: ICreditCard;
  transactions: ITransaction[];
  onDelete: () => void;
  onEdit: () => void;
  onPay: (cycle: InvoiceCycleSummary) => void;
  onDeleteTx: (txId: string) => void;
  onEditTx: (txId: string) => void;
}) {
  const { cardInvoices } = useUser();
  const [expanded, setExpanded] = useState(false);

  // Fonte única: totais, pago/parcial e ciclo pagável vêm do resolver.
  const closedSummary = cardInvoices.getLastClosedCycleSummary(card.id);
  const openSummary = cardInvoices.getOpenCycleSummary(card.id);
  const payable = cardInvoices.getPayableCycle(card.id);

  const closedEntries = useMemo(
    () =>
      closedSummary
        ? entriesForCycle(transactions, card.id, closedSummary)
        : [],
    [transactions, card.id, closedSummary]
  );
  const openEntries = useMemo(
    () =>
      openSummary ? entriesForCycle(transactions, card.id, openSummary) : [],
    [transactions, card.id, openSummary]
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

  const closedTotal = closedSummary?.total ?? 0;
  const openTotal = openSummary?.total ?? 0;
  const hasPayable = !!payable && payable.remaining > 0;
  const lastClosedPaid =
    !!closedSummary && closedTotal > 0 && closedSummary.remaining <= 0;
  const totalEntries = closedEntries.length + openEntries.length;

  const limitBar = (
    <div className="mt-3">
      <div
        className="h-1.5 rounded-full overflow-hidden"
        style={{ background: "var(--bg-overlay)" }}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${usagePercent}%`, background: statusColor }}
        />
      </div>
      <p className="text-xs mt-1" style={{ color: "var(--text-disabled)" }}>
        {usagePercent.toFixed(0)}% comprometido
        {totalCommitted > 0 && (
          <span style={{ color: "var(--text-muted)" }}>
            {" "}
            · {fmt(available)} disponível
          </span>
        )}
      </p>
    </div>
  );

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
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
              className="w-10 h-10 rounded-xl flex items-center justify-center"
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
                className="font-semibold text-sm"
                style={{ color: "var(--text-primary)" }}
              >
                {card.name}
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Fecha dia {card.closingDay} · Vence dia {card.dueDay}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Disponível
              </p>
              <p
                className="text-sm font-semibold"
                style={{ color: statusColor }}
              >
                {fmt(available)}
              </p>
              <p
                className="text-[10px]"
                style={{ color: "var(--text-disabled)" }}
              >
                de {fmt(card.creditLimit)}
              </p>
            </div>
            <button
              onClick={onEdit}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-all opacity-60 hover:opacity-100"
              style={{
                background: "var(--bg-overlay)",
                border: "1px solid transparent",
              }}
              title="Editar cartão"
            >
              <FiEdit2
                className="h-3.5 w-3.5"
                style={{ color: "var(--text-muted)" }}
              />
            </button>
            <button
              onClick={onDelete}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-all opacity-60 hover:opacity-100"
              style={{
                background: "var(--red-dim)",
                border: "1px solid transparent",
              }}
              title="Remover cartão"
            >
              <FiTrash2
                className="h-3.5 w-3.5"
                style={{ color: "var(--red)" }}
              />
            </button>
          </div>
        </div>

        {hasPayable || lastClosedPaid ? (
          /* ── Duas seções: próxima (destaque) + fatura a pagar/paga ── */
          <div className="flex flex-col gap-0">
            {/* PRIMARY — Próxima fatura (acumulando) */}
            <div className="mb-2">
              <div className="flex justify-between items-baseline mb-1">
                <span
                  className="text-xs font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Próxima fatura
                </span>
                <span
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  Vence{" "}
                  {openSummary ? fmtCivilDate(openSummary.dueDate) : ""}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <p
                  className="text-2xl font-bold"
                  style={{
                    color:
                      openTotal > 0
                        ? "var(--text-primary)"
                        : "var(--text-disabled)",
                  }}
                >
                  {fmt(openTotal)}
                </p>
                <span
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {openTotal > 0 ? "acumulando" : "sem gastos ainda"}
                </span>
              </div>
            </div>

            {/* Divisor */}
            <div
              style={{
                borderTop: `1px solid ${card.color}33`,
                paddingTop: "10px",
              }}
            >
              {hasPayable && payable ? (
                /* Fatura a pagar (ciclo pagável) + botão pagar */
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className="text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Fatura {cyclePeriodLabel(payable)} ·{" "}
                      {payable.status === "overdue"
                        ? `vencida em ${fmtCivilDate(payable.dueDate)}`
                        : `vence ${fmtCivilDate(payable.dueDate)}`}
                    </p>
                    <p
                      className="text-base font-semibold mt-0.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {fmt(payable.remaining)}
                      {payable.partiallyPaid && (
                        <span
                          className="text-xs font-normal ml-2"
                          style={{ color: "var(--text-muted)" }}
                        >
                          de {fmt(payable.total)} · pago {fmt(payable.paid)}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => onPay(payable)}
                    className="shrink-0 text-xs px-3 py-1.5 rounded-xl font-medium transition-all cursor-pointer"
                    style={{
                      background: "var(--accent-dim)",
                      color: "var(--accent-light)",
                      border: "1px solid var(--border-accent)",
                    }}
                  >
                    Pagar
                  </button>
                </div>
              ) : (
                /* Última fatura paga — confirmação mínima */
                <div className="flex items-center gap-1.5">
                  <FiCheck
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--green)" }}
                  />
                  <span
                    className="text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Última fatura paga ·{" "}
                    <span style={{ color: "var(--green)" }}>
                      {fmt(closedTotal)}
                    </span>
                  </span>
                </div>
              )}
            </div>

            {limitBar}
          </div>
        ) : (
          /* ── Sem fatura a pagar: só mostra o período acumulando ── */
          <div>
            <div className="flex justify-between items-baseline mb-1.5">
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                Fatura em aberto
              </span>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                Fecha{" "}
                {openSummary ? fmtCivilDate(openSummary.end) : ""}
              </span>
            </div>
            <p
              className="text-2xl font-bold mb-1"
              style={{
                color: openTotal > 0 ? statusColor : "var(--text-disabled)",
              }}
            >
              {fmt(openTotal)}
            </p>
            <p className="text-xs" style={{ color: "var(--text-disabled)" }}>
              {openTotal > 0 ? "acumulando" : "Sem gastos neste período"}
            </p>
            {limitBar}
          </div>
        )}
      </div>

      <button
        onClick={() => setExpanded((p) => !p)}
        className="w-full flex items-center justify-between px-5 py-3 text-sm transition-all"
        style={{ color: "var(--text-secondary)" }}
      >
        <span>
          {totalEntries} lançamento{totalEntries !== 1 ? "s" : ""} · fatura
          fechada e próxima
        </span>
        {expanded ? (
          <FiChevronUp className="h-4 w-4" />
        ) : (
          <FiChevronDown className="h-4 w-4" />
        )}
      </button>

      {expanded && (
        <div
          className="border-t px-5 pb-4 flex flex-col gap-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {/* Seção: fatura fechada */}
          <p
            className="text-[10px] font-semibold uppercase tracking-wider pt-3 pb-1"
            style={{ color: "var(--text-disabled)" }}
          >
            Fatura fechada
            {closedSummary ? ` · ${cyclePeriodLabel(closedSummary)}` : ""}
          </p>
          {closedEntries.length === 0 ? (
            <p
              className="text-center text-sm py-3"
              style={{ color: "var(--text-disabled)" }}
            >
              Nenhum lançamento neste período
            </p>
          ) : (
            closedEntries.map((entry, i) => (
              <BillEntryRow
                key={`${entry.txId}-${i}`}
                entry={entry}
                onEditTx={onEditTx}
                onDeleteTx={onDeleteTx}
              />
            ))
          )}

          {/* Seção: próxima fatura (ciclo aberto) */}
          <p
            className="text-[10px] font-semibold uppercase tracking-wider pt-4 pb-1"
            style={{ color: "var(--text-disabled)" }}
          >
            Próxima fatura
            {openSummary ? ` · ${cyclePeriodLabel(openSummary)}` : ""}
          </p>
          {openEntries.length === 0 ? (
            <p
              className="text-center text-sm py-3"
              style={{ color: "var(--text-disabled)" }}
            >
              Nenhum lançamento ainda
            </p>
          ) : (
            openEntries.map((entry, i) => (
              <BillEntryRow
                key={`${entry.txId}-${i}`}
                entry={entry}
                onEditTx={onEditTx}
                onDeleteTx={onDeleteTx}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Tracker de parcelas ───────────────────────────────────────────────────────
interface CycleRow {
  cycle: InvoiceCycleSummary;
  items: BillEntry[];
  total: number;
}

function InstallmentsTracker({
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

  // Progresso por parcelamento derivado do resolver (parcela quitada
  // = paga diretamente ou com o ciclo dela quitado).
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

  // Previsão agrupada por ciclo de fatura, do ciclo aberto em diante
  // (inclui ciclos futuros com parcelas).
  const cycleRows = useMemo<CycleRow[]>(() => {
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
        className="w-6 h-6 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
        style={{ background: "var(--bg-overlay)" }}
        title="Editar"
      >
        <FiEdit2 className="h-3 w-3" style={{ color: "var(--text-muted)" }} />
      </button>
      <button
        onClick={() => onDeleteTx(txId)}
        className="w-6 h-6 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
        style={{ background: "var(--red-dim)" }}
        title="Apagar"
      >
        <FiTrash2 className="h-3 w-3" style={{ color: "var(--red)" }} />
      </button>
    </span>
  );

  return (
    <div
      className="rounded-2xl overflow-y-auto"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        maxHeight: "700px",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Header */}
      <div
        className="px-5 py-4 flex items-center gap-2"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <FiCalendar className="h-4 w-4" style={{ color: card.color }} />
        <p
          className="text-sm font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          Parcelamentos · {card.name}
        </p>
      </div>

      {/* Per-transaction progress */}
      <div
        className="px-5 py-4 flex flex-col gap-4"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        {summaryItems.map((item) => {
          const pct =
            item.total > 0
              ? Math.min((item.paidCount / item.total) * 100, 100)
              : 0;
          return (
            <div key={item.id} className="flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <p
                  className="text-sm font-medium leading-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {item.description}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <p
                    className="text-sm font-bold"
                    style={{ color: "var(--red)" }}
                  >
                    {fmt(item.amountPerInstallment)}
                    <span
                      className="text-xs font-normal ml-0.5"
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
                  className="text-xs whitespace-nowrap tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  {item.paidCount}/{item.total}x pagas
                </span>
              </div>
              {item.endDate && (
                <p
                  className="text-[11px]"
                  style={{ color: "var(--text-disabled)" }}
                >
                  Termina em{" "}
                  <span style={{ color: "var(--text-muted)" }}>
                    {fmtMonth(item.endDate)}
                  </span>{" "}
                  · {item.remaining} parcela
                  {item.remaining !== 1 ? "s" : ""} restante
                  {item.remaining !== 1 ? "s" : ""}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Previsão por ciclo de fatura */}
      {cycleRows.length > 0 && (
        <div className="px-5 py-4 flex flex-col gap-3">
          <p
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-disabled)" }}
          >
            Previsão de parcelas por fatura
          </p>
          {cycleRows.map((row) => (
            <div key={row.cycle.key}>
              <div className="flex items-center justify-between mb-1">
                <p
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {cyclePeriodLabel(row.cycle)}{" "}
                  <span
                    className="text-[11px] font-normal"
                    style={{ color: "var(--text-disabled)" }}
                  >
                    vence {fmtCivilDate(row.cycle.dueDate)}
                  </span>
                </p>
                <p
                  className="text-sm font-bold"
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
                    <p
                      className="text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.description}{" "}
                      <span style={{ color: "var(--text-disabled)" }}>
                        {item.installment?.current}/{item.installment?.total}x
                      </span>
                    </p>
                    <span className="flex items-center gap-2">
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-secondary)" }}
                      >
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
  );
}

// ── Gráfico de categorias por cartão ─────────────────────────────────────────
function CardCategoryChart({
  card,
  transactions,
  categories,
}: {
  card: ICreditCard;
  transactions: ITransaction[];
  categories: ICategory[];
}) {
  const { cardInvoices } = useUser();
  const closedSummary = cardInvoices.getLastClosedCycleSummary(card.id);

  const cardExpenses = useMemo<CategoryExpensesSummary>(() => {
    const byCategory: Record<string, { name: string; amount: number }> = {};

    if (closedSummary) {
      for (const entry of entriesForCycle(transactions, card.id, closedSummary)) {
        const cat = categories.find((c) => c.id === entry.categoryId);
        const catName = cat?.name ?? "Sem categoria";
        if (!byCategory[entry.categoryId])
          byCategory[entry.categoryId] = { name: catName, amount: 0 };
        byCategory[entry.categoryId].amount += entry.amount;
      }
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
  }, [transactions, card.id, categories, closedSummary]);

  return (
    <div
      className="rounded-2xl p-5 flex flex-col gap-4"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <p
        className="text-[10px] font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-secondary)" }}
      >
        Gastos por categoria
        {closedSummary ? ` · ${cyclePeriodLabel(closedSummary)}` : ""}
      </p>
      {cardExpenses.expenses.length === 0 ? (
        <p
          className="text-sm text-center py-6"
          style={{ color: "var(--text-disabled)" }}
        >
          Nenhum gasto nesta fatura
        </p>
      ) : (
        <CategoryExpensesChart dataCategoryExpenses={cardExpenses} />
      )}
    </div>
  );
}

// ── Histórico de faturas ──────────────────────────────────────────────────────
function InvoiceHistory({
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

  // Ciclos navegáveis: os do resolver (com movimento, incluindo
  // futuros) mais os âncoras — última fechada e ciclo aberto —
  // ordenados cronologicamente. A navegação é por chave de ciclo,
  // sem matemática local de datas.
  const cycles = useMemo<InvoiceCycleSummary[]>(() => {
    const byKey = new Map<string, InvoiceCycleSummary>();
    for (const cycle of cardInvoices.listCycles(card.id)) {
      byKey.set(cycle.key, cycle);
    }
    const lastClosed = cardInvoices.getLastClosedCycleSummary(card.id);
    if (lastClosed) byKey.set(lastClosed.key, lastClosed);
    const open = cardInvoices.getOpenCycleSummary(card.id);
    if (open) byKey.set(open.key, open);
    return [...byKey.values()].sort((a, b) => compareCivil(a.end, b.end));
  }, [cardInvoices, card.id]);

  const openKey = cardInvoices.getOpenCycleSummary(card.id)?.key;
  const lastClosedKey = cardInvoices.getLastClosedCycleSummary(card.id)?.key;

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectedIndex = useMemo(() => {
    const bySelected = cycles.findIndex((c) => c.key === selectedKey);
    if (bySelected >= 0) return bySelected;
    const byLastClosed = cycles.findIndex((c) => c.key === lastClosedKey);
    return byLastClosed >= 0 ? byLastClosed : Math.max(cycles.length - 1, 0);
  }, [cycles, selectedKey, lastClosedKey]);

  const cycle = cycles[selectedIndex] ?? null;

  const entries = useMemo<BillEntry[]>(
    () => (cycle ? entriesForCycle(transactions, card.id, cycle) : []),
    [transactions, card.id, cycle]
  );

  if (!cycle) return null;

  const today = todayCivil();
  const isOpenCycle = cycle.key === openKey;
  const isFutureCycle = !isOpenCycle && compareCivil(cycle.end, today) > 0;
  const stateLabel = isOpenCycle
    ? "em aberto"
    : isFutureCycle
    ? "futura"
    : cycle.key === lastClosedKey
    ? "última fechada"
    : "fechada";

  const statusChip =
    cycle.status === "paid" ? (
      <span
        className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{
          background: "rgba(34,197,94,0.15)",
          color: "var(--green)",
        }}
      >
        <FiCheck className="h-3 w-3" />
        Paga
      </span>
    ) : cycle.partiallyPaid ? (
      <span
        className="text-xs px-2.5 py-1 rounded-full"
        style={{ background: "var(--red-dim)", color: "var(--red)" }}
      >
        Parcial · restam {fmt(cycle.remaining)}
      </span>
    ) : cycle.status === "overdue" ? (
      <span
        className="text-xs px-2.5 py-1 rounded-full"
        style={{ background: "var(--red-dim)", color: "var(--red)" }}
      >
        Vencida
      </span>
    ) : cycle.status === "open" ? (
      <span
        className="text-xs px-2.5 py-1 rounded-full"
        style={{
          background: "var(--bg-overlay)",
          color: "var(--text-secondary)",
        }}
      >
        Em aberto
      </span>
    ) : (
      <span
        className="text-xs px-2.5 py-1 rounded-full"
        style={{ background: "var(--red-dim)", color: "var(--red)" }}
      >
        Pendente
      </span>
    );

  const canPrev = selectedIndex > 0;
  const canNext = selectedIndex < cycles.length - 1;
  const navButtonStyle = (enabled: boolean) => ({
    background: enabled ? "var(--bg-overlay)" : "transparent",
    color: enabled ? "var(--text-secondary)" : "var(--text-disabled)",
    cursor: enabled ? "pointer" : "not-allowed",
  });

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Header with navigation */}
      <div
        className="px-5 py-4 flex items-center justify-between"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <p
          className="text-sm font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          Histórico de faturas
        </p>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              canPrev && setSelectedKey(cycles[selectedIndex - 1].key)
            }
            disabled={!canPrev}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
            style={navButtonStyle(canPrev)}
            title="Fatura anterior"
          >
            <FiChevronLeft className="h-4 w-4" />
          </button>
          <span
            className="text-sm font-medium min-w-[150px] text-center"
            style={{ color: "var(--text-primary)" }}
          >
            {cyclePeriodLabel(cycle)}{" "}
            <span
              className="text-xs font-normal"
              style={{ color: "var(--text-muted)" }}
            >
              ({stateLabel})
            </span>
          </span>
          <button
            onClick={() =>
              canNext && setSelectedKey(cycles[selectedIndex + 1].key)
            }
            disabled={!canNext}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
            style={navButtonStyle(canNext)}
            title="Próxima fatura"
          >
            <FiChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Summary row */}
      <div
        className="px-5 py-4 flex items-center justify-between"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <div>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Total da fatura · vence {fmtCivilDate(cycle.dueDate)}
          </p>
          <p
            className="text-xl font-bold mt-0.5"
            style={{ color: "var(--text-primary)" }}
          >
            {fmt(cycle.total)}
          </p>
          {cycle.paid > 0 && cycle.remaining > 0 && (
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              Pago {fmt(cycle.paid)} · restam {fmt(cycle.remaining)}
            </p>
          )}
        </div>
        {statusChip}
      </div>

      {/* Entries */}
      <div className="px-5 pb-2 flex flex-col gap-0 max-h-56 overflow-y-auto">
        {entries.length === 0 ? (
          <p
            className="text-center text-sm py-6"
            style={{ color: "var(--text-disabled)" }}
          >
            Nenhum lançamento neste período
          </p>
        ) : (
          entries.map((entry, i) => (
            <BillEntryRow
              key={`${entry.txId}-${i}`}
              entry={entry}
              onEditTx={onEditTx}
              onDeleteTx={onDeleteTx}
            />
          ))
        )}
      </div>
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
  const initialAmount = isInstallment
    ? String(perInstallmentAmount)
    : String(tx?.amount ?? "");

  const [description, setDescription] = useState(tx?.description ?? "");
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? "");
  const [amount, setAmount] = useState(initialAmount);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!tx) return null;

  const handleSubmit = async () => {
    setError(null);
    const parsed = parseFloat(amount.replace(",", ".").replace(/[^\d.]/g, ""));
    if (isNaN(parsed) || parsed <= 0) {
      setError("Informe um valor válido.");
      return;
    }
    const payloadAmount = isInstallment ? parsed * installmentsCount : parsed;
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-4"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
            Editar transação
          </p>
          <button onClick={onClose}>
            <FiX className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
          </button>
        </div>

        {isInstallment && (
          <p
            className="text-xs px-3 py-2 rounded-lg"
            style={{ background: "var(--bg-overlay)", color: "var(--text-muted)" }}
          >
            Parcelamento {installmentsCount}x · Alterar o valor atualiza todas as parcelas não pagas.
          </p>
        )}

        <div className="flex flex-col gap-3">
          <div>
            <label className="text-xs mb-1 block" style={{ color: "var(--text-muted)" }}>
              Descrição
            </label>
            <input
              className="input w-full"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs mb-1 block" style={{ color: "var(--text-muted)" }}>
              {isInstallment ? `Valor por parcela (R$)` : "Valor (R$)"}
            </label>
            <input
              className="input w-full"
              placeholder="0,00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs mb-1 block" style={{ color: "var(--text-muted)" }}>
              Categoria
            </label>
            <select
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
          <p className="text-xs" style={{ color: "var(--red)" }}>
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
      </div>
    </div>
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
    const lim = Number(limit.replace(",", ".").replace(/[^\d.]/g, ""));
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
      className="rounded-2xl p-5 flex flex-col gap-4"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <p
        className="text-sm font-semibold"
        style={{ color: "var(--text-primary)" }}
      >
        Novo cartão
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label
            className="text-xs mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Nome
          </label>
          <input
            className="input w-full"
            placeholder="Ex: Nubank, Itaú..."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label
            className="text-xs mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Limite (R$)
          </label>
          <input
            className="input w-full"
            placeholder="5000"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </div>
        <div>
          <label
            className="text-xs mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Cor
          </label>
          <div className="flex gap-2 flex-wrap">
            {CARD_COLORS.map((c) => (
              <button
                key={c.hex}
                onClick={() => setColor(c.hex)}
                className="w-6 h-6 rounded-full border-2 transition-all"
                style={{
                  background: c.hex,
                  borderColor: color === c.hex ? "white" : "transparent",
                }}
                title={c.label}
              />
            ))}
          </div>
        </div>
        <div>
          <label
            className="text-xs mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Dia fechamento
          </label>
          <input
            className="input w-full"
            placeholder="1–28"
            value={closingDay}
            onChange={(e) => setClosingDay(e.target.value)}
          />
        </div>
        <div>
          <label
            className="text-xs mb-1 block"
            style={{ color: "var(--text-muted)" }}
          >
            Dia vencimento
          </label>
          <input
            className="input w-full"
            placeholder="1–28"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <p className="text-xs" style={{ color: "var(--red)" }}>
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

  const handleDelete = async (cardId: string, cardName: string) => {
    if (
      !confirm(
        `Remover o cartão "${cardName}"? Esta ação não pode ser desfeita.`
      )
    )
      return;
    await deleteCreditCard(cardId);
  };

  const handleDeleteTx = async (txId: string) => {
    const tx = transactions.find((t) => t.id === txId);
    const isInstallment = tx?.kind === TransactionKind.INSTALLMENT;
    const msg = isInstallment
      ? `Apagar este parcelamento? Todas as ${tx?.recurrence?.installmentsCount ?? ""}x parcelas serão removidas.`
      : `Apagar esta transação? Esta ação não pode ser desfeita.`;
    if (!confirm(msg)) return;
    await removeTransaction(txId, TransactionRemovalScope.ALL);
  };

  const canAdd = (creditCards?.length ?? 0) < 2;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Title navigateMonth={false}>Cartões</Title>
        {canAdd && !showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-all button button-primary"
          >
            <FiPlus className="h-3.5 w-3.5" />
            Novo cartão
          </button>
        )}
      </div>

      {showForm && <CreateCardForm onCreated={() => setShowForm(false)} />}

      {!creditCards || creditCards.length === 0 ? (
        !showForm && (
          <div
            className="rounded-2xl p-10 flex flex-col items-center gap-4 text-center"
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{
                background: "var(--accent-dim)",
                border: "1px solid var(--border-accent)",
              }}
            >
              <BsCreditCard2Front
                className="h-7 w-7"
                style={{ color: "var(--accent-light)" }}
              />
            </div>
            <div>
              <p
                className="font-semibold text-sm"
                style={{ color: "var(--text-primary)" }}
              >
                Nenhum cartão cadastrado
              </p>
              <p
                className="text-xs mt-1"
                style={{ color: "var(--text-muted)" }}
              >
                Adicione até 2 cartões de crédito
              </p>
            </div>
            <button
              onClick={() => setShowForm(true)}
              className="button button-primary text-sm"
            >
              <FiPlus className="h-4 w-4" />
              Adicionar cartão
            </button>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-8">
          {creditCards.map((card) => {
            const hasInstallments = transactions.some(
              (t) =>
                t.creditCardId === card.id &&
                t.kind === TransactionKind.INSTALLMENT &&
                t.type === TransactionTypes.WITHDRAW
            );
            return (
              <div
                key={card.id}
                className="grid grid-cols-1 lg:grid-cols-2 gap-3"
              >
                {/* Col 1: Fatura + Histórico + Categoria (empilhados) */}
                <div className="flex flex-col gap-3">
                  <CardBillView
                    card={card}
                    transactions={transactions}
                    onDelete={() => handleDelete(card.id, card.name)}
                    onEdit={() => setEditingCard(card)}
                    onPay={(cycle) => setPaying({ card, cycle })}
                    onDeleteTx={handleDeleteTx}
                    onEditTx={(txId) => setEditingTxId(txId)}
                  />
                  <InvoiceHistory
                    card={card}
                    transactions={transactions}
                    onDeleteTx={handleDeleteTx}
                    onEditTx={(txId) => setEditingTxId(txId)}
                  />
                  {hasInstallments && (
                    <CardCategoryChart
                      card={card}
                      transactions={transactions}
                      categories={categories ?? []}
                    />
                  )}
                </div>

                {/* Col 2: Parcelamentos ou Categoria */}
                {hasInstallments ? (
                  <InstallmentsTracker
                    card={card}
                    transactions={transactions}
                    onDeleteTx={handleDeleteTx}
                    onEditTx={(txId) => setEditingTxId(txId)}
                  />
                ) : (
                  <CardCategoryChart
                    card={card}
                    transactions={transactions}
                    categories={categories ?? []}
                  />
                )}
              </div>
            );
          })}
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
    </div>
  );
}

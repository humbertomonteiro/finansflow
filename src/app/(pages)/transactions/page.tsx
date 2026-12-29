"use client";

import { useMemo, useState } from "react";
import { EmptyState, LoadingState } from "@/app/components/shared/PageStates";
import { FormAddTransaction } from "@/app/components/shared/FormAddTransaction";
import {
  compareCivil,
  formatCivilDate,
  isInCivilMonth,
  parseCivilDateString,
} from "@/utils/civilDate";
import { TransactionList } from "@/app/components/shared/TransactionList";
import { Title } from "@/app/components/shared/Title";
import { useUser } from "@/app/hooks/useUser";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { resolveSystemKind } from "@/domain/usecases/transaction/systemKind";
import { PayInvoiceModal } from "@/app/components/shared/PayInvoiceModal";
import { civilFromDate } from "@/utils/civilDate";
import { BsCreditCard2Front } from "react-icons/bs";
import Link from "next/link";

import { CiSearch } from "react-icons/ci";
import {
  FiX,
  FiFilter,
  FiChevronDown,
  FiCalendar,
  FiCheck,
  FiArrowRight,
} from "react-icons/fi";
import {
  RiArrowUpCircleLine,
  RiArrowDownCircleLine,
} from "react-icons/ri";
import { TbScale } from "react-icons/tb";

// ── Tipos ──────────────────────────────────────────────────────
type StatusFilter = "all" | "paid" | "unpaid" | "system";
type TypeFilter = "all" | "deposit" | "withdraw";
type KindFilter = "all" | "simple" | "fixed" | "installment";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ── Helpers de pagamento ───────────────────────────────────────
function getPaymentIndex(
  tx: ITransaction,
  year: number,
  month: number
): number {
  const idx = tx.paymentHistory.findIndex((p) =>
    isInCivilMonth(p.dueDate, year, month)
  );
  if (idx === -1 && tx.kind === TransactionKind.FIXED) return 0;
  return idx;
}

function isTxPaid(tx: ITransaction, year: number, month: number): boolean {
  const idx = getPaymentIndex(tx, year, month);
  return tx.paymentHistory[idx]?.isPaid ?? false;
}

// ── Retorna a dueDate relevante de uma transação para o mês ────
function getTxDueDate(tx: ITransaction, year: number, month: number): Date {
  const idx = getPaymentIndex(tx, year, month);
  return tx.paymentHistory[idx]?.dueDate ?? tx.dueDate;
}

// ── Componente ─────────────────────────────────────────────────
export default function Transactions() {
  const {
    transactions,
    categories,
    metrics,
    loading,
    year,
    month,
    creditCards,
    cardInvoices,
  } = useUser();
  const [showForm, setShowForm] = useState(false);
  const isInitialLoading = loading && transactions === null;

  const [payingCard, setPayingCard] = useState<ICreditCard | null>(null);

  // Faturas pelo resolver (fonte única, C4): ciclo cujo vencimento
  // cai no mês navegado; pagamento sempre pelo ciclo pagável.
  const visibleInvoices = useMemo(() => {
    if (!creditCards) return [];
    return creditCards
      .map((card) => {
        const cycles = cardInvoices.listCycles(card.id);
        const cycle =
          cycles.find((c) => {
            const due = civilFromDate(c.dueDate);
            return due.year === year && due.month === month && c.total > 0;
          }) ?? null;
        if (!cycle) return null;
        const open = cardInvoices.getOpenCycleSummary(card.id);
        return {
          card,
          cycle,
          bill: cycle.total,
          dueDate: cycle.dueDate,
          nextBill: open?.total ?? 0,
          isPaid: cycle.status === "paid",
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [creditCards, cardInvoices, year, month]);

  const payableCycle = payingCard
    ? cardInvoices.getPayableCycle(payingCard.id)
    : null;

  // ── Filtros ─────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Hoje no formato YYYY-MM-DD (local) — usado nos presets do painel avançado
  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  // Exclui compras de cartão e pagamentos de fatura. Lançamentos
  // de sistema (ajuste/saldo inicial/reconciliação) ficam FORA da
  // lista comum e dos contadores Pendentes/Resolvidas — ajustar o
  // saldo para zero não pode virar um "recebido" fantasma — mas
  // continuam acessíveis no filtro Sistema e no diagnóstico.
  const baseTransactions = useMemo(
    () =>
      (transactions ?? []).filter(
        (tx) =>
          !tx.creditCardId && resolveSystemKind(tx) !== "invoice_payment"
      ),
    [transactions]
  );
  const commonTransactions = useMemo(
    () => baseTransactions.filter((tx) => !resolveSystemKind(tx)),
    [baseTransactions]
  );
  const systemTransactions = useMemo(
    () => baseTransactions.filter((tx) => resolveSystemKind(tx)),
    [baseTransactions]
  );

  // ── Filtragem ────────────────────────────────────────────────
  const filtered = useMemo<ITransaction[]>(() => {
    const source =
      statusFilter === "system" ? systemTransactions : commonTransactions;
    return source.filter((tx) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!tx.description?.toLowerCase().includes(q)) return false;
      }
      if (typeFilter === "deposit" && tx.type !== TransactionTypes.DEPOSIT)
        return false;
      if (typeFilter === "withdraw" && tx.type !== TransactionTypes.WITHDRAW)
        return false;
      if (kindFilter !== "all" && tx.kind !== kindFilter) return false;
      if (categoryFilter !== "all" && tx.categoryId !== categoryFilter)
        return false;
      if (statusFilter === "paid" || statusFilter === "unpaid") {
        const paid = isTxPaid(tx, year, month);
        if (statusFilter === "paid" && !paid) return false;
        if (statusFilter === "unpaid" && paid) return false;
      }
      if (dateFrom || dateTo) {
        const txDate = getTxDueDate(tx, year, month);
        if (dateFrom && compareCivil(txDate, parseCivilDateString(dateFrom)) < 0)
          return false;
        if (dateTo && compareCivil(txDate, parseCivilDateString(dateTo)) > 0)
          return false;
      }
      return true;
    });
  }, [
    commonTransactions,
    systemTransactions,
    search,
    statusFilter,
    typeFilter,
    kindFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    year,
    month,
  ]);

  // ── Métricas do resultado filtrado ───────────────────────────
  const filteredMetrics = useMemo(() => {
    let revenues = 0,
      expenses = 0,
      pendingCount = 0,
      paidCount = 0;
    for (const tx of filtered) {
      if (resolveSystemKind(tx)) continue;
      const idx = getPaymentIndex(tx, year, month);
      const amt = tx.paymentHistory[idx]?.amount ?? tx.amount;
      const paid = tx.paymentHistory[idx]?.isPaid ?? false;
      if (tx.type === TransactionTypes.DEPOSIT) revenues += amt;
      else expenses += amt;
      if (paid) paidCount++;
      else pendingCount++;
    }
    return {
      revenues,
      expenses,
      balance: revenues - expenses,
      pendingCount,
      paidCount,
    };
  }, [filtered, year, month]);

  const activeFilterCount = [
    statusFilter !== "all",
    typeFilter !== "all",
    kindFilter !== "all",
    categoryFilter !== "all",
    !!(dateFrom || dateTo),
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
    setKindFilter("all");
    setCategoryFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  const availableCategories = useMemo(() => {
    if (!categories) return [];
    const usedIds = new Set(baseTransactions.map((tx) => tx.categoryId));
    return categories.filter((c) => usedIds.has(c.id));
  }, [categories, baseTransactions]);

  const chipBase =
    "flex items-center gap-1.5 text-[13px] font-medium px-3 min-h-[44px] rounded-full cursor-pointer transition-all whitespace-nowrap select-none";

  function Chip({
    active,
    onClick,
    children,
  }: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
  }) {
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={chipBase}
        style={{
          background: active ? "var(--accent-dim)" : "var(--bg-elevated)",
          color: active ? "var(--accent-light)" : "var(--text-secondary)",
          border: active
            ? "1px solid var(--border-accent)"
            : "1px solid var(--border-subtle)",
        }}
      >
        {children}
      </button>
    );
  }

  // ── Render ───────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6 animate-fade-in pb-48">
      <Title navigateMonth>Transações</Title>

      {/* Resumo do mês (o saldo das contas mora no Dashboard: aqui
          ele competia com os números do mês sem ser do mês) */}
      {isInitialLoading ? (
        <div
          role="status"
          aria-label="Carregando resumo do mês"
          className="grid grid-cols-3 rounded-xl overflow-hidden"
          style={{
            border: "1px solid var(--border-default)",
            background: "var(--bg-surface)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-4">
              <div className="skeleton h-10 rounded-md" />
            </div>
          ))}
        </div>
      ) : (
      <div
        className="grid grid-cols-3 rounded-xl overflow-hidden"
        style={{
          border: "1px solid var(--border-default)",
          background: "var(--bg-surface)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        {[
          {
            label: "Receitas do mês",
            value: fmt(metrics?.revenues ?? 0),
            icon: <RiArrowUpCircleLine className="h-4 w-4" />,
            color: "var(--green)",
          },
          {
            label: "Despesas do mês",
            value: fmt(metrics?.expenses ?? 0),
            icon: <RiArrowDownCircleLine className="h-4 w-4" />,
            color: "var(--red)",
          },
          {
            label: "Balanço",
            value: fmt(metrics?.futureBalance ?? 0),
            icon: <TbScale className="h-4 w-4" />,
            color:
              (metrics?.futureBalance ?? 0) >= 0
                ? "var(--green)"
                : "var(--red)",
          },
        ].map((item, i) => (
          <div
            key={item.label}
            className="p-4 flex flex-col gap-1 min-w-0"
            style={{
              borderRight: i < 2 ? "1px solid var(--border-subtle)" : "none",
            }}
          >
            <div className="flex items-center justify-between">
              <p className="type-label">{item.label}</p>
              <span style={{ color: item.color }}>{item.icon}</span>
            </div>
            <p
              className="money money-trio font-semibold whitespace-nowrap"
              style={{ color: item.color }}
            >
              {item.value}
            </p>
          </div>
        ))}
      </div>
      )}
      {/* Faturas de cartão do mês */}
      {visibleInvoices.length > 0 && (
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div
            className="flex items-center justify-between px-4 py-3"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2">
              <BsCreditCard2Front
                className="h-4 w-4"
                style={{ color: "var(--accent-light)" }}
              />
              <p
                className="text-base font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                Faturas de cartão
              </p>
            </div>
            <Link
              href="/credit-cards"
              className="flex items-center gap-1 text-[13px] font-medium min-h-[44px] px-2 -mr-2 transition-all"
              style={{ color: "var(--accent-light)" }}
            >
              Ver cartões
              <FiArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div
            className="flex flex-col divide-y"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {visibleInvoices.map(
              ({ card, cycle, bill, dueDate, nextBill, isPaid }) => {
                const today = new Date();
                const isOverdue = !isPaid && dueDate < today;
                return (
                  <div
                    key={card.id}
                    className="flex items-center justify-between px-4 py-3.5 gap-3"
                    style={{ borderLeft: `3px solid ${card.color}` }}
                  >
                    {/* Identidade do cartão */}
                    <div className="flex items-center gap-2 min-w-0">
                      <BsCreditCard2Front
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: card.color }}
                      />
                      <div className="min-w-0">
                        <p className="text-base font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                          {card.name}
                        </p>
                        {isPaid ? (
                          /* Pago: linha secundária mostra o que foi pago (discreta) */
                          <p className="type-meta">
                            <FiCheck className="inline h-2.5 w-2.5 mr-0.5" style={{ color: "var(--green)" }} aria-hidden />
                            {fmt(bill)} pago
                          </p>
                        ) : cycle.partiallyPaid ? (
                          <p className="text-[13px] font-medium" style={{ color: "var(--yellow)" }}>
                            Parcial · restam {fmt(cycle.remaining)}
                          </p>
                        ) : (
                          <p className="text-[13px] font-medium" style={{ color: isOverdue ? "var(--red)" : "var(--yellow)" }}>
                            {isOverdue ? "Venceu" : "Vence"}{" "}
                            {formatCivilDate(dueDate, { day: "2-digit", month: "short" })}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Valor em destaque + ação */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isPaid ? (
                        /* Pago: destaque na próxima fatura */
                        nextBill > 0 ? (
                          <div className="text-right">
                            <p className="money text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                              {fmt(nextBill)}
                            </p>
                            <p className="type-meta">
                              próxima
                            </p>
                          </div>
                        ) : (
                          <span className="text-[13px] px-2.5 py-1 rounded-full font-semibold"
                            style={{ background: "var(--green-dim)", color: "var(--green)" }}>
                            Em dia
                          </span>
                        )
                      ) : (
                        /* Não pago: valor em destaque + botão pagar */
                        <>
                          <p className="money text-lg font-semibold" style={{ color: isOverdue ? "var(--red)" : "var(--yellow)" }}>
                            {fmt(cycle.remaining)}
                          </p>
                          <button
                            type="button"
                            aria-label={`Pagar fatura do cartão ${card.name}`}
                            onClick={() => setPayingCard(card)}
                            className="text-sm px-4 min-h-[44px] rounded-md font-semibold transition-all cursor-pointer"
                            style={{
                              background: "var(--accent-dim)",
                              color: "var(--accent-light)",
                              border: "1px solid var(--border-accent)",
                            }}
                          >
                            Pagar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      )}

      {showForm && <FormAddTransaction onClose={() => setShowForm(false)} />}

      {/* Modal de pagamento (compartilhado, ciclo pagável) */}
      {payingCard && payableCycle && payableCycle.remaining > 0 && (
        <PayInvoiceModal
          card={payingCard}
          cycle={payableCycle}
          onClose={() => setPayingCard(null)}
        />
      )}

      {/* Barra de busca + filtros */}
      <div className="flex gap-2">
        <div
          className="flex items-center gap-2 flex-1 px-3 rounded-md h-12"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
          }}
        >
          <CiSearch
            className="h-4 w-4 shrink-0"
            style={{ color: "var(--text-muted)" }}
          />
          <input
            type="search"
            aria-label="Buscar por descrição"
            placeholder="Buscar por descrição..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm"
            style={{
              color: "var(--text-primary)",
              fontFamily: "var(--font-sans)",
            }}
          />
          {search && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => setSearch("")}
              className="h-11 w-11 flex items-center justify-center"
              style={{ color: "var(--text-muted)" }}
            >
              <FiX className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>

        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls="transactions-filters-panel"
          onClick={() => setShowFilters((p) => !p)}
          className="flex items-center gap-1.5 px-3 h-12 rounded-md text-sm font-medium transition-all cursor-pointer"
          style={{
            background:
              showFilters || activeFilterCount > 0
                ? "var(--accent-dim)"
                : "var(--bg-surface)",
            color:
              showFilters || activeFilterCount > 0
                ? "var(--accent-light)"
                : "var(--text-secondary)",
            border:
              showFilters || activeFilterCount > 0
                ? "1px solid var(--border-accent)"
                : "1px solid var(--border-default)",
          }}
        >
          <FiFilter className="h-3.5 w-3.5" />
          Filtros
          {activeFilterCount > 0 && (
            <span
              className="text-xs font-bold min-w-5 h-5 px-1 rounded-full flex items-center justify-center"
              style={{ background: "var(--accent)", color: "#fff" }}
            >
              {activeFilterCount}
            </span>
          )}
          <FiChevronDown
            className="h-3 w-3 transition-transform"
            style={{
              transform: showFilters ? "rotate(180deg)" : "rotate(0deg)",
            }}
          />
        </button>
      </div>

      {/* Painel filtros avançados */}
      {showFilters && (
        <div
          id="transactions-filters-panel"
          className="rounded-xl p-4 flex flex-col gap-4 animate-fade-in"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div>
            <p
              id="filter-status-label"
              className="type-label mb-2"
              style={{ color: "var(--text-muted)" }}
            >
              Status
            </p>
            <div role="group" aria-labelledby="filter-status-label" className="flex flex-wrap gap-1.5">
              {(["all", "unpaid", "paid", "system"] as StatusFilter[]).map((v) => (
                <Chip
                  key={v}
                  active={statusFilter === v}
                  onClick={() => setStatusFilter(v)}
                >
                  {v === "all"
                    ? "Todos"
                    : v === "paid"
                    ? "✓ Resolvidos"
                    : "○ Pendentes"}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p
              id="filter-type-label"
              className="type-label mb-2"
              style={{ color: "var(--text-muted)" }}
            >
              Tipo
            </p>
            <div role="group" aria-labelledby="filter-type-label" className="flex flex-wrap gap-1.5">
              {(["all", "deposit", "withdraw"] as TypeFilter[]).map((v) => (
                <Chip
                  key={v}
                  active={typeFilter === v}
                  onClick={() => setTypeFilter(v)}
                >
                  {v === "all"
                    ? "Todos"
                    : v === "deposit"
                    ? "↑ Receitas"
                    : "↓ Despesas"}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p
              id="filter-kind-label"
              className="type-label mb-2"
              style={{ color: "var(--text-muted)" }}
            >
              Recorrência
            </p>
            <div role="group" aria-labelledby="filter-kind-label" className="flex flex-wrap gap-1.5">
              {(["all", "simple", "fixed", "installment"] as KindFilter[]).map(
                (v) => (
                  <Chip
                    key={v}
                    active={kindFilter === v}
                    onClick={() => setKindFilter(v)}
                  >
                    {v === "all"
                      ? "Todos"
                      : v === "simple"
                      ? "Simples"
                      : v === "fixed"
                      ? "Fixo"
                      : "Parcelado"}
                  </Chip>
                )
              )}
            </div>
          </div>
          {availableCategories.length > 0 && (
            <div>
              <p
                className="type-label mb-2"
                style={{ color: "var(--text-muted)" }}
              >
                Categoria
              </p>
              <div role="group" aria-labelledby="filter-category-label" className="flex flex-wrap gap-1.5">
                <Chip
                  active={categoryFilter === "all"}
                  onClick={() => setCategoryFilter("all")}
                >
                  Todas
                </Chip>
                {availableCategories.map((cat) => (
                  <Chip
                    key={cat.id}
                    active={categoryFilter === cat.id}
                    onClick={() => setCategoryFilter(cat.id)}
                  >
                    {cat.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {/* Data */}
          <div>
            <p
              id="filter-date-label"
              className="type-label mb-2"
              style={{ color: "var(--text-muted)" }}
            >
              Data
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="filter-date-from"
                  className="text-[13px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  De
                </label>
                <input
                  id="filter-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="text-[13px] px-3 min-h-[44px] rounded-md cursor-pointer min-w-0 max-w-full"
                  style={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    color: dateFrom
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                    colorScheme: "dark",
                  }}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="filter-date-to"
                  className="text-[13px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  Até
                </label>
                <input
                  id="filter-date-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="text-[13px] px-3 min-h-[44px] rounded-md cursor-pointer min-w-0 max-w-full"
                  style={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    color: dateTo ? "var(--text-primary)" : "var(--text-muted)",
                    colorScheme: "dark",
                  }}
                />
              </div>
              {(dateFrom || dateTo) && (
                <button
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                  }}
                  className="flex items-center gap-1.5 text-[13px] cursor-pointer min-h-[44px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  <FiX className="h-3 w-3" /> limpar data
                </button>
              )}
            </div>
            {/* Atalho: Hoje */}
            <div className="flex gap-1.5 mt-2">
              {[
                { label: "Hoje", from: todayStr, to: todayStr },
                {
                  label: "Esta semana",
                  from: (() => {
                    const d = new Date();
                    d.setDate(d.getDate() - d.getDay());
                    return `${d.getFullYear()}-${String(
                      d.getMonth() + 1
                    ).padStart(2, "0")}-${String(d.getDate()).padStart(
                      2,
                      "0"
                    )}`;
                  })(),
                  to: todayStr,
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={dateFrom === preset.from && dateTo === preset.to}
                  onClick={() => {
                    const active =
                      dateFrom === preset.from && dateTo === preset.to;
                    setDateFrom(active ? "" : preset.from);
                    setDateTo(active ? "" : preset.to);
                  }}
                  className="text-[13px] font-medium px-3 min-h-[44px] rounded-full cursor-pointer transition-all"
                  style={{
                    background:
                      dateFrom === preset.from && dateTo === preset.to
                        ? "var(--accent-dim)"
                        : "var(--bg-overlay)",
                    color:
                      dateFrom === preset.from && dateTo === preset.to
                        ? "var(--accent-light)"
                        : "var(--text-muted)",
                    border:
                      dateFrom === preset.from && dateTo === preset.to
                        ? "1px solid var(--border-accent)"
                        : "1px solid var(--border-subtle)",
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {activeFilterCount > 0 && (
            <button
              onClick={clearAllFilters}
              className="self-start text-[13px] underline underline-offset-2 cursor-pointer min-h-[44px] px-1"
              style={{ color: "var(--text-muted)" }}
            >
              Limpar todos os filtros
            </button>
          )}
        </div>
      )}

      {/* Chips rápidos */}
      <div className="flex gap-1.5 flex-wrap">
        {(["all", "unpaid", "paid"] as StatusFilter[]).map((v) => (
          <Chip
            key={v}
            active={statusFilter === v}
            onClick={() => setStatusFilter(v)}
          >
            {v === "all"
              ? `Todas (${commonTransactions.length})`
              : v === "unpaid"
              ? `Pendentes (${commonTransactions.filter((tx) => !isTxPaid(tx, year, month)).length})`
              : v === "paid"
              ? `Resolvidas (${commonTransactions.filter((tx) => isTxPaid(tx, year, month)).length})`
              : `Sistema (${systemTransactions.length})`}
          </Chip>
        ))}
        <Chip
          active={typeFilter === "deposit"}
          onClick={() =>
            setTypeFilter(typeFilter === "deposit" ? "all" : "deposit")
          }
        >
          ↑ Receitas
        </Chip>
        <Chip
          active={typeFilter === "withdraw"}
          onClick={() =>
            setTypeFilter(typeFilter === "withdraw" ? "all" : "withdraw")
          }
        >
          ↓ Despesas
        </Chip>
        {/* Chip de dia — input transparente cobre o chip inteiro; ícone/texto têm pointer-events-none */}
        {(() => {
          const exactDate = dateFrom && dateFrom === dateTo ? dateFrom : "";
          const active = !!exactDate;
          const label = active
            ? formatCivilDate(parseCivilDateString(exactDate), {
                day: "2-digit",
                month: "2-digit",
              })
            : "Dia";
          return (
            <div
              className="relative flex items-center gap-1.5 text-[13px] font-medium px-3 min-h-[44px] rounded-full select-none"
              style={{
                background: active ? "var(--accent-dim)" : "var(--bg-elevated)",
                color: active ? "var(--accent-light)" : "var(--text-secondary)",
                border: active
                  ? "1px solid var(--border-accent)"
                  : "1px solid var(--border-subtle)",
                cursor: "pointer",
              }}
            >
              {/* pointer-events-none: cliques passam direto ao input abaixo */}
              <FiCalendar className="h-3 w-3 shrink-0 pointer-events-none" />
              <span className="whitespace-nowrap pointer-events-none">
                {label}
              </span>
              {active && (
                <button
                  className="cursor-pointer leading-none ml-0.5 relative"
                  style={{ color: "var(--accent-light)", zIndex: 1 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  <FiX className="h-3 w-3" />
                </button>
              )}
              {/* Cobre o chip inteiro — clique/toque abre o picker nativo */}
              <input
                type="date"
                value={exactDate}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setDateTo(e.target.value);
                }}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  width: "100%",
                  height: "100%",
                  opacity: 0,
                  cursor: "pointer",
                  colorScheme: "dark",
                }}
              />
            </div>
          );
        })()}
      </div>

      {/* Lista plana sobre o fundo da página (sem caixa externa) */}
      <section aria-label="Lista de transações">
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-3">
            <p
              className="text-base font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {filtered.length === 0
                ? "Nenhuma transação"
                : `${filtered.length} transaç${
                    filtered.length !== 1 ? "ões" : "ão"
                  }`}
            </p>
            {(activeFilterCount > 0 || search) && (
              <span className="type-meta">
                filtrada{filtered.length !== 1 ? "s" : ""}
              </span>
            )}
          </div>
          {filtered.length > 0 && (
            <div className="hidden md:flex flex-col items-end gap-0.5">
              <div className="flex items-center gap-4">
              <span className="money text-[13px]" style={{ color: "var(--green)" }}>
                +{fmt(filteredMetrics.revenues)}
              </span>
              <span className="money text-[13px]" style={{ color: "var(--red)" }}>
                -{fmt(filteredMetrics.expenses)}
              </span>
              <span
                className="money text-[13px] font-semibold"
                style={{
                  color:
                    filteredMetrics.balance >= 0
                      ? "var(--green)"
                      : "var(--red)",
                }}
              >
                = {fmt(filteredMetrics.balance)}
              </span>
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  background: "var(--yellow-dim)",
                  color: "var(--yellow)",
                }}
              >
                {filteredMetrics.pendingCount} pendente
                {filteredMetrics.pendingCount !== 1 ? "s" : ""}
              </span>
              </div>
              <span className="type-meta">
                totais da lista, sem compras de cartão
              </span>
            </div>
          )}
        </div>

        <div>
          {isInitialLoading ? (
            <LoadingState label="Carregando transações…" />
          ) : filtered.length > 0 ? (
            <TransactionList transactions={filtered} hideSort={false} />
          ) : (
            <EmptyState
              compact
              icon={
                <CiSearch
                  className="h-6 w-6"
                  style={{ color: "var(--text-muted)" }}
                />
              }
              title="Nenhuma transação encontrada"
              description={
                activeFilterCount > 0 || search
                  ? "Tente ajustar os filtros ou limpar a busca."
                  : "Registre sua primeira transação deste mês para começar."
              }
              actionLabel={
                activeFilterCount > 0 || search
                  ? "Limpar filtros"
                  : "Nova transação"
              }
              onAction={
                activeFilterCount > 0 || search
                  ? clearAllFilters
                  : () => setShowForm(true)
              }
            />
          )}
        </div>
      </section>
    </div>
  );
}

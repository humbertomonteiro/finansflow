"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { civilFromDate, toLocalDate } from "@/utils/civilDate";
import { createPortal } from "react-dom";
import { useUser } from "@/app/hooks/useUser";
import { format, isSameDay, isToday, isYesterday, isTomorrow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { TransactionItemList } from "./TransactionItemList";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { resolveSystemKind } from "@/domain/usecases/transaction/systemKind";
import {
  FiArrowUp,
  FiArrowDown,
  FiCheckSquare,
  FiSquare,
  FiX,
  FiCheck,
  FiLoader,
} from "react-icons/fi";
import { MdOutlineSelectAll } from "react-icons/md";

// Helpers puros de exibição (sem estado do componente): fora do
// componente, os useMemo abaixo não dependem de funções recriadas a
// cada render.
const getPaymentIndex = (): number => 0;

const getDisplayDate = (transaction: ITransaction): Date => {
  const idx = getPaymentIndex();
  // Data civil → meia-noite local: agrupar/rotular por dia sem cair
  // no dia anterior em UTC-3 (date-fns trabalha com datas locais).
  if (idx >= 0 && transaction.paymentHistory[idx]) {
    return toLocalDate(transaction.paymentHistory[idx].dueDate);
  }
  return toLocalDate(transaction.dueDate);
};

const getDisplayAmount = (transaction: ITransaction): number => {
  const idx = getPaymentIndex();
  return transaction.paymentHistory[idx]?.amount ?? transaction.amount;
};

const isPaid = (transaction: ITransaction): boolean => {
  const idx = getPaymentIndex();
  return transaction.paymentHistory[idx]?.isPaid ?? false;
};

const formatCurrency = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type SortField = "date" | "amount" | "status";
type SortDir = "asc" | "desc";

interface TransactionsListProps {
  transactions: ITransaction[];
  hideSort?: boolean;
  onRendered?: () => void; // ← novo: chamado após o primeiro render dos grupos
}

export const TransactionList = ({
  transactions,
  hideSort = false,
  onRendered, // ← novo
}: TransactionsListProps) => {
  const { payTransaction } = useUser();

  // ── Ordenação ────────────────────────────────────────────────
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // ── Seleção múltipla ─────────────────────────────────────────
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [isResolvingAll, setIsResolvingAll] = useState(false);
  // Accordion: um item expandido por vez (passada minimalista)
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const toggleExpand = (id: string) =>
    setExpandedId((prev) => (prev === id ? null : id));
  const [resolveResult, setResolveResult] = useState<{
    success: number;
    failed: number;
  } | null>(null);

  // ── Ordenação e agrupamento ──────────────────────────────────
  const sorted = useMemo(() => {
    if (!transactions) return [];
    return [...transactions].sort((a, b) => {
      let cmp = 0;
      if (sortField === "date") {
        cmp = getDisplayDate(a).getTime() - getDisplayDate(b).getTime();
      } else if (sortField === "amount") {
        cmp = getDisplayAmount(a) - getDisplayAmount(b);
      } else if (sortField === "status") {
        cmp = (isPaid(a) ? 1 : 0) - (isPaid(b) ? 1 : 0);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [transactions, sortField, sortDir]);

  const grouped = useMemo(() => {
    const groups: { date: Date; transactions: ITransaction[] }[] = [];
    for (const tx of sorted) {
      const date = getDisplayDate(tx);
      const last = groups[groups.length - 1];
      if (!last || !isSameDay(last.date, date)) {
        groups.push({ date, transactions: [tx] });
      } else {
        last.transactions.push(tx);
      }
    }
    return groups;
  }, [sorted]);

  // ── Notifica a página quando os grupos estão renderizados ────
  // Dispara sempre que `grouped` muda (nova lista ou novo mês).
  // A página usa isso como sinal para executar o scrollIntoView.
  // O callback vai por ref: incluí-lo nas deps dispararia o efeito a
  // cada nova identidade do callback, sem relação com os grupos.
  const onRenderedRef = useRef(onRendered);
  useEffect(() => {
    onRenderedRef.current = onRendered;
  }, [onRendered]);
  useEffect(() => {
    if (grouped.length > 0) onRenderedRef.current?.();
  }, [grouped]);

  const dateLabel = (date: Date): string => {
    if (isToday(date)) return "Hoje";
    if (isYesterday(date)) return "Ontem";
    if (isTomorrow(date)) return "Amanhã";
    return format(date, "EEEE, dd 'de' MMMM", { locale: ptBR });
  };

  // ── Métricas da seleção atual ────────────────────────────────
  const selectionMetrics = useMemo(() => {
    const selected = sorted.filter((tx) => selectedIds.has(tx.id));
    let totalReceitas = 0;
    let totalDespesas = 0;
    let pendentes = 0;
    let jaResolvidos = 0;

    for (const tx of selected) {
      const amt = getDisplayAmount(tx);
      const paid = isPaid(tx);
      if (tx.type === TransactionTypes.DEPOSIT) totalReceitas += amt;
      else totalDespesas += amt;
      if (paid) jaResolvidos++;
      else pendentes++;
    }

    return {
      count: selected.length,
      totalReceitas,
      totalDespesas,
      saldo: totalReceitas - totalDespesas,
      pendentes,
      jaResolvidos,
    };
  }, [selectedIds, sorted]);

  // ── Handlers de seleção ──────────────────────────────────────
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setResolveResult(null);
  };

  const selectAll = () => {
    const allIds = sorted
      .filter((tx) => !resolveSystemKind(tx))
      .filter((tx) => {
        const idx = getPaymentIndex();
        return !(idx === -1 && tx.kind !== TransactionKind.FIXED);
      })
      .map((tx) => tx.id);
    setSelectedIds(new Set(allIds));
    setResolveResult(null);
  };

  const selectUnpaid = () => {
    const unpaidIds = sorted
      .filter((tx) => !isPaid(tx))
      .filter((tx) => {
        const idx = getPaymentIndex();
        return !(idx === -1 && tx.kind !== TransactionKind.FIXED);
      })
      .map((tx) => tx.id);
    setSelectedIds(new Set(unpaidIds));
    setResolveResult(null);
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setResolveResult(null);
  };

  const exitSelectionMode = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
    setResolveResult(null);
  };

  // ── Resolver todos selecionados ──────────────────────────────
  const handleResolveAll = async () => {
    if (selectedIds.size === 0) return;

    const toResolve = sorted.filter((tx) => {
      if (resolveSystemKind(tx)) return false;
      if (!selectedIds.has(tx.id)) return false;
      if (isPaid(tx)) return false;
      const idx = getPaymentIndex();
      if (idx === -1 && tx.kind !== TransactionKind.FIXED) return false;
      return true;
    });

    if (toResolve.length === 0) {
      setResolveResult({ success: 0, failed: 0 });
      return;
    }

    setIsResolvingAll(true);
    setResolveResult(null);

    const results = await Promise.allSettled(
      toResolve.map((tx) => {
        const { year: txYear, month: txMonth } = civilFromDate(tx.dueDate);
        return payTransaction(tx.id, undefined, txYear, txMonth);
      })
    );

    const success = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    setIsResolvingAll(false);
    setResolveResult({ success, failed });
    setSelectedIds(new Set());
  };

  // ── Ordenação UI ─────────────────────────────────────────────
  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const SortButton = ({
    field,
    label,
  }: {
    field: SortField;
    label: string;
  }) => (
    <button
      onClick={() => handleSort(field)}
      className={`flex items-center gap-1 text-[13px] px-3 min-h-[44px] rounded-full transition-all cursor-pointer ${
        sortField === field ? "sort-btn-active" : "sort-btn"
      }`}
    >
      {label}
      {sortField === field &&
        (sortDir === "asc" ? (
          <FiArrowUp className="h-3 w-3" />
        ) : (
          <FiArrowDown className="h-3 w-3" />
        ))}
    </button>
  );

  // ── Empty state ──────────────────────────────────────────────
  if (!transactions || transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-base" style={{ color: "var(--text-secondary)" }}>Nenhuma transação encontrada</p>
        <p className="text-[13px] mt-1" style={{ color: "var(--text-muted)" }}>
          Adicione uma transação pelo botão&nbsp;+
        </p>
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4">
      {/* ── Toolbar superior ─────────────────────────── */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {!hideSort && !isSelecting && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] mr-1" style={{ color: "var(--text-muted)" }}>Ordenar:</span>
            <SortButton field="date" label="Data" />
            <SortButton field="amount" label="Valor" />
            <SortButton field="status" label="Status" />
          </div>
        )}

        {isSelecting && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] font-medium" style={{ color: "var(--accent-light)" }}>
              {selectedIds.size} selecionado{selectedIds.size !== 1 ? "s" : ""}
            </span>
            <button
              onClick={selectAll}
              className="text-[13px] underline underline-offset-2 cursor-pointer transition-colors min-h-[44px] px-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Todos
            </button>
            <button
              onClick={selectUnpaid}
              className="text-[13px] underline underline-offset-2 cursor-pointer transition-colors min-h-[44px] px-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Só pendentes
            </button>
            {selectedIds.size > 0 && (
              <button
                onClick={clearSelection}
                className="text-[13px] underline underline-offset-2 cursor-pointer transition-colors min-h-[44px] px-1"
                style={{ color: "var(--text-muted)" }}
              >
                Limpar
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          aria-pressed={isSelecting}
          onClick={() =>
            isSelecting ? exitSelectionMode() : setIsSelecting(true)
          }
          className="flex items-center gap-1.5 text-[13px] px-3 min-h-[44px] rounded-full transition-all cursor-pointer ml-auto sort-btn"
        >
          {isSelecting ? (
            <>
              <FiX className="h-3 w-3" /> Cancelar
            </>
          ) : (
            <>
              <MdOutlineSelectAll className="h-4 w-4" /> Selecionar
            </>
          )}
        </button>
      </div>

      {/* ── Grupos por dia ───────────────────────────── */}
      <div className="flex flex-col gap-6">
        {grouped.map((group) => {
          const key = format(group.date, "yyyy-MM-dd");
          const totalGroup = group.transactions.reduce((acc, tx) => {
            const amt = getDisplayAmount(tx);
            return acc + (tx.type === TransactionTypes.DEPOSIT ? amt : -amt);
          }, 0);

          const groupIds = group.transactions.map((tx) => tx.id);
          const allGroupSelected =
            groupIds.length > 0 && groupIds.every((id) => selectedIds.has(id));
          const someGroupSelected = groupIds.some((id) => selectedIds.has(id));

          const toggleGroupSelect = () => {
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (allGroupSelected) {
                groupIds.forEach((id) => next.delete(id));
              } else {
                groupIds.forEach((id) => next.add(id));
              }
              return next;
            });
            setResolveResult(null);
          };

          return (
            // ↓ data-date-group adicionado aqui — é o que a página
            //   usa para localizar o grupo e fazer scrollIntoView
            <div key={key} data-date-group={key}>
              {/* Cabeçalho do grupo — faixa com fundo um degrau
                  acima da página e raio de card: a divisão entre
                  dias fica visível de relance ao rolar, sem virar
                  um card (sem sombra, borda sutil). */}
              <div
                className="flex items-center justify-between mb-3 px-4 py-2.5 rounded-xl"
                style={{
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2">
                  {isSelecting && (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allGroupSelected ? true : someGroupSelected ? "mixed" : false}
                      aria-label={`Selecionar transações de ${format(group.date, "d 'de' MMMM", { locale: ptBR })}`}
                      onClick={toggleGroupSelect}
                      className="h-11 w-11 -m-2 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {allGroupSelected ? (
                        <FiCheckSquare
                          className="h-4 w-4"
                          style={{ color: "var(--accent-light)" }}
                        />
                      ) : someGroupSelected ? (
                        <FiCheckSquare
                          className="h-4 w-4"
                          style={{ color: "var(--accent-light)", opacity: 0.6 }}
                        />
                      ) : (
                        <FiSquare
                          className="h-4 w-4"
                          style={{ color: "var(--text-muted)" }}
                        />
                      )}
                    </button>
                  )}
                  <h3 className="text-[15px] font-semibold capitalize" style={{ color: "var(--text-primary)" }}>
                    {dateLabel(group.date)}
                  </h3>
                </div>
                <span
                  className="text-sm font-semibold tabular-nums"
                  style={{ color: totalGroup >= 0 ? "var(--green)" : "var(--red)" }}
                >
                  {totalGroup >= 0 ? "+" : ""}
                  {formatCurrency(Math.abs(totalGroup))}
                </span>
              </div>

              {/* Itens — linhas planas separadas por divisor */}
              <ul className="flex flex-col">
                {group.transactions.map((transaction) => (
                  <TransactionItemList
                    key={`${transaction.id}-${key}`}
                    transaction={
                      transaction as ITransaction & {
                        installmentsNumber?: number;
                      }
                    }
                    index={getPaymentIndex()}
                    isSelecting={isSelecting}
                    isSelected={selectedIds.has(transaction.id)}
                    onSelect={toggleSelect}
                    expanded={expandedId === transaction.id}
                    onToggleExpand={toggleExpand}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* ── Painel flutuante de seleção ───────────────── */}
      {isSelecting &&
        selectedIds.size > 0 &&
        mounted &&
        createPortal(
          <div
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-xl shadow-2xl animate-[fadeIn_0.2s_ease-out]"
            style={{
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-accent)",
              boxShadow: "var(--shadow-elevated)",
            }}
          >
            <div className="px-4 pt-4 pb-3" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <div className="flex items-center justify-between mb-3">
                <span className="type-label" style={{ color: "var(--text-muted)" }}>
                  {selectionMetrics.count} transaç
                  {selectionMetrics.count !== 1 ? "ões" : "ão"} selecionada
                  {selectionMetrics.count !== 1 ? "s" : ""}
                </span>
                <button
                  type="button"
                  aria-label="Sair do modo de seleção"
                  onClick={exitSelectionMode}
                  className="h-11 w-11 -m-2 flex items-center justify-center transition-colors cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  <FiX className="h-4 w-4" aria-hidden />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="type-label mb-0.5">
                    Receitas
                  </p>
                  <p className="text-sm font-semibold" style={{ color: "var(--green)" }}>
                    +{formatCurrency(selectionMetrics.totalReceitas)}
                  </p>
                </div>
                <div>
                  <p className="type-label mb-0.5">
                    Despesas
                  </p>
                  <p className="text-sm font-semibold" style={{ color: "var(--red)" }}>
                    -{formatCurrency(selectionMetrics.totalDespesas)}
                  </p>
                </div>
                <div>
                  <p className="type-label mb-0.5">
                    Resultado
                  </p>
                  <p
                    className="text-sm font-semibold"
                    style={{ color: selectionMetrics.saldo >= 0 ? "var(--green)" : "var(--red)" }}
                  >
                    {selectionMetrics.saldo >= 0 ? "+" : ""}
                    {formatCurrency(selectionMetrics.saldo)}
                  </p>
                </div>
              </div>

              {selectionMetrics.pendentes > 0 && (
                <p className="text-center text-[13px] mt-2" style={{ color: "var(--text-muted)" }}>
                  {selectionMetrics.pendentes} pendente
                  {selectionMetrics.pendentes !== 1 ? "s" : ""}
                  {selectionMetrics.jaResolvidos > 0
                    ? ` · ${selectionMetrics.jaResolvidos} já resolvida${
                        selectionMetrics.jaResolvidos !== 1 ? "s" : ""
                      }`
                    : ""}
                </p>
              )}
              {selectionMetrics.pendentes === 0 &&
                selectionMetrics.jaResolvidos > 0 && (
                  <p className="text-center text-[13px] mt-2" style={{ color: "var(--green)" }}>
                    Todas já resolvidas ✓
                  </p>
                )}
            </div>

            {resolveResult && (
              <div
                className="px-4 py-2 text-[13px] text-center"
                style={{ color: resolveResult.failed > 0 ? "var(--yellow)" : "var(--green)" }}
              >
                {resolveResult.success > 0 &&
                  `✓ ${resolveResult.success} resolvida${
                    resolveResult.success !== 1 ? "s" : ""
                  }`}
                {resolveResult.failed > 0 &&
                  ` · ${resolveResult.failed} falharam`}
              </div>
            )}

            <div className="px-4 py-3">
              <button
                onClick={handleResolveAll}
                disabled={isResolvingAll || selectionMetrics.pendentes === 0}
                className={`w-full h-10 rounded-md flex items-center justify-center gap-2
                font-semibold text-sm transition-all cursor-pointer
                disabled:opacity-40 disabled:cursor-not-allowed
                ${selectionMetrics.pendentes > 0 ? "btn-paid" : "btn-neutral"}`}
              >
                {isResolvingAll ? (
                  <>
                    <FiLoader className="h-4 w-4 animate-spin" /> Resolvendo{" "}
                    {selectionMetrics.pendentes}...
                  </>
                ) : (
                  <>
                    <FiCheck className="h-4 w-4" /> Resolver{" "}
                    {selectionMetrics.pendentes > 0
                      ? `${selectionMetrics.pendentes} pendente${
                          selectionMetrics.pendentes !== 1 ? "s" : ""
                        }`
                      : "selecionadas"}
                  </>
                )}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

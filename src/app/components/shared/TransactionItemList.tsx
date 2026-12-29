"use client";

import { useState, useRef } from "react";
import {
  civilFromDate,
  formatCivilDate,
  formatCivilMonthYear,
  todayCivil,
} from "@/utils/civilDate";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { useUser } from "@/app/hooks/useUser";
import Link from "next/link";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionDetails } from "./TransactionDetails";
import { resolveSystemKind } from "@/domain/usecases/transaction/systemKind";
import { Modal } from "./Modal";
import { ConfirmDialog } from "./ConfirmDialog";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import {
  installmentProgress,
  recurrenceMarker,
  transactionMetaParts,
} from "@/utils/transactionMeta";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { FiCheck, FiTrash } from "react-icons/fi";

interface TransactionItemListProps {
  transaction: (ITransaction & { installmentsNumber?: number }) | null;
  index: number;
  /** Modo seleção ativo na lista pai */
  isSelecting?: boolean;
  /** Este item está selecionado */
  isSelected?: boolean;
  /** Callback ao clicar no checkbox/card durante seleção */
  onSelect?: (id: string) => void;
  /** Accordion controlado pela lista (um aberto por vez) */
  expanded?: boolean;
  onToggleExpand?: (id: string) => void;
}

export const TransactionItemList = ({
  transaction,
  index = -1,
  isSelecting = false,
  isSelected = false,
  onSelect,
  expanded,
  onToggleExpand,
}: TransactionItemListProps) => {
  const { categories, accounts, creditCards, payTransaction, removeTransaction } =
    useUser();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [localExpanded, setLocalExpanded] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [showAccountPicker, setShowAccountPicker] = useState(false);
  const [pickerAccountId, setPickerAccountId] = useState<string>("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Swipe state
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeAction, setSwipeAction] = useState<"pay" | "delete" | null>(null);

  if (!transaction) return null;

  const isExpanded = expanded ?? localExpanded;
  const toggleExpand = () => {
    if (onToggleExpand) onToggleExpand(transaction.id);
    else setLocalExpanded((p) => !p);
  };

  const payment =
    transaction.paymentHistory[index] ?? transaction.paymentHistory[0];
  const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
  const isTransfer = transaction.type === TransactionTypes.TRANSFER;
  const isFixed = transaction.kind === TransactionKind.FIXED;
  const isInstallment = transaction.kind === TransactionKind.INSTALLMENT;
  const isCardPurchase = !!transaction.creditCardId;
  const displayAmount = payment?.amount ?? transaction.amount;
  const progress = installmentProgress(transaction);
  const marker = recurrenceMarker(transaction);

  // Extrai o ano/mês da dueDate da transação (já é a data da ocorrência específica
  // após processamento pelo FilteredTransactionsListUsecase ou getTransactionsUpToToday).
  const txDueDate = transaction.dueDate;
  const { year: txYear, month: txMonth } = civilFromDate(txDueDate);

  const daysToDue = Math.round(
    (transaction.dueDate.getTime() - todayCivil().getTime()) / 86_400_000
  );
  const isOverdue = !payment?.isPaid && daysToDue < 0;
  const isNearby = !payment?.isPaid && daysToDue >= 0 && daysToDue <= 10;

  const systemKind = resolveSystemKind(transaction);
  const getCategoryName = (id: string) =>
    systemKind
      ? "Sistema"
      : categories?.find((c) => c.id === id)?.name ?? "Sem categoria";
  const getAccountName = (id: string) =>
    accounts?.find((a) => a.id === id)?.name ?? "Sem conta";
  const getCardName = (id: string) =>
    creditCards?.find((c) => c.id === id)?.name ?? "Cartão";
  const formatCurrency = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // ── Linha de metadados (categoria + marcador, sem conta) ──
  // Derivação única em @/utils/transactionMeta: cobre kind, legado sem
  // installmentsCount e ocorrência sem installmentsNumber. A conta
  // continua no detalhe expandido.
  const metaParts = transactionMetaParts(
    transaction,
    getCategoryName(transaction.categoryId)
  );

  // ── Status (ponto + rótulo textual: nunca só cor) ──────────
  const status = payment?.isPaid
    ? {
        color: "var(--green)",
        label: systemKind
          ? "Resolvido"
          : isDeposit
          ? "Recebido"
          : isTransfer
          ? "Transferido"
          : "Pago",
      }
    : isCardPurchase
    ? { color: "var(--accent-light)", label: "Compra de cartão" }
    : isOverdue
    ? { color: "var(--red)", label: "Atrasado" }
    : isNearby
    ? { color: "var(--yellow)", label: "Vence em breve" }
    : { color: "var(--text-disabled)", label: "Pendente" };

  const dueNotice = isCardPurchase || payment?.isPaid
    ? null
    : isOverdue
    ? `Atrasado há ${Math.abs(daysToDue)} dia${Math.abs(daysToDue) !== 1 ? "s" : ""}`
    : daysToDue === 0
    ? "Vence hoje"
    : daysToDue === 1
    ? "Vence amanhã"
    : isNearby
    ? `Vence em ${daysToDue} dias`
    : null;

  // ── Handlers ──────────────────────────────────────────────
  const handleRowClick = () => {
    if (isSelecting) {
      onSelect?.(transaction.id);
    } else {
      toggleExpand();
    }
  };

  const handlePay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSelecting) return;
    if (index === -1 && !isFixed) return;
    // Se já está pago, desfaz diretamente (sem seletor)
    if (payment?.isPaid) {
      setIsPaying(true);
      payTransaction(transaction.id, undefined, txYear, txMonth).finally(() => setIsPaying(false));
      return;
    }
    // Se há mais de uma conta, abre o seletor
    if (accounts && accounts.length > 1) {
      setPickerAccountId(transaction.accountId ?? "");
      setShowAccountPicker(true);
    } else {
      setIsPaying(true);
      payTransaction(transaction.id, undefined, txYear, txMonth).finally(() => setIsPaying(false));
    }
  };

  const handleConfirmPay = async () => {
    setShowAccountPicker(false);
    setIsPaying(true);
    try {
      await payTransaction(
        transaction.id,
        pickerAccountId || transaction.accountId,
        txYear,
        txMonth
      );
    } finally {
      setIsPaying(false);
    }
  };

  // ── Swipe (desativado em modo seleção) ────────────────────
  const SWIPE_THRESHOLD = 72;

  const onTouchStart = (e: React.TouchEvent) => {
    if (isSelecting) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    setSwipeAction(null);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (
      isSelecting ||
      touchStartX.current === null ||
      touchStartY.current === null
    )
      return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (Math.abs(dy) > Math.abs(dx)) return;
    const clamped = Math.max(-120, Math.min(120, dx));
    setSwipeOffset(clamped);
    if (clamped > SWIPE_THRESHOLD) setSwipeAction("pay");
    else if (clamped < -SWIPE_THRESHOLD) setSwipeAction("delete");
    else setSwipeAction(null);
  };

  const onTouchEnd = async () => {
    if (isSelecting) return;
    if (
      swipeAction === "pay" &&
      (index !== -1 || isFixed) &&
      !transaction.creditCardId
    ) {
      setIsPaying(true);
      try {
        await payTransaction(transaction.id, undefined, txYear, txMonth);
      } finally {
        setIsPaying(false);
      }
    } else if (swipeAction === "delete") {
      setConfirmingDelete(true);
    }
    setSwipeOffset(0);
    setSwipeAction(null);
    touchStartX.current = null;
    touchStartY.current = null;
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await removeTransaction(
        transaction.id,
        isFixed || isInstallment
          ? TransactionRemovalScope.CURRENT_MONTH
          : TransactionRemovalScope.ALL,
        txYear,
        txMonth
      );
      setConfirmingDelete(false);
    } catch {
      // O erro já vira toast no contexto; mantém o diálogo aberto.
    } finally {
      setDeleting(false);
    }
  };

  // Ordem pensada para a grade de duas colunas: na transferência,
  // Origem e Destino caem lado a lado (Tipo|Vencimento, Origem|Destino).
  const detailRows: { label: string; value: string }[] = [
    {
      label: "Tipo",
      value: isCardPurchase
        ? "Compra de cartão"
        : isTransfer
        ? "Transferência"
        : isDeposit
        ? "Receita"
        : "Despesa",
    },
    ...(isTransfer
      ? [
          { label: "Vencimento", value: formatCivilDate(transaction.dueDate) },
          {
            label: "Origem",
            value: getAccountName(transaction.accountId ?? ""),
          },
          {
            label: "Destino",
            value: getAccountName(transaction.targetAccountId ?? ""),
          },
        ]
      : [
          ...(isCardPurchase
            ? [
                {
                  label: "Cartão",
                  value: getCardName(transaction.creditCardId ?? ""),
                },
              ]
            : [
                {
                  label: "Conta",
                  value: getAccountName(transaction.accountId ?? ""),
                },
              ]),
          { label: "Vencimento", value: formatCivilDate(transaction.dueDate) },
        ]),
    ...(payment?.paidAt
      ? [
          {
            label: "Pago em",
            value: format(new Date(payment.paidAt), "dd/MM/yyyy", {
              locale: ptBR,
            }),
          },
        ]
      : []),
    ...(progress
      ? [
          {
            label: "Parcela",
            value: `${progress.current} de ${progress.total}`,
          },
          {
            label: "Total do parcelamento",
            value: formatCurrency(displayAmount * progress.total),
          },
        ]
      : []),
    ...(marker === "fixa"
      ? [{ label: "Recorrência", value: "Fixa mensal" }]
      : []),
  ];

  return (
    <>
      <li
        className="relative overflow-hidden select-none"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        {/* Fundo swipe */}
        {!isSelecting && (
          <div className="absolute inset-0 flex items-stretch pointer-events-none">
            <div
              className={`flex-1 flex items-center justify-start px-5 transition-opacity
              ${
                swipeAction === "pay"
                  ? "bg-green-800 opacity-100"
                  : "bg-green-900/30 opacity-0"
              }`}
            >
              <FiCheck className="h-6 w-6 text-green-300" />
              <span className="ml-2 text-green-300 text-sm font-semibold">
                {payment?.isPaid ? "Desfazer" : "Pagar"}
              </span>
            </div>
            <div
              className={`flex-1 flex items-center justify-end px-5 transition-opacity
              ${
                swipeAction === "delete"
                  ? "bg-red-800 opacity-100"
                  : "bg-red-900/30 opacity-0"
              }`}
            >
              <span className="mr-2 text-red-300 text-sm font-semibold">
                Remover
              </span>
              <FiTrash className="h-5 w-5 text-red-300" />
            </div>
          </div>
        )}

        {/* Linha plana (sem caixa): divisor sutil separa as linhas */}
        <div
          className="relative transition-all duration-150 ease-out"
          style={{
            background: isSelected ? "var(--accent-dim)" : "transparent",
            ...(!isSelecting
              ? { transform: `translateX(${swipeOffset}px)` }
              : {}),
          }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {/* Linha fechada — a própria linha é o alvo de expandir
              (sem botão de seta): role=button com aria-expanded,
              foco visível e Enter/Espaço. O resolver fica separado
              e resolve sem expandir. */}
          <div
            {...(!isSelecting
              ? {
                  role: "button" as const,
                  tabIndex: 0,
                  "aria-expanded": isExpanded,
                  "aria-label": `${isExpanded ? "Recolher" : "Expandir"} detalhes de ${transaction.description || "transação"}`,
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleRowClick();
                    }
                  },
                }
              : {})}
            className="flex items-center gap-3 px-1 py-3.5 min-h-[56px] cursor-pointer rounded-md"
            onClick={handleRowClick}
          >
            {/* Checkbox de seleção OU ponto de status */}
            {isSelecting ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={isSelected}
                aria-label={`Selecionar ${transaction.description || "transação"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleRowClick();
                }}
                className="shrink-0 h-11 w-11 -m-2 rounded-full flex items-center justify-center transition-all duration-150"
              >
                <span
                  className="h-6 w-6 rounded-[6px] border-2 flex items-center justify-center"
                  style={{
                    background: isSelected ? "var(--accent)" : "transparent",
                    borderColor: isSelected
                      ? "var(--accent-light)"
                      : "var(--border-strong)",
                  }}
                >
                  {isSelected && (
                    <FiCheck className="h-4 w-4 text-white" aria-hidden />
                  )}
                </span>
              </button>
            ) : (
              <span
                role="img"
                aria-label={status.label}
                title={status.label}
                className="shrink-0 h-2 w-2 rounded-full"
                style={{ background: status.color }}
              />
            )}

            {/* Descrição + metadados discretos */}
            <div className="flex-1 min-w-0">
              <p
                className="text-base font-semibold truncate leading-snug"
                style={{ color: "var(--text-primary)" }}
              >
                {transaction.description || "Sem descrição"}
              </p>
              <p className="type-meta flex flex-wrap items-baseline gap-x-1.5 leading-snug">
                {metaParts.map((part, i) => (
                  <span key={i} className="flex items-baseline gap-x-1.5">
                    {i > 0 && (
                      <span aria-hidden style={{ color: "var(--text-muted)" }}>
                        |
                      </span>
                    )}
                    <span className="whitespace-nowrap">{part}</span>
                  </span>
                ))}
              </p>
            </div>

            {/* Valor */}
            <p
              className="shrink-0 text-[17px] font-semibold tabular-nums"
              style={{
                color: isTransfer
                  ? "var(--accent-light)"
                  : isDeposit
                  ? "var(--green)"
                  : "var(--red)",
              }}
            >
              {isTransfer ? "" : isDeposit ? "+" : "-"}
              {formatCurrency(displayAmount)}
            </p>

            {/* Resolver — compras de cartão não têm (paga-se a fatura) */}
            {!isSelecting && !isCardPurchase && !systemKind && (
              <button
                type="button"
                onClick={handlePay}
                disabled={(index === -1 && !isFixed) || isPaying}
                aria-pressed={!!payment?.isPaid}
                aria-label={
                  payment?.isPaid
                    ? "Desfazer pagamento"
                    : isDeposit
                    ? "Marcar como recebida"
                    : isTransfer
                    ? "Marcar como transferida"
                    : "Marcar como paga"
                }
                className={`shrink-0 h-11 w-11 rounded-full flex items-center justify-center
                  transition-all duration-200 cursor-pointer border-2
                  disabled:opacity-30 disabled:cursor-not-allowed
                  ${isPaying ? "animate-pulse" : ""}`}
                style={
                  payment?.isPaid
                    ? {
                        background: "var(--green)",
                        borderColor: "var(--green)",
                        color: "var(--on-green)",
                      }
                    : {
                        background: "transparent",
                        borderColor: "var(--border-strong)",
                        color: "var(--text-muted)",
                      }
                }
              >
                <FiCheck className="h-5 w-5" aria-hidden />
              </button>
            )}
          </div>

          {/* Área expandida — espaço de verdade: descrição completa,
              tipo, conta e os demais detalhes em linhas rótulo/valor */}
          {isExpanded && !isSelecting && (
            <div className="px-1 pb-5 pt-2 animate-[fadeIn_0.15s_ease-out]">
              <div className="max-w-xl flex flex-col gap-4 pl-5">
                {dueNotice && (
                  <p
                    className="text-[13px] font-medium"
                    style={{
                      color: isOverdue ? "var(--red)" : "var(--yellow)",
                    }}
                  >
                    {dueNotice}
                  </p>
                )}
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
                    {transaction.description || "Sem descrição"}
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
                {systemKind && (
                  <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                    Lançamento de sistema: explica o saldo da conta e já
                    nasce resolvido. Não entra em receitas, despesas nem
                    gastos por categoria.
                  </p>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  {!systemKind && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsModalOpen(true);
                      }}
                      className="button button-ghost min-h-[44px]"
                    >
                      Editar
                    </button>
                  )}
                  {isCardPurchase && (
                    <Link
                      href="/credit-cards"
                      onClick={(e) => e.stopPropagation()}
                      className="button button-ghost min-h-[44px]"
                    >
                      Ver cartão
                    </Link>
                  )}
                  {!systemKind && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmingDelete(true);
                      }}
                      className="button min-h-[44px]"
                      style={{
                        background: "var(--red-dim)",
                        color: "var(--red)",
                        border: "1px solid var(--red-border)",
                      }}
                    >
                      Apagar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </li>

      {isModalOpen && (
        <TransactionDetails
          transaction={transaction}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
        />
      )}

      {showAccountPicker && (
        <Modal
          title={
            isDeposit
              ? "Em qual conta foi recebido?"
              : "Em qual conta foi pago?"
          }
          onClose={() => setShowAccountPicker(false)}
          maxWidthClass="max-w-sm"
        >
          <div
            role="radiogroup"
            aria-label="Conta do pagamento"
            className="flex flex-col gap-2"
          >
            {accounts?.map((acc) => (
              <button
                key={acc.id}
                type="button"
                role="radio"
                aria-checked={pickerAccountId === acc.id}
                onClick={() => setPickerAccountId(acc.id)}
                className="flex items-center justify-between rounded-md px-4 py-3 transition-all cursor-pointer min-h-[44px]"
                style={{
                  background:
                    pickerAccountId === acc.id
                      ? "var(--accent-dim)"
                      : "var(--bg-overlay)",
                  border: `1px solid ${
                    pickerAccountId === acc.id
                      ? "var(--border-accent)"
                      : "var(--border-subtle)"
                  }`,
                  color:
                    pickerAccountId === acc.id
                      ? "var(--accent-light)"
                      : "var(--text-secondary)",
                }}
              >
                <span className="text-base font-medium">{acc.name}</span>
                <span className="flex items-center gap-2">
                  {acc.id === transaction.accountId && (
                    <span
                      className="text-xs px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--bg-elevated)",
                        color: "var(--text-muted)",
                      }}
                    >
                      cadastrada
                    </span>
                  )}
                  {pickerAccountId === acc.id && (
                    <FiCheck
                      className="h-4 w-4"
                      style={{ color: "var(--accent-light)" }}
                      aria-hidden
                    />
                  )}
                </span>
              </button>
            ))}
          </div>
          <button
            onClick={handleConfirmPay}
            className="button button-primary w-full"
          >
            <FiCheck className="h-4 w-4" aria-hidden />
            Confirmar
          </button>
        </Modal>
      )}

      {confirmingDelete && (
        <ConfirmDialog
          title={`Apagar "${transaction.description}"?`}
          description={
            isFixed || isInstallment ? (
              <>
                Só a ocorrência de{" "}
                {formatCivilMonthYear(txDueDate)} (
                {formatCurrency(displayAmount)}) será apagada; as demais
                continuam. Você poderá desfazer logo em seguida.
              </>
            ) : (
              <>
                A transação de {formatCurrency(displayAmount)} será apagada
                {payment?.isPaid
                  ? " e o valor voltará ao saldo da conta"
                  : ""}
                . Você poderá desfazer logo em seguida.
              </>
            )
          }
          confirmLabel="Apagar"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </>
  );
};

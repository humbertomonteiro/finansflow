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
import { FiArrowRight } from "react-icons/fi";
import { BsCreditCard2Front } from "react-icons/bs";
import { useUser } from "@/app/hooks/useUser";
import Link from "next/link";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionDetails } from "./TransactionDetails";
import { Modal } from "./Modal";
import { ConfirmDialog } from "./ConfirmDialog";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { IoMdArrowDown, IoMdArrowUp } from "react-icons/io";
import { FiCheck, FiX, FiTrash, FiClock, FiChevronDown } from "react-icons/fi";
import { MdRepeat } from "react-icons/md";

interface TransactionItemListProps {
  transaction: (ITransaction & { installmentsNumber?: number }) | null;
  index: number;
  /** Modo seleção ativo na lista pai */
  isSelecting?: boolean;
  /** Este item está selecionado */
  isSelected?: boolean;
  /** Callback ao clicar no checkbox/card durante seleção */
  onSelect?: (id: string) => void;
}

export const TransactionItemList = ({
  transaction,
  index = -1,
  isSelecting = false,
  isSelected = false,
  onSelect,
}: TransactionItemListProps) => {
  const { categories, accounts, payTransaction, removeTransaction } = useUser();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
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

  const payment =
    transaction.paymentHistory[index] ?? transaction.paymentHistory[0];
  const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
  const isTransfer = transaction.type === TransactionTypes.TRANSFER;
  const isFixed = transaction.kind === TransactionKind.FIXED;
  const isInstallment = transaction.kind === TransactionKind.INSTALLMENT;
  const displayAmount = payment?.amount ?? transaction.amount;

  // Extrai o ano/mês da dueDate da transação (já é a data da ocorrência específica
  // após processamento pelo FilteredTransactionsListUsecase ou getTransactionsUpToToday).
  const txDueDate = transaction.dueDate;
  const { year: txYear, month: txMonth } = civilFromDate(txDueDate);

  const daysToDue = Math.round(
    (transaction.dueDate.getTime() - todayCivil().getTime()) / 86_400_000
  );
  const isOverdue = !payment?.isPaid && daysToDue < 0;
  const isNearby = !payment?.isPaid && daysToDue >= 0 && daysToDue <= 10;

  const getCategoryName = (id: string) =>
    categories?.find((c) => c.id === id)?.name ?? "Sem categoria";
  const getAccountName = (id: string) =>
    accounts?.find((a) => a.id === id)?.name ?? "Sem conta";
  const formatCurrency = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // ── Handlers ──────────────────────────────────────────────
  const handleCardClick = () => {
    if (isSelecting) {
      onSelect?.(transaction.id);
    } else {
      setIsExpanded((p) => !p);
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

  // ── Estilos dinâmicos ─────────────────────────────────────
  const cardBorderColor = isSelected
    ? "var(--accent)"
    : isOverdue
    ? "color-mix(in srgb, var(--red) 45%, transparent)"
    : payment?.isPaid
    ? "var(--green-dim)"
    : isNearby
    ? "rgba(245,158,11,0.3)"
    : "var(--border-default)";

  const cardBg = isSelected ? "var(--accent-dim)" : "var(--bg-surface)";

  return (
    <>
      <li
        className="relative overflow-hidden rounded-sm select-none"
        style={{ boxShadow: "var(--shadow-card)" }}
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

        {/* Card principal */}
        <div
          className="relative flex flex-col border rounded-sm transition-all duration-150 ease-out"
          style={{
            borderColor: cardBorderColor,
            background: cardBg,
            ...(!isSelecting
              ? { transform: `translateX(${swipeOffset}px)` }
              : {}),
          }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {/* Linha principal */}
          <div
            className="flex items-center gap-3 p-3 cursor-pointer"
            onClick={handleCardClick}
          >
            {/* Checkbox de seleção OU ícone de tipo */}
            {isSelecting ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={isSelected}
                aria-label={`Selecionar ${transaction.description || "transação"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCardClick();
                }}
                className="shrink-0 h-10 w-10 -m-2 rounded border-2 flex items-center justify-center transition-all duration-150"
                style={{
                  background: isSelected ? "var(--accent)" : "transparent",
                  borderColor: isSelected
                    ? "var(--accent-light)"
                    : "var(--border-strong)",
                }}
              >
                {isSelected && <FiCheck className="h-3 w-3 text-white" aria-hidden />}
              </button>
            ) : (
              <div
                className="shrink-0 rounded-full p-2"
                style={{
                  background: isTransfer
                    ? "var(--accent-dim)"
                    : isDeposit
                    ? "var(--green-dim)"
                    : "var(--red-dim)",
                }}
              >
                {isTransfer ? (
                  <FiArrowRight
                    className="h-4 w-4"
                    style={{ color: "var(--accent-light)" }}
                  />
                ) : isDeposit ? (
                  <IoMdArrowUp
                    className="h-4 w-4"
                    style={{ color: "var(--green)" }}
                  />
                ) : (
                  <IoMdArrowDown
                    className="h-4 w-4"
                    style={{ color: "var(--red)" }}
                  />
                )}
              </div>
            )}

            {/* Descrição + badges */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p
                  className="text-sm font-medium truncate"
                  style={{ color: "var(--text-primary)" }}
                >
                  {transaction.description || "Sem descrição"}
                </p>
              </div>
            </div>

            {/* Valor */}
            <div className="shrink-0 text-right">
              <p
                className="text-sm font-semibold"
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
              {isInstallment && transaction.recurrence.installmentsCount && (
                <p
                  className="text-[0.65rem]"
                  style={{ color: "var(--text-muted)" }}
                >
                  total{" "}
                  {formatCurrency(
                    displayAmount *
                      (transaction.recurrence.installmentsCount ?? 1)
                  )}
                </p>
              )}
            </div>

            {/* Expandir por teclado (UX6): a linha inteira continua
                clicável com o mouse, mas o teclado usa este botão. */}
            {!isSelecting && (
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? "Recolher" : "Expandir"} detalhes de ${transaction.description || "transação"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCardClick();
                }}
                className="shrink-0 h-10 w-10 rounded-full flex items-center justify-center transition-all duration-200 btn-neutral"
              >
                <FiChevronDown
                  className="h-4 w-4"
                  aria-hidden
                  style={{
                    transform: isExpanded ? "rotate(180deg)" : undefined,
                    transition: "transform 0.15s ease",
                  }}
                />
              </button>
            )}

            {/* Botão pagar / link cartão — oculto em modo seleção */}
            {!isSelecting &&
              (transaction.creditCardId ? (
                <Link
                  href="/credit-cards"
                  onClick={(e) => e.stopPropagation()}
                  aria-label="Ver cartão de crédito"
                  className="shrink-0 h-10 w-10 rounded-full flex items-center justify-center transition-all duration-200 btn-neutral"
                >
                  <BsCreditCard2Front className="h-4 w-4" aria-hidden />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handlePay}
                  disabled={(index === -1 && !isFixed) || isPaying}
                  aria-pressed={!!payment?.isPaid}
                  aria-label={
                    payment?.isPaid ? "Desfazer pagamento" : "Marcar como pago"
                  }
                  className={`shrink-0 h-10 w-10 rounded-full flex items-center justify-center
                    transition-all duration-200 cursor-pointer
                    disabled:opacity-30 disabled:cursor-not-allowed
                    ${payment?.isPaid ? "btn-paid" : "btn-neutral"}
                    ${isPaying ? "animate-pulse" : ""}`}
                >
                  {payment?.isPaid ? (
                    <FiCheck className="h-4 w-4" />
                  ) : (
                    <FiX className="h-4 w-4" />
                  )}
                </button>
              ))}
          </div>

          {/* Badges e chips em linha própria de largura total,
              alinhada ao título: nunca disputam espaço com o valor */}
          <div
            className="px-3 pb-3 -mt-1 cursor-pointer"
            onClick={handleCardClick}
          >
            <div className="pl-11 flex flex-col gap-1.5">
              {/* Badges de status na linha dos chips: nunca disputam
                  espaço com o valor à direita */}
              {((isOverdue && !transaction.creditCardId) ||
                (isNearby && !transaction.creditCardId) ||
                transaction.creditCardId ||
                payment?.isPaid) && (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {isOverdue && !transaction.creditCardId && (
                  <span
                    className="shrink-0 text-[0.65rem] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1"
                    style={{
                      background: "var(--red-dim)",
                      color: "var(--red)",
                    }}
                  >
                    <FiClock className="h-2.5 w-2.5" /> Atrasado
                  </span>
                )}
                {isNearby && !transaction.creditCardId && (
                  <span
                    className="shrink-0 text-[0.65rem] px-2 py-0.5 rounded-full font-semibold"
                    style={{
                      background: "var(--yellow-dim)",
                      color: "var(--yellow)",
                    }}
                  >
                    Vence em breve
                  </span>
                )}
                {transaction.creditCardId && (
                  <span
                    className="shrink-0 text-[0.65rem] px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{
                      background: "var(--bg-elevated)",
                      color: "var(--text-muted)",
                    }}
                  >
                    <BsCreditCard2Front className="h-2.5 w-2.5" /> Cartão
                  </span>
                )}
                {payment?.isPaid && (
                  <span
                    className="shrink-0 text-[0.65rem] px-2 py-0.5 rounded-full font-semibold"
                    style={{
                      background: "var(--green-dim)",
                      color: "var(--green)",
                    }}
                  >
                    Pago
                  </span>
                )}
              </div>
              )}
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {isTransfer ? (
                  <span
                    className="text-[0.7rem] px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{
                      background: "var(--accent-dim)",
                      color: "var(--accent-light)",
                    }}
                  >
                    <FiArrowRight className="h-2.5 w-2.5" />
                    {getAccountName(transaction.accountId ?? "")} →{" "}
                    {getAccountName(transaction.targetAccountId ?? "")}
                  </span>
                ) : (
                  <span
                    className="text-[0.7rem] px-2 py-0.5 rounded-full"
                    style={{
                      background: "var(--bg-elevated)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {getCategoryName(transaction.categoryId)}
                  </span>
                )}
                {isFixed && (
                  <span
                    className="text-[0.7rem] px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{
                      background: "var(--accent-dim)",
                      color: "var(--accent-light)",
                    }}
                  >
                    <MdRepeat className="h-2.5 w-2.5" /> Fixo
                  </span>
                )}
                {isInstallment && (
                  <span
                    className="text-[0.7rem] px-2 py-0.5 rounded-full"
                    style={{
                      background: "var(--accent-dim)",
                      color: "var(--accent-light)",
                    }}
                  >
                    {transaction.installmentsNumber}/
                    {transaction.recurrence.installmentsCount}x
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Expand inline — desativado em modo seleção */}
          {isExpanded && !isSelecting && (
            <div
              className="px-4 py-3 flex flex-col gap-2 animate-[fadeIn_0.15s_ease-out]"
              style={{ borderTop: "1px solid var(--border-subtle)" }}
            >
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div>
                  <p
                    className="uppercase tracking-wide text-[0.65rem]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Vencimento
                  </p>
                  <p style={{ color: "var(--text-secondary)" }}>
                    {formatCivilDate(transaction.dueDate)}
                  </p>
                </div>
                {payment?.paidAt && (
                  <div>
                    <p
                      className="uppercase tracking-wide text-[0.65rem]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Pago em
                    </p>
                    <p style={{ color: "var(--text-secondary)" }}>
                      {format(new Date(payment.paidAt), "dd/MM/yyyy", {
                        locale: ptBR,
                      })}
                    </p>
                  </div>
                )}
                {isTransfer ? (
                  <div className="col-span-2">
                    <p
                      className="uppercase tracking-wide text-[0.65rem]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Transferência
                    </p>
                    <p
                      className="flex items-center gap-1"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {getAccountName(transaction.accountId ?? "")}
                      <FiArrowRight
                        className="h-3 w-3 shrink-0"
                        style={{ color: "var(--accent-light)" }}
                      />
                      {getAccountName(transaction.targetAccountId ?? "")}
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <p
                        className="uppercase tracking-wide text-[0.65rem]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Conta
                      </p>
                      <p style={{ color: "var(--text-secondary)" }}>
                        {transaction.creditCardId
                          ? "💳 Cartão"
                          : getAccountName(transaction.accountId ?? "")}
                      </p>
                    </div>
                    <div>
                      <p
                        className="uppercase tracking-wide text-[0.65rem]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Tipo
                      </p>
                      <p style={{ color: "var(--text-secondary)" }}>
                        {isFixed
                          ? "Recorrente"
                          : isInstallment
                          ? "Parcelado"
                          : "Simples"}
                      </p>
                    </div>
                  </>
                )}
                {isInstallment && transaction.recurrence.installmentsCount && (
                  <div>
                    <p
                      className="uppercase tracking-wide text-[0.65rem]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Parcela
                    </p>
                    <p style={{ color: "var(--text-secondary)" }}>
                      {transaction.installmentsNumber} de{" "}
                      {transaction.recurrence.installmentsCount} (
                      {formatCurrency(displayAmount)} / parcela)
                    </p>
                  </div>
                )}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsModalOpen(true);
                }}
                className="mt-1 text-[0.7rem] underline underline-offset-2 text-left transition-opacity hover:opacity-80 cursor-pointer w-fit"
                style={{ color: "var(--accent-light)" }}
              >
                Ver detalhes completos / Editar
              </button>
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
                className="flex items-center justify-between rounded-xl px-4 py-3 transition-all cursor-pointer min-h-[44px]"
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
                <span className="text-sm font-medium">{acc.name}</span>
                <span className="flex items-center gap-2">
                  {acc.id === transaction.accountId && (
                    <span
                      className="text-[0.65rem] px-2 py-0.5 rounded-full"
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

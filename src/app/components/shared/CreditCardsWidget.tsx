"use client";

import { useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { InvoiceCycleSummary } from "@/utils/cardInvoices";
import { fmtCivilDate } from "@/utils/cardBillEntries";
import { PayInvoiceModal } from "@/app/components/shared/PayInvoiceModal";
import { BsCreditCard2Front } from "react-icons/bs";
import { FiArrowRight, FiCheck } from "react-icons/fi";
import Link from "next/link";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ── Cartão no Dashboard (minimalista) ─────────────────────────────────────────
// Só o essencial: nome, fatura atual em destaque com vencimento e
// Pagar quando há algo pagável. Limite, comprometido e demais
// números vivem na página de Cartões (detalhe ao clicar).
function CardMini({
  card,
  onPay,
}: {
  card: ICreditCard;
  onPay: (cycle: InvoiceCycleSummary) => void;
}) {
  const { cardInvoices } = useUser();

  // Fonte única: totais e pago/parcial vêm do resolver.
  const closedSummary = cardInvoices.getLastClosedCycleSummary(card.id);
  const openSummary = cardInvoices.getOpenCycleSummary(card.id);
  const payable = cardInvoices.getPayableCycle(card.id);

  const hasPayable = !!payable && payable.remaining > 0;
  const lastClosedPaid =
    !!closedSummary && closedSummary.total > 0 && closedSummary.remaining <= 0;

  const isOverdue = hasPayable && payable?.status === "overdue";
  const dueSoon =
    hasPayable &&
    !isOverdue &&
    payable !== null &&
    Math.round(
      (payable.dueDate.getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000
    ) <= 5;

  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-4"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderLeft: `3px solid ${card.color}`,
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Nome + alerta discreto */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BsCreditCard2Front
            className="h-5 w-5 shrink-0"
            style={{ color: card.color }}
            aria-hidden
          />
          <p
            className="text-base font-semibold truncate"
            style={{ color: "var(--text-primary)" }}
          >
            {card.name}
          </p>
        </div>
        {(isOverdue || dueSoon) && (
          <span
            className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full"
            style={{
              background: isOverdue ? "var(--red-dim)" : "var(--yellow-dim)",
              color: isOverdue ? "var(--red)" : "var(--yellow)",
            }}
          >
            {isOverdue ? "Fatura vencida" : "Vence em breve"}
          </span>
        )}
      </div>

      {/* Fatura em destaque + ação */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div className="flex flex-col gap-1 min-w-0">
          <p className="type-label">
            {hasPayable ? "Fatura a pagar" : "Fatura atual"}
          </p>
          <p
            className="money text-[28px] leading-none font-semibold"
            style={{
              color: hasPayable ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            {fmt(hasPayable && payable ? payable.remaining : openSummary?.total ?? 0)}
          </p>
          <p className="type-meta">
            {hasPayable && payable ? (
              <>
                {isOverdue ? "venceu" : "vence"} {fmtCivilDate(payable.dueDate)}
                {payable.partiallyPaid
                  ? ` · pago ${fmt(payable.paid)} de ${fmt(payable.total)}`
                  : ""}
              </>
            ) : lastClosedPaid ? (
              <span className="inline-flex items-center gap-1.5">
                <FiCheck
                  className="h-4 w-4 shrink-0"
                  style={{ color: "var(--green)" }}
                  aria-hidden
                />
                última fatura paga
                {openSummary ? ` · vence ${fmtCivilDate(openSummary.dueDate)}` : ""}
              </span>
            ) : openSummary ? (
              <>vence {fmtCivilDate(openSummary.dueDate)}</>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasPayable && payable && (
            <button
              type="button"
              aria-label={`Pagar fatura do cartão ${card.name}`}
              onClick={() => onPay(payable)}
              className="button button-primary min-h-[44px]"
            >
              Pagar
            </button>
          )}
          <Link
            href="/credit-cards"
            aria-label={`Ver detalhes do cartão ${card.name}`}
            className="button button-ghost min-h-[44px]"
          >
            Detalhes
            <FiArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ── Esqueleto de carregamento ─────────────────────────────────────────────────
function CardMiniSkeleton() {
  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-4"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        borderLeft: "3px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div className="skeleton h-5 w-32 rounded-md" />
      <div className="flex flex-col gap-2">
        <div className="skeleton h-3 w-24 rounded-md" />
        <div className="skeleton h-8 w-40 rounded-md" />
        <div className="skeleton h-4 w-28 rounded-md" />
      </div>
    </div>
  );
}

// ── Widget público ─────────────────────────────────────────────────────────────
export function CreditCardsWidget() {
  const { creditCards } = useUser();
  const [paying, setPaying] = useState<{
    card: ICreditCard;
    cycle: InvoiceCycleSummary;
  } | null>(null);

  if (creditCards === null) {
    return (
      <div className="flex flex-col gap-3">
        <h2
          className="text-base font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          Cartões de crédito
        </h2>
        <CardMiniSkeleton />
      </div>
    );
  }

  if (creditCards.length === 0) return null;

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2
            className="text-base font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            Cartões de crédito
          </h2>
          <Link
            href="/credit-cards"
            className="flex items-center gap-1 text-[13px] font-medium min-h-[44px] px-2 -mr-2 transition-all"
            style={{ color: "var(--accent-light)" }}
          >
            Gerenciar
            <FiArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="flex flex-col gap-3">
          {creditCards.map((card) => (
            <CardMini
              key={card.id}
              card={card}
              onPay={(cycle) => setPaying({ card, cycle })}
            />
          ))}
        </div>
      </div>

      {paying && (
        <PayInvoiceModal
          card={paying.card}
          cycle={paying.cycle}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}

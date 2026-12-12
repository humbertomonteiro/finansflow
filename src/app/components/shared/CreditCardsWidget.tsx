"use client";

import { useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { InvoiceCycleSummary } from "@/utils/cardInvoices";
import { committedForCard, fmtCivilDate } from "@/utils/cardBillEntries";
import { PayInvoiceModal } from "@/app/components/shared/PayInvoiceModal";
import { BsCreditCard2Front } from "react-icons/bs";
import { FiArrowRight, FiCheck } from "react-icons/fi";
import Link from "next/link";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ── Card mini (por cartão) ─────────────────────────────────────────────────────
function CardMini({
  card,
  onPay,
}: {
  card: ICreditCard;
  onPay: (cycle: InvoiceCycleSummary) => void;
}) {
  const { cardInvoices } = useUser();

  // Fonte única: totais, pago/parcial e comprometido vêm do resolver.
  const closedSummary = cardInvoices.getLastClosedCycleSummary(card.id);
  const openSummary = cardInvoices.getOpenCycleSummary(card.id);
  const payable = cardInvoices.getPayableCycle(card.id);
  const totalCommitted = committedForCard(cardInvoices, card.id);

  const available = Math.max(0, card.creditLimit - totalCommitted);
  const usedPct =
    card.creditLimit > 0
      ? Math.min((totalCommitted / card.creditLimit) * 100, 100)
      : 0;
  const barColor =
    usedPct >= 90
      ? "var(--red)"
      : usedPct >= 70
      ? "var(--yellow)"
      : "var(--green)";

  const hasPayable = !!payable && payable.remaining > 0;
  const lastClosedPaid =
    !!closedSummary && closedSummary.total > 0 && closedSummary.remaining <= 0;

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        border: `1px solid ${card.color}22`,
        borderLeft: `3px solid ${card.color}`,
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* ── Cabeçalho ── */}
      <div
        className="flex items-center justify-between px-3 py-2.5"
        style={{
          background: `linear-gradient(90deg, ${card.color}18 0%, transparent 100%)`,
          borderBottom: `1px solid ${card.color}22`,
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <BsCreditCard2Front className="h-3.5 w-3.5 shrink-0" style={{ color: card.color }} />
          <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>
            {card.name}
          </p>
          <span className="text-[10px] shrink-0" style={{ color: "var(--text-disabled)" }}>
            fecha {card.closingDay} · vence {card.dueDay}
          </span>
        </div>
        <Link
          href="/credit-cards"
          className="flex items-center gap-0.5 text-[10px] shrink-0 ml-2 transition-opacity hover:opacity-70"
          style={{ color: "var(--accent-light)" }}
        >
          Ver <FiArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="px-3 py-2.5 flex flex-col gap-2.5">
        {/* ── Limite disponível + barra ── */}
        <div>
          <div className="flex items-baseline justify-between mb-1">
            <div className="flex items-baseline gap-1.5">
              <span
                className="text-base font-bold"
                style={{ color: barColor }}
              >
                {fmt(available)}
              </span>
              <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                disponível
              </span>
            </div>
            <span className="text-[10px]" style={{ color: "var(--text-disabled)" }}>
              de {fmt(card.creditLimit)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`Limite comprometido do cartão ${card.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(usedPct)}
            className="h-1.5 rounded-full overflow-hidden"
            style={{ background: "var(--bg-overlay)" }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${usedPct}%`, background: barColor }}
            />
          </div>
          {totalCommitted > 0 && (
            <p className="text-[10px] mt-0.5" style={{ color: "var(--text-disabled)" }}>
              {usedPct.toFixed(0)}% comprometido · {fmt(totalCommitted)} em aberto
            </p>
          )}
        </div>

        {/* ── Faturas ── */}
        <div
          className="flex flex-col gap-1.5 pt-2"
          style={{ borderTop: `1px solid ${card.color}1a` }}
        >
          {/* Fatura a pagar / última paga */}
          {hasPayable && payable ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <div
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: "var(--red)" }}
                />
                <div className="min-w-0">
                  <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    {fmt(payable.remaining)}
                  </span>
                  <span className="text-[10px] ml-1.5" style={{ color: "var(--text-disabled)" }}>
                    {payable.status === "overdue"
                      ? `vencida ${fmtCivilDate(payable.dueDate)}`
                      : `vence ${fmtCivilDate(payable.dueDate)}`}
                    {payable.partiallyPaid
                      ? ` · pago ${fmt(payable.paid)} de ${fmt(payable.total)}`
                      : ""}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Pagar fatura do cartão ${card.name}`}
                onClick={() => onPay(payable)}
                className="shrink-0 text-[10px] px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer"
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
            lastClosedPaid &&
            closedSummary && (
              <div className="flex items-center gap-1.5 min-w-0">
                <FiCheck className="h-3 w-3 shrink-0" style={{ color: "var(--green)" }} />
                <div className="min-w-0">
                  <span className="text-xs font-medium" style={{ color: "var(--green)" }}>
                    {fmt(closedSummary.total)}
                  </span>
                  <span className="text-[10px] ml-1.5" style={{ color: "var(--text-disabled)" }}>
                    fatura paga
                  </span>
                </div>
              </div>
            )
          )}

          {/* Próxima fatura */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: "var(--text-disabled)" }}
              />
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                {fmt(openSummary?.total ?? 0)}
              </span>
              <span className="text-[10px]" style={{ color: "var(--text-disabled)" }}>
                próxima · vence {openSummary ? fmtCivilDate(openSummary.dueDate) : ""}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Esqueleto de carregamento ─────────────────────────────────────────────────
function CardMiniSkeleton() {
  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        borderLeft: "3px solid var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div
        className="flex items-center justify-between px-3 py-2.5"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <div className="skeleton h-3.5 w-28 rounded-md" />
        <div className="skeleton h-3 w-16 rounded-md" />
      </div>
      <div className="px-3 py-2.5 flex flex-col gap-2.5">
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <div className="skeleton h-4 w-24 rounded-md" />
            <div className="skeleton h-3 w-16 rounded-md" />
          </div>
          <div className="skeleton h-1.5 w-full rounded-full" />
        </div>
        <div
          className="flex flex-col gap-1.5 pt-2"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          <div className="skeleton h-3 w-3/4 rounded-md" />
          <div className="skeleton h-3 w-1/2 rounded-md" />
        </div>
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
        <div className="flex items-center justify-between">
          <p
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            Cartões de crédito
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <CardMiniSkeleton />
        </div>
      </div>
    );
  }

  if (creditCards.length === 0) return null;

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            Cartões de crédito
          </p>
          <Link
            href="/credit-cards"
            className="flex items-center gap-1 text-xs transition-all"
            style={{ color: "var(--accent-light)" }}
          >
            Gerenciar
            <FiArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="flex flex-col gap-2">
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

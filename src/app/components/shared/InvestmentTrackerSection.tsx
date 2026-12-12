"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useUser } from "@/app/hooks/useUser";
import { CalculateInvestmentSummaryUsecase } from "@/domain/usecases/investment/CalculateInvestmentSummaryUsecase";
import { IInvestment } from "@/domain/interfaces/investment/IInvestment";
import { InvestmentEvolutionChart } from "@/app/components/shared/InvestmentEvolutionChart";
import { TagInvestmentModal } from "@/app/components/shared/TagInvestmentModal";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { BsPiggyBank } from "react-icons/bs";
import {
  FiChevronDown,
  FiChevronUp,
  FiEdit2,
  FiTrash2,
  FiTag,
} from "react-icons/fi";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function InvestmentTrackerSection() {
  const { allTransactions, categories, investments, deleteInvestment } =
    useUser();
  const [expandedAssets, setExpandedAssets] = useState<Set<string>>(new Set());
  const [tagging, setTagging] = useState<{
    transactionId: string;
    description: string;
    existing?: IInvestment | null;
  } | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState<{
    investmentId: string;
    description: string;
    assetName?: string;
  } | null>(null);
  const [removing, setRemoving] = useState(false);

  const summary = useMemo(
    () =>
      new CalculateInvestmentSummaryUsecase().execute(
        allTransactions ?? [],
        categories ?? [],
        investments ?? []
      ),
    [allTransactions, categories, investments]
  );

  const toggleAsset = (key: string) => {
    setExpandedAssets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const findInvestment = (investmentId: string | null) =>
    investments?.find((i) => i.id === investmentId) ?? null;

  if (!summary.hasAnyInvestmentTransactions) {
    return (
      <div
        className="p-8 rounded-sm text-center"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-default)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-3"
          style={{
            background: "var(--accent-dim)",
            border: "1px solid var(--border-accent)",
          }}
        >
          <BsPiggyBank className="h-7 w-7" style={{ color: "var(--accent-light)" }} />
        </div>
        <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Nenhum investimento rastreado ainda
        </p>
        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
          Crie uma despesa em uma categoria com &quot;Investimentos&quot; no nome para começar a acompanhar.
        </p>
        <Link
          href="/transactions"
          className="inline-flex items-center gap-1 text-sm mt-3 font-medium"
          style={{ color: "var(--accent-light)" }}
        >
          Adicionar transação →
        </Link>
      </div>
    );
  }

  return (
    <div
      className="rounded-sm p-5 flex flex-col gap-5"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <p
        className="text-xs font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-secondary)" }}
      >
        Meus investimentos
      </p>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Total investido
          </p>
          <p className="money text-lg font-medium" style={{ color: "var(--text-primary)" }}>
            {fmt(summary.totalInvested)}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Valor estimado hoje
          </p>
          <p className="money text-lg font-medium" style={{ color: "var(--green)" }}>
            {fmt(summary.totalCurrentValue)}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Ganho estimado
          </p>
          <p
            className="money text-lg font-medium"
            style={{ color: summary.totalGain >= 0 ? "var(--green)" : "var(--red)" }}
          >
            {fmt(summary.totalGain)} ({summary.totalGainPct.toFixed(1)}%)
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Ativos rastreados
          </p>
          <p className="money text-lg font-medium" style={{ color: "var(--text-primary)" }}>
            {summary.taggedAssetsCount}
          </p>
        </div>
      </div>

      {/* Untagged callout */}
      {summary.untagged.length > 0 && (
        <div
          className="rounded-xl p-4 flex flex-col gap-2"
          style={{
            background: "var(--yellow-dim, rgba(234,179,8,0.1))",
            border: "1px solid var(--yellow)",
          }}
        >
          <p className="text-xs font-semibold" style={{ color: "var(--yellow)" }}>
            Contribuições sem categoria de ativo
          </p>
          {summary.untagged.map((u) => (
            <div key={u.transactionId} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm truncate" style={{ color: "var(--text-primary)" }}>
                  {u.description}
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {u.categoryName} · {fmt(u.totalContributed)}
                </p>
              </div>
              <button
                onClick={() =>
                  setTagging({
                    transactionId: u.transactionId,
                    description: u.description,
                    existing: null,
                  })
                }
                className="shrink-0 flex items-center gap-1 text-xs px-3 py-1.5 rounded-xl font-medium transition-all"
                style={{
                  background: "var(--accent-dim)",
                  color: "var(--accent-light)",
                  border: "1px solid var(--border-accent)",
                }}
              >
                <FiTag className="h-3 w-3" />
                Classificar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Per-asset breakdown */}
      {summary.assets.length > 0 && (
        <div className="flex flex-col gap-2">
          {summary.assets.map((asset) => {
            const expanded = expandedAssets.has(asset.assetKey);
            return (
              <div
                key={asset.assetKey}
                className="rounded-xl overflow-hidden"
                style={{
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-label={`${expanded ? "Recolher" : "Expandir"} detalhes de ${asset.assetName}`}
                  onClick={() => toggleAsset(asset.assetKey)}
                  className="w-full flex items-center justify-between px-4 py-3"
                >
                  <div className="text-left">
                    <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {asset.assetName}
                    </p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      {fmt(asset.totalInvested)} investido · {asset.weightedRate.toFixed(1)}% a.a.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-semibold" style={{ color: "var(--green)" }}>
                        {fmt(asset.currentValue)}
                      </p>
                      <p
                        className="text-xs"
                        style={{ color: asset.gain >= 0 ? "var(--green)" : "var(--red)" }}
                      >
                        {asset.gain >= 0 ? "+" : ""}
                        {fmt(asset.gain)} ({asset.gainPct.toFixed(1)}%)
                      </p>
                    </div>
                    {expanded ? (
                      <FiChevronUp className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                    ) : (
                      <FiChevronDown className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div
                    className="px-4 pb-3 flex flex-col gap-0"
                    style={{ borderTop: "1px solid var(--border-subtle)" }}
                  >
                    {asset.contributions.map((c, i) => (
                      <div
                        key={`${c.transactionId}-${i}`}
                        className="flex items-center justify-between py-2.5 border-b last:border-b-0"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <div className="min-w-0">
                          <p className="text-sm truncate" style={{ color: "var(--text-primary)" }}>
                            {c.description}
                          </p>
                          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                            {c.eventDate.toLocaleDateString("pt-BR")} · {fmt(c.amount)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Editar classificação de ${c.description}`}
                            onClick={() =>
                              setTagging({
                                transactionId: c.transactionId,
                                description: c.description,
                                existing: findInvestment(c.investmentId),
                              })
                            }
                            className="w-10 h-10 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
                            style={{ background: "var(--bg-overlay)" }}
                            title="Editar"
                          >
                            <FiEdit2 className="h-3 w-3" style={{ color: "var(--text-muted)" }} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover classificação de ${c.description}`}
                            onClick={() =>
                              c.investmentId &&
                              setConfirmingRemoval({
                                investmentId: c.investmentId,
                                description: c.description,
                                assetName: findInvestment(c.investmentId)
                                  ?.assetName,
                              })
                            }
                            className="w-10 h-10 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity"
                            style={{ background: "var(--red-dim)" }}
                            title="Remover classificação"
                          >
                            <FiTrash2 className="h-3 w-3" style={{ color: "var(--red)" }} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Evolution chart */}
      {summary.evolution.length > 0 && (
        <div className="h-[280px]">
          <p
            className="text-xs font-semibold uppercase tracking-wider mb-3"
            style={{ color: "var(--text-muted)" }}
          >
            Evolução
          </p>
          <div className="h-[240px]">
            <InvestmentEvolutionChart
              data={{
                labels: summary.evolution.map((e) => e.label),
                principal: summary.evolution.map((e) => e.principal),
                projectedValue: summary.evolution.map((e) => e.projectedValue),
              }}
            />
          </div>
        </div>
      )}

      {tagging && (
        <TagInvestmentModal
          transactionId={tagging.transactionId}
          transactionDescription={tagging.description}
          existing={tagging.existing}
          onClose={() => setTagging(null)}
        />
      )}

      {confirmingRemoval && (
        <ConfirmDialog
          title={`Remover a classificação de "${confirmingRemoval.description}"?`}
          description={
            <>
              A etiqueta de investimento
              {confirmingRemoval.assetName
                ? ` (${confirmingRemoval.assetName})`
                : ""}{" "}
              será removida. A transação continua existindo normalmente.
            </>
          }
          confirmLabel="Remover classificação"
          loading={removing}
          onConfirm={async () => {
            setRemoving(true);
            try {
              await deleteInvestment(confirmingRemoval.investmentId);
              setConfirmingRemoval(null);
            } catch {
              // O erro já vira toast no contexto.
            } finally {
              setRemoving(false);
            }
          }}
          onCancel={() => setConfirmingRemoval(null)}
        />
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { IInvestment } from "@/domain/interfaces/investment/IInvestment";
import { FiX } from "react-icons/fi";

export function TagInvestmentModal({
  transactionId,
  transactionDescription,
  existing,
  onClose,
}: {
  transactionId: string;
  transactionDescription: string;
  existing?: IInvestment | null;
  onClose: () => void;
}) {
  const { addInvestment, updateInvestment, deleteInvestment } = useUser();
  const [assetName, setAssetName] = useState(existing?.assetName ?? "");
  const [interestRate, setInterestRate] = useState(
    existing ? String(existing.interestRate) : ""
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!assetName.trim() || assetName.trim().length < 2) {
      setError("Nome do ativo deve ter ao menos 2 caracteres.");
      return;
    }
    const rate = Number(interestRate.replace(",", "."));
    if (isNaN(rate) || rate < 0) {
      setError("Informe uma taxa de juros válida.");
      return;
    }
    setLoading(true);
    try {
      if (existing) {
        await updateInvestment(existing.id, {
          assetName: assetName.trim(),
          interestRate: rate,
        });
      } else {
        await addInvestment(transactionId, assetName.trim(), rate);
      }
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao salvar classificação.");
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async () => {
    if (!existing) return;
    setLoading(true);
    try {
      await deleteInvestment(existing.id);
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : undefined) ?? "Erro ao remover classificação.");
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
            {existing ? "Editar classificação" : "Classificar investimento"}
          </p>
          <button onClick={onClose}>
            <FiX className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
          </button>
        </div>

        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          {transactionDescription}
        </p>

        <div className="flex flex-col gap-3">
          <div>
            <label className="text-xs mb-1 block" style={{ color: "var(--text-muted)" }}>
              Onde está investido
            </label>
            <input
              className="input w-full"
              placeholder="Ex: Tesouro Selic, CDB Nubank..."
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs mb-1 block" style={{ color: "var(--text-muted)" }}>
              Taxa de juros (% a.a.)
            </label>
            <input
              className="input w-full"
              placeholder="12"
              value={interestRate}
              onChange={(e) => setInterestRate(e.target.value)}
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
          {loading ? "Salvando..." : "Salvar"}
        </button>

        {existing && (
          <button
            onClick={handleRemove}
            disabled={loading}
            className="text-xs text-center"
            style={{ color: "var(--red)" }}
          >
            Remover classificação
          </button>
        )}
      </div>
    </div>
  );
}

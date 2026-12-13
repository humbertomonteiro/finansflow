"use client";

import { useState } from "react";
import { useUser } from "@/app/hooks/useUser";
import { IInvestment } from "@/domain/interfaces/investment/IInvestment";
import { Modal } from "./Modal";
import { ConfirmDialog } from "./ConfirmDialog";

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
  const [confirmingRemove, setConfirmingRemove] = useState(false);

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
    <Modal
      title={existing ? "Editar classificação" : "Classificar investimento"}
      onClose={onClose}
      maxWidthClass="max-w-sm"
    >
        <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
          {transactionDescription}
        </p>

        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="tag-investment-asset" className="text-[13px] mb-1 block" style={{ color: "var(--text-muted)" }}>
              Onde está investido
            </label>
            <input
              id="tag-investment-asset"
              className="input w-full"
              placeholder="Ex: Tesouro Selic, CDB Nubank..."
              value={assetName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "tag-investment-error" : undefined}
              onChange={(e) => setAssetName(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="tag-investment-rate" className="text-[13px] mb-1 block" style={{ color: "var(--text-muted)" }}>
              Taxa de juros (% a.a.)
            </label>
            <input
              id="tag-investment-rate"
              className="input w-full"
              inputMode="decimal"
              placeholder="12"
              value={interestRate}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "tag-investment-error" : undefined}
              onChange={(e) => setInterestRate(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p id="tag-investment-error" role="alert" className="text-[13px]" style={{ color: "var(--red)" }}>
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
            onClick={() => setConfirmingRemove(true)}
            disabled={loading}
            className="text-[13px] text-center min-h-[44px]"
            style={{ color: "var(--red)" }}
          >
            Remover classificação
          </button>
        )}

        {confirmingRemove && existing && (
          <ConfirmDialog
            title={`Remover a classificação de "${transactionDescription}"?`}
            description={
              <>
                A etiqueta de investimento ({existing.assetName}) será
                removida. A transação continua existindo normalmente.
              </>
            }
            confirmLabel="Remover classificação"
            loading={loading}
            onConfirm={handleRemove}
            onCancel={() => setConfirmingRemove(false)}
          />
        )}
    </Modal>
  );
}

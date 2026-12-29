"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";

/**
 * Confirmação acessível para ações destrutivas/irreversíveis
 * (Etapa 3, PR B), no lugar do `confirm()` nativo:
 *
 * - `role="alertdialog"` com título nomeando o item e descrição
 *   das consequências (`aria-describedby`).
 * - Foco inicial no **Cancelar** (o botão seguro é o primeiro do
 *   DOM e o `useFocusTrap` foca o primeiro focável); Tab circula,
 *   Esc e clique no fundo cancelam sem executar nada.
 * - Enquanto a ação roda (`loading`), os botões desabilitam e o
 *   diálogo não fecha por Esc/fundo.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancelar",
  destructive = true,
  loading = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  /** Bloqueia a confirmação (ex.: regra de negócio impede a ação). */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useFocusTrap(dialogRef, () => {
    if (!loading) onCancel();
  });

  // Portal para o body: sem isso, ancestrais com transform (ex.: o
  // card do swipe) criam contexto de empilhamento e a barra
  // inferior mobile cobre o diálogo.
  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl p-6 outline-none"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id={titleId}
          className="text-base font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          {title}
        </h2>
        {description && (
          <div
            id={descriptionId}
            className="text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {description}
          </div>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-10 rounded-md px-4 text-sm font-medium disabled:opacity-60"
            style={{
              background: "var(--bg-overlay)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
            className="min-h-10 rounded-md px-4 text-sm font-semibold text-white disabled:opacity-60"
            style={{
              background: destructive ? "#b91c1c" : "var(--accent)",
            }}
          >
            {loading ? "Aguarde…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";

/**
 * Diálogo modal acessível (UX2): foco preso via `useFocusTrap`,
 * Esc/clique no fundo fecham, `role="dialog"` + `aria-modal` +
 * `aria-labelledby` para o título.
 */
export function Modal({
  title,
  onClose,
  children,
  maxWidthClass = "max-w-md",
  labelledBy,
}: {
  /** Título visível do diálogo (vira o nome acessível). */
  title?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
  /** Id externo do título, quando o título é renderizado pelo filho. */
  labelledBy?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(dialogRef, onClose);

  // Portal para o body: ancestrais com transform (ex.: card do
  // swipe) criariam contexto de empilhamento e a barra inferior
  // mobile cobriria o diálogo (achado do PR B).
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} rounded-2xl p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto overflow-x-clip [&>*]:min-w-0 outline-none`}
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between">
            <h2
              id={titleId}
              className="text-base font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-11 w-11 items-center justify-center rounded-md"
              style={{ color: "var(--text-secondary)" }}
            >
              <FiX className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}

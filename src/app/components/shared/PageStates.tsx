"use client";

import Link from "next/link";
import { FiAlertCircle, FiLoader } from "react-icons/fi";

/**
 * Estados de página compartilhados (Etapa 3, PR C): uma única
 * linguagem visual para carregando / vazio / erro em todas as telas,
 * seguindo o padrão da página de Cartões — ícone, título curto,
 * explicação com o próximo passo e, quando existe, uma ação.
 */

export function LoadingState({ label = "Carregando…" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 py-16"
    >
      <FiLoader
        className="h-6 w-6 animate-spin"
        style={{ color: "var(--accent-light)" }}
        aria-hidden
      />
      <p className="text-base" style={{ color: "var(--text-secondary)" }}>
        {label}
      </p>
    </div>
  );
}

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  /** Versão enxuta para listas dentro de painéis (sem card próprio). */
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
  compact = false,
}: EmptyStateProps) {
  const action = actionLabel ? (
    actionHref ? (
      <Link
        href={actionHref}
        className="button button-primary mt-1 inline-flex min-h-10 items-center"
      >
        {actionLabel}
      </Link>
    ) : (
      <button
        type="button"
        onClick={onAction}
        className="button button-primary mt-1 inline-flex min-h-10 items-center"
      >
        {actionLabel}
      </button>
    )
  ) : null;

  return (
    <div
      className={
        compact
          ? "flex flex-col items-center justify-center gap-2 py-6 text-center"
          : "flex flex-col items-center justify-center gap-3 rounded-sm px-6 py-14 text-center"
      }
      style={
        compact
          ? undefined
          : {
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              boxShadow: "var(--shadow-card)",
            }
      }
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-2xl"
        style={{ background: "var(--bg-overlay)" }}
        aria-hidden
      >
        {icon}
      </div>
      <p
        className="text-base font-semibold"
        style={{ color: "var(--text-primary)" }}
      >
        {title}
      </p>
      {description && (
        <p
          className="max-w-sm text-sm"
          style={{ color: "var(--text-muted)" }}
        >
          {description}
        </p>
      )}
      {action}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-sm px-6 py-14 text-center"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-2xl"
        style={{ background: "var(--red-dim)" }}
        aria-hidden
      >
        <FiAlertCircle className="h-6 w-6" style={{ color: "var(--red)" }} />
      </div>
      <p
        className="text-base font-semibold"
        style={{ color: "var(--text-primary)" }}
      >
        Algo não carregou
      </p>
      <p className="max-w-sm text-sm" style={{ color: "var(--text-muted)" }}>
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="button button-primary mt-1 inline-flex min-h-10 items-center"
        >
          Tentar novamente
        </button>
      )}
    </div>
  );
}

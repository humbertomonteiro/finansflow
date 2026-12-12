/**
 * Fila de toasts (Etapa 3, PR B) — lógica pura separada do DOM
 * para ser testável no ambiente `node` do Vitest.
 */

export type ToastKind = "success" | "error" | "undo";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  /** Tempo visível antes de sumir sozinho (ms). */
  durationMs: number;
  actionLabel?: string;
}

export const MAX_TOASTS = 3;

export const TOAST_DURATIONS: Record<ToastKind, number> = {
  success: 4000,
  error: 6000,
  undo: 8000,
};

let nextId = 1;

export function createToast(
  kind: ToastKind,
  message: string,
  actionLabel?: string
): ToastItem {
  return {
    id: nextId++,
    kind,
    message,
    durationMs: TOAST_DURATIONS[kind],
    actionLabel,
  };
}

/** Adiciona no fim e mantém no máximo MAX_TOASTS (descarta os mais antigos). */
export function enqueueToast(
  queue: ToastItem[],
  toast: ToastItem
): ToastItem[] {
  const next = [...queue, toast];
  return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
}

export function dismissToast(queue: ToastItem[], id: number): ToastItem[] {
  return queue.filter((t) => t.id !== id);
}

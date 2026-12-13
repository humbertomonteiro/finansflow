"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FiCheckCircle, FiAlertCircle, FiX } from "react-icons/fi";
import {
  ToastItem,
  createToast,
  dismissToast,
  enqueueToast,
} from "./toastQueue";

/**
 * Toasts acessíveis (Etapa 3, PR B): sucesso/erro das ações
 * principais e o "Desfazer" da exclusão de transação.
 *
 * - `role="status"` (sucesso/desfazer) e `role="alert"` (erro):
 *   leitores de tela anunciam sem roubar o foco.
 * - O temporizador pausa com o mouse sobre o toast ou com foco
 *   dentro dele (quem navega por teclado não perde o "Desfazer").
 * - Botão de ação e de fechar alcançáveis por teclado.
 */

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  undo: (message: string, onUndo: () => void | Promise<void>) => void;
}

const ToastContext = createContext<ToastApi>({
  success: () => {},
  error: () => {},
  undo: () => {},
});

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

interface ToastEntry extends ToastItem {
  onAction?: () => void | Promise<void>;
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastEntry;
  onDismiss: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [acting, setActing] = useState(false);
  const remainingRef = useRef(toast.durationMs);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (paused || acting) return;
    startedAtRef.current = Date.now();
    const timer = setTimeout(
      () => onDismiss(toast.id),
      remainingRef.current
    );
    return () => {
      clearTimeout(timer);
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(
          0,
          remainingRef.current - (Date.now() - startedAtRef.current)
        );
        startedAtRef.current = null;
      }
    };
  }, [paused, acting, toast.id, onDismiss]);

  const handleAction = async () => {
    if (!toast.onAction || acting) return;
    setActing(true);
    try {
      await toast.onAction();
    } finally {
      onDismiss(toast.id);
    }
  };

  const isError = toast.kind === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl px-4 py-3 shadow-lg"
      style={{
        background: "var(--bg-elevated)",
        border: `1px solid ${isError ? "var(--red)" : "var(--border-subtle)"}`,
        color: "var(--text-primary)",
      }}
    >
      {isError ? (
        <FiAlertCircle
          className="h-5 w-5 shrink-0"
          style={{ color: "var(--red)" }}
          aria-hidden
        />
      ) : (
        <FiCheckCircle
          className="h-5 w-5 shrink-0"
          style={{ color: "var(--green)" }}
          aria-hidden
        />
      )}
      <p className="flex-1 text-sm">{toast.message}</p>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={handleAction}
          disabled={acting}
          className="min-h-10 shrink-0 rounded-lg px-3 text-sm font-semibold disabled:opacity-60"
          style={{ color: "var(--accent-light)" }}
        >
          {acting ? "Desfazendo…" : toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Fechar aviso"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg"
        style={{ color: "var(--text-secondary)" }}
      >
        <FiX className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const toastsRef = useRef<ToastEntry[]>([]);
  toastsRef.current = toasts;

  // Atalho Ctrl/Cmd+Z para o "Desfazer" ativo: o toast fica no fim
  // da ordem de Tab (depois de toda a página), então quem usa
  // teclado precisa de um caminho rápido dentro da janela de 8s.
  // Não dispara com foco em campo de texto (desfazer de digitação).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      if (event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const undoToast = [...toastsRef.current]
        .reverse()
        .find((t) => t.kind === "undo" && t.onAction);
      if (!undoToast) return;
      event.preventDefault();
      void (async () => {
        try {
          await undoToast.onAction?.();
        } finally {
          setToasts((prev) => dismissToast(prev, undoToast.id) as ToastEntry[]);
        }
      })();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => dismissToast(prev, id) as ToastEntry[]);
  }, []);

  const push = useCallback((entry: ToastEntry) => {
    setToasts((prev) => enqueueToast(prev, entry) as ToastEntry[]);
  }, []);

  const api: ToastApi = {
    success: useCallback(
      (message: string) => push(createToast("success", message)),
      [push]
    ),
    error: useCallback(
      (message: string) => push(createToast("error", message)),
      [push]
    ),
    undo: useCallback(
      (message: string, onUndo: () => void | Promise<void>) =>
        push({ ...createToast("undo", message, "Desfazer"), onAction: onUndo }),
      [push]
    ),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 pb-20 sm:items-end sm:pb-4">
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

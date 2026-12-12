"use client";

import { useEffect, useRef, type RefObject } from "react";
import { FOCUSABLE_SELECTOR, nextFocusableIndex } from "@/utils/focusTrap";

/**
 * Comportamento de diálogo acessível (UX2) para qualquer container
 * (modal central ou painel lateral): foco inicial dentro do
 * container, Tab/Shift+Tab circulando sem escapar, Esc fecha e
 * foco devolvido ao elemento que abriu ao desmontar.
 *
 * Diálogos aninhados (ex.: ConfirmDialog sobre um Modal, PR B):
 * só o trap do topo da pilha responde ao teclado; os de baixo
 * voltam a responder quando o de cima fecha.
 */
const trapStack: symbol[] = [];
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  active = true
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );

    const initial = focusables()[0];
    if (initial) initial.focus();
    else container.focus();

    const trapId = Symbol("focus-trap");
    trapStack.push(trapId);
    const isTopmost = () => trapStack[trapStack.length - 1] === trapId;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusableIndex(items.length, current, event.shiftKey);
      event.preventDefault();
      items[next]?.focus();
    };

    document.addEventListener("keydown", onKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const index = trapStack.indexOf(trapId);
      if (index >= 0) trapStack.splice(index, 1);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [containerRef, active]);
}

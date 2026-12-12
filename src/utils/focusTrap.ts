/**
 * Lógica pura do focus trap (UX2): dado o total de elementos
 * focáveis de um diálogo e o índice atualmente focado, devolve o
 * próximo índice ao tabular — circulando nas extremidades para o
 * foco nunca escapar do modal. Separada do DOM para ser testável
 * em ambiente node.
 *
 * `currentIndex = -1` significa foco fora da lista (ex.: no
 * container do diálogo): Tab vai para o primeiro elemento,
 * Shift+Tab para o último.
 */
export function nextFocusableIndex(
  count: number,
  currentIndex: number,
  shiftKey: boolean
): number {
  if (count <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= count) {
    return shiftKey ? count - 1 : 0;
  }
  if (shiftKey) {
    return currentIndex === 0 ? count - 1 : currentIndex - 1;
  }
  return currentIndex === count - 1 ? 0 : currentIndex + 1;
}

/** Seletor dos elementos focáveis dentro de um diálogo. */
export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

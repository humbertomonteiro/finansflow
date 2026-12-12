import { describe, expect, it } from "vitest";
import {
  MAX_TOASTS,
  createToast,
  dismissToast,
  enqueueToast,
} from "../toastQueue";

describe("toastQueue", () => {
  it("cria toast de desfazer com duração de 8s e ação", () => {
    const toast = createToast("undo", "Transação apagada.", "Desfazer");
    expect(toast.durationMs).toBe(8000);
    expect(toast.actionLabel).toBe("Desfazer");
  });

  it("mantém no máximo MAX_TOASTS descartando os mais antigos", () => {
    let queue = enqueueToast([], createToast("success", "1"));
    queue = enqueueToast(queue, createToast("success", "2"));
    queue = enqueueToast(queue, createToast("success", "3"));
    queue = enqueueToast(queue, createToast("success", "4"));
    expect(queue).toHaveLength(MAX_TOASTS);
    expect(queue.map((t) => t.message)).toEqual(["2", "3", "4"]);
  });

  it("dismiss remove só o toast alvo", () => {
    const a = createToast("success", "a");
    const b = createToast("error", "b");
    const queue = dismissToast([a, b], a.id);
    expect(queue.map((t) => t.message)).toEqual(["b"]);
  });
});

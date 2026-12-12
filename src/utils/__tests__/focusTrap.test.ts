import { describe, expect, it } from "vitest";
import { nextFocusableIndex } from "../focusTrap";

describe("nextFocusableIndex", () => {
  it("avança e volta dentro da lista", () => {
    expect(nextFocusableIndex(4, 0, false)).toBe(1);
    expect(nextFocusableIndex(4, 2, false)).toBe(3);
    expect(nextFocusableIndex(4, 2, true)).toBe(1);
  });

  it("circula nas extremidades (o foco nunca escapa do modal)", () => {
    expect(nextFocusableIndex(4, 3, false)).toBe(0);
    expect(nextFocusableIndex(4, 0, true)).toBe(3);
  });

  it("foco fora da lista entra pela extremidade certa", () => {
    expect(nextFocusableIndex(4, -1, false)).toBe(0);
    expect(nextFocusableIndex(4, -1, true)).toBe(3);
    expect(nextFocusableIndex(4, 99, false)).toBe(0);
  });

  it("sem elementos focáveis, não há próximo", () => {
    expect(nextFocusableIndex(0, -1, false)).toBe(-1);
    expect(nextFocusableIndex(0, 0, true)).toBe(-1);
  });

  it("um único elemento mantém o foco nele", () => {
    expect(nextFocusableIndex(1, 0, false)).toBe(0);
    expect(nextFocusableIndex(1, 0, true)).toBe(0);
  });
});

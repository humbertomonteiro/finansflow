import { describe, expect, it } from "vitest";
import {
  addMoney,
  fromCents,
  roundMoney,
  splitAmount,
  subtractMoney,
  sumMoney,
  toCents,
} from "../money";

describe("money (B14)", () => {
  it("converte reais para centavos com arredondamento", () => {
    expect(toCents(33.333333)).toBe(3333);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(fromCents(3334)).toBe(33.34);
    expect(roundMoney(10.005)).toBe(10.01);
  });

  it("soma e subtrai sem erro de float", () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subtractMoney(100, 33.33)).toBe(66.67);
    expect(sumMoney([33.33, 33.33, 33.34])).toBe(100);
  });

  it("divide o total com resíduo na última parcela e soma exata", () => {
    const parts = splitAmount(100, 3);
    expect(parts).toEqual([33.33, 33.33, 33.34]);
    expect(sumMoney(parts)).toBe(100);
  });

  it("divide valores que não geram resíduo", () => {
    expect(splitAmount(1200, 12)).toEqual(Array(12).fill(100));
    expect(splitAmount(99.99, 1)).toEqual([99.99]);
  });

  it("rejeita valores e contagens inválidas", () => {
    expect(() => toCents(Number.NaN)).toThrow();
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => splitAmount(100, 0)).toThrow();
    expect(() => splitAmount(100, 2.5)).toThrow();
  });
});

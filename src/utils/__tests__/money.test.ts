import { describe, expect, it } from "vitest";
import {
  addMoney,
  formatMoneyInput,
  fromCents,
  maskMoneyInput,
  multiplyMoney,
  parseMoneyInput,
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

  it("máscara decimal: digitar só números, casa decimal entra sozinha", () => {
    expect(maskMoneyInput("")).toBe("");
    expect(maskMoneyInput("1")).toBe("0,01");
    expect(maskMoneyInput("12")).toBe("0,12");
    expect(maskMoneyInput("123")).toBe("1,23");
    expect(maskMoneyInput("12345")).toBe("123,45");
    expect(maskMoneyInput("150050")).toBe("1.500,50");
    expect(maskMoneyInput("123456789")).toBe("1.234.567,89");
    // vírgula/ponto digitados são ignorados, não quebram a máscara
    expect(maskMoneyInput("123,45")).toBe("123,45");
    expect(maskMoneyInput("1.500,50")).toBe("1.500,50");
    expect(maskMoneyInput("abc")).toBe("");
  });

  it("parse da máscara volta em reais exatos; vazio é NaN", () => {
    expect(parseMoneyInput("123,45")).toBe(123.45);
    expect(parseMoneyInput("1.500,50")).toBe(1500.5);
    expect(parseMoneyInput("0,01")).toBe(0.01);
    expect(parseMoneyInput("")).toBeNaN();
    expect(formatMoneyInput(1500.5)).toBe("1.500,50");
    expect(formatMoneyInput(0)).toBe("0,00");
  });

  it("parcela × quantidade = total exato em centavos", () => {
    expect(multiplyMoney(123.45, 3)).toBe(370.35);
    expect(multiplyMoney(33.33, 3)).toBe(99.99);
    expect(multiplyMoney(0.01, 24)).toBe(0.24);
    // total dividido de volta devolve a mesma parcela, sem resíduo
    expect(splitAmount(multiplyMoney(123.45, 3), 3)).toEqual([
      123.45, 123.45, 123.45,
    ]);
    expect(() => multiplyMoney(10, 0)).toThrow();
  });

  it("rejeita valores e contagens inválidas", () => {
    expect(() => toCents(Number.NaN)).toThrow();
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => splitAmount(100, 0)).toThrow();
    expect(() => splitAmount(100, 2.5)).toThrow();
  });
});

import { describe, expect, it } from "vitest";
import {
  addCivilMonths,
  civilDateString,
  civilFromDate,
  formatCivilDate,
  formatCivilMonthShortYear,
  formatCivilMonthYear,
  parseCivilDateString,
  toLocalDate,
  civilMonthsBetween,
  compareCivil,
  isInCivilMonth,
  lastDayOfMonth,
  occurrenceDate,
  sameCivilMonth,
} from "../civilDate";

describe("civilDate (B11/B13)", () => {
  it("clampa dia 31 em fevereiro (ano comum e bissexto)", () => {
    expect(civilFromDate(occurrenceDate(2026, 2, 31))).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(civilFromDate(occurrenceDate(2028, 2, 31))).toEqual({
      year: 2028,
      month: 2,
      day: 29,
    });
    expect(lastDayOfMonth(2026, 4)).toBe(30);
  });

  it("casa meses pela data civil, sem depender do fuso", () => {
    const firstOfMonthUtc = new Date(Date.UTC(2026, 0, 1)); // 21h de 31/12 em UTC-3
    expect(isInCivilMonth(firstOfMonthUtc, 2026, 1)).toBe(true);
    expect(isInCivilMonth(firstOfMonthUtc, 2025, 12)).toBe(false);
    expect(sameCivilMonth(firstOfMonthUtc, new Date(Date.UTC(2026, 0, 31)))).toBe(true);
  });

  it("soma meses a partir da data original preservando o dia com clamp", () => {
    const jan31 = new Date(Date.UTC(2026, 0, 31));
    expect(civilFromDate(addCivilMonths(jan31, 1))).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(civilFromDate(addCivilMonths(jan31, 2))).toEqual({
      year: 2026,
      month: 3,
      day: 31,
    });
    expect(civilFromDate(addCivilMonths(jan31, 13))).toEqual({
      year: 2027,
      month: 2,
      day: 28,
    });
  });

  it("conta meses inclusivos com clamp: fixa 31/01 a 28/02 gera 2 meses", () => {
    const start = new Date(Date.UTC(2026, 0, 31));
    const end = new Date(Date.UTC(2026, 1, 28));
    expect(civilMonthsBetween(start, end)).toBe(2);
    expect(civilMonthsBetween(start, new Date(Date.UTC(2026, 1, 27)))).toBe(1);
    expect(civilMonthsBetween(start, start)).toBe(1);
    expect(civilMonthsBetween(end, start)).toBe(0);
  });

  it("compara datas civis", () => {
    expect(
      compareCivil(new Date(Date.UTC(2026, 0, 31)), new Date(Date.UTC(2026, 1, 1)))
    ).toBe(-1);
    expect(
      compareCivil(new Date(Date.UTC(2026, 1, 1)), new Date(Date.UTC(2026, 1, 1)))
    ).toBe(0);
  });
});

describe("civilDate — formatação e conversão (Etapa 3, PR C)", () => {
  const firstOfMonthUtc = new Date(Date.UTC(2026, 11, 1)); // 21h de 30/11 em UTC-3

  it("formatCivilDate exibe o dia civil, sem cair no dia anterior", () => {
    expect(formatCivilDate(firstOfMonthUtc)).toBe("01/12/2026");
    expect(
      formatCivilDate(firstOfMonthUtc, { day: "2-digit", month: "short" })
    ).toMatch(/^01 de dez/);
    expect(
      formatCivilDate(new Date(Date.UTC(2026, 0, 31)), {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    ).toMatch(/^31 de jan\.? de 2026$/);
  });

  it("formatCivilMonthYear / ShortYear usam o mês civil", () => {
    expect(formatCivilMonthYear(firstOfMonthUtc)).toBe("dezembro/2026");
    expect(formatCivilMonthShortYear(firstOfMonthUtc)).toBe("dez/26");
    expect(formatCivilMonthShortYear(new Date(Date.UTC(2027, 0, 15)))).toBe(
      "jan/27"
    );
  });

  it("parseCivilDateString e civilDateString fazem ida e volta", () => {
    const parsed = parseCivilDateString("2026-12-01");
    expect(civilFromDate(parsed)).toEqual({ year: 2026, month: 12, day: 1 });
    expect(civilDateString(parsed)).toBe("2026-12-01");
    expect(civilDateString(firstOfMonthUtc)).toBe("2026-12-01");
  });

  it("toLocalDate preserva o dia civil nos getters locais", () => {
    const local = toLocalDate(firstOfMonthUtc);
    expect(local.getFullYear()).toBe(2026);
    expect(local.getMonth()).toBe(11);
    expect(local.getDate()).toBe(1);
    expect(local.getHours()).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  addCivilMonths,
  civilFromDate,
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

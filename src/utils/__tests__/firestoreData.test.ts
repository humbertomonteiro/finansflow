import { describe, expect, it } from "vitest";
import {
  assertNoUndefinedDeep,
  stripUndefinedDeep,
} from "../firestoreData";

describe("stripUndefinedDeep", () => {
  it("remove undefined aninhado (recurrence.endDate)", () => {
    const data = {
      id: "tx-1",
      description: undefined,
      recurrence: { installmentsCount: 3, endDate: undefined },
      paymentHistory: [{ amount: 10, paidAt: undefined }],
    };

    const out = stripUndefinedDeep(data) as Record<string, unknown>;

    expect(out).toEqual({
      id: "tx-1",
      recurrence: { installmentsCount: 3 },
      paymentHistory: [{ amount: 10 }],
    });
    expect(() => assertNoUndefinedDeep(out)).not.toThrow();
  });

  it("preserva Date e valores falsy legítimos", () => {
    const date = new Date(Date.UTC(2026, 0, 15));
    const out = stripUndefinedDeep({
      dueDate: date,
      amount: 0,
      isPaid: false,
      note: null,
      endDate: undefined,
    }) as Record<string, unknown>;

    expect(out.dueDate).toBe(date);
    expect(out.amount).toBe(0);
    expect(out.isPaid).toBe(false);
    expect(out.note).toBeNull();
    expect("endDate" in out).toBe(false);
  });
});

describe("assertNoUndefinedDeep", () => {
  it("aponta o caminho do undefined aninhado", () => {
    expect(() =>
      assertNoUndefinedDeep({ recurrence: { endDate: undefined } })
    ).toThrow(/recurrence\.endDate/);
  });
});

import { describe, expect, test } from "bun:test";
import { calculateRentalAmount, getExpectedRentalAmount } from "./rental-pricing.ts";

describe("rental pricing", () => {
  test("calculates 7.5% VAT in integer kobo", () => {
    expect(calculateRentalAmount(100_000)).toEqual({
      subtotal: 100_000,
      vatRate: 0.075,
      vatAmount: 7_500,
      amountDue: 107_500,
    });
  });

  test("rounds VAT to the nearest kobo and supports zero totals", () => {
    expect(calculateRentalAmount(7)).toEqual({
      subtotal: 7,
      vatRate: 0.075,
      vatAmount: 1,
      amountDue: 8,
    });
    expect(calculateRentalAmount(0).amountDue).toBe(0);
  });

  test("rejects invalid subtotals", () => {
    expect(() => calculateRentalAmount(-1)).toThrow();
    expect(() => calculateRentalAmount(1.5)).toThrow();
  });

  test("uses gross due for new intents and subtotal for legacy intents", () => {
    expect(getExpectedRentalAmount({ amount_due: 107_500, price: 100_000 }, 107_500)).toBe(107_500);
    expect(getExpectedRentalAmount({ price: 100_000 }, 100_000)).toBe(100_000);
    expect(getExpectedRentalAmount({ amount_due: null, price: 100_000 }, 100_000)).toBe(100_000);
    expect(getExpectedRentalAmount({ amount_due: 0, price: 100_000 }, 100_000)).toBe(0);
  });
});

export const RENTAL_VAT_RATE = 0.075;

export type RentalAmountBreakdown = {
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  amountDue: number;
};

export function calculateRentalAmount(subtotal: number): RentalAmountBreakdown {
  if (!Number.isSafeInteger(subtotal) || subtotal < 0) {
    throw new Error("Rental subtotal must be a non-negative integer number of kobo");
  }

  const vatAmount = Math.round(subtotal * RENTAL_VAT_RATE);
  const amountDue = subtotal + vatAmount;
  if (!Number.isSafeInteger(amountDue)) {
    throw new Error("Rental amount due exceeds the safe integer range");
  }

  return { subtotal, vatRate: RENTAL_VAT_RATE, vatAmount, amountDue };
}

function asNonNegativeSafeInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

/**
 * New intents persist amount_due. Older intents fall back to their pre-VAT
 * price; payment.amount is only a final fallback for malformed legacy rows.
 */
export function getExpectedRentalAmount(
  intent: { amount_due?: unknown; price?: unknown },
  paymentAmount?: unknown,
): number {
  return asNonNegativeSafeInteger(intent.amount_due) ??
    asNonNegativeSafeInteger(intent.price) ??
    asNonNegativeSafeInteger(paymentAmount) ??
    0;
}

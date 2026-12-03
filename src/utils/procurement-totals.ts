import { matchesPIItem, type PurchaseOrderLike, type ReceiptItemLike } from "./receiving-balance";

export const GST_RATE_OPTIONS = [0, 5, 12, 18, 28] as const;

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function normalizeGstPercent(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return round2(Math.min(100, num));
}

export function calculatePurchaseLineAmounts(params: {
  qty: unknown;
  rate: unknown;
  gstPercent?: unknown;
}): {
  qty: number;
  rate: number;
  gstPercent: number;
  baseAmount: number;
  gstAmount: number;
  lineTotal: number;
} {
  const rawQty = typeof params.qty === "number" ? params.qty : Number(params.qty);
  const rawRate = typeof params.rate === "number" ? params.rate : Number(params.rate);
  const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
  const rate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 0;
  const gstPercent = normalizeGstPercent(params.gstPercent ?? 0);

  const baseAmount = round2(qty * rate);
  const gstAmount = round2((baseAmount * gstPercent) / 100);
  const lineTotal = round2(baseAmount + gstAmount);

  return {
    qty,
    rate,
    gstPercent,
    baseAmount,
    gstAmount,
    lineTotal,
  };
}

export type PurchaseOrderTotalSummary = {
  totalQty: number;
  subtotal: number;
  gstAmount: number;
  grandTotal: number;
  breakdownByGst: Array<{
    gstPercent: number;
    taxableAmount: number;
    taxAmount: number;
  }>;
};

export function calculatePurchaseOrderTotals(
  items: Array<{
    expectedQty?: unknown;
    indentQty?: unknown;
    qty?: unknown;
    rate?: unknown;
    gstPercent?: unknown;
  }>,
): PurchaseOrderTotalSummary {
  let totalQty = 0;
  let subtotal = 0;
  let gstAmount = 0;
  const slabMap = new Map<number, { taxableAmount: number; taxAmount: number }>();

  for (const item of items) {
    const qtyCandidate = item.indentQty ?? item.expectedQty ?? item.qty ?? 0;
    const calc = calculatePurchaseLineAmounts({
      qty: qtyCandidate,
      rate: item.rate ?? 0,
      gstPercent: item.gstPercent ?? 0,
    });
    totalQty += calc.qty;
    subtotal = round2(subtotal + calc.baseAmount);
    gstAmount = round2(gstAmount + calc.gstAmount);

    if (calc.gstPercent > 0 || calc.baseAmount > 0) {
      const existing = slabMap.get(calc.gstPercent) ?? { taxableAmount: 0, taxAmount: 0 };
      slabMap.set(calc.gstPercent, {
        taxableAmount: round2(existing.taxableAmount + calc.baseAmount),
        taxAmount: round2(existing.taxAmount + calc.gstAmount),
      });
    }
  }

  const breakdownByGst = Array.from(slabMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([gstPercent, totals]) => ({
      gstPercent,
      taxableAmount: totals.taxableAmount,
      taxAmount: totals.taxAmount,
    }));

  return {
    totalQty,
    subtotal,
    gstAmount,
    grandTotal: round2(subtotal + gstAmount),
    breakdownByGst,
  };
}

export function resolveDefaultTaxPercentForGrn(
  receiptItems: Array<
    Pick<ReceiptItemLike, "piNumber" | "piItemId" | "code" | "itemName" | "isExtraItem"> & {
      receivedQty?: number | undefined;
      rate?: number | undefined;
    }
  >,
  purchaseOrders: PurchaseOrderLike[],
): number {
  const matchedSlabs: number[] = [];
  let weightedBase = 0;
  let weightedTax = 0;

  for (const item of receiptItems) {
    const matchingPO = purchaseOrders.find(
      (po) => po.poNumber.trim().toLowerCase() === item.piNumber.trim().toLowerCase(),
    );
    const matchingPOItem = matchingPO?.items.find((poItem) =>
      matchesPIItem(item, matchingPO.poNumber, poItem),
    );
    if (
      matchingPOItem?.gstPercent !== undefined &&
      Number.isFinite(matchingPOItem.gstPercent) &&
      matchingPOItem.gstPercent > 0
    ) {
      const gst = normalizeGstPercent(matchingPOItem.gstPercent);
      matchedSlabs.push(gst);
      const qty = Math.max(0, Number(item.receivedQty ?? 0));
      const rate = Math.max(0, Number(item.rate ?? matchingPOItem.rate ?? 0));
      const base = round2(qty * rate);
      if (base > 0) {
        weightedBase += base;
        weightedTax += (base * gst) / 100;
      }
    }
  }

  if (matchedSlabs.length === 0) return 0;
  const distinct = new Set(matchedSlabs);
  if (distinct.size === 1) {
    return matchedSlabs[0] ?? 0;
  }
  if (weightedBase > 0) {
    return round2((weightedTax / weightedBase) * 100);
  }
  return Math.max(...matchedSlabs);
}

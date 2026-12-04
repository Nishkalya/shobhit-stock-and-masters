import type {
  InvoiceFormInput,
  PaymentFormInput,
  SalespersonInvoice,
  SalespersonStockBalance,
  SalespersonStatus,
} from "./salesperson-types";

export function getNextInvoiceNumber(existing: ReadonlyArray<{ invoiceNumber: string }>): string {
  let maxNum = 0;
  for (const row of existing) {
    const match = row.invoiceNumber.match(/INV-(\d+)/i);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `INV-${String(maxNum + 1).padStart(4, "0")}`;
}

export function getNextPaymentNumber(existing: ReadonlyArray<{ paymentNumber: string }>): string {
  let maxNum = 0;
  for (const row of existing) {
    const match = row.paymentNumber.match(/PAY-(\d+)/i);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `PAY-${String(maxNum + 1).padStart(4, "0")}`;
}

export function validateInvoiceDraft(
  input: InvoiceFormInput,
  stockBalances: ReadonlyArray<SalespersonStockBalance>,
  salespersonStatus: SalespersonStatus,
): { ok: true } | { ok: false; error: string } {
  if (salespersonStatus === "Inactive") {
    return { ok: false, error: "Inactive salesperson account cannot create selling invoices." };
  }

  const customerName = input.customerName.trim();
  if (!customerName) {
    return { ok: false, error: "Customer Name is required." };
  }

  if (!input.items || input.items.length === 0) {
    return { ok: false, error: "At least one item is required in the invoice." };
  }

  const balanceMap = new Map<string, number>();
  for (const b of stockBalances) {
    balanceMap.set(b.itemCode.toUpperCase(), b.availableQty);
  }

  for (const line of input.items) {
    const code = line.itemCode.trim().toUpperCase();
    if (!code) {
      return { ok: false, error: "Each invoice line must specify a valid Item." };
    }
    if (!Number.isFinite(line.qty) || line.qty <= 0) {
      return { ok: false, error: `Invalid quantity for item ${line.itemName || code}.` };
    }
    if (!Number.isFinite(line.rate) || line.rate < 0) {
      return { ok: false, error: `Invalid rate for item ${line.itemName || code}.` };
    }

    const available = balanceMap.get(code) ?? 0;
    if (line.qty > available) {
      return {
        ok: false,
        error: `Insufficient stock balance for "${line.itemName || code}". Requested: ${line.qty} ${line.uom || "PCS"}, Available: ${available} ${line.uom || "PCS"}.`,
      };
    }
  }

  if (!Number.isFinite(input.initialPayment) || input.initialPayment < 0) {
    return { ok: false, error: "Initial payment amount cannot be negative." };
  }

  return { ok: true };
}

export function validatePaymentDraft(
  input: PaymentFormInput,
  invoice: SalespersonInvoice,
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: "Payment amount must be greater than zero." };
  }

  if (input.amount > invoice.balanceDue) {
    return {
      ok: false,
      error: `Payment amount (Rs. ${input.amount.toFixed(2)}) exceeds balance due (Rs. ${invoice.balanceDue.toFixed(2)}).`,
    };
  }

  return { ok: true };
}

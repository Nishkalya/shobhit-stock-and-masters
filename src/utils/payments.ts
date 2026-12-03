import {
  calculateVendorBillTotals,
  getSentVendorBillsReceipts,
  roundCurrency,
  type SaleOrder,
  type SalesInvoicePaymentLine,
  type SalesInvoicePaymentRecord,
  type VendorBillPaymentStatus,
  type VendorBillRecord,
} from "./sale-orders";

export type PaymentSubTab = "vendor" | "sales" | "mixed";

export type DirectPaymentType = "Vendor Payment" | "Sales Invoice Payment";

export type DirectPaymentEntry = {
  id: string;
  voucherNumber: string;
  type: DirectPaymentType;
  date: string;
  counterpartyName: string;
  referenceDoc: string;
  subtotal?: number | undefined;
  taxPercent?: number | undefined;
  taxAmount?: number | undefined;
  totalAmount: number;
  settledAmount: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentMode: string;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type VendorPaymentRow = {
  id: string;
  sourceKind: "vendor-bill" | "direct-vendor";
  receiptId?: string | undefined;
  directPaymentId?: string | undefined;
  vendorBill?: VendorBillRecord | undefined;
  directEntry?: DirectPaymentEntry | undefined;
  docNumber: string;
  date: string;
  dateIso: string;
  vendorName: string;
  sourceRef: string;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentDate?: string | undefined;
  paymentMode?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type SalesInvoicePaymentRow = {
  id: string;
  sourceKind: "sale-order" | "direct-sales";
  saleOrderId?: string | undefined;
  directPaymentId?: string | undefined;
  saleOrder?: SaleOrder | undefined;
  invoiceRecord?: SalesInvoicePaymentRecord | undefined;
  directEntry?: DirectPaymentEntry | undefined;
  docNumber: string;
  soNumber: string;
  date: string;
  dateIso: string;
  partyName: string;
  sourceRef: string;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  receivedAmount: number;
  balanceDue: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentDate?: string | undefined;
  paymentMode?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type MixedPaymentRow = {
  id: string;
  category: DirectPaymentType;
  direction: "Outflow" | "Inflow";
  sourceKind: VendorPaymentRow["sourceKind"] | SalesInvoicePaymentRow["sourceKind"];
  sourceId: string;
  docNumber: string;
  counterpartyName: string;
  sourceRef: string;
  date: string;
  dateIso: string;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  settledAmount: number;
  balanceDue: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentDate?: string | undefined;
  paymentMode?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type PaymentSummaryMetrics = {
  vendorCount: number;
  vendorPendingCount: number;
  vendorPaidCount: number;
  totalVendorBilled: number;
  totalVendorPaid: number;
  totalVendorPayable: number;
  salesCount: number;
  salesPendingCount: number;
  salesPaidCount: number;
  totalSalesBilled: number;
  totalSalesReceived: number;
  totalSalesReceivable: number;
  netCashflow: number;
  netExpectedPosition: number;
  combinedCount: number;
};

export const DIRECT_PAYMENTS_STORAGE_KEY = "ssa_erp_direct_payments_v1";

export function loadStoredDirectPayments(): DirectPaymentEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DIRECT_PAYMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DirectPaymentEntry[]) : [];
  } catch {
    return [];
  }
}

export function persistDirectPayments(entries: DirectPaymentEntry[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DIRECT_PAYMENTS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizePaymentDate(raw: string | undefined, fallbackIso?: string): string {
  const today = fallbackIso ?? new Date().toISOString().slice(0, 10);
  if (!raw || !raw.trim()) return today;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^today$/i.test(trimmed)) return today;
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return today;
}

export function deriveSalesInvoiceNumber(soNumber: string): string {
  const clean = soNumber.trim();
  if (!clean) return "INV-001";
  if (/^SO-/i.test(clean)) {
    return clean.replace(/^SO-/i, "INV-");
  }
  return `INV-${clean}`;
}

export function getNextDirectVoucherNumber(
  entries: DirectPaymentEntry[],
  type: DirectPaymentType,
): string {
  const prefix = type === "Vendor Payment" ? "VP" : "SR";
  let maxNum = 0;
  for (const entry of entries) {
    if (entry.type !== type) continue;
    const match = entry.voucherNumber.match(new RegExp(`${prefix}-(\\d+)`, "i"));
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

export function resolveItemRateForSaleLine(
  item: { code: string; itemName: string; rate?: number | undefined },
  itemRateByCodeOrName: Map<string, number>,
): number {
  if (item.rate !== undefined && Number.isFinite(item.rate) && item.rate >= 0) {
    return roundCurrency(item.rate);
  }
  const byCode = item.code.trim().toLowerCase();
  if (byCode && itemRateByCodeOrName.has(byCode)) {
    return roundCurrency(itemRateByCodeOrName.get(byCode) ?? 0);
  }
  const byName = item.itemName.trim().toLowerCase();
  if (byName && itemRateByCodeOrName.has(byName)) {
    return roundCurrency(itemRateByCodeOrName.get(byName) ?? 0);
  }
  return 0;
}

export function resolveSalesInvoiceRecord(
  saleOrder: SaleOrder,
  itemRateByCodeOrName: Map<string, number>,
  fallbackToday?: string,
): SalesInvoicePaymentRecord {
  const existing = saleOrder.invoicePayment;
  if (existing) {
    return existing;
  }

  const lines: SalesInvoicePaymentLine[] = saleOrder.items.map((item) => {
    const rate = resolveItemRateForSaleLine(item, itemRateByCodeOrName);
    const amount = roundCurrency(Math.max(0, item.qty) * rate);
    return {
      itemId: item.id,
      itemName: item.itemName,
      code: item.code,
      uom: item.uom,
      qty: item.qty,
      rate,
      amount,
    };
  });

  const totals = calculateVendorBillTotals(
    lines.map((ln) => ({ receivedQty: ln.qty, rate: ln.rate })),
    0,
    0,
  );

  return {
    id: `sinv-${saleOrder.id}`,
    invoiceNumber: deriveSalesInvoiceNumber(saleOrder.soNumber),
    invoiceDate: normalizePaymentDate(saleOrder.date, fallbackToday),
    partyName: saleOrder.partyName,
    soId: saleOrder.id,
    soNumber: saleOrder.soNumber,
    lines,
    subtotal: totals.subtotal,
    taxPercent: 0,
    taxAmount: 0,
    totalAmount: totals.totalAmount,
    receivedAmount: 0,
    paymentStatus: "Unpaid",
  };
}

export function calculateDirectPaymentStatus(
  totalAmount: number,
  settledAmount: number,
): VendorBillPaymentStatus {
  const safeTotal = Math.max(0, roundCurrency(totalAmount));
  const safeSettled = Math.max(0, roundCurrency(settledAmount));
  if (safeTotal > 0 && safeSettled >= safeTotal) return "Paid";
  if (safeSettled > 0) return "Partial";
  return "Unpaid";
}

export type ReceiptWithOptionalVendorBill = {
  id: string;
  grnNumber: string;
  poNumbers: string[];
  supplierNames: string[];
  date: string;
  vendorBill?: VendorBillRecord | undefined;
};

export function buildVendorPaymentRows(
  goodsReceipts: ReceiptWithOptionalVendorBill[],
  directPayments: DirectPaymentEntry[] = [],
  fallbackToday?: string,
): VendorPaymentRow[] {
  const rows: VendorPaymentRow[] = [];

  for (const rcv of getSentVendorBillsReceipts(goodsReceipts)) {
    const bill = rcv.vendorBill;
    if (!bill) continue;
    const totalAmount = roundCurrency(bill.totalAmount);
    const paidAmount = roundCurrency(bill.paidAmount);
    const balanceDue = roundCurrency(Math.max(0, totalAmount - paidAmount));
    const dateStr = bill.billDate || rcv.date;
    rows.push({
      id: `vb-row-${rcv.id}`,
      sourceKind: "vendor-bill",
      receiptId: rcv.id,
      vendorBill: bill,
      docNumber: bill.billNumber,
      date: dateStr,
      dateIso: normalizePaymentDate(dateStr, fallbackToday),
      vendorName: bill.vendorName || rcv.supplierNames.join(", ") || "Direct Vendor",
      sourceRef:
        rcv.poNumbers.length > 0 ? `${rcv.grnNumber} (${rcv.poNumbers.join(", ")})` : rcv.grnNumber,
      taxPercent: roundCurrency(bill.taxPercent ?? 0),
      taxAmount: roundCurrency(bill.taxAmount ?? 0),
      totalAmount,
      paidAmount,
      balanceDue,
      paymentStatus: bill.paymentStatus,
      paymentDate: bill.paymentDate,
      paymentMode: bill.paymentMode,
      paymentReference: bill.paymentReference,
      notes: bill.notes,
    });
  }

  for (const entry of directPayments) {
    if (entry.type !== "Vendor Payment") continue;
    const totalAmount = roundCurrency(entry.totalAmount);
    const paidAmount = roundCurrency(entry.settledAmount);
    const balanceDue = roundCurrency(Math.max(0, totalAmount - paidAmount));
    rows.push({
      id: `dv-row-${entry.id}`,
      sourceKind: "direct-vendor",
      directPaymentId: entry.id,
      directEntry: entry,
      docNumber: entry.voucherNumber,
      date: entry.date,
      dateIso: normalizePaymentDate(entry.date, fallbackToday),
      vendorName: entry.counterpartyName,
      sourceRef: entry.referenceDoc || "Direct Vendor Voucher",
      taxPercent: roundCurrency(entry.taxPercent ?? 0),
      taxAmount: roundCurrency(entry.taxAmount ?? 0),
      totalAmount,
      paidAmount,
      balanceDue,
      paymentStatus: entry.paymentStatus,
      paymentDate: entry.date,
      paymentMode: entry.paymentMode,
      paymentReference: entry.paymentReference,
      notes: entry.notes,
    });
  }

  return rows.sort((a, b) => {
    const dateCmp = b.dateIso.localeCompare(a.dateIso);
    if (dateCmp !== 0) return dateCmp;
    return b.docNumber.localeCompare(a.docNumber);
  });
}

export function buildSalesInvoicePaymentRows(
  saleOrders: SaleOrder[],
  itemRateByCodeOrName: Map<string, number>,
  directPayments: DirectPaymentEntry[] = [],
  fallbackToday?: string,
): SalesInvoicePaymentRow[] {
  const rows: SalesInvoicePaymentRow[] = [];

  for (const so of saleOrders) {
    const invoice = resolveSalesInvoiceRecord(so, itemRateByCodeOrName, fallbackToday);
    const totalAmount = roundCurrency(invoice.totalAmount);
    const receivedAmount = roundCurrency(invoice.receivedAmount);
    const balanceDue = roundCurrency(Math.max(0, totalAmount - receivedAmount));

    const sourceParts: string[] = [so.soNumber];
    if (so.backingSource === "Direct Shipment" && so.sourceGrnNumber) {
      sourceParts.push(so.sourceGrnNumber);
    } else if (so.sourcePiNumbers && so.sourcePiNumbers.length > 0) {
      sourceParts.push(so.sourcePiNumbers.join(", "));
    } else if (so.backingSource) {
      sourceParts.push(so.backingSource);
    }

    rows.push({
      id: `so-pay-${so.id}`,
      sourceKind: "sale-order",
      saleOrderId: so.id,
      saleOrder: so,
      invoiceRecord: invoice,
      docNumber: invoice.invoiceNumber,
      soNumber: so.soNumber,
      date: invoice.invoiceDate || so.date,
      dateIso: normalizePaymentDate(invoice.invoiceDate || so.date, fallbackToday),
      partyName: invoice.partyName || so.partyName,
      sourceRef: sourceParts.join(" · "),
      taxPercent: roundCurrency(invoice.taxPercent ?? 0),
      taxAmount: roundCurrency(invoice.taxAmount ?? 0),
      totalAmount,
      receivedAmount,
      balanceDue,
      paymentStatus: invoice.paymentStatus,
      paymentDate: invoice.paymentDate,
      paymentMode: invoice.paymentMode,
      paymentReference: invoice.paymentReference,
      notes: invoice.notes,
    });
  }

  for (const entry of directPayments) {
    if (entry.type !== "Sales Invoice Payment") continue;
    const totalAmount = roundCurrency(entry.totalAmount);
    const receivedAmount = roundCurrency(entry.settledAmount);
    const balanceDue = roundCurrency(Math.max(0, totalAmount - receivedAmount));
    rows.push({
      id: `ds-row-${entry.id}`,
      sourceKind: "direct-sales",
      directPaymentId: entry.id,
      directEntry: entry,
      docNumber: entry.voucherNumber,
      soNumber: entry.referenceDoc || "Direct Receipt",
      date: entry.date,
      dateIso: normalizePaymentDate(entry.date, fallbackToday),
      partyName: entry.counterpartyName,
      sourceRef: entry.referenceDoc || "Direct Sales Receipt",
      taxPercent: roundCurrency(entry.taxPercent ?? 0),
      taxAmount: roundCurrency(entry.taxAmount ?? 0),
      totalAmount,
      receivedAmount,
      balanceDue,
      paymentStatus: entry.paymentStatus,
      paymentDate: entry.date,
      paymentMode: entry.paymentMode,
      paymentReference: entry.paymentReference,
      notes: entry.notes,
    });
  }

  return rows.sort((a, b) => {
    const dateCmp = b.dateIso.localeCompare(a.dateIso);
    if (dateCmp !== 0) return dateCmp;
    return b.docNumber.localeCompare(a.docNumber);
  });
}

export function buildMixedPaymentLedger(
  vendorRows: VendorPaymentRow[],
  salesRows: SalesInvoicePaymentRow[],
  filters?: {
    typeFilter?: "All" | DirectPaymentType | undefined;
    statusFilter?: "All" | VendorBillPaymentStatus | undefined;
    fromDate?: string | undefined;
    toDate?: string | undefined;
    searchQuery?: string | undefined;
  },
): MixedPaymentRow[] {
  const combined: MixedPaymentRow[] = [];

  for (const v of vendorRows) {
    combined.push({
      id: v.id,
      category: "Vendor Payment",
      direction: "Outflow",
      sourceKind: v.sourceKind,
      sourceId: v.receiptId ?? v.directPaymentId ?? v.id,
      docNumber: v.docNumber,
      counterpartyName: v.vendorName,
      sourceRef: v.sourceRef,
      date: v.date,
      dateIso: v.dateIso,
      taxPercent: v.taxPercent,
      taxAmount: v.taxAmount,
      totalAmount: v.totalAmount,
      settledAmount: v.paidAmount,
      balanceDue: v.balanceDue,
      paymentStatus: v.paymentStatus,
      paymentDate: v.paymentDate,
      paymentMode: v.paymentMode,
      paymentReference: v.paymentReference,
      notes: v.notes,
    });
  }

  for (const s of salesRows) {
    combined.push({
      id: s.id,
      category: "Sales Invoice Payment",
      direction: "Inflow",
      sourceKind: s.sourceKind,
      sourceId: s.saleOrderId ?? s.directPaymentId ?? s.id,
      docNumber: s.docNumber,
      counterpartyName: s.partyName,
      sourceRef: s.sourceRef,
      date: s.date,
      dateIso: s.dateIso,
      taxPercent: s.taxPercent,
      taxAmount: s.taxAmount,
      totalAmount: s.totalAmount,
      settledAmount: s.receivedAmount,
      balanceDue: s.balanceDue,
      paymentStatus: s.paymentStatus,
      paymentDate: s.paymentDate,
      paymentMode: s.paymentMode,
      paymentReference: s.paymentReference,
      notes: s.notes,
    });
  }

  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const typeFilter = filters?.typeFilter ?? "All";
  const statusFilter = filters?.statusFilter ?? "All";
  const fromDate = filters?.fromDate?.trim() ?? "";
  const toDate = filters?.toDate?.trim() ?? "";

  return combined
    .filter((row) => {
      if (typeFilter !== "All" && row.category !== typeFilter) return false;
      if (statusFilter !== "All" && row.paymentStatus !== statusFilter) return false;
      if (fromDate && row.dateIso < fromDate) return false;
      if (toDate && row.dateIso > toDate) return false;
      if (!q) return true;
      return (
        row.docNumber.toLowerCase().includes(q) ||
        row.counterpartyName.toLowerCase().includes(q) ||
        row.sourceRef.toLowerCase().includes(q) ||
        (row.paymentReference ?? "").toLowerCase().includes(q) ||
        (row.paymentMode ?? "").toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const dateCmp = b.dateIso.localeCompare(a.dateIso);
      if (dateCmp !== 0) return dateCmp;
      return b.docNumber.localeCompare(a.docNumber);
    });
}

export function summarizePaymentMetrics(
  vendorRows: VendorPaymentRow[],
  salesRows: SalesInvoicePaymentRow[],
): PaymentSummaryMetrics {
  let vendorPendingCount = 0;
  let vendorPaidCount = 0;
  let totalVendorBilled = 0;
  let totalVendorPaid = 0;
  let totalVendorPayable = 0;

  for (const row of vendorRows) {
    if (row.paymentStatus === "Paid") vendorPaidCount += 1;
    else vendorPendingCount += 1;
    totalVendorBilled += row.totalAmount;
    totalVendorPaid += row.paidAmount;
    totalVendorPayable += row.balanceDue;
  }

  let salesPendingCount = 0;
  let salesPaidCount = 0;
  let totalSalesBilled = 0;
  let totalSalesReceived = 0;
  let totalSalesReceivable = 0;

  for (const row of salesRows) {
    if (row.paymentStatus === "Paid") salesPaidCount += 1;
    else salesPendingCount += 1;
    totalSalesBilled += row.totalAmount;
    totalSalesReceived += row.receivedAmount;
    totalSalesReceivable += row.balanceDue;
  }

  const roundedVendorPaid = roundCurrency(totalVendorPaid);
  const roundedSalesReceived = roundCurrency(totalSalesReceived);
  const roundedVendorPayable = roundCurrency(totalVendorPayable);
  const roundedSalesReceivable = roundCurrency(totalSalesReceivable);

  return {
    vendorCount: vendorRows.length,
    vendorPendingCount,
    vendorPaidCount,
    totalVendorBilled: roundCurrency(totalVendorBilled),
    totalVendorPaid: roundedVendorPaid,
    totalVendorPayable: roundedVendorPayable,
    salesCount: salesRows.length,
    salesPendingCount,
    salesPaidCount,
    totalSalesBilled: roundCurrency(totalSalesBilled),
    totalSalesReceived: roundedSalesReceived,
    totalSalesReceivable: roundedSalesReceivable,
    netCashflow: roundCurrency(roundedSalesReceived - roundedVendorPaid),
    netExpectedPosition: roundCurrency(roundedSalesReceivable - roundedVendorPayable),
    combinedCount: vendorRows.length + salesRows.length,
  };
}

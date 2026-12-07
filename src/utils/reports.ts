import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { DebitCreditNoteRecord } from "./debit-credit-notes";
import { roundCurrency, type SaleOrder, type VendorBillPaymentStatus } from "./sale-orders";
import {
  buildMixedPaymentLedger,
  buildSalesInvoicePaymentRows,
  buildVendorPaymentRows,
  normalizePaymentDate,
  summarizePaymentMetrics,
  type DirectPaymentEntry,
  type MixedPaymentRow,
  type PaymentSummaryMetrics,
} from "./payments";

export type ReportTab =
  "overview" | "procurement" | "sales" | "inventory" | "payments" | "vendor-ledger";

export type ReportMasterLike = {
  id: string;
  code: string;
  name: string;
  category: string;
  partyType?: string | undefined;
  uom?: string | undefined;
  rate?: number | undefined;
  status: string;
};

export type ReportInventoryLike = {
  id: string;
  code: string;
  name: string;
  onHand: number;
  reorderAt: number;
  location: string;
};

export type ReportStockMovementLike = {
  id: string;
  itemName: string;
  code: string;
  direction: "Receive" | "Issue";
  quantity: number;
  reference: string;
  date: string;
};

export type ProcurementReportRow = {
  id: string;
  poNumber: string;
  date: string;
  dateIso: string;
  supplierName: string;
  status: string;
  lineCount: number;
  orderedUnits: number;
  receivedUnits: number;
  pendingUnits: number;
  fulfillmentPct: number;
  linkedGrns: string[];
};

export type SalesReportRow = {
  id: string;
  soNumber: string;
  invoiceNumber: string;
  date: string;
  dateIso: string;
  partyName: string;
  backingSource: string;
  orderStatus: string;
  totalUnits: number;
  taxPercent: number;
  taxAmount: number;
  invoiceTotal: number;
  receivedAmount: number;
  balanceDue: number;
  paymentStatus: VendorBillPaymentStatus;
};

export type InventoryValuationRow = {
  id: string;
  code: string;
  name: string;
  location: string;
  uom: string;
  onHand: number;
  reorderAt: number;
  stockHealth: "Out of Stock" | "Low Stock" | "Healthy";
  unitRate: number;
  stockValue: number;
};

export type ExecutiveSummaryReport = {
  activeItemsCount: number;
  activeVendorsCount: number;
  activeCustomersCount: number;
  totalInventoryUnits: number;
  totalInventoryValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalPIs: number;
  openPIs: number;
  completedPIs: number;
  totalGRNs: number;
  totalGRNUnits: number;
  totalSaleOrders: number;
  dispatchedSaleOrders: number;
  totalMovements: number;
  paymentMetrics: PaymentSummaryMetrics;
};

export function buildItemRateLookup(masterItems: ReportMasterLike[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of masterItems) {
    if (m.category !== "Items") continue;
    if (m.rate !== undefined && Number.isFinite(m.rate) && m.rate >= 0) {
      if (m.code) map.set(m.code.trim().toLowerCase(), m.rate);
      if (m.name) map.set(m.name.trim().toLowerCase(), m.rate);
    }
  }
  return map;
}

export type ExecutiveSummaryMatrixRow = {
  id: string;
  targetTab: Exclude<ReportTab, "overview">;
  moduleArea: string;
  keyVolume: string;
  financialValue: string;
  openPending: string;
  actionLabel: string;
};

export function buildExecutiveSummaryMatrixRows(
  executiveSummary: ExecutiveSummaryReport,
  formatInrFn: (amount: number) => string,
  filters?: {
    searchQuery?: string | undefined;
    areaFilter?: string | undefined;
  },
): ExecutiveSummaryMatrixRow[] {
  const allRows: ExecutiveSummaryMatrixRow[] = [
    {
      id: "master-catalog",
      targetTab: "inventory",
      moduleArea: "Master Data & Catalog",
      keyVolume: `${executiveSummary.activeItemsCount} active items · ${
        executiveSummary.activeVendorsCount + executiveSummary.activeCustomersCount
      } parties`,
      financialValue: "—",
      openPending: `${executiveSummary.totalMovements} stock logs`,
      actionLabel: "View Valuation",
    },
    {
      id: "warehouse-inventory",
      targetTab: "inventory",
      moduleArea: "Warehouse Inventory",
      keyVolume: `${executiveSummary.totalInventoryUnits.toLocaleString("en-IN")} units on hand`,
      financialValue: formatInrFn(executiveSummary.totalInventoryValue),
      openPending: `${executiveSummary.lowStockCount} low / ${executiveSummary.outOfStockCount} out`,
      actionLabel: "Open Report",
    },
    {
      id: "procurement-grn",
      targetTab: "procurement",
      moduleArea: "Procurement (PO & GRN)",
      keyVolume: `${executiveSummary.totalPIs} POs · ${executiveSummary.totalGRNs} GRNs (${executiveSummary.totalGRNUnits} units)`,
      financialValue: `${formatInrFn(executiveSummary.paymentMetrics.totalVendorBilled)} billed`,
      openPending: `${executiveSummary.openPIs} open POs`,
      actionLabel: "Open Report",
    },
    {
      id: "sales-invoices",
      targetTab: "sales",
      moduleArea: "Sales Orders & Invoices",
      keyVolume: `${executiveSummary.totalSaleOrders} orders · ${executiveSummary.dispatchedSaleOrders} dispatched`,
      financialValue: formatInrFn(executiveSummary.paymentMetrics.totalSalesBilled),
      openPending: `${formatInrFn(executiveSummary.paymentMetrics.totalSalesReceivable)} due`,
      actionLabel: "Open Report",
    },
    {
      id: "payments-aging",
      targetTab: "payments",
      moduleArea: "Payments (Receivable & Payable)",
      keyVolume: `${executiveSummary.paymentMetrics.combinedCount} payment records`,
      financialValue: `In ${formatInrFn(executiveSummary.paymentMetrics.totalSalesReceived)} / Out ${formatInrFn(
        executiveSummary.paymentMetrics.totalVendorPaid,
      )}`,
      openPending: `Net ${executiveSummary.paymentMetrics.netCashflow >= 0 ? "+" : ""}${formatInrFn(
        executiveSummary.paymentMetrics.netCashflow,
      )}`,
      actionLabel: "Open Report",
    },
  ];

  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const area = filters?.areaFilter?.trim() ?? "";

  return allRows.filter((row) => {
    if (area && area !== "ALL" && row.moduleArea !== area) {
      return false;
    }
    if (q) {
      const haystack = [
        row.moduleArea,
        row.keyVolume,
        row.financialValue,
        row.openPending,
        row.actionLabel,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function buildProcurementReportRows(
  purchaseOrders: PurchaseOrder[],
  goodsReceipts: GoodsReceipt[],
  filters?: {
    fromDate?: string | undefined;
    toDate?: string | undefined;
    searchQuery?: string | undefined;
    statusFilter?: string | undefined;
    vendorFilter?: string | undefined;
  },
): ProcurementReportRow[] {
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const fromDate = filters?.fromDate?.trim() ?? "";
  const toDate = filters?.toDate?.trim() ?? "";
  const statusFilter = filters?.statusFilter?.trim() ?? "";
  const vendorFilter = filters?.vendorFilter?.trim() ?? "";

  const rows: ProcurementReportRow[] = [];
  for (const po of purchaseOrders) {
    const dateIso = normalizePaymentDate(po.date);
    if (fromDate && dateIso < fromDate) continue;
    if (toDate && dateIso > toDate) continue;
    if (statusFilter && statusFilter !== "ALL" && po.status !== statusFilter) continue;
    if (vendorFilter && vendorFilter !== "ALL" && po.supplierName !== vendorFilter) continue;

    const orderedUnits = po.items.reduce((sum, it) => sum + Math.max(0, it.expectedQty), 0);
    const matchingGrns = goodsReceipts.filter((grn) =>
      grn.poNumbers.some((p) => p.trim().toLowerCase() === po.poNumber.trim().toLowerCase()),
    );
    const receivedUnits = matchingGrns.reduce(
      (sum, grn) =>
        sum +
        grn.items
          .filter((it) => it.piNumber.trim().toLowerCase() === po.poNumber.trim().toLowerCase())
          .reduce((s, it) => s + Math.max(0, it.receivedQty), 0),
      0,
    );
    const pendingUnits = Math.max(0, orderedUnits - receivedUnits);
    const fulfillmentPct =
      orderedUnits > 0 ? Math.min(100, Math.round((receivedUnits / orderedUnits) * 100)) : 0;
    const linkedGrns = matchingGrns.map((g) => g.grnNumber);

    if (q) {
      const itemTerms = po.items.map((i) => `${i.code} ${i.itemName}`).join(" ");
      const haystack = [
        po.poNumber,
        po.date,
        dateIso,
        po.supplierName,
        po.status,
        String(orderedUnits),
        String(receivedUnits),
        String(pendingUnits),
        `${fulfillmentPct}%`,
        linkedGrns.join(" "),
        itemTerms,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) {
        continue;
      }
    }

    rows.push({
      id: po.id,
      poNumber: po.poNumber,
      date: po.date,
      dateIso,
      supplierName: po.supplierName,
      status: po.status,
      lineCount: po.items.length,
      orderedUnits,
      receivedUnits,
      pendingUnits,
      fulfillmentPct,
      linkedGrns,
    });
  }

  return rows.sort((a, b) => b.dateIso.localeCompare(a.dateIso));
}

export function buildSalesReportRows(
  saleOrders: SaleOrder[],
  itemRateLookup: Map<string, number>,
  filters?: {
    fromDate?: string | undefined;
    toDate?: string | undefined;
    searchQuery?: string | undefined;
    orderStatusFilter?: string | undefined;
    paymentStatusFilter?: string | undefined;
    sourceFilter?: string | undefined;
    partyFilter?: string | undefined;
  },
): SalesReportRow[] {
  const salesPaymentRows = buildSalesInvoicePaymentRows(saleOrders, itemRateLookup, []);
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const fromDate = filters?.fromDate?.trim() ?? "";
  const toDate = filters?.toDate?.trim() ?? "";
  const orderStatusFilter = filters?.orderStatusFilter?.trim() ?? "";
  const paymentStatusFilter = filters?.paymentStatusFilter?.trim() ?? "";
  const sourceFilter = filters?.sourceFilter?.trim() ?? "";
  const partyFilter = filters?.partyFilter?.trim() ?? "";

  const rows: SalesReportRow[] = [];
  for (const row of salesPaymentRows) {
    if (!row.saleOrder) continue;
    if (fromDate && row.dateIso < fromDate) continue;
    if (toDate && row.dateIso > toDate) continue;

    const totalUnits = row.saleOrder.items.reduce((s, it) => s + Math.max(0, it.qty), 0);
    const backingSource = row.saleOrder.backingSource ?? "Stock";
    const orderStatus = row.saleOrder.status;

    if (orderStatusFilter && orderStatusFilter !== "ALL" && orderStatus !== orderStatusFilter) {
      continue;
    }
    if (
      paymentStatusFilter &&
      paymentStatusFilter !== "ALL" &&
      row.paymentStatus !== paymentStatusFilter
    ) {
      continue;
    }
    if (sourceFilter && sourceFilter !== "ALL" && backingSource !== sourceFilter) {
      continue;
    }
    if (partyFilter && partyFilter !== "ALL" && row.partyName !== partyFilter) {
      continue;
    }

    if (q) {
      const itemTerms = row.saleOrder.items.map((it) => `${it.code} ${it.itemName}`).join(" ");
      const haystack = [
        row.soNumber,
        row.docNumber,
        row.date,
        row.dateIso,
        row.partyName,
        backingSource,
        orderStatus,
        row.paymentStatus,
        String(totalUnits),
        `${row.taxPercent}%`,
        String(row.taxAmount),
        String(row.totalAmount),
        String(row.receivedAmount),
        String(row.balanceDue),
        itemTerms,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) {
        continue;
      }
    }

    rows.push({
      id: row.saleOrder.id,
      soNumber: row.soNumber,
      invoiceNumber: row.docNumber,
      date: row.date,
      dateIso: row.dateIso,
      partyName: row.partyName,
      backingSource,
      orderStatus,
      totalUnits,
      taxPercent: row.taxPercent,
      taxAmount: row.taxAmount,
      invoiceTotal: row.totalAmount,
      receivedAmount: row.receivedAmount,
      balanceDue: row.balanceDue,
      paymentStatus: row.paymentStatus,
    });
  }

  return rows;
}

export function buildInventoryValuationReportRows(
  inventoryItems: ReportInventoryLike[],
  masterItems: ReportMasterLike[],
  filters?: {
    searchQuery?: string | undefined;
    locationFilter?: string | undefined;
    healthFilter?: string | undefined;
    uomFilter?: string | undefined;
  },
): InventoryValuationRow[] {
  const masterByCode = new Map<string, ReportMasterLike>();
  for (const m of masterItems) {
    if (m.category === "Items" && m.code) {
      masterByCode.set(m.code.trim().toLowerCase(), m);
    }
  }
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const locationFilter = filters?.locationFilter?.trim() ?? "";
  const healthFilter = filters?.healthFilter?.trim() ?? "";
  const uomFilter = filters?.uomFilter?.trim() ?? "";

  return inventoryItems
    .map((inv) => {
      const master = masterByCode.get(inv.code.trim().toLowerCase());
      const unitRate =
        master?.rate !== undefined && Number.isFinite(master.rate) && master.rate >= 0
          ? roundCurrency(master.rate)
          : 0;
      const onHand = Math.max(0, Number(inv.onHand) || 0);
      const stockValue = roundCurrency(onHand * unitRate);
      const stockHealth: InventoryValuationRow["stockHealth"] =
        onHand <= 0 ? "Out of Stock" : onHand <= inv.reorderAt ? "Low Stock" : "Healthy";

      return {
        id: inv.id,
        code: inv.code,
        name: inv.name,
        location: inv.location || "Unassigned",
        uom: master?.uom || "UNITS",
        onHand,
        reorderAt: inv.reorderAt,
        stockHealth,
        unitRate,
        stockValue,
      };
    })
    .filter((row) => {
      if (locationFilter && locationFilter !== "ALL" && row.location !== locationFilter) {
        return false;
      }
      if (healthFilter && healthFilter !== "ALL" && row.stockHealth !== healthFilter) {
        return false;
      }
      if (uomFilter && uomFilter !== "ALL" && row.uom !== uomFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          row.code,
          row.name,
          row.location,
          row.uom,
          row.stockHealth,
          String(row.onHand),
          String(row.reorderAt),
          String(row.unitRate),
          String(row.stockValue),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.stockValue - a.stockValue || b.onHand - a.onHand);
}

export function buildExecutiveSummaryReport(params: {
  masterRecords: ReportMasterLike[];
  inventoryRecords: ReportInventoryLike[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  stockMovements: ReportStockMovementLike[];
  directPayments?: DirectPaymentEntry[];
}): ExecutiveSummaryReport {
  const {
    masterRecords,
    inventoryRecords,
    purchaseOrders,
    goodsReceipts,
    saleOrders,
    stockMovements,
    directPayments = [],
  } = params;

  const rateLookup = buildItemRateLookup(masterRecords);
  const invRows = buildInventoryValuationReportRows(inventoryRecords, masterRecords);

  const activeItemsCount = masterRecords.filter(
    (m) => m.category === "Items" && m.status === "Active",
  ).length;
  const activeVendorsCount = masterRecords.filter(
    (m) =>
      m.category === "Party" &&
      m.status === "Active" &&
      (m.partyType === "Vendor" || m.partyType === "Both" || !m.partyType),
  ).length;
  const activeCustomersCount = masterRecords.filter(
    (m) =>
      m.category === "Party" &&
      m.status === "Active" &&
      (m.partyType === "Customer" || m.partyType === "Both" || !m.partyType),
  ).length;

  const totalInventoryUnits = invRows.reduce((s, r) => s + r.onHand, 0);
  const totalInventoryValue = roundCurrency(invRows.reduce((s, r) => s + r.stockValue, 0));
  const outOfStockCount = invRows.filter((r) => r.stockHealth === "Out of Stock").length;
  const lowStockCount = invRows.filter((r) => r.stockHealth !== "Healthy").length;

  const completedPIs = purchaseOrders.filter(
    (p) => p.status === "Completed / Fully Received",
  ).length;
  const openPIs = purchaseOrders.length - completedPIs;

  const totalGRNUnits = goodsReceipts.reduce(
    (s, grn) => s + grn.items.reduce((isum, it) => isum + Math.max(0, it.receivedQty), 0),
    0,
  );
  const dispatchedSaleOrders = saleOrders.filter((so) => so.status === "Dispatched").length;

  const vendorRows = buildVendorPaymentRows(goodsReceipts, directPayments);
  const salesRows = buildSalesInvoicePaymentRows(saleOrders, rateLookup, directPayments);
  const paymentMetrics = summarizePaymentMetrics(vendorRows, salesRows);

  return {
    activeItemsCount,
    activeVendorsCount,
    activeCustomersCount,
    totalInventoryUnits,
    totalInventoryValue,
    lowStockCount,
    outOfStockCount,
    totalPIs: purchaseOrders.length,
    openPIs,
    completedPIs,
    totalGRNs: goodsReceipts.length,
    totalGRNUnits,
    totalSaleOrders: saleOrders.length,
    dispatchedSaleOrders,
    totalMovements: stockMovements.length,
    paymentMetrics,
  };
}

export function buildPaymentsAgingRows(params: {
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  masterRecords: ReportMasterLike[];
  directPayments?: DirectPaymentEntry[];
  debitCreditNotes?: DebitCreditNoteRecord[];
  fromDate?: string | undefined;
  toDate?: string | undefined;
  searchQuery?: string | undefined;
  categoryFilter?: string | undefined;
  paymentStatusFilter?: string | undefined;
}): MixedPaymentRow[] {
  const rateLookup = buildItemRateLookup(params.masterRecords);
  const vendorRows = buildVendorPaymentRows(params.goodsReceipts, params.directPayments ?? []);
  const salesRows = buildSalesInvoicePaymentRows(
    params.saleOrders,
    rateLookup,
    params.directPayments ?? [],
  );
  const mixed = buildMixedPaymentLedger(vendorRows, salesRows, {
    fromDate: params.fromDate,
    toDate: params.toDate,
  });

  const fromDate = params.fromDate?.trim() ?? "";
  const toDate = params.toDate?.trim() ?? "";

  for (const note of params.debitCreditNotes ?? []) {
    if (note.status !== "Posted") continue;
    const dateIso = normalizePaymentDate(note.dateIso);
    if (fromDate && dateIso < fromDate) continue;
    if (toDate && dateIso > toDate) continue;
    const totalAmt = roundCurrency(note.totalAmount);
    if (totalAmt <= 0) continue;

    mixed.push({
      id: `dcn-mix-${note.id}`,
      category: note.partyContext === "Vendor" ? "Vendor Payment" : "Sales Invoice Payment",
      direction:
        (note.partyContext === "Vendor" && note.noteType === "Debit Note") ||
        (note.partyContext === "Customer" && note.noteType === "Credit Note")
          ? "Inflow"
          : "Outflow",
      sourceKind: note.partyContext === "Vendor" ? "direct-vendor" : "direct-sales",
      sourceId: note.id,
      docNumber: note.noteNumber,
      counterpartyName: note.partyName,
      sourceRef: `${note.noteType} · ${note.referenceDocNumber}`,
      date: note.dateIso,
      dateIso,
      taxPercent: roundCurrency(note.taxPercent),
      taxAmount: roundCurrency(note.taxAmount),
      totalAmount: totalAmt,
      settledAmount: totalAmt,
      balanceDue: 0,
      paymentStatus: "Paid",
      paymentDate: dateIso,
      paymentMode: note.noteType,
      paymentReference: note.referenceDocNumber,
      notes: note.reason,
    });
  }

  mixed.sort((a, b) => {
    const cmp = b.dateIso.localeCompare(a.dateIso);
    return cmp !== 0 ? cmp : b.docNumber.localeCompare(a.docNumber);
  });

  const q = params.searchQuery?.trim().toLowerCase() ?? "";
  const categoryFilter = params.categoryFilter?.trim() ?? "";
  const paymentStatusFilter = params.paymentStatusFilter?.trim() ?? "";

  return mixed.filter((row) => {
    if (categoryFilter && categoryFilter !== "ALL" && row.category !== categoryFilter) {
      return false;
    }
    if (
      paymentStatusFilter &&
      paymentStatusFilter !== "ALL" &&
      row.paymentStatus !== paymentStatusFilter
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        row.date,
        row.dateIso,
        row.category,
        row.direction,
        row.docNumber,
        row.counterpartyName,
        row.sourceRef,
        row.paymentStatus,
        `${row.taxPercent}%`,
        String(row.taxAmount),
        String(row.totalAmount),
        String(row.settledAmount),
        String(row.balanceDue),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsvContent(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...bodyLines].join("\r\n");
}

import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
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

export type ReportTab = "overview" | "procurement" | "sales" | "inventory" | "payments";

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

export function buildProcurementReportRows(
  purchaseOrders: PurchaseOrder[],
  goodsReceipts: GoodsReceipt[],
  filters?: {
    fromDate?: string | undefined;
    toDate?: string | undefined;
    searchQuery?: string | undefined;
  },
): ProcurementReportRow[] {
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const fromDate = filters?.fromDate?.trim() ?? "";
  const toDate = filters?.toDate?.trim() ?? "";

  const rows: ProcurementReportRow[] = [];
  for (const po of purchaseOrders) {
    const dateIso = normalizePaymentDate(po.date);
    if (fromDate && dateIso < fromDate) continue;
    if (toDate && dateIso > toDate) continue;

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

    if (
      q &&
      !po.poNumber.toLowerCase().includes(q) &&
      !po.supplierName.toLowerCase().includes(q) &&
      !po.status.toLowerCase().includes(q) &&
      !linkedGrns.some((g) => g.toLowerCase().includes(q)) &&
      !po.items.some(
        (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
      )
    ) {
      continue;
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
  },
): SalesReportRow[] {
  const salesPaymentRows = buildSalesInvoicePaymentRows(saleOrders, itemRateLookup, []);
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";
  const fromDate = filters?.fromDate?.trim() ?? "";
  const toDate = filters?.toDate?.trim() ?? "";

  const rows: SalesReportRow[] = [];
  for (const row of salesPaymentRows) {
    if (!row.saleOrder) continue;
    if (fromDate && row.dateIso < fromDate) continue;
    if (toDate && row.dateIso > toDate) continue;

    const totalUnits = row.saleOrder.items.reduce((s, it) => s + Math.max(0, it.qty), 0);
    const backingSource = row.saleOrder.backingSource ?? "Stock";

    if (
      q &&
      !row.soNumber.toLowerCase().includes(q) &&
      !row.docNumber.toLowerCase().includes(q) &&
      !row.partyName.toLowerCase().includes(q) &&
      !backingSource.toLowerCase().includes(q) &&
      !row.saleOrder.status.toLowerCase().includes(q)
    ) {
      continue;
    }

    rows.push({
      id: row.saleOrder.id,
      soNumber: row.soNumber,
      invoiceNumber: row.docNumber,
      date: row.date,
      dateIso: row.dateIso,
      partyName: row.partyName,
      backingSource,
      orderStatus: row.saleOrder.status,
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
  },
): InventoryValuationRow[] {
  const masterByCode = new Map<string, ReportMasterLike>();
  for (const m of masterItems) {
    if (m.category === "Items" && m.code) {
      masterByCode.set(m.code.trim().toLowerCase(), m);
    }
  }
  const q = filters?.searchQuery?.trim().toLowerCase() ?? "";

  return inventoryItems
    .filter((inv) => {
      if (!q) return true;
      return (
        inv.code.toLowerCase().includes(q) ||
        inv.name.toLowerCase().includes(q) ||
        inv.location.toLowerCase().includes(q)
      );
    })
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
  fromDate?: string | undefined;
  toDate?: string | undefined;
  searchQuery?: string | undefined;
}): MixedPaymentRow[] {
  const rateLookup = buildItemRateLookup(params.masterRecords);
  const vendorRows = buildVendorPaymentRows(params.goodsReceipts, params.directPayments ?? []);
  const salesRows = buildSalesInvoicePaymentRows(
    params.saleOrders,
    rateLookup,
    params.directPayments ?? [],
  );
  return buildMixedPaymentLedger(vendorRows, salesRows, {
    fromDate: params.fromDate,
    toDate: params.toDate,
    searchQuery: params.searchQuery,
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

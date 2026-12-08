import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  ClipboardCheck,
  Download,
  Filter,
  IndianRupee,
  Layers,
  Maximize2,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import type { SaleOrder } from "@/utils/sale-orders";
import type { DirectPaymentEntry } from "@/utils/payments";
import type { DebitCreditNoteRecord } from "@/utils/debit-credit-notes";
import {
  buildExecutiveSummaryMatrixRows,
  buildExecutiveSummaryReport,
  buildInventoryValuationReportRows,
  buildItemRateLookup,
  buildPaymentsAgingRows,
  buildProcurementReportRows,
  buildSalesReportRows,
  toCsvContent,
  type ReportInventoryLike,
  type ReportMasterLike,
  type ReportStockMovementLike,
  type ReportTab,
} from "@/utils/reports";
import { roundCurrency } from "@/utils/sale-orders";
import { getProcurementStatusLabel } from "@/utils/procurement-lock";
import { buildVendorLedgerAccounts, formatTallyBalance } from "@/utils/vendor-ledger";
import { VendorLedgerReportView } from "./VendorLedgerReportView";

function getCardAccentClasses(id: ReportTab, active: boolean) {
  if (active) {
    return "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm";
  }
  switch (id) {
    case "overview":
      return "border-indigo-200/90 bg-gradient-to-br from-indigo-50/50 via-card to-card hover:border-indigo-400 shadow-2xs hover:shadow-sm";
    case "procurement":
      return "border-emerald-200/90 bg-gradient-to-br from-emerald-50/50 via-card to-card hover:border-emerald-400 shadow-2xs hover:shadow-sm";
    case "sales":
      return "border-blue-200/90 bg-gradient-to-br from-blue-50/50 via-card to-card hover:border-blue-400 shadow-2xs hover:shadow-sm";
    case "inventory":
      return "border-amber-200/90 bg-gradient-to-br from-amber-50/50 via-card to-card hover:border-amber-400 shadow-2xs hover:shadow-sm";
    case "payments":
      return "border-violet-200/90 bg-gradient-to-br from-violet-50/50 via-card to-card hover:border-violet-400 shadow-2xs hover:shadow-sm";
    case "vendor-ledger":
      return "border-rose-200/90 bg-gradient-to-br from-rose-50/50 via-card to-card hover:border-rose-400 shadow-2xs hover:shadow-sm";
    default:
      return "border-border bg-card hover:border-primary/40 shadow-2xs";
  }
}

function getIconAccentClasses(id: ReportTab, active: boolean) {
  if (active) {
    return "border-primary/30 bg-primary text-primary-foreground";
  }
  switch (id) {
    case "overview":
      return "border-indigo-200 bg-indigo-100/90 text-indigo-700";
    case "procurement":
      return "border-emerald-200 bg-emerald-100/90 text-emerald-700";
    case "sales":
      return "border-blue-200 bg-blue-100/90 text-blue-700";
    case "inventory":
      return "border-amber-200 bg-amber-100/90 text-amber-700";
    case "payments":
      return "border-violet-200 bg-violet-100/90 text-violet-700";
    case "vendor-ledger":
      return "border-rose-200 bg-rose-100/90 text-rose-700";
    default:
      return "border-border bg-muted/50 text-foreground";
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const REPORT_TABS: ReadonlyArray<{
  id: ReportTab;
  label: string;
  description: string;
  icon: typeof BarChart3;
}> = [
  {
    id: "overview",
    label: "Executive Summary",
    description: "Cross-module operational snapshot, KPIs, and cashflow position",
    icon: BarChart3,
  },
  {
    id: "procurement",
    label: "Procurement & GRN",
    description: "Purchase Order fulfillment, ordered vs received units, and linked GRNs",
    icon: ClipboardCheck,
  },
  {
    id: "sales",
    label: "Sales & Invoices",
    description: "Sale orders, GST breakdown, invoice totals, and balance due",
    icon: Receipt,
  },
  {
    id: "inventory",
    label: "Inventory & Valuation",
    description: "Warehouse on-hand stock, reorder health, unit rates, and stock value",
    icon: Boxes,
  },
  {
    id: "payments",
    label: "Payments & Aging",
    description: "Combined customer receivables, vendor payables, and open balances",
    icon: IndianRupee,
  },
  {
    id: "vendor-ledger",
    label: "Vendor Ledger (Tally)",
    description: "Tally-style vendor ledger with month-wise summary and invoice/voucher drill-down",
    icon: Scale,
  },
];

export function ReportsModule({
  masterRecords,
  inventoryRecords,
  purchaseOrders,
  goodsReceipts,
  saleOrders,
  stockMovements,
  directPayments,
  debitCreditNotes = [],
  isRefreshing,
  onRefresh,
}: {
  masterRecords: ReportMasterLike[];
  inventoryRecords: ReportInventoryLike[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  stockMovements: ReportStockMovementLike[];
  directPayments: DirectPaymentEntry[];
  debitCreditNotes?: DebitCreditNoteRecord[];
  isRefreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
}) {
  const [activeTab, setActiveTab] = useState<ReportTab | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isLocalRefreshing, setIsLocalRefreshing] = useState(false);

  // Header & Column Filtration States
  const [areaFilter, setAreaFilter] = useState("ALL");
  const [poStatusFilter, setPoStatusFilter] = useState("ALL");
  const [poVendorFilter, setPoVendorFilter] = useState("ALL");
  const [salesOrderStatusFilter, setSalesOrderStatusFilter] = useState("ALL");
  const [salesPaymentStatusFilter, setSalesPaymentStatusFilter] = useState("ALL");
  const [salesSourceFilter, setSalesSourceFilter] = useState("ALL");
  const [invLocationFilter, setInvLocationFilter] = useState("ALL");
  const [invHealthFilter, setInvHealthFilter] = useState("ALL");
  const [invUomFilter, setInvUomFilter] = useState("ALL");
  const [payCategoryFilter, setPayCategoryFilter] = useState("ALL");
  const [payStatusFilter, setPayStatusFilter] = useState("ALL");
  const [columnSearchText, setColumnSearchText] = useState("");

  const refreshing = Boolean(isRefreshing || isLocalRefreshing);

  useEffect(() => {
    if (!activeTab) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        const openDialogs = document.querySelectorAll('[role="dialog"]');
        if (openDialogs.length <= 1) {
          setActiveTab(null);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab]);

  const combinedSearchQuery = useMemo(() => {
    const parts = [searchQuery.trim(), columnSearchText.trim()].filter(Boolean);
    return parts.join(" ");
  }, [searchQuery, columnSearchText]);

  const rateLookup = useMemo(() => buildItemRateLookup(masterRecords), [masterRecords]);

  const executiveSummary = useMemo(
    () =>
      buildExecutiveSummaryReport({
        masterRecords,
        inventoryRecords,
        purchaseOrders,
        goodsReceipts,
        saleOrders,
        stockMovements,
        directPayments,
      }),
    [
      masterRecords,
      inventoryRecords,
      purchaseOrders,
      goodsReceipts,
      saleOrders,
      stockMovements,
      directPayments,
    ],
  );

  const executiveMatrixRows = useMemo(
    () =>
      buildExecutiveSummaryMatrixRows(executiveSummary, formatInr, {
        searchQuery: combinedSearchQuery,
        areaFilter,
      }),
    [executiveSummary, combinedSearchQuery, areaFilter],
  );

  const procurementRows = useMemo(
    () =>
      buildProcurementReportRows(purchaseOrders, goodsReceipts, {
        fromDate,
        toDate,
        searchQuery: combinedSearchQuery,
        statusFilter: poStatusFilter,
        vendorFilter: poVendorFilter,
      }),
    [
      purchaseOrders,
      goodsReceipts,
      fromDate,
      toDate,
      combinedSearchQuery,
      poStatusFilter,
      poVendorFilter,
    ],
  );

  const salesRows = useMemo(
    () =>
      buildSalesReportRows(saleOrders, rateLookup, {
        fromDate,
        toDate,
        searchQuery: combinedSearchQuery,
        orderStatusFilter: salesOrderStatusFilter,
        paymentStatusFilter: salesPaymentStatusFilter,
        sourceFilter: salesSourceFilter,
      }),
    [
      saleOrders,
      rateLookup,
      fromDate,
      toDate,
      combinedSearchQuery,
      salesOrderStatusFilter,
      salesPaymentStatusFilter,
      salesSourceFilter,
    ],
  );

  const inventoryRows = useMemo(
    () =>
      buildInventoryValuationReportRows(inventoryRecords, masterRecords, {
        searchQuery: combinedSearchQuery,
        locationFilter: invLocationFilter,
        healthFilter: invHealthFilter,
        uomFilter: invUomFilter,
      }),
    [
      inventoryRecords,
      masterRecords,
      combinedSearchQuery,
      invLocationFilter,
      invHealthFilter,
      invUomFilter,
    ],
  );

  const paymentsAgingRows = useMemo(
    () =>
      buildPaymentsAgingRows({
        goodsReceipts,
        saleOrders,
        masterRecords,
        directPayments,
        debitCreditNotes,
        fromDate,
        toDate,
        searchQuery: combinedSearchQuery,
        categoryFilter: payCategoryFilter,
        paymentStatusFilter: payStatusFilter,
      }),
    [
      goodsReceipts,
      saleOrders,
      masterRecords,
      directPayments,
      debitCreditNotes,
      fromDate,
      toDate,
      combinedSearchQuery,
      payCategoryFilter,
      payStatusFilter,
    ],
  );

  const vendorLedgerAccounts = useMemo(
    () =>
      buildVendorLedgerAccounts({
        masterRecords,
        purchaseOrders,
        goodsReceipts,
        directPayments,
        debitCreditNotes,
        fromDate,
        toDate,
      }),
    [
      masterRecords,
      purchaseOrders,
      goodsReceipts,
      directPayments,
      debitCreditNotes,
      fromDate,
      toDate,
    ],
  );

  // Distinct Header Filter Options
  const distinctPoStatuses = useMemo(
    () => Array.from(new Set(purchaseOrders.map((p) => p.status).filter(Boolean))),
    [purchaseOrders],
  );
  const distinctPoVendors = useMemo(
    () => Array.from(new Set(purchaseOrders.map((p) => p.supplierName).filter(Boolean))),
    [purchaseOrders],
  );
  const distinctSalesOrderStatuses = useMemo(
    () => Array.from(new Set(saleOrders.map((s) => s.status).filter(Boolean))),
    [saleOrders],
  );
  const distinctSalesSources = useMemo(
    () => Array.from(new Set(saleOrders.map((s) => s.backingSource ?? "Stock").filter(Boolean))),
    [saleOrders],
  );
  const distinctInvLocations = useMemo(
    () =>
      Array.from(new Set(inventoryRecords.map((i) => i.location || "Unassigned").filter(Boolean))),
    [inventoryRecords],
  );
  const distinctInvUoms = useMemo(() => {
    const all = buildInventoryValuationReportRows(inventoryRecords, masterRecords);
    return Array.from(new Set(all.map((r) => r.uom).filter(Boolean)));
  }, [inventoryRecords, masterRecords]);
  const distinctPaymentCategories = useMemo(() => {
    const all = buildPaymentsAgingRows({
      goodsReceipts,
      saleOrders,
      masterRecords,
      directPayments,
      debitCreditNotes,
    });
    return Array.from(new Set(all.map((r) => r.category).filter(Boolean)));
  }, [goodsReceipts, saleOrders, masterRecords, directPayments, debitCreditNotes]);

  const inventoryTotalValue = useMemo(
    () => roundCurrency(inventoryRows.reduce((s, r) => s + r.stockValue, 0)),
    [inventoryRows],
  );

  const inventoryTotalUnits = useMemo(
    () => inventoryRows.reduce((s, r) => s + r.onHand, 0),
    [inventoryRows],
  );

  function resetAllFilters() {
    setSearchQuery("");
    setColumnSearchText("");
    setFromDate("");
    setToDate("");
    setAreaFilter("ALL");
    setPoStatusFilter("ALL");
    setPoVendorFilter("ALL");
    setSalesOrderStatusFilter("ALL");
    setSalesPaymentStatusFilter("ALL");
    setSalesSourceFilter("ALL");
    setInvLocationFilter("ALL");
    setInvHealthFilter("ALL");
    setInvUomFilter("ALL");
    setPayCategoryFilter("ALL");
    setPayStatusFilter("ALL");
  }

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setIsLocalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsLocalRefreshing(false);
    }
  }

  function handleDownloadCsv(tabOverride?: ReportTab) {
    const targetTab = tabOverride ?? activeTab ?? "overview";

    if (targetTab === "overview") {
      const csv = toCsvContent(
        ["Module Area", "Key Volume", "Financial Value", "Open / Pending"],
        executiveMatrixRows.map((r) => [
          r.moduleArea,
          r.keyVolume,
          r.financialValue,
          r.openPending,
        ]),
      );
      downloadCsvFile(`erp-executive-summary-${todayIso()}.csv`, csv);
      toast.success("Downloaded Executive Summary CSV.");
      return;
    }

    if (targetTab === "procurement") {
      const csv = toCsvContent(
        [
          "PO Number",
          "Date",
          "Vendor",
          "Status",
          "Ordered Units",
          "Received Units",
          "Pending Units",
          "Fulfillment %",
          "Linked GRNs",
        ],
        procurementRows.map((r) => [
          r.poNumber,
          r.dateIso,
          r.supplierName,
          getProcurementStatusLabel(r.status),
          r.orderedUnits,
          r.receivedUnits,
          r.pendingUnits,
          `${r.fulfillmentPct}%`,
          r.linkedGrns.join("; "),
        ]),
      );
      downloadCsvFile(`procurement-grn-report-${todayIso()}.csv`, csv);
      toast.success("Downloaded Procurement & GRN Report CSV.");
      return;
    }

    if (targetTab === "sales") {
      const csv = toCsvContent(
        [
          "SO Number",
          "Invoice Number",
          "Date",
          "Customer / Party",
          "Backing Source",
          "Order Status",
          "Units",
          "GST (%)",
          "GST Amount (INR)",
          "Invoice Total (INR)",
          "Received (INR)",
          "Balance (INR)",
          "Payment Status",
        ],
        salesRows.map((r) => [
          r.soNumber,
          r.invoiceNumber,
          r.dateIso,
          r.partyName,
          r.backingSource,
          r.orderStatus,
          r.totalUnits,
          r.taxPercent,
          r.taxAmount,
          r.invoiceTotal,
          r.receivedAmount,
          r.balanceDue,
          r.paymentStatus,
        ]),
      );
      downloadCsvFile(`sales-invoices-report-${todayIso()}.csv`, csv);
      toast.success("Downloaded Sales & Invoices Report CSV.");
      return;
    }

    if (targetTab === "inventory") {
      const csv = toCsvContent(
        [
          "Item Code",
          "Item Name",
          "Location",
          "UOM",
          "On Hand",
          "Reorder Level",
          "Stock Health",
          "Unit Rate (INR)",
          "Stock Value (INR)",
        ],
        inventoryRows.map((r) => [
          r.code,
          r.name,
          r.location,
          r.uom,
          r.onHand,
          r.reorderAt,
          r.stockHealth,
          r.unitRate,
          r.stockValue,
        ]),
      );
      downloadCsvFile(`inventory-valuation-report-${todayIso()}.csv`, csv);
      toast.success("Downloaded Inventory & Valuation Report CSV.");
      return;
    }

    if (targetTab === "vendor-ledger") {
      const csv = toCsvContent(
        [
          "Vendor Code",
          "Vendor Account",
          "Opening Balance",
          "Total Debit / Paid (INR)",
          "Total Credit / Billed (INR)",
          "Closing Balance",
          "Vouchers",
          "Balance Status",
        ],
        vendorLedgerAccounts.map((acc) => [
          acc.vendorCode,
          acc.vendorName,
          formatTallyBalance(acc.openingBalanceCr),
          acc.totalDebit,
          acc.totalCredit,
          formatTallyBalance(acc.closingBalanceCr),
          acc.voucherCount,
          acc.balanceType,
        ]),
      );
      downloadCsvFile(`tally-vendor-ledger-${todayIso()}.csv`, csv);
      toast.success("Downloaded Tally Vendor Ledger CSV.");
      return;
    }

    const csv = toCsvContent(
      [
        "Date",
        "Category",
        "Direction",
        "Doc No",
        "Counterparty",
        "Source Ref",
        "GST (%)",
        "GST Amount (INR)",
        "Total (INR)",
        "Settled (INR)",
        "Balance (INR)",
        "Status",
      ],
      paymentsAgingRows.map((r) => [
        r.dateIso,
        r.category,
        r.direction,
        r.docNumber,
        r.counterpartyName,
        r.sourceRef,
        r.taxPercent,
        r.taxAmount,
        r.totalAmount,
        r.settledAmount,
        r.balanceDue,
        r.paymentStatus,
      ]),
    );
    downloadCsvFile(`payments-aging-report-${todayIso()}.csv`, csv);
    toast.success("Downloaded Payments & Aging Report CSV.");
  }

  function getCardMeta(tabId: ReportTab) {
    switch (tabId) {
      case "overview":
        return {
          metric: `${executiveSummary.paymentMetrics.netCashflow >= 0 ? "+" : ""}${formatInr(executiveSummary.paymentMetrics.netCashflow)}`,
          subtext: `${executiveMatrixRows.length} operational area(s)`,
        };
      case "procurement":
        return {
          metric: `${procurementRows.length} PO(s)`,
          subtext: `${executiveSummary.totalGRNs} GRN(s) linked`,
        };
      case "sales":
        return {
          metric: formatInr(salesRows.reduce((sum, r) => sum + r.invoiceTotal, 0)),
          subtext: `${salesRows.length} invoice(s)`,
        };
      case "inventory":
        return {
          metric: formatInr(inventoryTotalValue),
          subtext: `${inventoryRows.length} item(s)`,
        };
      case "payments":
        return {
          metric: formatInr(paymentsAgingRows.reduce((sum, r) => sum + r.balanceDue, 0)),
          subtext: `${paymentsAgingRows.length} record(s)`,
        };
      case "vendor-ledger":
        return {
          metric: formatTallyBalance(
            roundCurrency(vendorLedgerAccounts.reduce((s, a) => s + a.closingBalanceCr, 0)),
          ),
          subtext: `${vendorLedgerAccounts.length} vendor ledger(s)`,
        };
    }
  }

  const hasFilters =
    searchQuery.trim() !== "" ||
    columnSearchText.trim() !== "" ||
    fromDate !== "" ||
    toDate !== "" ||
    areaFilter !== "ALL" ||
    poStatusFilter !== "ALL" ||
    poVendorFilter !== "ALL" ||
    salesOrderStatusFilter !== "ALL" ||
    salesPaymentStatusFilter !== "ALL" ||
    salesSourceFilter !== "ALL" ||
    invLocationFilter !== "ALL" ||
    invHealthFilter !== "ALL" ||
    invUomFilter !== "ALL" ||
    payCategoryFilter !== "ALL" ||
    payStatusFilter !== "ALL";

  const activeTabInfo = REPORT_TABS.find((t) => t.id === activeTab) ?? null;

  return (
    <div className="space-y-6">
      {/* Main Landing Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Report</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select any report card below to open its full-screen workspace with multi-parameter
            header filtration and CSV export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing}
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          )}
          <Button
            type="button"
            onClick={() => handleDownloadCsv()}
            className="h-10 px-4 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-4" aria-hidden="true" />
            Download CSV
          </Button>
        </div>
      </header>

      {/* Global Search / Date Filter Bar + Interactive Report Category Cards */}
      <section aria-label="Report categories and filters" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3">
          <div className="relative w-full sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search report rows"
              placeholder="Search across all report parameters..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-9 bg-background text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Input
              type="date"
              aria-label="Report from date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
            />
            <Input
              type="date"
              aria-label="Report to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
            />
            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetAllFilters}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const meta = getCardMeta(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-expanded={active}
                aria-haspopup="dialog"
                className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${getCardAccentClasses(
                  tab.id,
                  active,
                )}`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex size-9 items-center justify-center rounded-lg border ${getIconAccentClasses(
                        tab.id,
                        active,
                      )}`}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0">
                      Full View
                      <Maximize2 className="size-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-foreground break-words">{tab.label}</h2>
                    <p className="mt-1 text-xs text-muted-foreground line-clamp-2 break-words">
                      {tab.description}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5 border-t border-border/60 pt-3">
                  <span className="font-mono text-xs font-bold tabular-nums text-foreground break-words">
                    {meta.metric}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground break-words">
                    {meta.subtext}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* FULL-SCREEN REPORT VIEW */}
      {activeTab && activeTabInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeTabInfo.label} full-screen report view`}
          className="fixed inset-0 z-50 flex flex-col bg-background overflow-hidden"
        >
          {/* Full-Screen Top Navigation & Action Bar */}
          <header className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab(null)}
                  className="h-9 gap-1.5 px-3 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to Reports
                </Button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-semibold text-foreground truncate">
                      {activeTabInfo.label}
                    </h2>
                    <span className="hidden sm:inline-flex items-center rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Full-Screen View
                    </span>
                  </div>
                  <p className="hidden md:block text-xs text-muted-foreground truncate">
                    {activeTabInfo.description}
                  </p>
                </div>
              </div>

              {/* Quick Report Switcher + Export & Refresh Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="hidden xl:flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
                  {REPORT_TABS.map((t) => {
                    const TabIcon = t.icon;
                    const isCurrent = t.id === activeTab;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <TabIcon className="size-3.5" aria-hidden="true" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {onRefresh && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleRefreshClick()}
                    disabled={refreshing}
                    className="h-9 px-3 text-xs font-medium cursor-pointer"
                  >
                    <RefreshCw
                      className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleDownloadCsv(activeTab)}
                  className="h-9 gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Export CSV
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Close full-screen report view"
                  onClick={() => setActiveTab(null)}
                  className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Close</span>
                </Button>
              </div>
            </div>

            {/* Full Header Filtration & Multi-Parameter Responsive Search Bar */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Full-screen search across all parameters"
                  placeholder="Search across all parameters (code, party, status, amount, date)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 pl-9 bg-background text-xs sm:text-sm"
                />
              </div>

              {activeTab !== "inventory" && (
                <>
                  <div className="lg:col-span-2">
                    <Input
                      type="date"
                      aria-label="Full-screen report from date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-9 w-full bg-background text-xs font-mono"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <Input
                      type="date"
                      aria-label="Full-screen report to date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-9 w-full bg-background text-xs font-mono"
                    />
                  </div>
                </>
              )}

              {/* Report-Specific Header Parameter Filters */}
              {activeTab === "overview" && (
                <div className="lg:col-span-3">
                  <Select value={areaFilter} onValueChange={setAreaFilter}>
                    <SelectTrigger
                      aria-label="Filter by module area"
                      className="h-9 bg-background text-xs"
                    >
                      <Filter className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      <SelectValue placeholder="All Module Areas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Module Areas</SelectItem>
                      <SelectItem value="Master Data & Catalog">
                        Master Data &amp; Catalog
                      </SelectItem>
                      <SelectItem value="Warehouse Inventory">Warehouse Inventory</SelectItem>
                      <SelectItem value="Procurement (PO & GRN)">
                        Procurement (PO &amp; GRN)
                      </SelectItem>
                      <SelectItem value="Sales Orders & Invoices">
                        Sales Orders &amp; Invoices
                      </SelectItem>
                      <SelectItem value="Payments (Receivable & Payable)">
                        Payments (Receivable &amp; Payable)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {activeTab === "procurement" && (
                <>
                  <div className="lg:col-span-2">
                    <Select value={poStatusFilter} onValueChange={setPoStatusFilter}>
                      <SelectTrigger
                        aria-label="Filter by PO status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All PO Statuses</SelectItem>
                        {distinctPoStatuses.map((status) => (
                          <SelectItem key={status} value={status}>
                            {getProcurementStatusLabel(status)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select value={poVendorFilter} onValueChange={setPoVendorFilter}>
                      <SelectTrigger
                        aria-label="Filter by PO vendor"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Vendors" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Vendors</SelectItem>
                        {distinctPoVendors.map((vendor) => (
                          <SelectItem key={vendor} value={vendor}>
                            {vendor}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {activeTab === "sales" && (
                <>
                  <div className="lg:col-span-2">
                    <Select
                      value={salesOrderStatusFilter}
                      onValueChange={setSalesOrderStatusFilter}
                    >
                      <SelectTrigger
                        aria-label="Filter by sale order status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="Order Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Order Statuses</SelectItem>
                        {distinctSalesOrderStatuses.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select
                      value={salesPaymentStatusFilter}
                      onValueChange={setSalesPaymentStatusFilter}
                    >
                      <SelectTrigger
                        aria-label="Filter by invoice payment status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="Payment Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Payment Statuses</SelectItem>
                        <SelectItem value="Paid">Paid</SelectItem>
                        <SelectItem value="Partial">Partial</SelectItem>
                        <SelectItem value="Unpaid">Unpaid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {activeTab === "inventory" && (
                <>
                  <div className="lg:col-span-3">
                    <Select value={invHealthFilter} onValueChange={setInvHealthFilter}>
                      <SelectTrigger
                        aria-label="Filter by stock health"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Stock Health" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Stock Health</SelectItem>
                        <SelectItem value="Healthy">Healthy</SelectItem>
                        <SelectItem value="Low Stock">Low Stock</SelectItem>
                        <SelectItem value="Out of Stock">Out of Stock</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-3">
                    <Select value={invLocationFilter} onValueChange={setInvLocationFilter}>
                      <SelectTrigger
                        aria-label="Filter by warehouse location"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Locations" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Locations</SelectItem>
                        {distinctInvLocations.map((loc) => (
                          <SelectItem key={loc} value={loc}>
                            {loc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select value={invUomFilter} onValueChange={setInvUomFilter}>
                      <SelectTrigger
                        aria-label="Filter by unit of measure"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All UOMs" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All UOMs</SelectItem>
                        {distinctInvUoms.map((uom) => (
                          <SelectItem key={uom} value={uom}>
                            {uom}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {activeTab === "payments" && (
                <>
                  <div className="lg:col-span-2">
                    <Select value={payCategoryFilter} onValueChange={setPayCategoryFilter}>
                      <SelectTrigger
                        aria-label="Filter by payment category"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Categories" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Categories</SelectItem>
                        {distinctPaymentCategories.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select value={payStatusFilter} onValueChange={setPayStatusFilter}>
                      <SelectTrigger
                        aria-label="Filter by payment status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="Paid">Paid</SelectItem>
                        <SelectItem value="Partial">Partial</SelectItem>
                        <SelectItem value="Unpaid">Unpaid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {hasFilters && (
                <div className="flex items-center justify-end lg:col-span-12 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetAllFilters}
                    className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Reset All Header Filters
                  </Button>
                </div>
              )}
            </div>
          </header>

          {/* Full-Screen Scrollable Report Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {/* REPORT 1: EXECUTIVE SUMMARY */}
            {activeTab === "overview" && (
              <div className="space-y-6">
                <section
                  aria-label="Executive KPIs"
                  className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">Inventory Valuation</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                      {formatInr(executiveSummary.totalInventoryValue)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {executiveSummary.totalInventoryUnits.toLocaleString("en-IN")} units ·{" "}
                      {executiveSummary.lowStockCount} low/out of stock
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Procurement Pipeline
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                      {executiveSummary.totalPIs} POs · {executiveSummary.totalGRNs} GRNs
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {executiveSummary.openPIs} open · {executiveSummary.completedPIs} completed
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Sales &amp; Dispatch
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                      {formatInr(executiveSummary.paymentMetrics.totalSalesBilled)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {executiveSummary.totalSaleOrders} SOs ·{" "}
                      {executiveSummary.dispatchedSaleOrders} dispatched
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Net Cashflow Position
                    </p>
                    <p
                      className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                        executiveSummary.paymentMetrics.netCashflow >= 0
                          ? "text-emerald-700"
                          : "text-red-600"
                      }`}
                    >
                      {executiveSummary.paymentMetrics.netCashflow >= 0 ? "+" : ""}
                      {formatInr(executiveSummary.paymentMetrics.netCashflow)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Receivable {formatInr(executiveSummary.paymentMetrics.totalSalesReceivable)} ·
                      Payable {formatInr(executiveSummary.paymentMetrics.totalVendorPayable)}
                    </p>
                  </div>
                </section>

                <section
                  aria-label="Cross-module snapshot matrix"
                  className="rounded-xl border border-border bg-card overflow-hidden"
                >
                  <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Cross-Module Operational Summary ({executiveMatrixRows.length})
                    </h3>
                    <Input
                      type="search"
                      aria-label="Filter executive table columns"
                      placeholder="Quick column filter..."
                      value={columnSearchText}
                      onChange={(e) => setColumnSearchText(e.target.value)}
                      className="h-8 w-full sm:w-56 bg-background text-xs"
                    />
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="py-2.5 pl-4 pr-3">Module Area</th>
                          <th className="py-2.5 px-3">Key Volume</th>
                          <th className="py-2.5 px-3 text-right">Financial Value</th>
                          <th className="py-2.5 px-3 text-right">Open / Pending</th>
                          <th className="py-2.5 pl-3 pr-4 text-right">Quick Drill-Down</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {executiveMatrixRows.map((row) => (
                          <tr key={row.id} className="hover:bg-muted/20">
                            <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                              {row.moduleArea}
                            </td>
                            <td className="py-3 px-3 font-mono text-muted-foreground">
                              {row.keyVolume}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                              {row.financialValue}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                              {row.openPending}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setActiveTab(row.targetTab)}
                                className="h-7 px-2 text-xs text-primary cursor-pointer"
                              >
                                {row.actionLabel}
                              </Button>
                            </td>
                          </tr>
                        ))}
                        {executiveMatrixRows.length === 0 && (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-8 text-center text-xs text-muted-foreground"
                            >
                              No operational areas match the current filter criteria.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="md:hidden divide-y divide-border">
                    {executiveMatrixRows.map((row) => (
                      <div key={row.id} className="p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{row.moduleArea}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setActiveTab(row.targetTab)}
                            className="h-7 px-2 text-xs text-primary cursor-pointer"
                          >
                            {row.actionLabel}
                          </Button>
                        </div>
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-muted-foreground">{row.keyVolume}</span>
                          <span className="font-semibold text-foreground">
                            {row.financialValue}
                          </span>
                        </div>
                        <p className="font-mono text-amber-700">{row.openPending}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* REPORT 2: PROCUREMENT & GRN */}
            {activeTab === "procurement" && (
              <section
                aria-label="Procurement and GRN fulfillment report"
                className="rounded-xl border border-border bg-card overflow-hidden"
              >
                <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Showing {procurementRows.length} Purchase Order record(s)
                  </span>
                  <Input
                    type="search"
                    aria-label="Filter procurement table columns"
                    placeholder="Filter table columns (PO, vendor, GRN, %...)"
                    value={columnSearchText}
                    onChange={(e) => setColumnSearchText(e.target.value)}
                    className="h-8 w-full sm:w-64 bg-background text-xs"
                  />
                </div>
                {procurementRows.length > 0 ? (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-3">PO Number</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Vendor</th>
                            <th className="py-2.5 px-3 text-right">Ordered</th>
                            <th className="py-2.5 px-3 text-right">Received</th>
                            <th className="py-2.5 px-3 text-right">Pending</th>
                            <th className="py-2.5 px-3 text-right">Fulfilled</th>
                            <th className="py-2.5 px-3">Linked GRNs</th>
                            <th className="py-2.5 pl-3 pr-4">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {procurementRows.map((row) => (
                            <tr key={row.id} className="hover:bg-muted/20">
                              <td className="py-3 pl-4 pr-3 font-mono font-bold text-foreground whitespace-nowrap">
                                {row.poNumber}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {row.dateIso}
                              </td>
                              <td className="py-3 px-3 font-medium text-foreground">
                                {row.supplierName}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                {row.orderedUnits}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                                {row.receivedUnits}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                                {row.pendingUnits}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                                {row.fulfillmentPct}%
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {row.linkedGrns.length > 0 ? row.linkedGrns.join(", ") : "—"}
                              </td>
                              <td className="py-3 pl-3 pr-4 text-xs font-medium text-foreground whitespace-nowrap">
                                {getProcurementStatusLabel(row.status)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border">
                      {procurementRows.map((row) => (
                        <div key={row.id} className="p-3.5 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono font-bold text-foreground">{row.poNumber}</p>
                              <p className="font-medium text-foreground break-words">
                                {row.supplierName}
                              </p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {row.dateIso}
                              </p>
                            </div>
                            <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground shrink-0">
                              {getProcurementStatusLabel(row.status)}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                            <div>
                              <span className="text-muted-foreground block text-[10px]">Ord</span>
                              <span className="font-semibold text-foreground">
                                {row.orderedUnits}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block text-[10px]">Recv</span>
                              <span className="font-semibold text-emerald-700">
                                {row.receivedUnits}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block text-[10px]">Pend</span>
                              <span className="font-semibold text-amber-700">
                                {row.pendingUnits}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground block text-[10px]">
                                Fulfilled
                              </span>
                              <span className="font-bold text-foreground">
                                {row.fulfillmentPct}%
                              </span>
                            </div>
                          </div>
                          {row.linkedGrns.length > 0 && (
                            <p className="font-mono text-[11px] text-muted-foreground break-words">
                              GRNs: {row.linkedGrns.join(", ")}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="px-6 py-12 text-center space-y-2">
                    <ClipboardCheck
                      aria-hidden="true"
                      className="mx-auto size-10 text-muted-foreground/60"
                    />
                    <p className="text-base font-semibold text-foreground">
                      No Procurement Records Match
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Purchase Orders (PO) and their GRN fulfillment metrics appear here.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* REPORT 3: SALES & INVOICES */}
            {activeTab === "sales" && (
              <section
                aria-label="Sales and invoices report"
                className="rounded-xl border border-border bg-card overflow-hidden"
              >
                <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Showing {salesRows.length} Sale Order / Invoice record(s)
                  </span>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Select value={salesSourceFilter} onValueChange={setSalesSourceFilter}>
                      <SelectTrigger
                        aria-label="Filter by backing source"
                        className="h-8 w-full sm:w-40 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Sources" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Sources</SelectItem>
                        {distinctSalesSources.map((src) => (
                          <SelectItem key={src} value={src}>
                            {src}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="search"
                      aria-label="Filter sales table columns"
                      placeholder="Filter table columns (SO, invoice, party...)"
                      value={columnSearchText}
                      onChange={(e) => setColumnSearchText(e.target.value)}
                      className="h-8 w-full sm:w-64 bg-background text-xs"
                    />
                  </div>
                </div>
                {salesRows.length > 0 ? (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-3">SO / Invoice</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Customer / Party</th>
                            <th className="py-2.5 px-3">Source</th>
                            <th className="py-2.5 px-3 text-right">Units</th>
                            <th className="py-2.5 px-3 text-right">GST</th>
                            <th className="py-2.5 px-3 text-right">Invoice Total</th>
                            <th className="py-2.5 px-3 text-right">Received</th>
                            <th className="py-2.5 px-3 text-right">Balance</th>
                            <th className="py-2.5 pl-3 pr-4 text-center">Order / Pay</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {salesRows.map((row) => (
                            <tr key={row.id} className="hover:bg-muted/20">
                              <td className="py-3 pl-4 pr-3 whitespace-nowrap">
                                <p className="font-mono font-bold text-foreground">
                                  {row.soNumber}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  {row.invoiceNumber}
                                </p>
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {row.dateIso}
                              </td>
                              <td className="py-3 px-3 font-medium text-foreground">
                                {row.partyName}
                              </td>
                              <td className="py-3 px-3 text-xs text-muted-foreground whitespace-nowrap">
                                {row.backingSource}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                {row.totalUnits}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-foreground">
                                  {row.taxPercent}%
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                  {formatInr(row.taxAmount)}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                                {formatInr(row.invoiceTotal)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                                {formatInr(row.receivedAmount)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-blue-700">
                                {formatInr(row.balanceDue)}
                              </td>
                              <td className="py-3 pl-3 pr-4 text-center text-xs whitespace-nowrap">
                                <span className="font-medium text-foreground">
                                  {row.orderStatus}
                                </span>
                                <span className="text-muted-foreground"> · </span>
                                <span className="font-semibold text-muted-foreground">
                                  {row.paymentStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border">
                      {salesRows.map((row) => (
                        <div key={row.id} className="p-3.5 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono font-bold text-foreground">
                                {row.soNumber} · {row.invoiceNumber}
                              </p>
                              <p className="font-medium text-foreground break-words">
                                {row.partyName}
                              </p>
                              <p className="text-[11px] text-muted-foreground font-mono">
                                {row.dateIso} · {row.backingSource} · {row.totalUnits} units
                              </p>
                            </div>
                            <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground shrink-0">
                              {row.orderStatus} · {row.paymentStatus}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                            <div>
                              <span className="text-muted-foreground block text-[10px]">
                                Total ({row.taxPercent}% GST)
                              </span>
                              <span className="font-semibold text-foreground">
                                {formatInr(row.invoiceTotal)}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block text-[10px]">
                                Received
                              </span>
                              <span className="font-semibold text-emerald-700">
                                {formatInr(row.receivedAmount)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground block text-[10px]">
                                Balance
                              </span>
                              <span className="font-bold text-blue-700">
                                {formatInr(row.balanceDue)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="px-6 py-12 text-center space-y-2">
                    <Receipt
                      aria-hidden="true"
                      className="mx-auto size-10 text-muted-foreground/60"
                    />
                    <p className="text-base font-semibold text-foreground">No Sale Orders Match</p>
                    <p className="text-xs text-muted-foreground">
                      Sale Orders, dispatch status, and invoice collection figures appear here.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* REPORT 4: INVENTORY & VALUATION */}
            {activeTab === "inventory" && (
              <section
                aria-label="Inventory and valuation report"
                className="rounded-xl border border-border bg-card overflow-hidden"
              >
                <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Showing {inventoryRows.length} Inventory Item(s) · Valuation{" "}
                    {formatInr(inventoryTotalValue)}
                  </span>
                  <Input
                    type="search"
                    aria-label="Filter inventory table columns"
                    placeholder="Filter table columns (code, name, rack, UOM, rate...)"
                    value={columnSearchText}
                    onChange={(e) => setColumnSearchText(e.target.value)}
                    className="h-8 w-full sm:w-72 bg-background text-xs"
                  />
                </div>
                {inventoryRows.length > 0 ? (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-3">Code</th>
                            <th className="py-2.5 px-3">Item Name</th>
                            <th className="py-2.5 px-3">Location</th>
                            <th className="py-2.5 px-3 text-right">On Hand</th>
                            <th className="py-2.5 px-3 text-right">Reorder At</th>
                            <th className="py-2.5 px-3 text-center">Health</th>
                            <th className="py-2.5 px-3 text-right">Unit Rate</th>
                            <th className="py-2.5 pl-3 pr-4 text-right">Stock Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {inventoryRows.map((row) => (
                            <tr key={row.id} className="hover:bg-muted/20">
                              <td className="py-2.5 pl-4 pr-3 font-mono font-semibold text-foreground whitespace-nowrap">
                                {row.code}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-foreground">
                                {row.name}
                              </td>
                              <td className="py-2.5 px-3 text-xs text-muted-foreground whitespace-nowrap">
                                {row.location}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                                {row.onHand.toLocaleString("en-IN")} {row.uom}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted-foreground">
                                {row.reorderAt}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                    row.stockHealth === "Healthy"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : row.stockHealth === "Low Stock"
                                        ? "border-amber-300 bg-amber-50 text-amber-800"
                                        : "border-red-200 bg-red-50 text-red-700"
                                  }`}
                                >
                                  {row.stockHealth}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatInr(row.unitRate)}
                              </td>
                              <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                                {formatInr(row.stockValue)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-border bg-muted/30 font-semibold text-xs sm:text-sm">
                          <tr>
                            <td colSpan={3} className="py-3 pl-4 pr-3 text-foreground">
                              Total ({inventoryRows.length} items)
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-foreground">
                              {inventoryTotalUnits.toLocaleString("en-IN")} units
                            </td>
                            <td colSpan={3} />
                            <td className="py-3 pl-3 pr-4 text-right font-mono tabular-nums text-primary">
                              {formatInr(inventoryTotalValue)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border">
                      {inventoryRows.map((row) => (
                        <div key={row.id} className="p-3.5 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground break-words">
                                {row.name}
                              </p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {row.code} · {row.location}
                              </p>
                            </div>
                            <span
                              className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                row.stockHealth === "Healthy"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : row.stockHealth === "Low Stock"
                                    ? "border-amber-300 bg-amber-50 text-amber-800"
                                    : "border-red-200 bg-red-50 text-red-700"
                              }`}
                            >
                              {row.stockHealth}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                            <div>
                              <span className="text-muted-foreground block text-[10px]">
                                On Hand
                              </span>
                              <span className="font-semibold text-foreground">
                                {row.onHand.toLocaleString("en-IN")} {row.uom}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block text-[10px]">Rate</span>
                              <span className="text-foreground">{formatInr(row.unitRate)}</span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground block text-[10px]">Value</span>
                              <span className="font-bold text-foreground">
                                {formatInr(row.stockValue)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                      <div className="bg-muted/30 p-3.5 flex items-center justify-between text-xs font-semibold">
                        <span>
                          Total ({inventoryRows.length} items ·{" "}
                          {inventoryTotalUnits.toLocaleString("en-IN")} units)
                        </span>
                        <span className="font-mono text-primary">
                          {formatInr(inventoryTotalValue)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="px-6 py-12 text-center space-y-2">
                    <Boxes
                      aria-hidden="true"
                      className="mx-auto size-10 text-muted-foreground/60"
                    />
                    <p className="text-base font-semibold text-foreground">
                      No Matching Inventory Items
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* REPORT 5: PAYMENTS & AGING */}
            {activeTab === "payments" && (
              <section
                aria-label="Payments and aging report"
                className="rounded-xl border border-border bg-card overflow-hidden"
              >
                <div className="border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Showing {paymentsAgingRows.length} Payment / Aging record(s)
                  </span>
                  <Input
                    type="search"
                    aria-label="Filter payments table columns"
                    placeholder="Filter table columns (doc, counterparty, ref...)"
                    value={columnSearchText}
                    onChange={(e) => setColumnSearchText(e.target.value)}
                    className="h-8 w-full sm:w-72 bg-background text-xs"
                  />
                </div>
                {paymentsAgingRows.length > 0 ? (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-3">Date</th>
                            <th className="py-2.5 px-3">Payment Type</th>
                            <th className="py-2.5 px-3">Doc No</th>
                            <th className="py-2.5 px-3">Party / Vendor</th>
                            <th className="py-2.5 px-3">Source Ref</th>
                            <th className="py-2.5 px-3 text-right">GST</th>
                            <th className="py-2.5 px-3 text-right">Billed / Invoiced</th>
                            <th className="py-2.5 px-3 text-right">Settled</th>
                            <th className="py-2.5 px-3 text-right">Open Balance</th>
                            <th className="py-2.5 pl-3 pr-4 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {paymentsAgingRows.map((row) => (
                            <tr key={row.id} className="hover:bg-muted/20">
                              <td className="py-3 pl-4 pr-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {row.dateIso}
                              </td>
                              <td className="py-3 px-3 text-xs font-medium text-foreground whitespace-nowrap">
                                {row.category}
                              </td>
                              <td className="py-3 px-3 font-mono font-bold text-foreground whitespace-nowrap">
                                {row.docNumber}
                              </td>
                              <td className="py-3 px-3 font-medium text-foreground">
                                {row.counterpartyName}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {row.sourceRef}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-foreground">
                                  {row.taxPercent}%
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                  {formatInr(row.taxAmount)}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatInr(row.totalAmount)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                                {formatInr(row.settledAmount)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {formatInr(row.balanceDue)}
                              </td>
                              <td className="py-3 pl-3 pr-4 text-center text-xs font-semibold whitespace-nowrap">
                                {row.paymentStatus}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border">
                      {paymentsAgingRows.map((row) => (
                        <div key={row.id} className="p-3.5 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono font-bold text-foreground">{row.docNumber}</p>
                              <p className="font-medium text-foreground break-words">
                                {row.counterpartyName}
                              </p>
                              <p className="text-[11px] text-muted-foreground font-mono">
                                {row.dateIso} · {row.category} · {row.sourceRef}
                              </p>
                            </div>
                            <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground shrink-0">
                              {row.paymentStatus}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                            <div>
                              <span className="text-muted-foreground block text-[10px]">
                                Billed ({row.taxPercent}%)
                              </span>
                              <span className="font-semibold text-foreground">
                                {formatInr(row.totalAmount)}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground block text-[10px]">
                                Settled
                              </span>
                              <span className="font-semibold text-emerald-700">
                                {formatInr(row.settledAmount)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground block text-[10px]">
                                Open Bal
                              </span>
                              <span className="font-bold text-foreground">
                                {formatInr(row.balanceDue)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="px-6 py-12 text-center space-y-2">
                    <Layers
                      aria-hidden="true"
                      className="mx-auto size-10 text-muted-foreground/60"
                    />
                    <p className="text-base font-semibold text-foreground">
                      No Payment Records Match
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Combined vendor payable and customer receivable transactions appear here.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* REPORT 6: TALLY-STYLE VENDOR LEDGER WITH 3-LAYER DRILL-DOWN */}
            {activeTab === "vendor-ledger" && (
              <VendorLedgerReportView
                accounts={vendorLedgerAccounts}
                globalSearchQuery={combinedSearchQuery}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

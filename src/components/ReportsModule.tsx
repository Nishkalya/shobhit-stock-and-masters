import { useMemo, useState } from "react";
import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  Download,
  IndianRupee,
  Layers,
  Receipt,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import type { SaleOrder } from "@/utils/sale-orders";
import type { DirectPaymentEntry } from "@/utils/payments";
import {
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
  icon: typeof BarChart3;
}> = [
  { id: "overview", label: "Executive Summary", icon: BarChart3 },
  { id: "procurement", label: "Procurement & GRN", icon: ClipboardCheck },
  { id: "sales", label: "Sales & Invoices", icon: Receipt },
  { id: "inventory", label: "Inventory & Valuation", icon: Boxes },
  { id: "payments", label: "Payments & Aging", icon: IndianRupee },
];

export function ReportsModule({
  masterRecords,
  inventoryRecords,
  purchaseOrders,
  goodsReceipts,
  saleOrders,
  stockMovements,
  directPayments,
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
  isRefreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
}) {
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isLocalRefreshing, setIsLocalRefreshing] = useState(false);

  const refreshing = Boolean(isRefreshing || isLocalRefreshing);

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

  const procurementRows = useMemo(
    () =>
      buildProcurementReportRows(purchaseOrders, goodsReceipts, {
        fromDate,
        toDate,
        searchQuery,
      }),
    [purchaseOrders, goodsReceipts, fromDate, toDate, searchQuery],
  );

  const salesRows = useMemo(
    () =>
      buildSalesReportRows(saleOrders, rateLookup, {
        fromDate,
        toDate,
        searchQuery,
      }),
    [saleOrders, rateLookup, fromDate, toDate, searchQuery],
  );

  const inventoryRows = useMemo(
    () =>
      buildInventoryValuationReportRows(inventoryRecords, masterRecords, {
        searchQuery,
      }),
    [inventoryRecords, masterRecords, searchQuery],
  );

  const paymentsAgingRows = useMemo(
    () =>
      buildPaymentsAgingRows({
        goodsReceipts,
        saleOrders,
        masterRecords,
        directPayments,
        fromDate,
        toDate,
        searchQuery,
      }),
    [goodsReceipts, saleOrders, masterRecords, directPayments, fromDate, toDate, searchQuery],
  );

  const inventoryTotalValue = useMemo(
    () => roundCurrency(inventoryRows.reduce((s, r) => s + r.stockValue, 0)),
    [inventoryRows],
  );

  const inventoryTotalUnits = useMemo(
    () => inventoryRows.reduce((s, r) => s + r.onHand, 0),
    [inventoryRows],
  );

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setIsLocalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsLocalRefreshing(false);
    }
  }

  function handleDownloadCsv() {
    if (activeTab === "overview") {
      const csv = toCsvContent(
        ["Metric", "Value"],
        [
          ["Active Master Items", executiveSummary.activeItemsCount],
          ["Active Vendors", executiveSummary.activeVendorsCount],
          ["Active Customers", executiveSummary.activeCustomersCount],
          ["Total Inventory Units", executiveSummary.totalInventoryUnits],
          ["Inventory Valuation (INR)", executiveSummary.totalInventoryValue],
          ["Low / Out of Stock Items", executiveSummary.lowStockCount],
          ["Total Purchase Orders (PO)", executiveSummary.totalPIs],
          ["Open POs", executiveSummary.openPIs],
          ["Total GRNs", executiveSummary.totalGRNs],
          ["Total Sale Orders", executiveSummary.totalSaleOrders],
          ["Dispatched Sale Orders", executiveSummary.dispatchedSaleOrders],
          ["Vendor Payable Total (INR)", executiveSummary.paymentMetrics.totalVendorBilled],
          ["Vendor Paid (INR)", executiveSummary.paymentMetrics.totalVendorPaid],
          ["Vendor Balance Payable (INR)", executiveSummary.paymentMetrics.totalVendorPayable],
          ["Sales Invoiced Total (INR)", executiveSummary.paymentMetrics.totalSalesBilled],
          ["Sales Received (INR)", executiveSummary.paymentMetrics.totalSalesReceived],
          ["Sales Balance Receivable (INR)", executiveSummary.paymentMetrics.totalSalesReceivable],
          ["Net Cashflow (INR)", executiveSummary.paymentMetrics.netCashflow],
        ],
      );
      downloadCsvFile(`erp-executive-summary-${todayIso()}.csv`, csv);
      toast.success("Downloaded Executive Summary CSV.");
      return;
    }

    if (activeTab === "procurement") {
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

    if (activeTab === "sales") {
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

    if (activeTab === "inventory") {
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

  const hasFilters = searchQuery.trim() !== "" || fromDate !== "" || toDate !== "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Report</h1>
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
            onClick={handleDownloadCsv}
            className="h-10 px-4 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-4" aria-hidden="true" />
            Download CSV
          </Button>
        </div>
      </header>

      {/* Report Tabs + Global Search/Date Bar */}
      <section aria-label="Report categories and filters" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted/50"
                }`}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab !== "overview" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3">
            <div className="relative w-full sm:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search report rows"
                placeholder="Search code, vendor, party, doc..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 bg-background text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {activeTab !== "inventory" && (
                <>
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
                </>
              )}
              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setFromDate("");
                    setToDate("");
                  }}
                  className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* REPORT 1: EXECUTIVE SUMMARY */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <section aria-label="Executive KPIs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <p className="text-xs font-medium text-muted-foreground">Procurement Pipeline</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                {executiveSummary.totalPIs} POs · {executiveSummary.totalGRNs} GRNs
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {executiveSummary.openPIs} open · {executiveSummary.completedPIs} completed
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">Sales &amp; Dispatch</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                {formatInr(executiveSummary.paymentMetrics.totalSalesBilled)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {executiveSummary.totalSaleOrders} SOs · {executiveSummary.dispatchedSaleOrders}{" "}
                dispatched
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">Net Cashflow Position</p>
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
              <h2 className="text-sm font-semibold text-foreground">
                Cross-Module Operational Summary
              </h2>
              <span className="text-xs text-muted-foreground font-mono">
                {executiveSummary.activeItemsCount} items · {executiveSummary.activeVendorsCount}{" "}
                vendors · {executiveSummary.activeCustomersCount} customers
              </span>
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
                  <tr className="hover:bg-muted/20">
                    <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                      Master Data &amp; Catalog
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground">
                      {executiveSummary.activeItemsCount} active items ·{" "}
                      {executiveSummary.activeVendorsCount + executiveSummary.activeCustomersCount}{" "}
                      parties
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">—</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {executiveSummary.totalMovements} stock logs
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("inventory")}
                        className="h-7 px-2 text-xs text-primary cursor-pointer"
                      >
                        View Valuation
                      </Button>
                    </td>
                  </tr>
                  <tr className="hover:bg-muted/20">
                    <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                      Warehouse Inventory
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-muted-foreground">
                      {executiveSummary.totalInventoryUnits.toLocaleString("en-IN")} units on hand
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                      {formatInr(executiveSummary.totalInventoryValue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                      {executiveSummary.lowStockCount} low / {executiveSummary.outOfStockCount} out
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("inventory")}
                        className="h-7 px-2 text-xs text-primary cursor-pointer"
                      >
                        Open Report
                      </Button>
                    </td>
                  </tr>
                  <tr className="hover:bg-muted/20">
                    <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                      Procurement (PO &amp; GRN)
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-muted-foreground">
                      {executiveSummary.totalPIs} POs · {executiveSummary.totalGRNs} GRNs (
                      {executiveSummary.totalGRNUnits} units)
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                      {formatInr(executiveSummary.paymentMetrics.totalVendorBilled)} billed
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                      {executiveSummary.openPIs} open POs
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("procurement")}
                        className="h-7 px-2 text-xs text-primary cursor-pointer"
                      >
                        Open Report
                      </Button>
                    </td>
                  </tr>
                  <tr className="hover:bg-muted/20">
                    <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                      Sales Orders &amp; Invoices
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-muted-foreground">
                      {executiveSummary.totalSaleOrders} orders ·{" "}
                      {executiveSummary.dispatchedSaleOrders} dispatched
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                      {formatInr(executiveSummary.paymentMetrics.totalSalesBilled)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700">
                      {formatInr(executiveSummary.paymentMetrics.totalSalesReceivable)} due
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("sales")}
                        className="h-7 px-2 text-xs text-primary cursor-pointer"
                      >
                        Open Report
                      </Button>
                    </td>
                  </tr>
                  <tr className="hover:bg-muted/20">
                    <td className="py-3 pl-4 pr-3 font-semibold text-foreground">
                      Payments (Receivable &amp; Payable)
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-muted-foreground">
                      {executiveSummary.paymentMetrics.combinedCount} payment records
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      In {formatInr(executiveSummary.paymentMetrics.totalSalesReceived)} / Out{" "}
                      {formatInr(executiveSummary.paymentMetrics.totalVendorPaid)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-foreground">
                      Net {executiveSummary.paymentMetrics.netCashflow >= 0 ? "+" : ""}
                      {formatInr(executiveSummary.paymentMetrics.netCashflow)}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("payments")}
                        className="h-7 px-2 text-xs text-primary cursor-pointer"
                      >
                        Open Report
                      </Button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-border">
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">Master Data &amp; Catalog</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("inventory")}
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                  >
                    View Valuation
                  </Button>
                </div>
                <p className="font-mono text-muted-foreground">
                  {executiveSummary.activeItemsCount} active items ·{" "}
                  {executiveSummary.activeVendorsCount + executiveSummary.activeCustomersCount}{" "}
                  parties · {executiveSummary.totalMovements} stock logs
                </p>
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">Warehouse Inventory</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("inventory")}
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                  >
                    Open Report
                  </Button>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-muted-foreground">
                    {executiveSummary.totalInventoryUnits.toLocaleString("en-IN")} units
                  </span>
                  <span className="font-semibold text-foreground">
                    {formatInr(executiveSummary.totalInventoryValue)}
                  </span>
                </div>
                <p className="font-mono text-amber-700">
                  {executiveSummary.lowStockCount} low / {executiveSummary.outOfStockCount} out
                </p>
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">Procurement (PO &amp; GRN)</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("procurement")}
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                  >
                    Open Report
                  </Button>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-muted-foreground">
                    {executiveSummary.totalPIs} POs · {executiveSummary.totalGRNs} GRNs
                  </span>
                  <span className="font-semibold text-foreground">
                    {formatInr(executiveSummary.paymentMetrics.totalVendorBilled)} billed
                  </span>
                </div>
                <p className="font-mono text-amber-700">{executiveSummary.openPIs} open POs</p>
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">Sales Orders &amp; Invoices</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("sales")}
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                  >
                    Open Report
                  </Button>
                </div>
                <div className="flex items-center justify-between font-mono">
                  <span className="text-muted-foreground">
                    {executiveSummary.totalSaleOrders} orders ·{" "}
                    {executiveSummary.dispatchedSaleOrders} dispatched
                  </span>
                  <span className="font-semibold text-foreground">
                    {formatInr(executiveSummary.paymentMetrics.totalSalesBilled)}
                  </span>
                </div>
                <p className="font-mono text-blue-700">
                  {formatInr(executiveSummary.paymentMetrics.totalSalesReceivable)} due
                </p>
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    Payments (Receivable &amp; Payable)
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("payments")}
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                  >
                    Open Report
                  </Button>
                </div>
                <p className="font-mono text-muted-foreground">
                  {executiveSummary.paymentMetrics.combinedCount} payment records
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                  <span className="font-semibold text-emerald-700">
                    In {formatInr(executiveSummary.paymentMetrics.totalSalesReceived)} / Out{" "}
                    {formatInr(executiveSummary.paymentMetrics.totalVendorPaid)}
                  </span>
                  <span className="font-semibold text-foreground">
                    Net {executiveSummary.paymentMetrics.netCashflow >= 0 ? "+" : ""}
                    {formatInr(executiveSummary.paymentMetrics.netCashflow)}
                  </span>
                </div>
              </div>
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
                        <p className="font-mono text-[11px] text-muted-foreground">{row.dateIso}</p>
                      </div>
                      <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground shrink-0">
                        {getProcurementStatusLabel(row.status)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                      <div>
                        <span className="text-muted-foreground block text-[10px]">Ord</span>
                        <span className="font-semibold text-foreground">{row.orderedUnits}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">Recv</span>
                        <span className="font-semibold text-emerald-700">{row.receivedUnits}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">Pend</span>
                        <span className="font-semibold text-amber-700">{row.pendingUnits}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-muted-foreground block text-[10px]">Fulfilled</span>
                        <span className="font-bold text-foreground">{row.fulfillmentPct}%</span>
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
                          <p className="font-mono font-bold text-foreground">{row.soNumber}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {row.invoiceNumber}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {row.dateIso}
                        </td>
                        <td className="py-3 px-3 font-medium text-foreground">{row.partyName}</td>
                        <td className="py-3 px-3 text-xs text-muted-foreground whitespace-nowrap">
                          {row.backingSource}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {row.totalUnits}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{row.taxPercent}%</span>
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
                          <span className="font-medium text-foreground">{row.orderStatus}</span>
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
                        <p className="font-medium text-foreground break-words">{row.partyName}</p>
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
                        <span className="text-muted-foreground block text-[10px]">Received</span>
                        <span className="font-semibold text-emerald-700">
                          {formatInr(row.receivedAmount)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-muted-foreground block text-[10px]">Balance</span>
                        <span className="font-bold text-blue-700">{formatInr(row.balanceDue)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center space-y-2">
              <Receipt aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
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
                        <td className="py-2.5 px-3 font-medium text-foreground">{row.name}</td>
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
                        <p className="font-semibold text-foreground break-words">{row.name}</p>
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
                        <span className="text-muted-foreground block text-[10px]">On Hand</span>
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
                  <span className="font-mono text-primary">{formatInr(inventoryTotalValue)}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center space-y-2">
              <Boxes aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
              <p className="text-base font-semibold text-foreground">No Matching Inventory Items</p>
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
                          <span className="font-semibold text-foreground">{row.taxPercent}%</span>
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
                        <span className="text-muted-foreground block text-[10px]">Settled</span>
                        <span className="font-semibold text-emerald-700">
                          {formatInr(row.settledAmount)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-muted-foreground block text-[10px]">Open Bal</span>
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
              <Layers aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
              <p className="text-base font-semibold text-foreground">No Payment Records Match</p>
              <p className="text-xs text-muted-foreground">
                Combined vendor payable and customer receivable transactions appear here.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

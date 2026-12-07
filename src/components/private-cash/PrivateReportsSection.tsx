import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  Calendar,
  CalendarDays,
  Clock,
  Download,
  Maximize2,
  Receipt,
  Search,
  ShoppingCart,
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
import {
  buildCsvString,
  buildDailyCashReport,
  buildMonthlyCashReport,
  buildOutstandingPaymentReport,
  buildProfitSummaryReport,
  computePrivateStockSummary,
  formatMoneyInr,
  isDateInRange,
  type PrivateModuleState,
} from "@/utils/private-cash-inventory";
import { PrivateInvoiceStatusBadge } from "./PrivateInvoiceModal";

type PrivateReportTab =
  "daily-cash" | "monthly-cash" | "purchase" | "sales" | "stock" | "outstanding" | "profit";

const REPORT_TABS: ReadonlyArray<{
  id: PrivateReportTab;
  label: string;
  description: string;
  icon: typeof Calendar;
}> = [
  {
    id: "daily-cash",
    label: "Daily Cash Report",
    description: "Day-by-day cash inflows, outflows, and net cash balance",
    icon: Calendar,
  },
  {
    id: "monthly-cash",
    label: "Monthly Cash Report",
    description: "Month-wise aggregated cash book totals and net movement",
    icon: CalendarDays,
  },
  {
    id: "purchase",
    label: "Purchase Report",
    description: "Supplier purchase entries, payments, and balances due",
    icon: ShoppingCart,
  },
  {
    id: "sales",
    label: "Sales Report",
    description: "Customer sale invoices, collections, and pending dues",
    icon: Receipt,
  },
  {
    id: "stock",
    label: "Stock Report",
    description: "Item-wise opening, purchased, sold, and closing stock valuation",
    icon: Boxes,
  },
  {
    id: "outstanding",
    label: "Outstanding Payment Report",
    description: "Pending customer receivables and supplier payables",
    icon: Clock,
  },
  {
    id: "profit",
    label: "Profit Summary",
    description: "Gross profit on sales, COGS, net cash flow, and closing stock",
    icon: BarChart3,
  },
];

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PrivateReportsSection({ state }: { state: PrivateModuleState }) {
  const [activeTab, setActiveTab] = useState<PrivateReportTab | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [columnSearchText, setColumnSearchText] = useState("");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [unitFilter, setUnitFilter] = useState("ALL");
  const [kindFilter, setKindFilter] = useState("ALL");

  useEffect(() => {
    if (!activeTab) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setActiveTab(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab]);

  const combinedQuery = useMemo(() => {
    return [searchQuery.trim(), columnSearchText.trim()].filter(Boolean).join(" ").toLowerCase();
  }, [searchQuery, columnSearchText]);

  const range = useMemo(() => ({ fromDate, toDate }), [fromDate, toDate]);

  const dailyRows = useMemo(() => {
    const base = buildDailyCashReport(state, range);
    if (!combinedQuery) return base;
    return base.filter((r) =>
      `${r.date} ${r.entriesCount} ${r.cashIn} ${r.cashOut} ${r.netCash}`
        .toLowerCase()
        .includes(combinedQuery),
    );
  }, [state, range, combinedQuery]);

  const monthlyRows = useMemo(() => {
    const base = buildMonthlyCashReport(state, range);
    if (!combinedQuery) return base;
    return base.filter((r) =>
      `${r.month} ${r.entriesCount} ${r.cashIn} ${r.cashOut} ${r.netCash}`
        .toLowerCase()
        .includes(combinedQuery),
    );
  }, [state, range, combinedQuery]);

  const purchaseRows = useMemo(() => {
    return state.purchases
      .filter((p) => isDateInRange(p.date, range))
      .filter((p) => (modeFilter === "ALL" ? true : p.paymentMode === modeFilter))
      .filter((p) => (statusFilter === "ALL" ? true : p.paymentStatus === statusFilter))
      .filter((p) => {
        if (!combinedQuery) return true;
        return `${p.purchaseNumber} ${p.date} ${p.supplierName} ${p.paymentMode} ${p.totalAmount} ${p.paidAmount} ${p.balanceDue} ${p.paymentStatus}`
          .toLowerCase()
          .includes(combinedQuery);
      });
  }, [state.purchases, range, modeFilter, statusFilter, combinedQuery]);

  const saleRows = useMemo(() => {
    return state.sales
      .filter((s) => isDateInRange(s.date, range))
      .filter((s) => (modeFilter === "ALL" ? true : s.paymentMode === modeFilter))
      .filter((s) => (statusFilter === "ALL" ? true : s.paymentStatus === statusFilter))
      .filter((s) => {
        if (!combinedQuery) return true;
        return `${s.invoiceNumber} ${s.date} ${s.customerName} ${s.paymentMode} ${s.grandTotal} ${s.receivedAmount} ${s.balanceDue} ${s.paymentStatus}`
          .toLowerCase()
          .includes(combinedQuery);
      });
  }, [state.sales, range, modeFilter, statusFilter, combinedQuery]);

  const stockRows = useMemo(() => {
    return computePrivateStockSummary(state)
      .filter((r) => (unitFilter === "ALL" ? true : r.unit === unitFilter))
      .filter((r) => {
        if (!combinedQuery) return true;
        return `${r.itemCode} ${r.itemName} ${r.unit} ${r.openingStock} ${r.purchasedQty} ${r.soldQty} ${r.availableStock} ${r.stockValueAtPurchase}`
          .toLowerCase()
          .includes(combinedQuery);
      });
  }, [state, unitFilter, combinedQuery]);

  const outstandingRows = useMemo(() => {
    return buildOutstandingPaymentReport(state, range)
      .filter((r) => (kindFilter === "ALL" ? true : r.kind === kindFilter))
      .filter((r) => (statusFilter === "ALL" ? true : r.status === statusFilter))
      .filter((r) => {
        if (!combinedQuery) return true;
        return `${r.kind} ${r.docNumber} ${r.partyName} ${r.date} ${r.totalAmount} ${r.settledAmount} ${r.balanceDue} ${r.status}`
          .toLowerCase()
          .includes(combinedQuery);
      });
  }, [state, range, kindFilter, statusFilter, combinedQuery]);

  const profitSummary = useMemo(() => buildProfitSummaryReport(state, range), [state, range]);

  const profitTableRows = useMemo(() => {
    const rows = [
      {
        metric: "Total Sales Revenue",
        notes: `${profitSummary.saleCount} sale invoice(s)`,
        amount: profitSummary.salesTotal,
        highlight: false,
      },
      {
        metric: "Estimated Cost of Sold Items (COGS)",
        notes: "Based on item purchase rate",
        amount: profitSummary.estimatedCogs,
        highlight: false,
      },
      {
        metric: "Gross Profit on Sales",
        notes: "Sales minus item cost",
        amount: profitSummary.grossProfitOnSales,
        highlight: true,
      },
      {
        metric: "Total Purchases",
        notes: `${profitSummary.purchaseCount} purchase entry(s)`,
        amount: profitSummary.purchasesTotal,
        highlight: false,
      },
      {
        metric: "Net Cash Flow (In − Out)",
        notes: `In: ${formatMoneyInr(profitSummary.cashInTotal)} · Out: ${formatMoneyInr(profitSummary.cashOutTotal)}`,
        amount: profitSummary.netCashFlow,
        highlight: false,
      },
      {
        metric: "Customer Receivables (To Collect)",
        notes: "Pending customer balances",
        amount: profitSummary.outstandingReceivables,
        highlight: false,
      },
      {
        metric: "Supplier Payables (To Pay)",
        notes: "Pending supplier balances",
        amount: profitSummary.outstandingPayables,
        highlight: false,
      },
      {
        metric: "Closing Stock Value",
        notes: "Current stock at purchase rate",
        amount: profitSummary.closingStockValue,
        highlight: false,
      },
    ];
    if (!combinedQuery) return rows;
    return rows.filter((r) =>
      `${r.metric} ${r.notes} ${r.amount} ${formatMoneyInr(r.amount)}`
        .toLowerCase()
        .includes(combinedQuery),
    );
  }, [profitSummary, combinedQuery]);

  const distinctUnits = useMemo(() => {
    return Array.from(
      new Set(
        computePrivateStockSummary(state)
          .map((r) => r.unit)
          .filter(Boolean),
      ),
    );
  }, [state]);

  const resetAllFilters = () => {
    setFromDate("");
    setToDate("");
    setSearchQuery("");
    setColumnSearchText("");
    setModeFilter("ALL");
    setStatusFilter("ALL");
    setUnitFilter("ALL");
    setKindFilter("ALL");
  };

  const hasFilters =
    fromDate !== "" ||
    toDate !== "" ||
    searchQuery.trim() !== "" ||
    columnSearchText.trim() !== "" ||
    modeFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    unitFilter !== "ALL" ||
    kindFilter !== "ALL";

  const handleExportCsv = (tabOverride?: PrivateReportTab) => {
    const targetTab = tabOverride ?? activeTab ?? "daily-cash";
    let csv = "";
    let filename = `private-${targetTab}.csv`;

    if (targetTab === "daily-cash") {
      csv = buildCsvString(
        ["Date", "Entries", "Cash In", "Cash Out", "Net Cash"],
        dailyRows.map((r) => [r.date, r.entriesCount, r.cashIn, r.cashOut, r.netCash]),
      );
    } else if (targetTab === "monthly-cash") {
      csv = buildCsvString(
        ["Month", "Entries", "Cash In", "Cash Out", "Net Cash"],
        monthlyRows.map((r) => [r.month, r.entriesCount, r.cashIn, r.cashOut, r.netCash]),
      );
    } else if (targetTab === "purchase") {
      csv = buildCsvString(
        ["Purchase No", "Date", "Supplier", "Mode", "Total", "Paid", "Balance Due", "Status"],
        purchaseRows.map((p) => [
          p.purchaseNumber,
          p.date,
          p.supplierName,
          p.paymentMode,
          p.totalAmount,
          p.paidAmount,
          p.balanceDue,
          p.paymentStatus,
        ]),
      );
    } else if (targetTab === "sales") {
      csv = buildCsvString(
        [
          "Invoice No",
          "Date",
          "Customer",
          "Mode",
          "Grand Total",
          "Received",
          "Balance Due",
          "Status",
        ],
        saleRows.map((s) => [
          s.invoiceNumber,
          s.date,
          s.customerName,
          s.paymentMode,
          s.grandTotal,
          s.receivedAmount,
          s.balanceDue,
          s.paymentStatus,
        ]),
      );
    } else if (targetTab === "stock") {
      csv = buildCsvString(
        [
          "Item Code",
          "Item Name",
          "Unit",
          "Opening",
          "Purchased",
          "Sold",
          "Available Stock",
          "Purchase Rate",
          "Stock Value",
        ],
        stockRows.map((r) => [
          r.itemCode,
          r.itemName,
          r.unit,
          r.openingStock,
          r.purchasedQty,
          r.soldQty,
          r.availableStock,
          r.purchaseRate,
          r.stockValueAtPurchase,
        ]),
      );
    } else if (targetTab === "outstanding") {
      csv = buildCsvString(
        ["Type", "Document No", "Party", "Date", "Total", "Settled", "Balance Due", "Status"],
        outstandingRows.map((r) => [
          r.kind,
          r.docNumber,
          r.partyName,
          r.date,
          r.totalAmount,
          r.settledAmount,
          r.balanceDue,
          r.status,
        ]),
      );
    } else {
      filename = "private-profit-summary.csv";
      csv = buildCsvString(
        ["Metric", "Basis / Notes", "Amount"],
        profitTableRows.map((r) => [r.metric, r.notes, r.amount]),
      );
    }

    downloadCsv(filename, csv);
    toast.success(`Exported ${filename}`);
  };

  const getCategoryMeta = (id: PrivateReportTab) => {
    switch (id) {
      case "daily-cash":
        return {
          metric: formatMoneyInr(dailyRows.reduce((sum, r) => sum + r.netCash, 0)),
          subtext: `${dailyRows.length} active day(s)`,
        };
      case "monthly-cash":
        return {
          metric: formatMoneyInr(monthlyRows.reduce((sum, r) => sum + r.netCash, 0)),
          subtext: `${monthlyRows.length} month(s)`,
        };
      case "purchase":
        return {
          metric: formatMoneyInr(purchaseRows.reduce((sum, p) => sum + p.totalAmount, 0)),
          subtext: `${purchaseRows.length} purchase record(s)`,
        };
      case "sales":
        return {
          metric: formatMoneyInr(saleRows.reduce((sum, s) => sum + s.grandTotal, 0)),
          subtext: `${saleRows.length} sale invoice(s)`,
        };
      case "stock":
        return {
          metric: formatMoneyInr(stockRows.reduce((sum, r) => sum + r.stockValueAtPurchase, 0)),
          subtext: `${stockRows.length} stock item(s)`,
        };
      case "outstanding":
        return {
          metric: formatMoneyInr(outstandingRows.reduce((sum, r) => sum + r.balanceDue, 0)),
          subtext: `${outstandingRows.length} pending account(s)`,
        };
      case "profit":
        return {
          metric: formatMoneyInr(profitSummary.grossProfitOnSales),
          subtext: `Net cash: ${formatMoneyInr(profitSummary.netCashFlow)}`,
        };
    }
  };

  const activeTabInfo = REPORT_TABS.find((t) => t.id === activeTab) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="grid grid-cols-1 items-end gap-3 sm:flex sm:flex-wrap flex-1">
          <div className="w-full sm:w-64">
            <label
              htmlFor="private-report-search"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              Search Parameters
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="private-report-search"
                type="search"
                placeholder="Search across all parameters..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="private-report-from"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              From Date
            </label>
            <Input
              id="private-report-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 w-full sm:w-40"
            />
          </div>
          <div>
            <label
              htmlFor="private-report-to"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              To Date
            </label>
            <Input
              id="private-report-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 w-full sm:w-40"
            />
          </div>
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetAllFilters}
              className="h-9"
            >
              Clear Filters
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleExportCsv()}
          className="h-9 gap-2 cursor-pointer"
        >
          <Download className="size-4" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {/* Report Categories Grid of Interactive Cards */}
      <section
        aria-label="Report categories"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          const meta = getCategoryMeta(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-expanded={isSelected}
              aria-haspopup="dialog"
              className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${
                isSelected
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex size-9 items-center justify-center rounded-lg border ${
                      isSelected
                        ? "border-primary/30 bg-primary text-primary-foreground"
                        : "border-border bg-muted/50 text-foreground"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    Full View
                    <Maximize2 className="size-3" aria-hidden="true" />
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{tab.label}</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                    {tab.description}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-2 border-t border-border/60 pt-2.5">
                <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                  {meta.metric}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">{meta.subtext}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* FULL-SCREEN PRIVATE REPORT VIEW */}
      {activeTab && activeTabInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeTabInfo.label} full-screen report view`}
          className="fixed inset-0 z-50 flex flex-col bg-background overflow-hidden"
        >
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

              <div className="flex flex-wrap items-center gap-2">
                <div className="hidden xl:flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
                  {REPORT_TABS.map((t) => {
                    const isCurrent = t.id === activeTab;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleExportCsv(activeTab)}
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

            {/* Full Header Filtration Bar */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Full-screen private report search"
                  placeholder="Search across all parameters..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 pl-9 bg-background text-xs sm:text-sm"
                />
              </div>

              {activeTab !== "stock" && (
                <>
                  <div className="lg:col-span-2">
                    <Input
                      type="date"
                      aria-label="Full-screen private from date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-9 w-full bg-background text-xs font-mono"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <Input
                      type="date"
                      aria-label="Full-screen private to date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-9 w-full bg-background text-xs font-mono"
                    />
                  </div>
                </>
              )}

              {(activeTab === "purchase" || activeTab === "sales") && (
                <>
                  <div className="lg:col-span-2">
                    <Select value={modeFilter} onValueChange={setModeFilter}>
                      <SelectTrigger
                        aria-label="Filter by payment mode"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Modes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Payment Modes</SelectItem>
                        <SelectItem value="Cash">Cash</SelectItem>
                        <SelectItem value="UPI">UPI</SelectItem>
                        <SelectItem value="Credit">Credit</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger
                        aria-label="Filter by payment status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="Paid">Paid</SelectItem>
                        <SelectItem value="Partial Paid">Partial Paid</SelectItem>
                        <SelectItem value="Unpaid">Unpaid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {activeTab === "stock" && (
                <div className="lg:col-span-3">
                  <Select value={unitFilter} onValueChange={setUnitFilter}>
                    <SelectTrigger
                      aria-label="Filter by item unit"
                      className="h-9 bg-background text-xs"
                    >
                      <SelectValue placeholder="All Units" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Units</SelectItem>
                      {distinctUnits.map((u) => (
                        <SelectItem key={u} value={u}>
                          {u}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {activeTab === "outstanding" && (
                <>
                  <div className="lg:col-span-2">
                    <Select value={kindFilter} onValueChange={setKindFilter}>
                      <SelectTrigger
                        aria-label="Filter by account type"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Account Types</SelectItem>
                        <SelectItem value="Customer Receivable">Customer Receivable</SelectItem>
                        <SelectItem value="Supplier Payable">Supplier Payable</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="lg:col-span-2">
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger
                        aria-label="Filter by settlement status"
                        className="h-9 bg-background text-xs"
                      >
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="Partial Paid">Partial Paid</SelectItem>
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

          {/* Scrollable Full-Screen Table Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {activeTab === "daily-cash" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Entries</th>
                        <th className="px-4 py-3 text-right">Cash In</th>
                        <th className="px-4 py-3 text-right">Cash Out</th>
                        <th className="px-4 py-3 text-right">Net Cash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {dailyRows.map((row) => (
                        <tr key={row.date}>
                          <td className="px-4 py-3 font-medium">{row.date}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.entriesCount}</td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                            {formatMoneyInr(row.cashIn)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                            {formatMoneyInr(row.cashOut)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {formatMoneyInr(row.netCash)}
                          </td>
                        </tr>
                      ))}
                      {dailyRows.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                            No cash transactions found for the selected filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="sm:hidden divide-y divide-border">
                  {dailyRows.map((row) => (
                    <div key={row.date} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground">{row.date}</span>
                        <span className="text-muted-foreground">{row.entriesCount} entries</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1 border-t border-border/50">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">In</span>
                          <span className="font-semibold text-emerald-700">
                            {formatMoneyInr(row.cashIn)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Out</span>
                          <span className="font-semibold text-rose-700">
                            {formatMoneyInr(row.cashOut)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">Net</span>
                          <span className="font-bold text-foreground">
                            {formatMoneyInr(row.netCash)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {dailyRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No cash transactions found for the selected filters.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "monthly-cash" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Month</th>
                        <th className="px-4 py-3 text-right">Entries</th>
                        <th className="px-4 py-3 text-right">Total Cash In</th>
                        <th className="px-4 py-3 text-right">Total Cash Out</th>
                        <th className="px-4 py-3 text-right">Net Cash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {monthlyRows.map((row) => (
                        <tr key={row.month}>
                          <td className="px-4 py-3 font-medium">{row.month}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.entriesCount}</td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                            {formatMoneyInr(row.cashIn)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                            {formatMoneyInr(row.cashOut)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {formatMoneyInr(row.netCash)}
                          </td>
                        </tr>
                      ))}
                      {monthlyRows.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                            No monthly cash records found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="sm:hidden divide-y divide-border">
                  {monthlyRows.map((row) => (
                    <div key={row.month} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground">{row.month}</span>
                        <span className="text-muted-foreground">{row.entriesCount} entries</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1 border-t border-border/50">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">In</span>
                          <span className="font-semibold text-emerald-700">
                            {formatMoneyInr(row.cashIn)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Out</span>
                          <span className="font-semibold text-rose-700">
                            {formatMoneyInr(row.cashOut)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">Net</span>
                          <span className="font-bold text-foreground">
                            {formatMoneyInr(row.netCash)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {monthlyRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No monthly cash records found.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "purchase" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Purchase No</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">Mode</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Balance Due</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {purchaseRows.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">
                            {p.purchaseNumber}
                          </td>
                          <td className="px-4 py-3">{p.date}</td>
                          <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                          <td className="px-4 py-3">{p.paymentMode}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatMoneyInr(p.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(p.paidAmount)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(p.balanceDue)}
                          </td>
                          <td className="px-4 py-3">
                            <PrivateInvoiceStatusBadge status={p.paymentStatus} />
                          </td>
                        </tr>
                      ))}
                      {purchaseRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                            No purchase entries match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-border">
                  {purchaseRows.map((p) => (
                    <div key={p.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-foreground">{p.purchaseNumber}</p>
                          <p className="font-medium text-foreground break-words">
                            {p.supplierName}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {p.date} · {p.paymentMode}
                          </p>
                        </div>
                        <PrivateInvoiceStatusBadge status={p.paymentStatus} />
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Total</span>
                          <span className="font-semibold text-foreground">
                            {formatMoneyInr(p.totalAmount)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Paid</span>
                          <span className="text-foreground">{formatMoneyInr(p.paidAmount)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">Due</span>
                          <span className="font-bold text-rose-700">
                            {formatMoneyInr(p.balanceDue)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {purchaseRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No purchase entries match the current filters.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "sales" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Invoice No</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Mode</th>
                        <th className="px-4 py-3 text-right">Grand Total</th>
                        <th className="px-4 py-3 text-right">Received</th>
                        <th className="px-4 py-3 text-right">Balance Due</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {saleRows.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">
                            {s.invoiceNumber}
                          </td>
                          <td className="px-4 py-3">{s.date}</td>
                          <td className="px-4 py-3 font-medium">{s.customerName}</td>
                          <td className="px-4 py-3">{s.paymentMode}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatMoneyInr(s.grandTotal)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(s.receivedAmount)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(s.balanceDue)}
                          </td>
                          <td className="px-4 py-3">
                            <PrivateInvoiceStatusBadge status={s.paymentStatus} />
                          </td>
                        </tr>
                      ))}
                      {saleRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                            No sales entries match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-border">
                  {saleRows.map((s) => (
                    <div key={s.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-foreground">{s.invoiceNumber}</p>
                          <p className="font-medium text-foreground break-words">
                            {s.customerName}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {s.date} · {s.paymentMode}
                          </p>
                        </div>
                        <PrivateInvoiceStatusBadge status={s.paymentStatus} />
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Total</span>
                          <span className="font-semibold text-foreground">
                            {formatMoneyInr(s.grandTotal)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Recv</span>
                          <span className="text-emerald-700">
                            {formatMoneyInr(s.receivedAmount)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">Due</span>
                          <span className="font-bold text-rose-700">
                            {formatMoneyInr(s.balanceDue)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {saleRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No sales entries match the current filters.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "stock" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Item Code</th>
                        <th className="px-4 py-3">Item Name</th>
                        <th className="px-4 py-3">Unit</th>
                        <th className="px-4 py-3 text-right">Opening</th>
                        <th className="px-4 py-3 text-right">Purchased</th>
                        <th className="px-4 py-3 text-right">Sold</th>
                        <th className="px-4 py-3 text-right">Available</th>
                        <th className="px-4 py-3 text-right">Stock Value (Cost)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {stockRows.map((row) => (
                        <tr key={row.itemId}>
                          <td className="px-4 py-3 font-mono text-xs">{row.itemCode}</td>
                          <td className="px-4 py-3 font-medium">{row.itemName}</td>
                          <td className="px-4 py-3">{row.unit}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.openingStock}</td>
                          <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                            +{row.purchasedQty}
                          </td>
                          <td className="px-4 py-3 text-right text-rose-700 tabular-nums">
                            −{row.soldQty}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {row.availableStock}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatMoneyInr(row.stockValueAtPurchase)}
                          </td>
                        </tr>
                      ))}
                      {stockRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                            No private items match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-border">
                  {stockRows.map((row) => (
                    <div key={row.itemId} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground break-words">
                            {row.itemName}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {row.itemCode} · {row.unit}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono font-bold text-foreground">
                            Avail: {row.availableStock}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {formatMoneyInr(row.stockValueAtPurchase)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-border/50 font-mono text-[11px]">
                        <span>Open: {row.openingStock}</span>
                        <span className="text-emerald-700">+{row.purchasedQty}</span>
                        <span className="text-right text-rose-700">−{row.soldQty}</span>
                      </div>
                    </div>
                  ))}
                  {stockRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No private items match the current filters.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "outstanding" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Doc No</th>
                        <th className="px-4 py-3">Party</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Settled</th>
                        <th className="px-4 py-3 text-right">Balance Due</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {outstandingRows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${
                                row.kind === "Customer Receivable"
                                  ? "bg-emerald-50 text-emerald-800"
                                  : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              {row.kind}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">
                            {row.docNumber}
                          </td>
                          <td className="px-4 py-3 font-medium">{row.partyName}</td>
                          <td className="px-4 py-3">{row.date}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(row.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatMoneyInr(row.settledAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-rose-700 tabular-nums">
                            {formatMoneyInr(row.balanceDue)}
                          </td>
                          <td className="px-4 py-3">
                            <PrivateInvoiceStatusBadge status={row.status} />
                          </td>
                        </tr>
                      ))}
                      {outstandingRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                            All customer and supplier accounts are settled for this filter range.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-border">
                  {outstandingRows.map((row) => (
                    <div key={row.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold mb-1 ${
                              row.kind === "Customer Receivable"
                                ? "bg-emerald-50 text-emerald-800"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {row.kind}
                          </span>
                          <p className="font-mono font-bold text-foreground">{row.docNumber}</p>
                          <p className="font-medium text-foreground break-words">{row.partyName}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{row.date}</p>
                        </div>
                        <PrivateInvoiceStatusBadge status={row.status} />
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/50 font-mono text-[11px]">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Total</span>
                          <span className="text-foreground">{formatMoneyInr(row.totalAmount)}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">Settled</span>
                          <span className="text-foreground">
                            {formatMoneyInr(row.settledAmount)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">
                            Balance Due
                          </span>
                          <span className="font-bold text-rose-700">
                            {formatMoneyInr(row.balanceDue)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {outstandingRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                      All customer and supplier accounts are settled for this filter range.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === "profit" && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Financial Metric</th>
                        <th className="px-4 py-3">Basis / Notes</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {profitTableRows.map((row) => (
                        <tr
                          key={row.metric}
                          className={row.highlight ? "bg-emerald-50/50" : undefined}
                        >
                          <td
                            className={`px-4 py-3 ${
                              row.highlight ? "font-semibold text-emerald-900" : "font-medium"
                            }`}
                          >
                            {row.metric}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs ${
                              row.highlight ? "text-emerald-700" : "text-muted-foreground"
                            }`}
                          >
                            {row.notes}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                            {formatMoneyInr(row.amount)}
                          </td>
                        </tr>
                      ))}
                      {profitTableRows.length === 0 && (
                        <tr>
                          <td colSpan={3} className="px-4 py-10 text-center text-muted-foreground">
                            No profit metrics match the current search filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

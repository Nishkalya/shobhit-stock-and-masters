import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

const REPORT_TABS: ReadonlyArray<{ id: PrivateReportTab; label: string }> = [
  { id: "daily-cash", label: "Daily Cash Report" },
  { id: "monthly-cash", label: "Monthly Cash Report" },
  { id: "purchase", label: "Purchase Report" },
  { id: "sales", label: "Sales Report" },
  { id: "stock", label: "Stock Report" },
  { id: "outstanding", label: "Outstanding Payment Report" },
  { id: "profit", label: "Profit Summary" },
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
  const [activeTab, setActiveTab] = useState<PrivateReportTab>("daily-cash");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const range = useMemo(() => ({ fromDate, toDate }), [fromDate, toDate]);

  const dailyRows = useMemo(() => buildDailyCashReport(state, range), [state, range]);
  const monthlyRows = useMemo(() => buildMonthlyCashReport(state, range), [state, range]);
  const purchaseRows = useMemo(
    () => state.purchases.filter((p) => isDateInRange(p.date, range)),
    [state.purchases, range],
  );
  const saleRows = useMemo(
    () => state.sales.filter((s) => isDateInRange(s.date, range)),
    [state.sales, range],
  );
  const stockRows = useMemo(() => computePrivateStockSummary(state), [state]);
  const outstandingRows = useMemo(
    () => buildOutstandingPaymentReport(state, range),
    [state, range],
  );
  const profitSummary = useMemo(() => buildProfitSummaryReport(state, range), [state, range]);

  const handleExportCsv = () => {
    let csv = "";
    let filename = `private-${activeTab}.csv`;

    if (activeTab === "daily-cash") {
      csv = buildCsvString(
        ["Date", "Entries", "Cash In", "Cash Out", "Net Cash"],
        dailyRows.map((r) => [r.date, r.entriesCount, r.cashIn, r.cashOut, r.netCash]),
      );
    } else if (activeTab === "monthly-cash") {
      csv = buildCsvString(
        ["Month", "Entries", "Cash In", "Cash Out", "Net Cash"],
        monthlyRows.map((r) => [r.month, r.entriesCount, r.cashIn, r.cashOut, r.netCash]),
      );
    } else if (activeTab === "purchase") {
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
    } else if (activeTab === "sales") {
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
    } else if (activeTab === "stock") {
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
    } else if (activeTab === "outstanding") {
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
        ["Metric", "Amount"],
        [
          ["Total Sales", profitSummary.salesTotal],
          ["Estimated Cost of Goods Sold", profitSummary.estimatedCogs],
          ["Gross Profit on Sales", profitSummary.grossProfitOnSales],
          ["Total Purchases", profitSummary.purchasesTotal],
          ["Cash In", profitSummary.cashInTotal],
          ["Cash Out", profitSummary.cashOutTotal],
          ["Net Cash Flow", profitSummary.netCashFlow],
          ["Customer Receivables", profitSummary.outstandingReceivables],
          ["Supplier Payables", profitSummary.outstandingPayables],
          ["Closing Stock Value", profitSummary.closingStockValue],
        ],
      );
    }

    downloadCsv(filename, csv);
    toast.success(`Exported ${filename}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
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
          {(fromDate || toDate) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFromDate("");
                setToDate("");
              }}
              className="col-span-2 h-9 sm:col-span-1"
            >
              Clear Dates
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExportCsv}
          className="h-9 gap-2 cursor-pointer"
        >
          <Download className="size-4" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {/* 7 Report Selector Buttons */}
      <div className="flex flex-wrap gap-2">
        {REPORT_TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            size="sm"
            variant={activeTab === tab.id ? "default" : "outline"}
            onClick={() => setActiveTab(tab.id)}
            className="h-9 cursor-pointer"
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Report Body */}
      {activeTab === "daily-cash" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                    No cash transactions found for the selected date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "monthly-cash" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
      )}

      {activeTab === "purchase" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{p.purchaseNumber}</td>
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
                    No purchase entries in selected date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "sales" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{s.invoiceNumber}</td>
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
                    No sales entries in selected date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "stock" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                    No private items created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "outstanding" && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{row.docNumber}</td>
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
                    All customer and supplier accounts are settled for this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "profit" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Total Sales Revenue
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatMoneyInr(profitSummary.salesTotal)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {profitSummary.saleCount} sale invoice(s)
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Estimated Cost of Sold Items
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatMoneyInr(profitSummary.estimatedCogs)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Based on Item Purchase Rate</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-5">
            <p className="text-xs font-semibold uppercase text-emerald-800">
              Gross Profit on Sales
            </p>
            <p
              className={`mt-2 text-2xl font-bold tabular-nums ${
                profitSummary.grossProfitOnSales >= 0 ? "text-emerald-800" : "text-rose-700"
              }`}
            >
              {formatMoneyInr(profitSummary.grossProfitOnSales)}
            </p>
            <p className="mt-1 text-xs text-emerald-700">Sales minus Item Cost</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Net Cash Flow (In − Out)
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatMoneyInr(profitSummary.netCashFlow)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              In: {formatMoneyInr(profitSummary.cashInTotal)} · Out:{" "}
              {formatMoneyInr(profitSummary.cashOutTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Pending Receivables / Payables
            </p>
            <p className="mt-2 text-base font-bold text-emerald-700 tabular-nums">
              To Collect: {formatMoneyInr(profitSummary.outstandingReceivables)}
            </p>
            <p className="mt-1 text-base font-bold text-rose-700 tabular-nums">
              To Pay: {formatMoneyInr(profitSummary.outstandingPayables)}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Closing Stock Value
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatMoneyInr(profitSummary.closingStockValue)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Current stock at purchase rate</p>
          </div>
        </div>
      )}
    </div>
  );
}

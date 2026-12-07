import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  Boxes,
  Clock,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  UserCheck,
  Wallet,
  Download,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { roundMoney } from "@/utils/salesperson-stock";
import {
  downloadSalespersonInvoicePdf,
  printSalespersonInvoice,
} from "@/utils/salesperson-invoice-pdf";
import type {
  InventorySnapshotItem,
  SalespersonAuthSession,
  SalespersonInvoice,
  SalespersonPayment,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
  SalespersonStockLedgerEntry,
} from "@/utils/salesperson-types";
import { SalespersonStockTransferDialog } from "./SalespersonStockTransferDialog";
import { SalespersonInvoiceDialog } from "./SalespersonInvoiceDialog";
import { SalespersonPaymentDialog } from "./SalespersonPaymentDialog";

export type PortalNavTab = "dashboard" | "stock" | "invoices" | "payments";

export function SalespersonPortalPanel({
  session,
  profile,
  stockBalances,
  stockIssues,
  stockLedger,
  invoices = [],
  payments = [],
  clientInventoryForFallback,
  loading,
  activeTab = "dashboard",
  onTabChange,
  onRefresh,
  onStockMutated,
  onSignOut,
}: {
  session: SalespersonAuthSession;
  profile: SalespersonRecord | null;
  stockBalances: SalespersonStockBalance[];
  stockIssues: SalespersonStockIssue[];
  stockLedger: SalespersonStockLedgerEntry[];
  invoices?: SalespersonInvoice[];
  payments?: SalespersonPayment[];
  clientInventoryForFallback: InventorySnapshotItem[];
  loading: boolean;
  activeTab?: PortalNavTab | undefined;
  onTabChange?: ((tab: PortalNavTab) => void) | undefined;
  onRefresh: () => Promise<void>;
  onStockMutated: (info: { updatedLiveInventory: boolean }) => Promise<void>;
  onSignOut: () => void;
}) {
  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<"slips" | "ledger">("slips");

  const displayName = profile?.name ?? session.displayName;
  const displayCode = profile?.code ?? session.salespersonCode ?? "SP";
  const salespersonId = profile?.id ?? session.salespersonId ?? "";

  const stockStats = useMemo(() => {
    let availableUnits = 0;
    let availableValue = 0;
    let itemCount = 0;
    for (const b of stockBalances) {
      if (b.availableQty > 0) itemCount += 1;
      availableUnits += b.availableQty;
      availableValue = roundMoney(availableValue + b.availableQty * b.defaultRate);
    }
    return { availableUnits, availableValue, itemCount };
  }, [stockBalances]);

  const invoiceStats = useMemo(() => {
    let totalSales = 0;
    let totalCollection = 0;
    let totalOutstanding = 0;
    for (const inv of invoices) {
      totalSales = roundMoney(totalSales + inv.grandTotal);
      totalCollection = roundMoney(totalCollection + inv.receivedAmount);
      totalOutstanding = roundMoney(totalOutstanding + inv.balanceDue);
    }
    return { totalSales, totalCollection, totalOutstanding, count: invoices.length };
  }, [invoices]);

  const showDashboardKpis = activeTab === "dashboard";
  const showStockSection = activeTab === "dashboard" || activeTab === "stock";
  const showInvoicesSection = activeTab === "dashboard" || activeTab === "invoices";
  const showPaymentsSection = activeTab === "dashboard" || activeTab === "payments";

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
              <UserCheck className="size-3" aria-hidden="true" />
              {displayCode} · Active
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold leading-tight text-foreground break-words">
            Welcome, {displayName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="h-11 min-h-[44px] px-3.5 text-sm font-medium cursor-pointer"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={stockStats.availableUnits <= 0}
            onClick={() => setReturnDialogOpen(true)}
            className="h-11 min-h-[44px] px-3.5 text-sm font-semibold cursor-pointer"
          >
            <ArrowDownLeft className="size-4 text-amber-600" aria-hidden="true" />
            Return Stock
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPaymentDialogOpen(true)}
            className="h-11 min-h-[44px] px-3.5 text-sm font-semibold cursor-pointer"
          >
            <Wallet className="size-4 text-emerald-600" aria-hidden="true" />
            Record Payment
          </Button>
          <Button
            type="button"
            onClick={() => setInvoiceDialogOpen(true)}
            className="h-11 min-h-[44px] px-5 text-sm font-semibold cursor-pointer"
          >
            <Plus className="size-4" aria-hidden="true" />
            CREATE SELLING INVOICE
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onSignOut}
            className="h-11 min-h-[44px] px-3.5 text-sm font-medium cursor-pointer"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </header>

      {/* Desktop Sub-Nav Tabs (mirrors mobile bottom navigation bar) */}
      <nav
        aria-label="Salesperson workspace sections"
        className="hidden lg:flex flex-wrap items-center gap-2 border-b border-border pb-3"
      >
        {(
          [
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "stock", label: `Stock (${stockStats.availableUnits})`, icon: Boxes },
            { id: "invoices", label: `Invoices (${invoices.length})`, icon: FileText },
            { id: "payments", label: `Payments (${payments.length})`, icon: Wallet },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange?.(tab.id)}
              aria-pressed={isActive}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted/50"
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* 6 Personal Dashboard KPI Cards */}
      {showDashboardKpis && (
        <section
          aria-label="Salesperson Dashboard Summary"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Stock Available</span>
              <Boxes className="size-4 text-muted-foreground" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
              {stockStats.availableUnits} Units
            </p>
            <p className="mt-1 text-xs text-muted-foreground font-mono">
              Value: ₹
              {stockStats.availableValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (
              {stockStats.itemCount} SKU{stockStats.itemCount === 1 ? "" : "s"})
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Sales</span>
              <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
              ₹{invoiceStats.totalSales.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Cumulative invoice total</p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Collections</span>
              <Wallet className="size-4 text-emerald-700" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              ₹{invoiceStats.totalCollection.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Cash / UPI / Bank received</p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Outstanding Dues</span>
              <Clock className="size-4 text-amber-700" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-700">
              ₹{invoiceStats.totalOutstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Pending customer balances</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Invoices</span>
              <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
              {invoiceStats.count}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Selling invoices raised</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Collections Logged</span>
              <IndianRupee className="size-4 text-muted-foreground" aria-hidden="true" />
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
              {payments.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Payment receipts recorded</p>
          </div>
        </section>
      )}

      {/* Stock Available & Issue History */}
      {showStockSection && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section
            aria-label="Stock Available"
            className="rounded-xl border border-border bg-card p-4 space-y-3 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Stock Available</h2>
              {stockStats.availableUnits > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReturnDialogOpen(true)}
                  className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs cursor-pointer"
                >
                  Return Unsold Stock
                </Button>
              )}
            </div>

            {stockBalances.length > 0 ? (
              <>
                <div className="hidden sm:block overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-2 text-right">Issued</th>
                        <th className="py-2 px-2 text-right">Sold</th>
                        <th className="py-2 px-2 text-right">Returned</th>
                        <th className="py-2 px-2 text-right">Avail</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {stockBalances.map((bal) => (
                        <tr key={bal.id}>
                          <td className="py-2 px-3">
                            <span className="font-mono text-muted-foreground">{bal.itemCode}</span>{" "}
                            · <span className="font-medium text-foreground">{bal.itemName}</span>
                          </td>
                          <td className="py-2 px-2 text-right font-mono">{bal.issuedQty}</td>
                          <td className="py-2 px-2 text-right font-mono">{bal.soldQty}</td>
                          <td className="py-2 px-2 text-right font-mono">{bal.returnedQty}</td>
                          <td className="py-2 px-2 text-right font-mono font-semibold text-foreground">
                            {bal.availableQty} {bal.uom}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-muted-foreground">
                            ₹{bal.defaultRate.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="sm:hidden divide-y divide-border rounded-lg border border-border">
                  {stockBalances.map((bal) => (
                    <div key={bal.id} className="p-3 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground break-words">
                            {bal.itemName}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {bal.itemCode}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono font-bold text-foreground">
                            {bal.availableQty} {bal.uom}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            ₹{bal.defaultRate.toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-t border-border/50 pt-1.5 font-mono text-[11px] text-muted-foreground">
                        <span>Issued: {bal.issuedQty}</span>
                        <span>Sold: {bal.soldQty}</span>
                        <span className="text-right">Ret: {bal.returnedQty}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                No stock issued to your account yet. Admin stock issues will appear here
                automatically.
              </p>
            )}
          </section>

          <section
            aria-label="Stock Issue History"
            className="rounded-xl border border-border bg-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Stock Issue History</h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setHistoryTab("slips")}
                  className={`min-h-[44px] sm:min-h-0 rounded-md px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                    historyTab === "slips"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Slips ({stockIssues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("ledger")}
                  className={`min-h-[44px] sm:min-h-0 rounded-md px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                    historyTab === "ledger"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Ledger ({stockLedger.length})
                </button>
              </div>
            </div>

            {historyTab === "slips" ? (
              stockIssues.length > 0 ? (
                <div className="divide-y divide-border rounded-lg border border-border max-h-64 overflow-y-auto">
                  {stockIssues.map((iss) => (
                    <div key={iss.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-foreground">
                            {iss.issueNumber}
                          </span>
                          <span
                            className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              iss.transferType === "Issue"
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {iss.transferType}
                          </span>
                        </div>
                        <span className="font-mono text-muted-foreground">{iss.issueDate}</span>
                      </div>
                      <p className="text-muted-foreground">
                        {iss.items.map((it) => `${it.itemName} (${it.qty} ${it.uom})`).join(", ")}
                      </p>
                      <p className="font-mono text-[11px] font-semibold text-foreground">
                        Total: {iss.totalQty} units · ₹
                        {iss.totalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  Stock issue slips and return history will appear here once Admin issues stock to
                  you.
                </p>
              )
            ) : stockLedger.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border max-h-64 overflow-y-auto">
                {stockLedger.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-foreground">
                        <span className="font-mono">{entry.referenceNumber}</span> ·{" "}
                        {entry.movementType}
                      </p>
                      <p className="text-muted-foreground">
                        {entry.movementDate} · {entry.itemCode} · {entry.itemName}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p
                        className={`font-semibold ${
                          entry.qtyChange >= 0 ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {entry.qtyChange >= 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Bal: {entry.balanceAfter}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                No stock ledger entries yet.
              </p>
            )}
          </section>
        </div>
      )}

      {/* Selling Invoices & Payments Tables */}
      {(showInvoicesSection || showPaymentsSection) && (
        <div
          className={`grid gap-4 ${
            showInvoicesSection && showPaymentsSection ? "lg:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {showInvoicesSection && (
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Selling Invoices</h2>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setInvoiceDialogOpen(true)}
                  className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs cursor-pointer"
                >
                  New Invoice
                </Button>
              </div>

              {invoices.length > 0 ? (
                <div className="divide-y divide-border rounded-lg border border-border max-h-72 overflow-y-auto">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-foreground">
                            {inv.invoiceNumber}
                          </span>
                          <span
                            className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              inv.status === "Paid"
                                ? "bg-emerald-100 text-emerald-800"
                                : inv.status === "Partial"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <span className="font-mono text-muted-foreground">{inv.invoiceDate}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>
                          Customer: <strong className="text-foreground">{inv.customerName}</strong>
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          ₹{inv.grandTotal.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-muted-foreground">
                          Due:{" "}
                          <strong className="text-foreground">₹{inv.balanceDue.toFixed(2)}</strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void downloadSalespersonInvoicePdf(inv)}
                            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 rounded border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                          >
                            <Download className="size-3" /> PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => printSalespersonInvoice(inv)}
                            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 rounded border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                          >
                            <Printer className="size-3" /> Print
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  No selling invoices created yet. Click Create Selling Invoice above to start
                  selling.
                </p>
              )}
            </section>
          )}

          {showPaymentsSection && (
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Payment Collections</h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPaymentDialogOpen(true)}
                  className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs cursor-pointer"
                >
                  Record Payment
                </Button>
              </div>

              {payments.length > 0 ? (
                <div className="divide-y divide-border rounded-lg border border-border max-h-72 overflow-y-auto">
                  {payments.map((pay) => (
                    <div key={pay.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {pay.paymentNumber}
                        </span>
                        <span className="font-mono text-muted-foreground">{pay.paymentDate}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>
                          Invoice <strong className="text-foreground">{pay.invoiceNumber}</strong> ·{" "}
                          {pay.customerName}
                        </span>
                        <span className="font-mono font-semibold text-emerald-700">
                          +₹{pay.amount.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Mode: {pay.paymentMode}{" "}
                        {pay.referenceNumber ? `· Ref: ${pay.referenceNumber}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  No payment collections recorded yet.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {/* Dialogs */}
      <SalespersonInvoiceDialog
        open={invoiceDialogOpen}
        onClose={() => setInvoiceDialogOpen(false)}
        session={session}
        stockBalances={stockBalances}
        onInvoiceCreated={async () => {
          await onRefresh();
        }}
      />

      <SalespersonPaymentDialog
        open={paymentDialogOpen}
        onClose={() => setPaymentDialogOpen(false)}
        session={session}
        invoices={invoices}
        onPaymentRecorded={async () => {
          await onRefresh();
        }}
      />

      <SalespersonStockTransferDialog
        open={returnDialogOpen}
        onOpenChange={setReturnDialogOpen}
        mode="return"
        session={session}
        salespersons={profile ? [profile] : []}
        lockedSalesperson={{
          id: salespersonId,
          code: displayCode,
          name: displayName,
        }}
        inventoryItems={clientInventoryForFallback}
        balances={stockBalances}
        clientInventoryForFallback={clientInventoryForFallback}
        onSuccess={async ({ updatedLiveInventory }) => {
          await onStockMutated({ updatedLiveInventory });
        }}
      />
    </div>
  );
}

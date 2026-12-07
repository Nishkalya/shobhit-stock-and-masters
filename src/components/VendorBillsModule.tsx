import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Check,
  CreditCard,
  IndianRupee,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ItemMasterOption, PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import {
  calculateVendorBillTotals,
  getSentVendorBillsReceipts,
  resolveItemRateForGrnLine,
  roundCurrency,
  type VendorBillLine,
  type VendorBillPaymentStatus,
  type VendorBillRecord,
} from "@/utils/sale-orders";
import { GST_RATE_OPTIONS, normalizeGstPercent } from "@/utils/procurement-totals";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type PaymentFilter = "All" | VendorBillPaymentStatus;

export function VendorBillsModule({
  goodsReceipts,
  purchaseOrders,
  itemOptions = [],
  focusedReceiptId,
  onClearFocusedReceipt,
  isSaving,
  isRefreshing,
  onRefresh,
  onSaveVendorBill,
  onSwitchToReceiving,
}: {
  goodsReceipts: GoodsReceipt[];
  purchaseOrders: PurchaseOrder[];
  itemOptions?: ItemMasterOption[];
  focusedReceiptId?: string | null;
  onClearFocusedReceipt?: () => void;
  isSaving: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
  onSaveVendorBill: (receiptId: string, vendorBill: VendorBillRecord) => Promise<boolean>;
  onSwitchToReceiving?: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaymentFilter>("All");
  const [isLocalRefreshing, setIsLocalRefreshing] = useState(false);

  // Vendor Bill / Payment Edit Modal state
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [billNumber, setBillNumber] = useState("");
  const [billDate, setBillDate] = useState(todayIso);
  const [billTaxPercent, setBillTaxPercent] = useState("0");
  const [billPaidAmount, setBillPaidAmount] = useState("0");
  const [billPaymentMode, setBillPaymentMode] = useState("Bank Transfer (NEFT/RTGS)");
  const [billPaymentReference, setBillPaymentReference] = useState("");
  const [billPaymentDate, setBillPaymentDate] = useState(todayIso);
  const [billNotes, setBillNotes] = useState("");
  const [billLineRates, setBillLineRates] = useState<Record<string, string>>({});

  const refreshing = Boolean(isRefreshing || isLocalRefreshing);

  const itemRateByCodeOrName = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of itemOptions) {
      if (it.rate !== undefined && Number.isFinite(it.rate) && it.rate >= 0) {
        if (it.code) map.set(it.code.trim().toLowerCase(), it.rate);
        if (it.name) map.set(it.name.trim().toLowerCase(), it.rate);
      }
    }
    return map;
  }, [itemOptions]);

  // Action-gated: ONLY receipts whose bill was explicitly sent via "Send Bill" appear here
  const sentBillReceipts = useMemo(() => {
    const sent = getSentVendorBillsReceipts(goodsReceipts);
    if (!focusedReceiptId) return sent;
    const focused = sent.find((r) => r.id === focusedReceiptId);
    if (!focused) return sent;
    return [focused, ...sent.filter((r) => r.id !== focusedReceiptId)];
  }, [goodsReceipts, focusedReceiptId]);

  const focusedSentReceipt = useMemo(
    () =>
      focusedReceiptId ? (sentBillReceipts.find((r) => r.id === focusedReceiptId) ?? null) : null,
    [sentBillReceipts, focusedReceiptId],
  );

  const statusCounts = useMemo(() => {
    let unpaid = 0;
    let partial = 0;
    let paid = 0;
    for (const rcv of sentBillReceipts) {
      const status = rcv.vendorBill?.paymentStatus ?? "Unpaid";
      if (status === "Paid") paid += 1;
      else if (status === "Partial") partial += 1;
      else unpaid += 1;
    }
    return { total: sentBillReceipts.length, unpaid, partial, paid };
  }, [sentBillReceipts]);

  const summary = useMemo(() => {
    let billedTotal = 0;
    let paidTotal = 0;
    for (const rcv of sentBillReceipts) {
      if (!rcv.vendorBill) continue;
      billedTotal += rcv.vendorBill.totalAmount;
      paidTotal += rcv.vendorBill.paidAmount;
    }
    return {
      billedTotal: roundCurrency(billedTotal),
      paidTotal: roundCurrency(paidTotal),
      balanceTotal: roundCurrency(Math.max(0, billedTotal - paidTotal)),
    };
  }, [sentBillReceipts]);

  const displayedReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sentBillReceipts.filter((rcv) => {
      const bill = rcv.vendorBill;
      if (!bill) return false;
      if (statusFilter !== "All" && bill.paymentStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        bill.billNumber.toLowerCase().includes(q) ||
        bill.vendorName.toLowerCase().includes(q) ||
        rcv.grnNumber.toLowerCase().includes(q) ||
        rcv.poNumbers.some((po) => po.toLowerCase().includes(q)) ||
        (bill.paymentReference ?? "").toLowerCase().includes(q) ||
        bill.lines.some(
          (ln) => ln.itemName.toLowerCase().includes(q) || ln.code.toLowerCase().includes(q),
        )
      );
    });
  }, [sentBillReceipts, searchQuery, statusFilter]);

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setIsLocalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsLocalRefreshing(false);
    }
  }

  function openBillModal(rcv: GoodsReceipt) {
    const existingBill = rcv.vendorBill;
    if (!existingBill) return;

    const rateMap: Record<string, string> = {};
    for (const item of rcv.items) {
      const existingLine = existingBill.lines.find((ln) => ln.itemId === item.id);
      const resolvedRate =
        existingLine !== undefined
          ? existingLine.rate
          : resolveItemRateForGrnLine(item, purchaseOrders, itemRateByCodeOrName);
      rateMap[item.id] = String(resolvedRate);
    }

    setEditingReceiptId(rcv.id);
    setBillLineRates(rateMap);
    setBillNumber(existingBill.billNumber);
    setBillDate(existingBill.billDate || todayIso());
    setBillTaxPercent(String(existingBill.taxPercent ?? 0));
    setBillPaidAmount(String(existingBill.paidAmount ?? 0));
    setBillPaymentMode(existingBill.paymentMode ?? "Bank Transfer (NEFT/RTGS)");
    setBillPaymentReference(existingBill.paymentReference ?? "");
    setBillPaymentDate(existingBill.paymentDate ?? todayIso());
    setBillNotes(existingBill.notes ?? "");
  }

  function closeBillModal() {
    setEditingReceiptId(null);
    setBillLineRates({});
    setBillNumber("");
    setBillTaxPercent("0");
    setBillPaidAmount("0");
    setBillPaymentReference("");
    setBillNotes("");
  }

  const activeReceipt = useMemo(
    () =>
      editingReceiptId ? (sentBillReceipts.find((r) => r.id === editingReceiptId) ?? null) : null,
    [editingReceiptId, sentBillReceipts],
  );

  const activeBillComputation = useMemo(() => {
    if (!activeReceipt) {
      return {
        lines: [] as VendorBillLine[],
        subtotal: 0,
        taxAmount: 0,
        totalAmount: 0,
        balanceDue: 0,
        paymentStatus: "Unpaid" as const,
      };
    }
    const rawLines = activeReceipt.items.map((it) => {
      const rawRate = Number(billLineRates[it.id] ?? 0);
      const safeRate = Number.isFinite(rawRate) && rawRate >= 0 ? roundCurrency(rawRate) : 0;
      return {
        item: it,
        receivedQty: it.receivedQty,
        rate: safeRate,
      };
    });
    const taxPct = Number(billTaxPercent);
    const paidAmt = Number(billPaidAmount);
    const totals = calculateVendorBillTotals(
      rawLines.map((r) => ({ receivedQty: r.receivedQty, rate: r.rate })),
      Number.isFinite(taxPct) ? taxPct : 0,
      Number.isFinite(paidAmt) ? paidAmt : 0,
    );
    const lines: VendorBillLine[] = rawLines.map((r, idx) => ({
      itemId: r.item.id,
      itemName: r.item.itemName,
      code: r.item.code,
      piNumber: r.item.piNumber,
      uom: r.item.uom,
      receivedQty: r.receivedQty,
      rate: r.rate,
      amount: totals.lineAmounts[idx] ?? 0,
    }));
    return {
      lines,
      ...totals,
    };
  }, [activeReceipt, billLineRates, billTaxPercent, billPaidAmount]);

  async function handleSaveBillSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeReceipt?.vendorBill) return;

    const cleanBillNo = billNumber.trim();
    if (!cleanBillNo) {
      toast.error("Please enter a Vendor Bill / Invoice Number.");
      return;
    }
    const parsedPaid = Number(billPaidAmount);
    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      toast.error("Please enter a valid Paid Amount (>= 0).");
      return;
    }

    const vendorName =
      activeReceipt.vendorBill.vendorName ||
      activeReceipt.supplierNames.join(", ") ||
      "Direct / Unlinked";

    const taxPctNum = Number(billTaxPercent);
    const record: VendorBillRecord = {
      id: activeReceipt.vendorBill.id,
      billNumber: cleanBillNo,
      billDate: billDate || todayIso(),
      vendorName,
      grnId: activeReceipt.id,
      grnNumber: activeReceipt.grnNumber,
      lines: activeBillComputation.lines,
      subtotal: activeBillComputation.subtotal,
      taxPercent: Number.isFinite(taxPctNum) && taxPctNum >= 0 ? taxPctNum : 0,
      taxAmount: activeBillComputation.taxAmount,
      totalAmount: activeBillComputation.totalAmount,
      paidAmount: Math.min(activeBillComputation.totalAmount, roundCurrency(parsedPaid)),
      paymentStatus: activeBillComputation.paymentStatus,
      paymentDate:
        activeBillComputation.paymentStatus !== "Unpaid"
          ? billPaymentDate || todayIso()
          : undefined,
      paymentMode: billPaymentMode.trim() || undefined,
      paymentReference: billPaymentReference.trim() || undefined,
      notes: billNotes.trim() || undefined,
    };

    const ok = await onSaveVendorBill(activeReceipt.id, record);
    if (ok) {
      closeBillModal();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">
            Vendor Bills &amp; Payments
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing || isSaving}
              aria-label="Refresh Vendor Bills data"
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          )}
          {onSwitchToReceiving && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToReceiving}
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              Back to Purchase Receiving
            </Button>
          )}
        </div>
      </header>

      {/* Summary KPI Bar */}
      <section
        aria-label="Vendor billing metrics"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Sent Vendor Bills</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {statusCounts.total}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {statusCounts.unpaid + statusCounts.partial} pending payment
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Total Billed</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {formatInr(summary.billedTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Across confirmed bills</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-card p-4 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Total Paid</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {formatInr(summary.paidTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {statusCounts.paid} {statusCounts.paid === 1 ? "bill" : "bills"} settled in full
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-card p-4 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Balance Payable</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              summary.balanceTotal > 0 ? "text-amber-700" : "text-emerald-700"
            }`}
          >
            {formatInr(summary.balanceTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Outstanding vendor balance</p>
        </div>
      </section>

      {/* Focused Banner when navigated straight from "Send Bill" */}
      {focusedSentReceipt?.vendorBill && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-primary/[0.04] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <IndianRupee className="size-4 text-primary shrink-0" aria-hidden="true" />
            <span className="font-semibold text-foreground">
              Bill {focusedSentReceipt.vendorBill.billNumber} sent from{" "}
              {focusedSentReceipt.grnNumber}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="font-medium text-foreground">
              {focusedSentReceipt.vendorBill.vendorName}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="font-mono font-bold text-primary">
              {formatInr(focusedSentReceipt.vendorBill.totalAmount)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => openBillModal(focusedSentReceipt)}
              className="h-8 px-3 text-xs font-semibold cursor-pointer"
            >
              <CreditCard className="size-3.5" aria-hidden="true" />
              Record Payment / Edit Bill
            </Button>
            {onClearFocusedReceipt && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Dismiss highlighted bill notice"
                onClick={onClearFocusedReceipt}
                className="size-8 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Filter Tabs & Search Bar */}
      <section aria-label="Filter and search vendor bills" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "All", label: `All (${statusCounts.total})` },
                { id: "Unpaid", label: `Unpaid (${statusCounts.unpaid})` },
                { id: "Partial", label: `Partial (${statusCounts.partial})` },
                { id: "Paid", label: `Paid (${statusCounts.paid})` },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted/50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            {(statusFilter !== "All" || searchQuery.trim() !== "") && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter("All");
                  setSearchQuery("");
                }}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search vendor bills"
              placeholder="Search bill no, GRN, vendor, UTR..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 pl-10 bg-card"
            />
          </div>
        </div>
      </section>

      {/* Sent Vendor Bills Table */}
      <section
        aria-label="Sent vendor bills table"
        className="rounded-xl border border-border bg-card overflow-hidden shadow-2xs"
      >
        {displayedReceipts.length > 0 ? (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3">Bill No</th>
                    <th className="py-2.5 px-3">GRN / Source POs</th>
                    <th className="py-2.5 px-3">Vendor / Party</th>
                    <th className="py-2.5 px-3 text-right">Accepted Units</th>
                    <th className="py-2.5 px-3 text-right">GST</th>
                    <th className="py-2.5 px-3 text-right">Bill Total</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Balance Due</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayedReceipts.map((rcv) => {
                    const bill = rcv.vendorBill!;
                    const isFocused = focusedReceiptId === rcv.id;
                    const totalUnits = bill.lines.reduce((s, ln) => s + ln.receivedQty, 0);
                    const balanceDue = roundCurrency(
                      Math.max(0, bill.totalAmount - bill.paidAmount),
                    );
                    const gstPct = bill.taxPercent ?? 0;
                    const gstAmt = bill.taxAmount ?? 0;

                    return (
                      <tr
                        key={rcv.id}
                        className={
                          isFocused
                            ? "bg-primary/[0.04] hover:bg-primary/[0.06]"
                            : "hover:bg-muted/20"
                        }
                      >
                        <td className="py-3 pl-4 pr-3 whitespace-nowrap">
                          <p className="font-mono font-bold text-foreground">{bill.billNumber}</p>
                          <p className="text-[11px] text-muted-foreground">{bill.billDate}</p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <p className="font-mono font-semibold text-foreground">{rcv.grnNumber}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {rcv.poNumbers.join(", ")}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-foreground">{bill.vendorName}</p>
                          {bill.paymentReference && (
                            <p className="font-mono text-[11px] text-muted-foreground">
                              Ref: {bill.paymentReference}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{totalUnits}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {bill.lines.length} {bill.lines.length === 1 ? "line" : "lines"}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{gstPct}%</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {formatInr(gstAmt)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {formatInr(bill.totalAmount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatInr(bill.paidAmount)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            balanceDue > 0 ? "text-amber-700" : "text-emerald-700"
                          }`}
                        >
                          {formatInr(balanceDue)}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          {bill.paymentStatus === "Paid" ? (
                            <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              Paid
                            </span>
                          ) : bill.paymentStatus === "Partial" ? (
                            <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                              Partial
                            </span>
                          ) : (
                            <span className="inline-flex rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              Unpaid
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant={bill.paymentStatus === "Paid" ? "outline" : "default"}
                            onClick={() => openBillModal(rcv)}
                            className="h-8 px-3 text-xs font-semibold cursor-pointer"
                          >
                            <CreditCard className="size-3.5" aria-hidden="true" />
                            {bill.paymentStatus === "Paid" ? "View / Edit Bill" : "Record Payment"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards for Vendor Bills */}
            <div className="md:hidden divide-y divide-border">
              {displayedReceipts.map((rcv) => {
                const bill = rcv.vendorBill!;
                const isFocused = focusedReceiptId === rcv.id;
                const totalUnits = bill.lines.reduce((s, ln) => s + ln.receivedQty, 0);
                const balanceDue = roundCurrency(Math.max(0, bill.totalAmount - bill.paidAmount));
                return (
                  <div
                    key={rcv.id}
                    className={`p-3.5 space-y-2.5 ${isFocused ? "bg-primary/[0.04]" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-foreground">
                          {bill.billNumber}
                        </p>
                        <p className="text-xs font-semibold text-foreground break-words">
                          {bill.vendorName}
                        </p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {bill.billDate} · {rcv.grnNumber} · {totalUnits} units
                        </p>
                      </div>
                      {bill.paymentStatus === "Paid" ? (
                        <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 shrink-0">
                          Paid
                        </span>
                      ) : bill.paymentStatus === "Partial" ? (
                        <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 shrink-0">
                          Partial
                        </span>
                      ) : (
                        <span className="inline-flex rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 shrink-0">
                          Unpaid
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-center text-xs font-mono">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Bill Total
                        </span>
                        <span className="font-semibold text-foreground">
                          {formatInr(bill.totalAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Paid
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {formatInr(bill.paidAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Due
                        </span>
                        <span
                          className={`font-bold ${balanceDue > 0 ? "text-amber-700" : "text-emerald-700"}`}
                        >
                          {formatInr(balanceDue)}
                        </span>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={bill.paymentStatus === "Paid" ? "outline" : "default"}
                      onClick={() => openBillModal(rcv)}
                      className="h-9 w-full text-xs font-semibold cursor-pointer"
                    >
                      <CreditCard className="size-3.5" aria-hidden="true" />
                      {bill.paymentStatus === "Paid" ? "View / Edit Bill" : "Record Payment"}
                    </Button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="px-6 py-12 text-center space-y-3">
            <IndianRupee aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                {sentBillReceipts.length === 0
                  ? "No Vendor Bills Sent Yet"
                  : "No matching Vendor Bills"}
              </p>
            </div>
            {sentBillReceipts.length === 0 ? (
              onSwitchToReceiving && (
                <Button
                  type="button"
                  onClick={onSwitchToReceiving}
                  className="h-9 px-4 text-xs font-semibold cursor-pointer"
                >
                  <ArrowDownToLine className="size-3.5" aria-hidden="true" />
                  Go to Purchase Receiving
                </Button>
              )
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStatusFilter("All");
                  setSearchQuery("");
                }}
                className="h-9 px-4 text-xs font-medium cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset Filters
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Vendor Bill & Payment Editor Modal */}
      <Dialog
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => {
          if (!open) closeBillModal();
        }}
      >
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl">
          {activeReceipt && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="size-5 text-primary" aria-hidden="true" />
                  Vendor Bill &amp; Payment — {activeReceipt.grnNumber}
                </DialogTitle>
                <DialogDescription>
                  Vendor:{" "}
                  <strong className="text-foreground">
                    {activeReceipt.vendorBill?.vendorName || activeReceipt.supplierNames.join(", ")}
                  </strong>{" "}
                  · GRN Date: {activeReceipt.date}
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSaveBillSubmit} className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="vb-number" className="text-xs font-medium text-foreground">
                      Bill / Invoice Number *
                    </label>
                    <Input
                      id="vb-number"
                      value={billNumber}
                      onChange={(e) => setBillNumber(e.target.value)}
                      className="h-9 font-mono font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="vb-date" className="text-xs font-medium text-foreground">
                      Bill Date *
                    </label>
                    <Input
                      id="vb-date"
                      type="date"
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                      className="h-9"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="vb-tax" className="text-xs font-medium text-foreground">
                      GST Slab (%)
                    </label>
                    <Select
                      value={String(normalizeGstPercent(billTaxPercent))}
                      onValueChange={(value) => setBillTaxPercent(value)}
                    >
                      <SelectTrigger id="vb-tax" className="h-9 font-mono cursor-pointer">
                        <SelectValue placeholder="Select GST %" />
                      </SelectTrigger>
                      <SelectContent>
                        {!GST_RATE_OPTIONS.some(
                          (slab) => slab === normalizeGstPercent(billTaxPercent),
                        ) && (
                          <SelectItem value={String(normalizeGstPercent(billTaxPercent))}>
                            GST {normalizeGstPercent(billTaxPercent)}%
                          </SelectItem>
                        )}
                        {GST_RATE_OPTIONS.map((slab) => (
                          <SelectItem key={slab} value={String(slab)}>
                            {slab === 0 ? "0% (No GST)" : `GST ${slab}%`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="hidden sm:block overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2 pl-3 pr-2">Item</th>
                        <th className="py-2 px-2">PO / Source</th>
                        <th className="py-2 px-2 text-right">Received Qty</th>
                        <th className="py-2 px-2 w-28 text-right">Rate (₹)</th>
                        <th className="py-2 px-2 text-right">GST</th>
                        <th className="py-2 pl-2 pr-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {activeBillComputation.lines.map((ln) => {
                        const effectiveGstPct = normalizeGstPercent(billTaxPercent);
                        const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                        return (
                          <tr key={ln.itemId}>
                            <td className="py-2 pl-3 pr-2">
                              <p className="font-semibold text-foreground">{ln.itemName}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {ln.code}
                              </p>
                            </td>
                            <td className="py-2 px-2 font-mono text-muted-foreground">
                              {ln.piNumber}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {ln.receivedQty}
                              {ln.uom ? ` ${ln.uom}` : ""}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                aria-label={`Bill rate for ${ln.itemName}`}
                                value={billLineRates[ln.itemId] ?? String(ln.rate)}
                                onChange={(e) =>
                                  setBillLineRates((prev) => ({
                                    ...prev,
                                    [ln.itemId]: e.target.value,
                                  }))
                                }
                                className="h-7 w-24 ml-auto text-right font-mono text-xs bg-background"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                {effectiveGstPct}%
                              </span>
                              <span className="block text-[10px]">{formatInr(lineTax)}</span>
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right font-mono font-semibold tabular-nums text-foreground">
                              {formatInr(roundCurrency(ln.amount + lineTax))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Modal Line Items Cards */}
                <div className="sm:hidden divide-y divide-border rounded-lg border border-border bg-card">
                  {activeBillComputation.lines.map((ln) => {
                    const effectiveGstPct = normalizeGstPercent(billTaxPercent);
                    const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                    return (
                      <div key={ln.itemId} className="p-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground break-words">
                              {ln.itemName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {ln.code} · {ln.piNumber} · Qty: {ln.receivedQty}
                              {ln.uom ? ` ${ln.uom}` : ""}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-foreground shrink-0">
                            {formatInr(roundCurrency(ln.amount + lineTax))}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50">
                          <label className="text-[11px] text-muted-foreground">Rate (₹):</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Mobile bill rate for ${ln.itemName}`}
                            value={billLineRates[ln.itemId] ?? String(ln.rate)}
                            onChange={(e) =>
                              setBillLineRates((prev) => ({
                                ...prev,
                                [ln.itemId]: e.target.value,
                              }))
                            }
                            className="h-8 w-28 text-right font-mono text-xs bg-background"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(activeReceipt.creditNotes?.length ?? 0) > 0 && (
                  <div className="rounded-md border border-blue-200 bg-blue-50/50 p-2.5 text-xs text-blue-900">
                    Note: {activeReceipt.creditNotes?.length} Shortage / Credit Note(s) logged
                    against this GRN. Adjust unit rates above if deducting credit.
                  </div>
                )}

                <div className="rounded-lg border border-border bg-muted/25 p-3.5 grid gap-2 sm:grid-cols-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Subtotal:</span>{" "}
                    <strong className="font-mono text-foreground">
                      {formatInr(activeBillComputation.subtotal)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      Tax ({Number(billTaxPercent) || 0}%):
                    </span>{" "}
                    <strong className="font-mono text-foreground">
                      {formatInr(activeBillComputation.taxAmount)}
                    </strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-muted-foreground">Total Payable:</span>{" "}
                    <strong className="font-mono text-sm text-primary">
                      {formatInr(activeBillComputation.totalAmount)}
                    </strong>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="vb-paid" className="text-xs font-medium text-foreground">
                        Paid Amount (₹)
                      </label>
                      <button
                        type="button"
                        onClick={() => setBillPaidAmount(String(activeBillComputation.totalAmount))}
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Pay Full
                      </button>
                    </div>
                    <Input
                      id="vb-paid"
                      type="number"
                      min="0"
                      step="any"
                      value={billPaidAmount}
                      onChange={(e) => setBillPaidAmount(e.target.value)}
                      className="h-9 font-mono font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="vb-mode" className="text-xs font-medium text-foreground">
                      Payment Mode
                    </label>
                    <Select value={billPaymentMode} onValueChange={setBillPaymentMode}>
                      <SelectTrigger id="vb-mode" className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Bank Transfer (NEFT/RTGS)">
                          Bank Transfer (NEFT/RTGS)
                        </SelectItem>
                        <SelectItem value="UPI">UPI</SelectItem>
                        <SelectItem value="Cheque">Cheque</SelectItem>
                        <SelectItem value="Cash">Cash</SelectItem>
                        <SelectItem value="Credit / On Account">Credit / On Account</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="vb-ref" className="text-xs font-medium text-foreground">
                      Payment Ref / UTR
                    </label>
                    <Input
                      id="vb-ref"
                      placeholder="e.g. UTR-88241"
                      value={billPaymentReference}
                      onChange={(e) => setBillPaymentReference(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="vb-paydate" className="text-xs font-medium text-foreground">
                      Payment Date
                    </label>
                    <Input
                      id="vb-paydate"
                      type="date"
                      value={billPaymentDate}
                      onChange={(e) => setBillPaymentDate(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 sm:items-center">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="vb-notes" className="text-xs font-medium text-foreground">
                      Bill / Payment Remarks (Optional)
                    </label>
                    <Input
                      id="vb-notes"
                      placeholder="e.g. Verified against vendor invoice"
                      value={billNotes}
                      onChange={(e) => setBillNotes(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
                    <p className="text-muted-foreground">Balance Due</p>
                    <p
                      className={`font-mono text-sm font-bold ${
                        activeBillComputation.balanceDue === 0
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      {formatInr(activeBillComputation.balanceDue)} (
                      {activeBillComputation.paymentStatus})
                    </p>
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeBillModal}
                    disabled={isSaving}
                    className="cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSaving}
                    className="cursor-pointer font-semibold"
                  >
                    <Check className="size-4" aria-hidden="true" />
                    {isSaving ? "Saving..." : "Save Vendor Bill & Payment"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  Download,
  IndianRupee,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Wallet,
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
import type { PartyMasterOption } from "./SalesOrderModule";
import {
  calculateVendorBillTotals,
  resolveItemRateForGrnLine,
  roundCurrency,
  type SaleOrder,
  type SalesInvoicePaymentLine,
  type SalesInvoicePaymentRecord,
  type VendorBillLine,
  type VendorBillPaymentStatus,
  type VendorBillRecord,
} from "@/utils/sale-orders";
import {
  buildMixedPaymentLedger,
  buildSalesInvoicePaymentRows,
  buildVendorPaymentRows,
  calculateDirectPaymentStatus,
  getNextDirectVoucherNumber,
  resolveItemRateForSaleLine,
  summarizePaymentMetrics,
  type DirectPaymentEntry,
  type DirectPaymentType,
  type PaymentSubTab,
  type SalesInvoicePaymentRow,
  type VendorPaymentRow,
} from "@/utils/payments";
import { toCsvContent } from "@/utils/reports";
import { GST_RATE_OPTIONS, normalizeGstPercent } from "@/utils/procurement-totals";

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

function StatusBadge({ status }: { status: VendorBillPaymentStatus }) {
  if (status === "Paid") {
    return (
      <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
        Paid
      </span>
    );
  }
  if (status === "Partial") {
    return (
      <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
      Unpaid
    </span>
  );
}

const PAYMENT_MODES = [
  "Bank Transfer (NEFT/RTGS)",
  "UPI",
  "Cheque",
  "Cash",
  "Credit / On Account",
] as const;

export function PaymentModule({
  goodsReceipts,
  purchaseOrders,
  saleOrders,
  itemOptions,
  partyOptions,
  directPayments,
  isSaving,
  isRefreshing,
  onRefresh,
  onSaveVendorBill,
  onSaveSalesInvoicePayment,
  onAddDirectPayment,
}: {
  goodsReceipts: GoodsReceipt[];
  purchaseOrders: PurchaseOrder[];
  saleOrders: SaleOrder[];
  itemOptions: ItemMasterOption[];
  partyOptions: PartyMasterOption[];
  directPayments: DirectPaymentEntry[];
  isSaving: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
  onSaveVendorBill: (receiptId: string, vendorBill: VendorBillRecord) => Promise<boolean>;
  onSaveSalesInvoicePayment: (saleOrderId: string, record: SalesInvoicePaymentRecord) => boolean;
  onAddDirectPayment: (entry: DirectPaymentEntry) => void;
}) {
  const [activeTab, setActiveTab] = useState<PaymentSubTab>("vendor");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | VendorBillPaymentStatus>("All");
  const [mixedTypeFilter, setMixedTypeFilter] = useState<"All" | DirectPaymentType>("All");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isLocalRefreshing, setIsLocalRefreshing] = useState(false);

  // Vendor Bill Edit Modal State
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [vbNumber, setVbNumber] = useState("");
  const [vbDate, setVbDate] = useState(todayIso);
  const [vbTaxPct, setVbTaxPct] = useState("0");
  const [vbPaidAmount, setVbPaidAmount] = useState("0");
  const [vbMode, setVbMode] = useState<string>(PAYMENT_MODES[0]);
  const [vbRef, setVbRef] = useState("");
  const [vbPayDate, setVbPayDate] = useState(todayIso);
  const [vbNotes, setVbNotes] = useState("");
  const [vbLineRates, setVbLineRates] = useState<Record<string, string>>({});

  // Sales Invoice Payment Modal State
  const [editingSaleOrderId, setEditingSaleOrderId] = useState<string | null>(null);
  const [siNumber, setSiNumber] = useState("");
  const [siDate, setSiDate] = useState(todayIso);
  const [siTaxPct, setSiTaxPct] = useState("0");
  const [siReceivedAmount, setSiReceivedAmount] = useState("0");
  const [siMode, setSiMode] = useState<string>(PAYMENT_MODES[0]);
  const [siRef, setSiRef] = useState("");
  const [siPayDate, setSiPayDate] = useState(todayIso);
  const [siNotes, setSiNotes] = useState("");
  const [siLineRates, setSiLineRates] = useState<Record<string, string>>({});

  // Direct Voucher Modal State (for standalone Vendor Payment or Sales Receipt)
  const [directModalType, setDirectModalType] = useState<DirectPaymentType | null>(null);
  const [dpVoucherNo, setDpVoucherNo] = useState("");
  const [dpDate, setDpDate] = useState(todayIso);
  const [dpParty, setDpParty] = useState("");
  const [dpRefDoc, setDpRefDoc] = useState("");
  const [dpTaxPct, setDpTaxPct] = useState("0");
  const [dpTotalAmount, setDpTotalAmount] = useState("");
  const [dpSettledAmount, setDpSettledAmount] = useState("");
  const [dpMode, setDpMode] = useState<string>(PAYMENT_MODES[0]);
  const [dpPayRef, setDpPayRef] = useState("");
  const [dpNotes, setDpNotes] = useState("");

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

  const vendorRows = useMemo(
    () => buildVendorPaymentRows(goodsReceipts, directPayments),
    [goodsReceipts, directPayments],
  );

  const salesRows = useMemo(
    () => buildSalesInvoicePaymentRows(saleOrders, itemRateByCodeOrName, directPayments),
    [saleOrders, itemRateByCodeOrName, directPayments],
  );

  const metrics = useMemo(
    () => summarizePaymentMetrics(vendorRows, salesRows),
    [vendorRows, salesRows],
  );

  const filteredVendorRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vendorRows.filter((row) => {
      if (statusFilter !== "All" && row.paymentStatus !== statusFilter) return false;
      if (fromDate && row.dateIso < fromDate) return false;
      if (toDate && row.dateIso > toDate) return false;
      if (!q) return true;
      return (
        row.docNumber.toLowerCase().includes(q) ||
        row.vendorName.toLowerCase().includes(q) ||
        row.sourceRef.toLowerCase().includes(q) ||
        (row.paymentReference ?? "").toLowerCase().includes(q) ||
        (row.paymentMode ?? "").toLowerCase().includes(q)
      );
    });
  }, [vendorRows, statusFilter, fromDate, toDate, searchQuery]);

  const filteredSalesRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return salesRows.filter((row) => {
      if (statusFilter !== "All" && row.paymentStatus !== statusFilter) return false;
      if (fromDate && row.dateIso < fromDate) return false;
      if (toDate && row.dateIso > toDate) return false;
      if (!q) return true;
      return (
        row.docNumber.toLowerCase().includes(q) ||
        row.soNumber.toLowerCase().includes(q) ||
        row.partyName.toLowerCase().includes(q) ||
        row.sourceRef.toLowerCase().includes(q) ||
        (row.paymentReference ?? "").toLowerCase().includes(q) ||
        (row.paymentMode ?? "").toLowerCase().includes(q)
      );
    });
  }, [salesRows, statusFilter, fromDate, toDate, searchQuery]);

  const mixedRows = useMemo(
    () =>
      buildMixedPaymentLedger(vendorRows, salesRows, {
        typeFilter: mixedTypeFilter,
        statusFilter,
        fromDate,
        toDate,
        searchQuery,
      }),
    [vendorRows, salesRows, mixedTypeFilter, statusFilter, fromDate, toDate, searchQuery],
  );

  const activeReceipt = useMemo(
    () =>
      editingReceiptId ? (goodsReceipts.find((r) => r.id === editingReceiptId) ?? null) : null,
    [editingReceiptId, goodsReceipts],
  );

  const activeSaleOrder = useMemo(
    () =>
      editingSaleOrderId ? (saleOrders.find((s) => s.id === editingSaleOrderId) ?? null) : null,
    [editingSaleOrderId, saleOrders],
  );

  const activeVendorBillComputation = useMemo(() => {
    if (!activeReceipt) {
      return {
        lines: [] as VendorBillLine[],
        subtotal: 0,
        taxAmount: 0,
        totalAmount: 0,
        balanceDue: 0,
        paymentStatus: "Unpaid" as VendorBillPaymentStatus,
      };
    }
    const rawLines = activeReceipt.items.map((it) => {
      const parsed = Number(vbLineRates[it.id] ?? 0);
      const safeRate = Number.isFinite(parsed) && parsed >= 0 ? roundCurrency(parsed) : 0;
      return { item: it, rate: safeRate };
    });
    const taxPct = Number(vbTaxPct);
    const paidAmt = Number(vbPaidAmount);
    const totals = calculateVendorBillTotals(
      rawLines.map((r) => ({ receivedQty: r.item.receivedQty, rate: r.rate })),
      Number.isFinite(taxPct) ? taxPct : 0,
      Number.isFinite(paidAmt) ? paidAmt : 0,
    );
    const lines: VendorBillLine[] = rawLines.map((r, idx) => ({
      itemId: r.item.id,
      itemName: r.item.itemName,
      code: r.item.code,
      piNumber: r.item.piNumber,
      uom: r.item.uom,
      receivedQty: r.item.receivedQty,
      rate: r.rate,
      amount: totals.lineAmounts[idx] ?? 0,
    }));
    return { lines, ...totals };
  }, [activeReceipt, vbLineRates, vbTaxPct, vbPaidAmount]);

  const activeSalesInvoiceComputation = useMemo(() => {
    if (!activeSaleOrder) {
      return {
        lines: [] as SalesInvoicePaymentLine[],
        subtotal: 0,
        taxAmount: 0,
        totalAmount: 0,
        balanceDue: 0,
        paymentStatus: "Unpaid" as VendorBillPaymentStatus,
      };
    }
    const rawLines = activeSaleOrder.items.map((it) => {
      const parsed = Number(siLineRates[it.id] ?? 0);
      const safeRate = Number.isFinite(parsed) && parsed >= 0 ? roundCurrency(parsed) : 0;
      return { item: it, rate: safeRate };
    });
    const taxPct = Number(siTaxPct);
    const receivedAmt = Number(siReceivedAmount);
    const totals = calculateVendorBillTotals(
      rawLines.map((r) => ({ receivedQty: r.item.qty, rate: r.rate })),
      Number.isFinite(taxPct) ? taxPct : 0,
      Number.isFinite(receivedAmt) ? receivedAmt : 0,
    );
    const lines: SalesInvoicePaymentLine[] = rawLines.map((r, idx) => ({
      itemId: r.item.id,
      itemName: r.item.itemName,
      code: r.item.code,
      uom: r.item.uom,
      qty: r.item.qty,
      rate: r.rate,
      amount: totals.lineAmounts[idx] ?? 0,
    }));
    return { lines, ...totals };
  }, [activeSaleOrder, siLineRates, siTaxPct, siReceivedAmount]);

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setIsLocalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsLocalRefreshing(false);
    }
  }

  function openVendorBillModal(row: VendorPaymentRow) {
    if (row.sourceKind !== "vendor-bill" || !row.receiptId || !row.vendorBill) return;
    const rcv = goodsReceipts.find((r) => r.id === row.receiptId);
    if (!rcv || !rcv.vendorBill) return;
    const existing = rcv.vendorBill;

    const rateMap: Record<string, string> = {};
    for (const item of rcv.items) {
      const existingLine = existing.lines.find((ln) => ln.itemId === item.id);
      const resolvedRate =
        existingLine !== undefined
          ? existingLine.rate
          : resolveItemRateForGrnLine(item, purchaseOrders, itemRateByCodeOrName);
      rateMap[item.id] = String(resolvedRate);
    }

    setEditingReceiptId(rcv.id);
    setVbLineRates(rateMap);
    setVbNumber(existing.billNumber);
    setVbDate(existing.billDate || todayIso());
    setVbTaxPct(String(existing.taxPercent ?? 0));
    setVbPaidAmount(String(existing.paidAmount ?? 0));
    setVbMode(existing.paymentMode || PAYMENT_MODES[0]);
    setVbRef(existing.paymentReference ?? "");
    setVbPayDate(existing.paymentDate || todayIso());
    setVbNotes(existing.notes ?? "");
  }

  function openSalesInvoiceModal(row: SalesInvoicePaymentRow) {
    if (row.sourceKind !== "sale-order" || !row.saleOrderId || !row.invoiceRecord) return;
    const so = saleOrders.find((s) => s.id === row.saleOrderId);
    if (!so) return;
    const inv = row.invoiceRecord;

    const rateMap: Record<string, string> = {};
    for (const item of so.items) {
      const existingLine = inv.lines.find((ln) => ln.itemId === item.id);
      const resolvedRate =
        existingLine !== undefined
          ? existingLine.rate
          : resolveItemRateForSaleLine(item, itemRateByCodeOrName);
      rateMap[item.id] = String(resolvedRate);
    }

    setEditingSaleOrderId(so.id);
    setSiLineRates(rateMap);
    setSiNumber(inv.invoiceNumber);
    setSiDate(inv.invoiceDate || todayIso());
    setSiTaxPct(String(inv.taxPercent ?? 0));
    setSiReceivedAmount(String(inv.receivedAmount ?? 0));
    setSiMode(inv.paymentMode || PAYMENT_MODES[0]);
    setSiRef(inv.paymentReference ?? "");
    setSiPayDate(inv.paymentDate || todayIso());
    setSiNotes(inv.notes ?? "");
  }

  function openDirectModal(type: DirectPaymentType) {
    setDirectModalType(type);
    setDpVoucherNo(getNextDirectVoucherNumber(directPayments, type));
    setDpDate(todayIso());
    setDpParty("");
    setDpRefDoc("");
    setDpTaxPct("0");
    setDpTotalAmount("");
    setDpSettledAmount("");
    setDpMode(PAYMENT_MODES[0]);
    setDpPayRef("");
    setDpNotes("");
  }

  async function handleVendorBillSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeReceipt?.vendorBill) return;
    const cleanNo = vbNumber.trim();
    if (!cleanNo) {
      toast.error("Please enter a Vendor Bill Number.");
      return;
    }
    const parsedPaid = Number(vbPaidAmount);
    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      toast.error("Please enter a valid Paid Amount.");
      return;
    }

    const vendorName =
      activeReceipt.vendorBill.vendorName ||
      activeReceipt.supplierNames.join(", ") ||
      "Direct Vendor";

    const taxPctNum = Number(vbTaxPct);
    const updatedBill: VendorBillRecord = {
      id: activeReceipt.vendorBill.id,
      billNumber: cleanNo,
      billDate: vbDate || todayIso(),
      vendorName,
      grnId: activeReceipt.id,
      grnNumber: activeReceipt.grnNumber,
      lines: activeVendorBillComputation.lines,
      subtotal: activeVendorBillComputation.subtotal,
      taxPercent: Number.isFinite(taxPctNum) && taxPctNum >= 0 ? taxPctNum : 0,
      taxAmount: activeVendorBillComputation.taxAmount,
      totalAmount: activeVendorBillComputation.totalAmount,
      paidAmount: Math.min(activeVendorBillComputation.totalAmount, roundCurrency(parsedPaid)),
      paymentStatus: activeVendorBillComputation.paymentStatus,
      paymentDate:
        activeVendorBillComputation.paymentStatus !== "Unpaid"
          ? vbPayDate || todayIso()
          : undefined,
      paymentMode: vbMode.trim() || undefined,
      paymentReference: vbRef.trim() || undefined,
      notes: vbNotes.trim() || undefined,
    };

    const ok = await onSaveVendorBill(activeReceipt.id, updatedBill);
    if (ok) {
      setEditingReceiptId(null);
    }
  }

  function handleSalesInvoiceSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeSaleOrder) return;
    const cleanNo = siNumber.trim();
    if (!cleanNo) {
      toast.error("Please enter a Sales Invoice Number.");
      return;
    }
    const parsedReceived = Number(siReceivedAmount);
    if (!Number.isFinite(parsedReceived) || parsedReceived < 0) {
      toast.error("Please enter a valid Received Amount.");
      return;
    }

    const taxPctNum = Number(siTaxPct);
    const record: SalesInvoicePaymentRecord = {
      id: activeSaleOrder.invoicePayment?.id ?? `sinv-${activeSaleOrder.id}`,
      invoiceNumber: cleanNo,
      invoiceDate: siDate || todayIso(),
      partyName: activeSaleOrder.partyName,
      soId: activeSaleOrder.id,
      soNumber: activeSaleOrder.soNumber,
      lines: activeSalesInvoiceComputation.lines,
      subtotal: activeSalesInvoiceComputation.subtotal,
      taxPercent: Number.isFinite(taxPctNum) && taxPctNum >= 0 ? taxPctNum : 0,
      taxAmount: activeSalesInvoiceComputation.taxAmount,
      totalAmount: activeSalesInvoiceComputation.totalAmount,
      receivedAmount: Math.min(
        activeSalesInvoiceComputation.totalAmount,
        roundCurrency(parsedReceived),
      ),
      paymentStatus: activeSalesInvoiceComputation.paymentStatus,
      paymentDate:
        activeSalesInvoiceComputation.paymentStatus !== "Unpaid"
          ? siPayDate || todayIso()
          : undefined,
      paymentMode: siMode.trim() || undefined,
      paymentReference: siRef.trim() || undefined,
      notes: siNotes.trim() || undefined,
    };

    const ok = onSaveSalesInvoicePayment(activeSaleOrder.id, record);
    if (ok) {
      setEditingSaleOrderId(null);
    }
  }

  function handleDirectVoucherSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!directModalType) return;
    const cleanParty = dpParty.trim();
    if (!cleanParty) {
      toast.error("Please enter a Party / Counterparty name.");
      return;
    }
    const baseAmt = roundCurrency(Number(dpTotalAmount));
    if (!Number.isFinite(baseAmt) || baseAmt <= 0) {
      toast.error("Please enter a valid Amount (> 0).");
      return;
    }
    const gstPct = normalizeGstPercent(dpTaxPct);
    const gstAmt = roundCurrency((baseAmt * gstPct) / 100);
    const totalAmt = roundCurrency(baseAmt + gstAmt);
    const settledAmt = roundCurrency(
      dpSettledAmount.trim() === "" ? totalAmt : Number(dpSettledAmount),
    );
    if (!Number.isFinite(settledAmt) || settledAmt < 0) {
      toast.error("Please enter a valid Settled Amount (>= 0).");
      return;
    }
    const boundedSettled = Math.min(totalAmt, settledAmt);

    const entry: DirectPaymentEntry = {
      id: globalThis.crypto.randomUUID(),
      voucherNumber:
        dpVoucherNo.trim() || getNextDirectVoucherNumber(directPayments, directModalType),
      type: directModalType,
      date: dpDate || todayIso(),
      counterpartyName: cleanParty,
      referenceDoc: dpRefDoc.trim() || "-",
      subtotal: baseAmt,
      taxPercent: gstPct,
      taxAmount: gstAmt,
      totalAmount: totalAmt,
      settledAmount: boundedSettled,
      paymentStatus: calculateDirectPaymentStatus(totalAmt, boundedSettled),
      paymentMode: dpMode,
      paymentReference: dpPayRef.trim() || undefined,
      notes: dpNotes.trim() || undefined,
    };

    onAddDirectPayment(entry);
    setDirectModalType(null);
  }

  function handleExportCsv() {
    if (activeTab === "vendor") {
      const csv = toCsvContent(
        [
          "Bill / Voucher No",
          "Date",
          "Vendor",
          "Source Ref",
          "GST (%)",
          "GST Amount (INR)",
          "Total (INR)",
          "Paid (INR)",
          "Balance (INR)",
          "Mode",
          "Payment Ref",
          "Status",
        ],
        filteredVendorRows.map((r) => [
          r.docNumber,
          r.dateIso,
          r.vendorName,
          r.sourceRef,
          r.taxPercent,
          r.taxAmount,
          r.totalAmount,
          r.paidAmount,
          r.balanceDue,
          r.paymentMode ?? "",
          r.paymentReference ?? "",
          r.paymentStatus,
        ]),
      );
      downloadCsvFile(`vendor-payments-${todayIso()}.csv`, csv);
      toast.success("Exported Vendor Payments CSV.");
      return;
    }
    if (activeTab === "sales") {
      const csv = toCsvContent(
        [
          "Invoice No",
          "SO No",
          "Date",
          "Customer / Party",
          "Source",
          "GST (%)",
          "GST Amount (INR)",
          "Invoice Total (INR)",
          "Received (INR)",
          "Balance (INR)",
          "Mode",
          "Payment Ref",
          "Status",
        ],
        filteredSalesRows.map((r) => [
          r.docNumber,
          r.soNumber,
          r.dateIso,
          r.partyName,
          r.sourceRef,
          r.taxPercent,
          r.taxAmount,
          r.totalAmount,
          r.receivedAmount,
          r.balanceDue,
          r.paymentMode ?? "",
          r.paymentReference ?? "",
          r.paymentStatus,
        ]),
      );
      downloadCsvFile(`sales-invoice-payments-${todayIso()}.csv`, csv);
      toast.success("Exported Sales Invoice Payments CSV.");
      return;
    }
    const csv = toCsvContent(
      [
        "Date",
        "Type",
        "Direction",
        "Doc No",
        "Party / Vendor",
        "Source Ref",
        "GST (%)",
        "GST Amount (INR)",
        "Total (INR)",
        "Paid / Received (INR)",
        "Balance (INR)",
        "Mode",
        "Payment Ref",
        "Status",
      ],
      mixedRows.map((r) => [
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
        r.paymentMode ?? "",
        r.paymentReference ?? "",
        r.paymentStatus,
      ]),
    );
    downloadCsvFile(`both-mix-payments-${todayIso()}.csv`, csv);
    toast.success("Exported Both Mix Data Payments CSV.");
  }

  const partySuggestions = useMemo(() => {
    if (!directModalType) return partyOptions;
    const desired = directModalType === "Vendor Payment" ? "Vendor" : "Customer";
    return [...partyOptions].sort((a, b) => {
      const aMatch = a.partyType === desired || a.partyType === "Both" ? 0 : 1;
      const bMatch = b.partyType === desired || b.partyType === "Both" ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.name.localeCompare(b.name);
    });
  }, [directModalType, partyOptions]);

  const hasActiveFilters =
    statusFilter !== "All" ||
    mixedTypeFilter !== "All" ||
    searchQuery.trim() !== "" ||
    fromDate !== "" ||
    toDate !== "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Payment</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing || isSaving}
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
            variant="outline"
            onClick={handleExportCsv}
            className="h-10 px-3.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="size-4" aria-hidden="true" />
            Export CSV
          </Button>
          {activeTab !== "mixed" && (
            <Button
              type="button"
              onClick={() =>
                openDirectModal(activeTab === "vendor" ? "Vendor Payment" : "Sales Invoice Payment")
              }
              className="h-10 px-4 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              {activeTab === "vendor" ? "Record Vendor Payment" : "Record Sales Receipt"}
            </Button>
          )}
        </div>
      </header>

      {/* 3 Payment Type Selector Cards */}
      <section aria-label="Payment type selector" className="grid gap-3 md:grid-cols-3">
        <button
          type="button"
          onClick={() => setActiveTab("vendor")}
          aria-pressed={activeTab === "vendor"}
          className={`flex items-start gap-3.5 rounded-xl border p-4 text-left cursor-pointer ${
            activeTab === "vendor"
              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/30"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div
            className={`grid size-10 shrink-0 place-items-center rounded-lg border ${
              activeTab === "vendor"
                ? "border-primary/30 bg-primary text-primary-foreground"
                : "border-border bg-muted text-foreground"
            }`}
          >
            <ArrowUpRight className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">1. Vendor Payment</p>
              <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                {metrics.vendorCount} docs
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Accounts Payable · Outgoing vendor bill settlements
            </p>
            <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-foreground">
              Paid {formatInr(metrics.totalVendorPaid)}{" "}
              <span className="text-muted-foreground font-normal">
                / Due {formatInr(metrics.totalVendorPayable)}
              </span>
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("sales")}
          aria-pressed={activeTab === "sales"}
          className={`flex items-start gap-3.5 rounded-xl border p-4 text-left cursor-pointer ${
            activeTab === "sales"
              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/30"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div
            className={`grid size-10 shrink-0 place-items-center rounded-lg border ${
              activeTab === "sales"
                ? "border-primary/30 bg-primary text-primary-foreground"
                : "border-border bg-muted text-foreground"
            }`}
          >
            <ArrowDownLeft className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">2. Sales Invoice Payment</p>
              <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                {metrics.salesCount} docs
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Accounts Receivable · Customer SO invoice collections
            </p>
            <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-foreground">
              Received {formatInr(metrics.totalSalesReceived)}{" "}
              <span className="text-muted-foreground font-normal">
                / Due {formatInr(metrics.totalSalesReceivable)}
              </span>
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("mixed")}
          aria-pressed={activeTab === "mixed"}
          className={`flex items-start gap-3.5 rounded-xl border p-4 text-left cursor-pointer ${
            activeTab === "mixed"
              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/30"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div
            className={`grid size-10 shrink-0 place-items-center rounded-lg border ${
              activeTab === "mixed"
                ? "border-primary/30 bg-primary text-primary-foreground"
                : "border-border bg-muted text-foreground"
            }`}
          >
            <Layers className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">3. Both Mix Data</p>
              <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                {metrics.combinedCount} total
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Unified Payable &amp; Receivable cashflow ledger
            </p>
            <p
              className={`mt-2 font-mono text-xs font-semibold tabular-nums ${
                metrics.netCashflow >= 0 ? "text-emerald-700" : "text-red-600"
              }`}
            >
              Net Cashflow {metrics.netCashflow >= 0 ? "+" : ""}
              {formatInr(metrics.netCashflow)}
            </p>
          </div>
        </button>
      </section>

      {/* Active Tab Summary Strip */}
      {activeTab === "vendor" && (
        <section
          aria-label="Vendor payment summary"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Vendor Bills / Vouchers</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {metrics.vendorCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {metrics.vendorPendingCount} pending · {metrics.vendorPaidCount} settled
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Payable Billed</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatInr(metrics.totalVendorBilled)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Sent GRN bills &amp; vouchers</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Paid to Vendors</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatInr(metrics.totalVendorPaid)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Confirmed outgoing payments</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Balance Payable</p>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                metrics.totalVendorPayable > 0 ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              {formatInr(metrics.totalVendorPayable)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Remaining vendor balance</p>
          </div>
        </section>
      )}

      {activeTab === "sales" && (
        <section
          aria-label="Sales invoice payment summary"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Sales Invoices / Orders</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {metrics.salesCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {metrics.salesPendingCount} pending · {metrics.salesPaidCount} collected
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Sales Invoiced</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatInr(metrics.totalSalesBilled)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Sale Orders &amp; receipts</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Received</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatInr(metrics.totalSalesReceived)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Confirmed customer collections</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Balance Receivable</p>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                metrics.totalSalesReceivable > 0 ? "text-blue-700" : "text-emerald-700"
              }`}
            >
              {formatInr(metrics.totalSalesReceivable)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Pending customer collections</p>
          </div>
        </section>
      )}

      {activeTab === "mixed" && (
        <section
          aria-label="Combined cashflow summary"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-emerald-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Sales Received (Inflow)</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatInr(metrics.totalSalesReceived)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Of {formatInr(metrics.totalSalesBilled)} invoiced
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Vendor Paid (Outflow)</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-700">
              {formatInr(metrics.totalVendorPaid)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Of {formatInr(metrics.totalVendorBilled)} billed
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Net Cashflow</p>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                metrics.netCashflow >= 0 ? "text-emerald-700" : "text-red-600"
              }`}
            >
              {metrics.netCashflow >= 0 ? "+" : ""}
              {formatInr(metrics.netCashflow)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Received minus Vendor Paid</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Open Receivable vs Payable</p>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-foreground">
              +{formatInr(metrics.totalSalesReceivable)} / -{formatInr(metrics.totalVendorPayable)}
            </p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              Net pending: {metrics.netExpectedPosition >= 0 ? "+" : ""}
              {formatInr(metrics.netExpectedPosition)}
            </p>
          </div>
        </section>
      )}

      {/* Filter & Search Bar */}
      <section
        aria-label="Payment filters"
        className="rounded-xl border border-border bg-card p-3 space-y-3"
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 ${
            activeTab === "mixed" ? "border-b border-border pb-3" : ""
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "mixed" && (
              <div className="flex flex-wrap items-center gap-1.5 pr-2 border-r border-border">
                {(["All", "Vendor Payment", "Sales Invoice Payment"] as const).map((t) => {
                  const active = mixedTypeFilter === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMixedTypeFilter(t)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted/50"
                      }`}
                    >
                      {t === "All" ? "All Types" : t}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {(["All", "Unpaid", "Partial", "Paid"] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter("All");
                  setMixedTypeFilter("All");
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>

          {activeTab !== "mixed" && (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
              />
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
              />
              <div className="relative w-full sm:w-56">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search payment records"
                  placeholder="Search doc, party, ref..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 pl-9 bg-background text-sm"
                />
              </div>
            </div>
          )}
        </div>

        {activeTab === "mixed" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative w-full sm:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search payment records"
                placeholder="Search doc, party, source, UTR..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 bg-background text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
              />
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 flex-1 min-w-[130px] sm:flex-none sm:w-36 bg-background text-xs font-mono"
              />
            </div>
          </div>
        )}
      </section>

      {/* TAB 1: VENDOR PAYMENT TABLE */}
      {activeTab === "vendor" && (
        <section
          aria-label="Vendor payment records"
          className="rounded-xl border border-border bg-card overflow-hidden"
        >
          {filteredVendorRows.length > 0 ? (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="py-2.5 pl-3.5 pr-2 whitespace-nowrap">Bill / Voucher</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-2">Vendor / Party</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">GRN / Source Ref</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">GST</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Bill Total</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Paid</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Balance Due</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Status</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredVendorRows.map((row) => (
                      <tr key={row.id} className="hover:bg-muted/20">
                        <td className="py-2.5 pl-3.5 pr-2 whitespace-nowrap">
                          <p className="font-mono text-sm font-bold text-foreground">
                            {row.docNumber}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.sourceKind === "vendor-bill"
                              ? "GRN Vendor Bill"
                              : "Direct Voucher"}
                          </p>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {row.dateIso}
                        </td>
                        <td className="py-2.5 px-2 max-w-[165px]">
                          <p className="font-semibold text-foreground truncate">{row.vendorName}</p>
                          {row.paymentReference && (
                            <p className="font-mono text-[11px] text-muted-foreground truncate">
                              {row.paymentMode ? `${row.paymentMode} · ` : ""}Ref:{" "}
                              {row.paymentReference}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {row.sourceRef}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{row.taxPercent}%</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {formatInr(row.taxAmount)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {formatInr(row.totalAmount)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatInr(row.paidAmount)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            row.balanceDue > 0 ? "text-amber-700" : "text-emerald-700"
                          }`}
                        >
                          {formatInr(row.balanceDue)}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <StatusBadge status={row.paymentStatus} />
                        </td>
                        <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                          {row.sourceKind === "vendor-bill" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={row.paymentStatus === "Paid" ? "outline" : "default"}
                              onClick={() => openVendorBillModal(row)}
                              className="h-8 px-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <CreditCard className="size-3.5" aria-hidden="true" />
                              {row.paymentStatus === "Paid" ? "View / Edit" : "Record Payment"}
                            </Button>
                          ) : (
                            <span
                              title={row.paymentMode || "Recorded"}
                              className="inline-block max-w-[110px] truncate align-middle text-[11px] text-muted-foreground font-mono"
                            >
                              {row.paymentMode || "Recorded"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards for Vendor Payments */}
              <div className="md:hidden divide-y divide-border">
                {filteredVendorRows.map((row) => (
                  <div key={row.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-foreground">
                          {row.docNumber}
                        </p>
                        <p className="text-xs font-semibold text-foreground break-words">
                          {row.vendorName}
                        </p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {row.dateIso} · {row.sourceRef}
                        </p>
                      </div>
                      <StatusBadge status={row.paymentStatus} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-center text-xs font-mono">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Total
                        </span>
                        <span className="font-semibold text-foreground">
                          {formatInr(row.totalAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Paid
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {formatInr(row.paidAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Due
                        </span>
                        <span
                          className={`font-bold ${row.balanceDue > 0 ? "text-amber-700" : "text-emerald-700"}`}
                        >
                          {formatInr(row.balanceDue)}
                        </span>
                      </div>
                    </div>

                    {row.sourceKind === "vendor-bill" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={row.paymentStatus === "Paid" ? "outline" : "default"}
                        onClick={() => openVendorBillModal(row)}
                        className="h-9 w-full text-xs font-semibold cursor-pointer"
                      >
                        <CreditCard className="size-3.5" aria-hidden="true" />
                        {row.paymentStatus === "Paid" ? "View / Edit" : "Record Payment"}
                      </Button>
                    ) : (
                      <p className="text-[11px] font-mono text-muted-foreground">
                        Mode: {row.paymentMode || "Recorded"}
                        {row.paymentReference ? ` · Ref: ${row.paymentReference}` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center space-y-3">
              <Wallet aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-foreground">No Vendor Payments Found</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Vendor bills sent from Purchase Receiving or direct vendor payment vouchers appear
                  here.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => openDirectModal("Vendor Payment")}
                className="h-9 px-4 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Record Vendor Payment
              </Button>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: SALES INVOICE PAYMENT TABLE */}
      {activeTab === "sales" && (
        <section
          aria-label="Sales invoice payment records"
          className="rounded-xl border border-border bg-card overflow-hidden"
        >
          {filteredSalesRows.length > 0 ? (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="py-2.5 pl-3.5 pr-2 whitespace-nowrap">Invoice / Voucher</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-2">Customer / Party</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">SO / Source Ref</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">GST</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Invoice Total</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Received</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Balance Due</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Status</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredSalesRows.map((row) => (
                      <tr key={row.id} className="hover:bg-muted/20">
                        <td className="py-2.5 pl-3.5 pr-2 whitespace-nowrap">
                          <p className="font-mono text-sm font-bold text-foreground">
                            {row.docNumber}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.sourceKind === "sale-order"
                              ? "Sale Order Invoice"
                              : "Direct Receipt"}
                          </p>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {row.dateIso}
                        </td>
                        <td className="py-2.5 px-2 max-w-[165px]">
                          <p className="font-semibold text-foreground truncate">{row.partyName}</p>
                          {row.paymentReference && (
                            <p className="font-mono text-[11px] text-muted-foreground truncate">
                              {row.paymentMode ? `${row.paymentMode} · ` : ""}Ref:{" "}
                              {row.paymentReference}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {row.sourceRef}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{row.taxPercent}%</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {formatInr(row.taxAmount)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {formatInr(row.totalAmount)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatInr(row.receivedAmount)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            row.balanceDue > 0 ? "text-blue-700" : "text-emerald-700"
                          }`}
                        >
                          {formatInr(row.balanceDue)}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <StatusBadge status={row.paymentStatus} />
                        </td>
                        <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                          {row.sourceKind === "sale-order" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={row.paymentStatus === "Paid" ? "outline" : "default"}
                              onClick={() => openSalesInvoiceModal(row)}
                              className="h-8 px-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <IndianRupee className="size-3.5" aria-hidden="true" />
                              {row.paymentStatus === "Paid" ? "View / Edit" : "Record Payment"}
                            </Button>
                          ) : (
                            <span
                              title={row.paymentMode || "Recorded"}
                              className="inline-block max-w-[110px] truncate align-middle text-[11px] text-muted-foreground font-mono"
                            >
                              {row.paymentMode || "Recorded"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards for Sales Invoice Payments */}
              <div className="md:hidden divide-y divide-border">
                {filteredSalesRows.map((row) => (
                  <div key={row.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-foreground">
                          {row.docNumber}
                        </p>
                        <p className="text-xs font-semibold text-foreground break-words">
                          {row.partyName}
                        </p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {row.dateIso} · {row.sourceRef}
                        </p>
                      </div>
                      <StatusBadge status={row.paymentStatus} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-center text-xs font-mono">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Invoice
                        </span>
                        <span className="font-semibold text-foreground">
                          {formatInr(row.totalAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Received
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {formatInr(row.receivedAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Due
                        </span>
                        <span
                          className={`font-bold ${row.balanceDue > 0 ? "text-blue-700" : "text-emerald-700"}`}
                        >
                          {formatInr(row.balanceDue)}
                        </span>
                      </div>
                    </div>

                    {row.sourceKind === "sale-order" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={row.paymentStatus === "Paid" ? "outline" : "default"}
                        onClick={() => openSalesInvoiceModal(row)}
                        className="h-9 w-full text-xs font-semibold cursor-pointer"
                      >
                        <IndianRupee className="size-3.5" aria-hidden="true" />
                        {row.paymentStatus === "Paid" ? "View / Edit" : "Record Payment"}
                      </Button>
                    ) : (
                      <p className="text-[11px] font-mono text-muted-foreground">
                        Mode: {row.paymentMode || "Recorded"}
                        {row.paymentReference ? ` · Ref: ${row.paymentReference}` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center space-y-3">
              <IndianRupee
                aria-hidden="true"
                className="mx-auto size-10 text-muted-foreground/60"
              />
              <div className="space-y-1">
                <p className="text-base font-semibold text-foreground">
                  No Sales Invoice Payments Found
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Sale Orders automatically appear here for customer billing and receipt tracking,
                  or you can log a direct sales receipt.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => openDirectModal("Sales Invoice Payment")}
                className="h-9 px-4 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Record Sales Receipt
              </Button>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: BOTH MIX DATA TABLE */}
      {activeTab === "mixed" && (
        <section
          aria-label="Combined mix payment ledger"
          className="rounded-xl border border-border bg-card overflow-hidden"
        >
          {mixedRows.length > 0 ? (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="py-2.5 pl-3 pr-1.5 whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Type</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Doc No</th>
                      <th className="py-2.5 px-1.5">Party / Vendor</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Source Ref</th>
                      <th className="py-2.5 px-1.5 text-right whitespace-nowrap">GST</th>
                      <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Total</th>
                      <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Paid / Recv</th>
                      <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Balance</th>
                      <th className="py-2.5 px-1.5 text-center whitespace-nowrap">Status</th>
                      <th className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {mixedRows.map((row) => {
                      const isInflow = row.direction === "Inflow";
                      return (
                        <tr key={row.id} className="hover:bg-muted/20">
                          <td className="py-2.5 pl-3 pr-1.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                            {row.dateIso}
                          </td>
                          <td className="py-2.5 px-1.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                isInflow
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : "border-amber-300 bg-amber-50 text-amber-800"
                              }`}
                            >
                              {isInflow ? (
                                <ArrowDownLeft className="size-3" aria-hidden="true" />
                              ) : (
                                <ArrowUpRight className="size-3" aria-hidden="true" />
                              )}
                              {row.category}
                            </span>
                          </td>
                          <td className="py-2.5 px-1.5 font-mono font-bold text-foreground whitespace-nowrap">
                            {row.docNumber}
                          </td>
                          <td className="py-2.5 px-1.5 max-w-[140px]">
                            <p
                              title={row.counterpartyName}
                              className="font-semibold text-foreground truncate"
                            >
                              {row.counterpartyName}
                            </p>
                            {row.paymentReference && (
                              <p className="font-mono text-[10px] text-muted-foreground truncate">
                                Ref: {row.paymentReference}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-1.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                            {row.sourceRef}
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-foreground">{row.taxPercent}%</span>
                            <span className="block text-[10px] text-muted-foreground">
                              {formatInr(row.taxAmount)}
                            </span>
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                            {formatInr(row.totalAmount)}
                          </td>
                          <td
                            className={`py-2.5 px-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              isInflow ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {isInflow ? "+" : "-"}
                            {formatInr(row.settledAmount)}
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                            {formatInr(row.balanceDue)}
                          </td>
                          <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                            <StatusBadge status={row.paymentStatus} />
                          </td>
                          <td className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap">
                            {row.sourceKind === "vendor-bill" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const found = vendorRows.find((v) => v.id === row.id);
                                  if (found) openVendorBillModal(found);
                                }}
                                className="h-7 px-2 text-[11px] font-medium cursor-pointer"
                              >
                                View / Pay
                              </Button>
                            ) : row.sourceKind === "sale-order" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const found = salesRows.find((s) => s.id === row.id);
                                  if (found) openSalesInvoiceModal(found);
                                }}
                                className="h-7 px-2 text-[11px] font-medium cursor-pointer"
                              >
                                View / Pay
                              </Button>
                            ) : (
                              <span className="font-mono text-[11px] text-muted-foreground">
                                Recorded
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards for Combined Mix Ledger */}
              <div className="md:hidden divide-y divide-border">
                {mixedRows.map((row) => {
                  const isInflow = row.direction === "Inflow";
                  return (
                    <div key={row.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-sm text-foreground">
                              {row.docNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                isInflow
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : "border-amber-300 bg-amber-50 text-amber-800"
                              }`}
                            >
                              {isInflow ? (
                                <ArrowDownLeft className="size-3" />
                              ) : (
                                <ArrowUpRight className="size-3" />
                              )}
                              {row.category}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-foreground break-words mt-0.5">
                            {row.counterpartyName}
                          </p>
                          <p className="text-[11px] font-mono text-muted-foreground">
                            {row.dateIso} · {row.sourceRef}
                          </p>
                        </div>
                        <StatusBadge status={row.paymentStatus} />
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-center text-xs font-mono">
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Total
                          </span>
                          <span className="font-semibold text-foreground">
                            {formatInr(row.totalAmount)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Settled
                          </span>
                          <span
                            className={`font-semibold ${isInflow ? "text-emerald-700" : "text-amber-700"}`}
                          >
                            {isInflow ? "+" : "-"}
                            {formatInr(row.settledAmount)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Balance
                          </span>
                          <span className="font-bold text-foreground">
                            {formatInr(row.balanceDue)}
                          </span>
                        </div>
                      </div>

                      {(row.sourceKind === "vendor-bill" || row.sourceKind === "sale-order") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (row.sourceKind === "vendor-bill") {
                              const found = vendorRows.find((v) => v.id === row.id);
                              if (found) openVendorBillModal(found);
                            } else {
                              const found = salesRows.find((s) => s.id === row.id);
                              if (found) openSalesInvoiceModal(found);
                            }
                          }}
                          className="h-9 w-full text-xs font-semibold cursor-pointer"
                        >
                          View / Pay
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="px-6 py-12 text-center space-y-2">
              <Layers aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
              <p className="text-base font-semibold text-foreground">No Mixed Payment Entries</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                No vendor payments or sales invoice payments match your current filters.
              </p>
            </div>
          )}
        </section>
      )}

      {/* MODAL 1: VENDOR BILL PAYMENT */}
      <Dialog
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => {
          if (!open) setEditingReceiptId(null);
        }}
      >
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl">
          {activeReceipt && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="size-5 text-primary" aria-hidden="true" />
                  Vendor Payment — {activeReceipt.grnNumber}
                </DialogTitle>
                <DialogDescription>
                  Vendor:{" "}
                  <strong className="text-foreground">
                    {activeReceipt.vendorBill?.vendorName || activeReceipt.supplierNames.join(", ")}
                  </strong>{" "}
                  · GRN Date: {activeReceipt.date}
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleVendorBillSubmit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-no" className="text-xs font-medium text-foreground">
                      Bill Number *
                    </label>
                    <Input
                      id="pm-vb-no"
                      value={vbNumber}
                      onChange={(e) => setVbNumber(e.target.value)}
                      className="h-9 font-mono font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-date" className="text-xs font-medium text-foreground">
                      Bill Date *
                    </label>
                    <Input
                      id="pm-vb-date"
                      type="date"
                      value={vbDate}
                      onChange={(e) => setVbDate(e.target.value)}
                      className="h-9"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-tax" className="text-xs font-medium text-foreground">
                      GST Slab (%)
                    </label>
                    <Select
                      value={String(normalizeGstPercent(vbTaxPct))}
                      onValueChange={(value) => setVbTaxPct(value)}
                    >
                      <SelectTrigger id="pm-vb-tax" className="h-9 font-mono cursor-pointer">
                        <SelectValue placeholder="Select GST %" />
                      </SelectTrigger>
                      <SelectContent>
                        {!GST_RATE_OPTIONS.some(
                          (slab) => slab === normalizeGstPercent(vbTaxPct),
                        ) && (
                          <SelectItem value={String(normalizeGstPercent(vbTaxPct))}>
                            GST {normalizeGstPercent(vbTaxPct)}%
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
                        <th className="py-2 px-2 text-right">Qty</th>
                        <th className="py-2 px-2 w-28 text-right">Rate (₹)</th>
                        <th className="py-2 px-2 text-right">GST</th>
                        <th className="py-2 pl-2 pr-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {activeVendorBillComputation.lines.map((ln) => {
                        const effectiveGstPct = normalizeGstPercent(vbTaxPct);
                        const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                        return (
                          <tr key={ln.itemId}>
                            <td className="py-2 pl-3 pr-2">
                              <p className="font-semibold text-foreground">{ln.itemName}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {ln.code}
                              </p>
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {ln.receivedQty} {ln.uom ?? ""}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                value={vbLineRates[ln.itemId] ?? String(ln.rate)}
                                onChange={(e) =>
                                  setVbLineRates((prev) => ({
                                    ...prev,
                                    [ln.itemId]: e.target.value,
                                  }))
                                }
                                className="h-7 w-24 ml-auto text-right font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                {effectiveGstPct}%
                              </span>
                              <span className="block text-[10px]">{formatInr(lineTax)}</span>
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right font-mono font-semibold tabular-nums">
                              {formatInr(roundCurrency(ln.amount + lineTax))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Modal Vendor Bill Lines */}
                <div className="sm:hidden divide-y divide-border rounded-lg border border-border bg-card">
                  {activeVendorBillComputation.lines.map((ln) => {
                    const effectiveGstPct = normalizeGstPercent(vbTaxPct);
                    const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                    return (
                      <div key={ln.itemId} className="p-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground break-words">
                              {ln.itemName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {ln.code} · Qty: {ln.receivedQty} {ln.uom ?? ""}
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
                            value={vbLineRates[ln.itemId] ?? String(ln.rate)}
                            onChange={(e) =>
                              setVbLineRates((prev) => ({
                                ...prev,
                                [ln.itemId]: e.target.value,
                              }))
                            }
                            className="h-8 w-28 text-right font-mono text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-lg border border-border bg-muted/25 p-3 grid gap-2 sm:grid-cols-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Subtotal:</span>{" "}
                    <strong className="font-mono">
                      {formatInr(activeVendorBillComputation.subtotal)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Tax:</span>{" "}
                    <strong className="font-mono">
                      {formatInr(activeVendorBillComputation.taxAmount)}
                    </strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-muted-foreground">Total Payable:</span>{" "}
                    <strong className="font-mono text-primary">
                      {formatInr(activeVendorBillComputation.totalAmount)}
                    </strong>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="pm-vb-paid" className="text-xs font-medium text-foreground">
                        Paid Amount (₹)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setVbPaidAmount(String(activeVendorBillComputation.totalAmount))
                        }
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Pay Full
                      </button>
                    </div>
                    <Input
                      id="pm-vb-paid"
                      type="number"
                      min="0"
                      step="any"
                      value={vbPaidAmount}
                      onChange={(e) => setVbPaidAmount(e.target.value)}
                      className="h-9 font-mono font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-mode" className="text-xs font-medium text-foreground">
                      Payment Mode
                    </label>
                    <Select value={vbMode} onValueChange={setVbMode}>
                      <SelectTrigger id="pm-vb-mode" className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_MODES.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-ref" className="text-xs font-medium text-foreground">
                      Payment Ref / UTR
                    </label>
                    <Input
                      id="pm-vb-ref"
                      placeholder="e.g. UTR-88241"
                      value={vbRef}
                      onChange={(e) => setVbRef(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-vb-paydate" className="text-xs font-medium text-foreground">
                      Payment Date
                    </label>
                    <Input
                      id="pm-vb-paydate"
                      type="date"
                      value={vbPayDate}
                      onChange={(e) => setVbPayDate(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 sm:items-center">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="pm-vb-notes" className="text-xs font-medium text-foreground">
                      Remarks
                    </label>
                    <Input
                      id="pm-vb-notes"
                      placeholder="Optional payment note"
                      value={vbNotes}
                      onChange={(e) => setVbNotes(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
                    <p className="text-muted-foreground">Balance Due</p>
                    <p className="font-mono text-sm font-bold text-foreground">
                      {formatInr(activeVendorBillComputation.balanceDue)} (
                      {activeVendorBillComputation.paymentStatus})
                    </p>
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingReceiptId(null)}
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
                    {isSaving ? "Saving..." : "Save Vendor Payment"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 2: SALES INVOICE PAYMENT */}
      <Dialog
        open={Boolean(activeSaleOrder)}
        onOpenChange={(open) => {
          if (!open) setEditingSaleOrderId(null);
        }}
      >
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl">
          {activeSaleOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <IndianRupee className="size-5 text-primary" aria-hidden="true" />
                  Sales Invoice Payment — {activeSaleOrder.soNumber}
                </DialogTitle>
                <DialogDescription>
                  Customer / Party:{" "}
                  <strong className="text-foreground">{activeSaleOrder.partyName}</strong> · Order
                  Date: {activeSaleOrder.date}
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSalesInvoiceSubmit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-no" className="text-xs font-medium text-foreground">
                      Sales Invoice No *
                    </label>
                    <Input
                      id="pm-si-no"
                      value={siNumber}
                      onChange={(e) => setSiNumber(e.target.value)}
                      className="h-9 font-mono font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-date" className="text-xs font-medium text-foreground">
                      Invoice Date *
                    </label>
                    <Input
                      id="pm-si-date"
                      type="date"
                      value={siDate}
                      onChange={(e) => setSiDate(e.target.value)}
                      className="h-9"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-tax" className="text-xs font-medium text-foreground">
                      GST Slab (%)
                    </label>
                    <Select
                      value={String(normalizeGstPercent(siTaxPct))}
                      onValueChange={(value) => setSiTaxPct(value)}
                    >
                      <SelectTrigger id="pm-si-tax" className="h-9 font-mono cursor-pointer">
                        <SelectValue placeholder="Select GST %" />
                      </SelectTrigger>
                      <SelectContent>
                        {!GST_RATE_OPTIONS.some(
                          (slab) => slab === normalizeGstPercent(siTaxPct),
                        ) && (
                          <SelectItem value={String(normalizeGstPercent(siTaxPct))}>
                            GST {normalizeGstPercent(siTaxPct)}%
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
                        <th className="py-2 px-2 text-right">Qty</th>
                        <th className="py-2 px-2 w-28 text-right">Rate (₹)</th>
                        <th className="py-2 px-2 text-right">GST</th>
                        <th className="py-2 pl-2 pr-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {activeSalesInvoiceComputation.lines.map((ln) => {
                        const effectiveGstPct = normalizeGstPercent(siTaxPct);
                        const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                        return (
                          <tr key={ln.itemId}>
                            <td className="py-2 pl-3 pr-2">
                              <p className="font-semibold text-foreground">{ln.itemName}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {ln.code}
                              </p>
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {ln.qty} {ln.uom ?? ""}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                aria-label={`Invoice rate for ${ln.itemName}`}
                                value={siLineRates[ln.itemId] ?? String(ln.rate)}
                                onChange={(e) =>
                                  setSiLineRates((prev) => ({
                                    ...prev,
                                    [ln.itemId]: e.target.value,
                                  }))
                                }
                                className="h-7 w-24 ml-auto text-right font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                {effectiveGstPct}%
                              </span>
                              <span className="block text-[10px]">{formatInr(lineTax)}</span>
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right font-mono font-semibold tabular-nums">
                              {formatInr(roundCurrency(ln.amount + lineTax))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Modal Sales Invoice Lines */}
                <div className="sm:hidden divide-y divide-border rounded-lg border border-border bg-card">
                  {activeSalesInvoiceComputation.lines.map((ln) => {
                    const effectiveGstPct = normalizeGstPercent(siTaxPct);
                    const lineTax = roundCurrency((ln.amount * effectiveGstPct) / 100);
                    return (
                      <div key={ln.itemId} className="p-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground break-words">
                              {ln.itemName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {ln.code} · Qty: {ln.qty} {ln.uom ?? ""}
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
                            aria-label={`Mobile invoice rate for ${ln.itemName}`}
                            value={siLineRates[ln.itemId] ?? String(ln.rate)}
                            onChange={(e) =>
                              setSiLineRates((prev) => ({
                                ...prev,
                                [ln.itemId]: e.target.value,
                              }))
                            }
                            className="h-8 w-28 text-right font-mono text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-lg border border-border bg-muted/25 p-3 grid gap-2 sm:grid-cols-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Subtotal:</span>{" "}
                    <strong className="font-mono">
                      {formatInr(activeSalesInvoiceComputation.subtotal)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Tax:</span>{" "}
                    <strong className="font-mono">
                      {formatInr(activeSalesInvoiceComputation.taxAmount)}
                    </strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-muted-foreground">Invoice Total:</span>{" "}
                    <strong className="font-mono text-primary">
                      {formatInr(activeSalesInvoiceComputation.totalAmount)}
                    </strong>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="pm-si-rec" className="text-xs font-medium text-foreground">
                        Received Amount (₹)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setSiReceivedAmount(String(activeSalesInvoiceComputation.totalAmount))
                        }
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Receive Full
                      </button>
                    </div>
                    <Input
                      id="pm-si-rec"
                      type="number"
                      min="0"
                      step="any"
                      value={siReceivedAmount}
                      onChange={(e) => setSiReceivedAmount(e.target.value)}
                      className="h-9 font-mono font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-mode" className="text-xs font-medium text-foreground">
                      Payment Mode
                    </label>
                    <Select value={siMode} onValueChange={setSiMode}>
                      <SelectTrigger id="pm-si-mode" className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_MODES.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-ref" className="text-xs font-medium text-foreground">
                      Receipt Ref / UTR
                    </label>
                    <Input
                      id="pm-si-ref"
                      placeholder="e.g. NEFT-771"
                      value={siRef}
                      onChange={(e) => setSiRef(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-si-paydate" className="text-xs font-medium text-foreground">
                      Receipt Date
                    </label>
                    <Input
                      id="pm-si-paydate"
                      type="date"
                      value={siPayDate}
                      onChange={(e) => setSiPayDate(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 sm:items-center">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="pm-si-notes" className="text-xs font-medium text-foreground">
                      Remarks
                    </label>
                    <Input
                      id="pm-si-notes"
                      placeholder="Optional receipt note"
                      value={siNotes}
                      onChange={(e) => setSiNotes(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
                    <p className="text-muted-foreground">Balance Receivable</p>
                    <p className="font-mono text-sm font-bold text-foreground">
                      {formatInr(activeSalesInvoiceComputation.balanceDue)} (
                      {activeSalesInvoiceComputation.paymentStatus})
                    </p>
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingSaleOrderId(null)}
                    className="cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="cursor-pointer font-semibold">
                    <Check className="size-4" aria-hidden="true" />
                    Save Sales Invoice Payment
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 3: DIRECT PAYMENT VOUCHER (Vendor Payment or Sales Receipt) */}
      <Dialog
        open={Boolean(directModalType)}
        onOpenChange={(open) => {
          if (!open) setDirectModalType(null);
        }}
      >
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-lg">
          {directModalType && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Wallet className="size-5 text-primary" aria-hidden="true" />
                  Record {directModalType}
                </DialogTitle>
                <DialogDescription>
                  Log a standalone{" "}
                  {directModalType === "Vendor Payment"
                    ? "vendor payout / advance voucher"
                    : "customer receipt / advance voucher"}
                  . It will appear immediately in Both Mix Data and Report.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleDirectVoucherSubmit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="dp-voucher" className="text-xs font-medium text-foreground">
                      Voucher No *
                    </label>
                    <Input
                      id="dp-voucher"
                      value={dpVoucherNo}
                      onChange={(e) => setDpVoucherNo(e.target.value)}
                      className="h-9 font-mono font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dp-date" className="text-xs font-medium text-foreground">
                      Date *
                    </label>
                    <Input
                      id="dp-date"
                      type="date"
                      value={dpDate}
                      onChange={(e) => setDpDate(e.target.value)}
                      className="h-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dp-party" className="text-xs font-medium text-foreground">
                    {directModalType === "Vendor Payment" ? "Vendor Name *" : "Customer / Party *"}
                  </label>
                  <Input
                    id="dp-party"
                    list="dp-party-options"
                    placeholder={
                      directModalType === "Vendor Payment"
                        ? "Select or enter vendor..."
                        : "Select or enter customer..."
                    }
                    value={dpParty}
                    onChange={(e) => setDpParty(e.target.value)}
                    className="h-9"
                    required
                  />
                  <datalist id="dp-party-options">
                    {partySuggestions.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="dp-refdoc" className="text-xs font-medium text-foreground">
                      Reference Bill / SO / Invoice
                    </label>
                    <Input
                      id="dp-refdoc"
                      placeholder="e.g. INV-204 / Advance"
                      value={dpRefDoc}
                      onChange={(e) => setDpRefDoc(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dp-mode" className="text-xs font-medium text-foreground">
                      Payment Mode
                    </label>
                    <Select value={dpMode} onValueChange={setDpMode}>
                      <SelectTrigger id="dp-mode" className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_MODES.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="dp-total" className="text-xs font-medium text-foreground">
                      Taxable Amount (₹) *
                    </label>
                    <Input
                      id="dp-total"
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="0.00"
                      value={dpTotalAmount}
                      onChange={(e) => setDpTotalAmount(e.target.value)}
                      className="h-9 font-mono font-semibold"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dp-gst" className="text-xs font-medium text-foreground">
                      GST Slab (%)
                    </label>
                    <Select
                      value={String(normalizeGstPercent(dpTaxPct))}
                      onValueChange={(value) => setDpTaxPct(value)}
                    >
                      <SelectTrigger id="dp-gst" className="h-9 font-mono cursor-pointer">
                        <SelectValue placeholder="GST %" />
                      </SelectTrigger>
                      <SelectContent>
                        {GST_RATE_OPTIONS.map((slab) => (
                          <SelectItem key={slab} value={String(slab)}>
                            {slab === 0 ? "0% (No GST)" : `GST ${slab}%`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dp-settled" className="text-xs font-medium text-foreground">
                      {directModalType === "Vendor Payment"
                        ? "Paid Amount (₹)"
                        : "Received Amount (₹)"}
                    </label>
                    <Input
                      id="dp-settled"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Full amount"
                      value={dpSettledAmount}
                      onChange={(e) => setDpSettledAmount(e.target.value)}
                      className="h-9 font-mono font-semibold"
                    />
                  </div>
                </div>

                {Number(dpTotalAmount) > 0 && (
                  <div className="rounded-md border border-border bg-muted/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      Base:{" "}
                      <strong className="font-mono text-foreground">
                        {formatInr(roundCurrency(Number(dpTotalAmount) || 0))}
                      </strong>
                    </span>
                    <span className="text-muted-foreground">
                      GST ({normalizeGstPercent(dpTaxPct)}%):{" "}
                      <strong className="font-mono text-foreground">
                        {formatInr(
                          roundCurrency(
                            ((Number(dpTotalAmount) || 0) * normalizeGstPercent(dpTaxPct)) / 100,
                          ),
                        )}
                      </strong>
                    </span>
                    <span className="text-muted-foreground">
                      Total Incl. GST:{" "}
                      <strong className="font-mono text-primary">
                        {formatInr(
                          roundCurrency(
                            (Number(dpTotalAmount) || 0) +
                              ((Number(dpTotalAmount) || 0) * normalizeGstPercent(dpTaxPct)) / 100,
                          ),
                        )}
                      </strong>
                    </span>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="dp-utr" className="text-xs font-medium text-foreground">
                      UTR / Transaction Ref
                    </label>
                    <Input
                      id="dp-utr"
                      placeholder="e.g. UTR-55102"
                      value={dpPayRef}
                      onChange={(e) => setDpPayRef(e.target.value)}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dp-notes" className="text-xs font-medium text-foreground">
                      Remarks
                    </label>
                    <Input
                      id="dp-notes"
                      placeholder="Optional note"
                      value={dpNotes}
                      onChange={(e) => setDpNotes(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDirectModalType(null)}
                    className="cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="cursor-pointer font-semibold">
                    <Check className="size-4" aria-hidden="true" />
                    Save Voucher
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

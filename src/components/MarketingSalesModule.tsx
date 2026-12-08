import { useState, useMemo, type FormEvent } from "react";
import {
  Plus,
  Receipt,
  Wallet,
  Boxes,
  CheckCircle2,
  Download,
  Search,
  AlertCircle,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUserAuth } from "@/components/LoginAuthGate";
import {
  loadStoredStockAllocations,
  persistStockAllocations,
  loadStoredMarketingInvoices,
  persistMarketingInvoices,
  loadStoredMarketingPayments,
  persistMarketingPayments,
  type StockAllocationRecord,
  type MarketingInvoiceRecord,
  type MarketingInvoiceItem,
  type MarketingPaymentRecord,
} from "@/utils/marketing-sales";

export function MarketingSalesModule() {
  const { currentUser } = useUserAuth();
  const employeeId = currentUser?.id ?? "unknown-employee";
  const employeeName = currentUser?.fullName ?? currentUser?.userId ?? "Salesperson";

  const [allocations, setAllocations] = useState<StockAllocationRecord[]>(() =>
    loadStoredStockAllocations(),
  );
  const [invoices, setInvoices] = useState<MarketingInvoiceRecord[]>(() =>
    loadStoredMarketingInvoices(),
  );
  const [payments, setPayments] = useState<MarketingPaymentRecord[]>(() =>
    loadStoredMarketingPayments(),
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [createInvoiceOpen, setCreateInvoiceOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [activeInvoiceForPayment, setActiveInvoiceForPayment] =
    useState<MarketingInvoiceRecord | null>(null);

  const [printPreviewInvoice, setPrintPreviewInvoice] = useState<MarketingInvoiceRecord | null>(
    null,
  );

  // New Invoice Form state
  const [partyName, setPartyName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [formItems, setFormItems] = useState<
    Array<{ itemCode: string; quantity: string; rate: string }>
  >([{ itemCode: "", quantity: "1", rate: "0" }]);

  // Payment Form state
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState<"Cash" | "UPI" | "Bank">("Cash");
  const [payRemarks, setPayRemarks] = useState("");

  // Filtered allocations for current employee
  const myAllocations = useMemo(
    () => allocations.filter((a) => a.employeeId === employeeId),
    [allocations, employeeId],
  );

  // Filtered invoices for current employee
  const myInvoices = useMemo(
    () => invoices.filter((inv) => inv.employeeId === employeeId),
    [invoices, employeeId],
  );

  // Payments for current employee's invoices
  const myInvoiceIds = useMemo(() => new Set(myInvoices.map((i) => i.id)), [myInvoices]);
  const myPayments = useMemo(
    () => payments.filter((p) => myInvoiceIds.has(p.invoiceId)),
    [payments, myInvoiceIds],
  );

  const paymentByInvoiceId = useMemo(() => {
    const map = new Map<string, MarketingPaymentRecord>();
    for (const p of myPayments) {
      map.set(p.invoiceId, p);
    }
    return map;
  }, [myPayments]);

  // Metrics summary
  const totalStockIssued = useMemo(
    () => myAllocations.reduce((sum, a) => sum + a.issuedQty, 0),
    [myAllocations],
  );
  const availableStockInHand = useMemo(
    () => myAllocations.reduce((sum, a) => sum + a.remainingQty, 0),
    [myAllocations],
  );
  const totalSalesAmount = useMemo(
    () => myInvoices.reduce((sum, i) => sum + i.grandTotal, 0),
    [myInvoices],
  );
  const totalPaymentCollected = useMemo(
    () => myPayments.reduce((sum, p) => sum + p.amount, 0),
    [myPayments],
  );
  const pendingPaymentAmount = Math.max(0, totalSalesAmount - totalPaymentCollected);

  function formatInr(amount: number): string {
    const safe = Number.isFinite(amount) ? amount : 0;
    return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function handleAddItemRow() {
    setFormItems((prev) => [...prev, { itemCode: "", quantity: "1", rate: "0" }]);
  }

  function handleRemoveItemRow(index: number) {
    setFormItems((prev) => prev.filter((_, i) => i !== index));
  }

  function handleItemSelect(index: number, code: string) {
    const alloc = myAllocations.find((a) => a.itemCode === code);
    const rate = 100; // Default or estimated rate if not stored
    setFormItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (cur) {
        cur.itemCode = code;
        cur.rate = String(rate);
      }
      return next;
    });
  }

  const calculatedGrandTotal = useMemo(() => {
    return formItems.reduce((sum, row) => {
      const qty = parseFloat(row.quantity) || 0;
      const rate = parseFloat(row.rate) || 0;
      return sum + qty * rate;
    }, 0);
  }, [formItems]);

  function handleSaveInvoice(e: FormEvent) {
    e.preventDefault();
    if (!partyName.trim()) {
      toast.error("Enter Party / Customer Name.");
      return;
    }
    if (formItems.length === 0 || !formItems[0]?.itemCode) {
      toast.error("Select at least one valid item from your assigned stock.");
      return;
    }

    // Validate stock availability
    const stockMap = new Map<string, number>();
    for (const alloc of myAllocations) {
      stockMap.set(alloc.itemCode, alloc.remainingQty);
    }

    const requestedMap = new Map<string, number>();
    for (const row of formItems) {
      if (!row.itemCode) continue;
      const q = parseFloat(row.quantity) || 0;
      requestedMap.set(row.itemCode, (requestedMap.get(row.itemCode) || 0) + q);
    }

    for (const [code, qty] of requestedMap.entries()) {
      const available = stockMap.get(code) || 0;
      if (qty > available) {
        const alloc = myAllocations.find((a) => a.itemCode === code);
        toast.error(
          `Insufficient stock for ${alloc?.itemName || code}. Available: ${available}, Requested: ${qty}`,
        );
        return;
      }
    }

    // Deduct stock from myAllocations
    const updatedAllocations = allocations.map((a) => {
      if (a.employeeId === employeeId && requestedMap.has(a.itemCode)) {
        const deduct = requestedMap.get(a.itemCode) || 0;
        return {
          ...a,
          remainingQty: Math.max(0, a.remainingQty - deduct),
        };
      }
      return a;
    });

    const invoiceItems: MarketingInvoiceItem[] = formItems
      .filter((row) => row.itemCode && (parseFloat(row.quantity) || 0) > 0)
      .map((row) => {
        const qty = parseFloat(row.quantity) || 0;
        const rate = parseFloat(row.rate) || 0;
        const alloc = myAllocations.find((a) => a.itemCode === row.itemCode);
        return {
          id: `item-${Math.random().toString(36).slice(2, 9)}`,
          itemCode: row.itemCode,
          itemName: alloc?.itemName || row.itemCode,
          quantity: qty,
          rate,
          rowTotal: qty * rate,
        };
      });

    const newInvoice: MarketingInvoiceRecord = {
      id: `inv-${Date.now()}`,
      employeeId,
      employeeName,
      invoiceNumber: `MS-INV-${Math.floor(1000 + Math.random() * 9000)}`,
      partyName: partyName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      items: invoiceItems,
      grandTotal: calculatedGrandTotal,
      createdAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    };

    const nextInvoices = [newInvoice, ...invoices];

    setAllocations(updatedAllocations);
    persistStockAllocations(updatedAllocations);

    setInvoices(nextInvoices);
    persistMarketingInvoices(nextInvoices);

    setCreateInvoiceOpen(false);
    setPartyName("");
    setPhone("");
    setAddress("");
    setFormItems([{ itemCode: "", quantity: "1", rate: "0" }]);

    toast.success(`Invoice ${newInvoice.invoiceNumber} created and stock deducted.`);

    // Immediately open Payment Receiving modal for this invoice
    setActiveInvoiceForPayment(newInvoice);
    setPayAmount(String(newInvoice.grandTotal));
    setPayMode("Cash");
    setPayRemarks("");
    setPaymentModalOpen(true);
  }

  function handleSavePayment(e: FormEvent) {
    e.preventDefault();
    if (!activeInvoiceForPayment) return;
    const amount = parseFloat(payAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid payment amount.");
      return;
    }

    const newPayment: MarketingPaymentRecord = {
      id: `pay-${Date.now()}`,
      invoiceId: activeInvoiceForPayment.id,
      employeeId,
      amount,
      paymentMode: payMode,
      remarks: payRemarks.trim(),
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    };

    const nextPayments = [newPayment, ...payments];
    setPayments(nextPayments);
    persistMarketingPayments(nextPayments);

    setPaymentModalOpen(false);
    setActiveInvoiceForPayment(null);
    toast.success("Payment recorded successfully. Invoice download is now unlocked!");
  }

  const filteredInvoices = useMemo(() => {
    if (!searchQuery.trim()) return myInvoices;
    const q = searchQuery.toLowerCase();
    return myInvoices.filter(
      (i) =>
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.partyName.toLowerCase().includes(q) ||
        i.phone.toLowerCase().includes(q),
    );
  }, [myInvoices, searchQuery]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border bg-card p-5 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              Employee Workspace
            </span>
            <span className="text-xs text-muted-foreground">Logged in as {employeeName}</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground mt-1">Marketing Sales</h1>
          <p className="text-xs text-muted-foreground">
            Manage your assigned stock, create customer invoices, and record payment collections.
          </p>
        </div>
        <Button
          onClick={() => setCreateInvoiceOpen(true)}
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
        >
          <Plus className="size-4" aria-hidden="true" />
          Create Invoice
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-indigo-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Stock Issued</span>
            <Boxes className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{totalStockIssued}</div>
          <p className="mt-1 text-[11px] text-muted-foreground">Total units assigned by admin</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Available Stock</span>
            <Boxes className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{availableStockInHand}</div>
          <p className="mt-1 text-[11px] text-muted-foreground">Ready for customer sales</p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-blue-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Sales</span>
            <Receipt className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(totalSalesAmount)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {myInvoices.length} invoices generated
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Collected</span>
            <Wallet className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(totalPaymentCollected)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Payments received</p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/50 via-card to-card p-4 shadow-2xs sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-rose-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Pending Dues</span>
            <AlertCircle className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(pendingPaymentAmount)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Outstanding collection</p>
        </div>
      </div>

      {/* Stock Balances & Invoices Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Assigned Stock Balances */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-2xs space-y-4">
          <h2 className="text-base font-semibold text-foreground">My Assigned Stock Balance</h2>
          {myAllocations.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No stock has been issued to you by Admin yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {myAllocations.map((alloc) => (
                <div
                  key={alloc.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-border/60 bg-muted/30 text-xs"
                >
                  <div>
                    <div className="font-semibold text-foreground">{alloc.itemName}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      Code: {alloc.itemCode}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-emerald-700">{alloc.remainingQty}</span>
                    <span className="text-muted-foreground"> / {alloc.issuedQty} units</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invoices List */}
        <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 shadow-2xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-foreground">
              My Invoices & Payment Status
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <Input
                type="search"
                placeholder="Search invoices or party..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 text-xs bg-background"
              />
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
              No invoices created yet. Click "Create Invoice" to start.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInvoices.map((inv) => {
                const payment = paymentByInvoiceId.get(inv.id);
                const isPaid = Boolean(payment);
                return (
                  <div
                    key={inv.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-border/80 bg-background hover:border-primary/40 transition-all shadow-2xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-foreground">
                          {inv.invoiceNumber}
                        </span>
                        <span className="text-xs text-muted-foreground">({inv.createdAt})</span>
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            <CheckCircle2 className="size-3" /> Paid ({payment?.paymentMode})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                            <AlertCircle className="size-3" /> Payment Pending
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-foreground">{inv.partyName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Phone: {inv.phone || "—"} | Grand Total:{" "}
                        <span className="font-bold text-foreground">
                          {formatInr(inv.grandTotal)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isPaid && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setActiveInvoiceForPayment(inv);
                            setPayAmount(String(inv.grandTotal));
                            setPayMode("Cash");
                            setPayRemarks("");
                            setPaymentModalOpen(true);
                          }}
                          className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                        >
                          Receive Payment
                        </Button>
                      )}

                      {/* Gated Download Button */}
                      <Button
                        size="sm"
                        variant={isPaid ? "default" : "outline"}
                        disabled={!isPaid}
                        onClick={() => setPrintPreviewInvoice(inv)}
                        className={`h-8 text-xs gap-1.5 cursor-pointer ${
                          !isPaid
                            ? "opacity-50 cursor-not-allowed"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                        }`}
                        title={
                          !isPaid
                            ? "Payment must be recorded to unlock invoice download"
                            : "Download / Print Invoice PDF"
                        }
                      >
                        <Download className="size-3.5" />
                        Download Invoice
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create Invoice Modal */}
      <Dialog open={createInvoiceOpen} onOpenChange={setCreateInvoiceOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Customer Invoice</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveInvoice} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Party / Customer Name *</label>
                <Input
                  placeholder="Enter customer name"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Phone Number</label>
                <Input
                  placeholder="Customer phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Billing Address</label>
              <Input
                placeholder="Customer address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Line Items (From Your Assigned Stock)
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddItemRow}
                  className="h-7 text-xs"
                >
                  <Plus className="size-3 mr-1" /> Add Item
                </Button>
              </div>

              {formItems.map((row, index) => {
                const selectedAlloc = myAllocations.find((a) => a.itemCode === row.itemCode);
                const maxQty = selectedAlloc?.remainingQty ?? 0;
                return (
                  <div
                    key={index}
                    className="flex items-end gap-2 p-3 rounded-xl border border-border/60 bg-muted/30"
                  >
                    <div className="flex-1 space-y-1">
                      <label className="text-[10px] font-semibold text-muted-foreground">
                        Select Item
                      </label>
                      <Select
                        value={row.itemCode}
                        onValueChange={(val) => handleItemSelect(index, val)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Choose stock item" />
                        </SelectTrigger>
                        <SelectContent>
                          {myAllocations.map((a) => (
                            <SelectItem key={a.id} value={a.itemCode}>
                              {a.itemName} (Avail: {a.remainingQty})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="w-20 space-y-1">
                      <label className="text-[10px] font-semibold text-muted-foreground">
                        Qty (Max {maxQty})
                      </label>
                      <Input
                        type="number"
                        min="1"
                        max={maxQty > 0 ? maxQty : 1}
                        value={row.quantity}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems((prev) => {
                            const next = [...prev];
                            const cur = next[index];
                            if (cur) cur.quantity = val;
                            return next;
                          });
                        }}
                        className="h-8 text-xs bg-background"
                      />
                    </div>

                    <div className="w-24 space-y-1">
                      <label className="text-[10px] font-semibold text-muted-foreground">
                        Rate (₹)
                      </label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.rate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems((prev) => {
                            const next = [...prev];
                            const cur = next[index];
                            if (cur) cur.rate = val;
                            return next;
                          });
                        }}
                        className="h-8 text-xs bg-background"
                      />
                    </div>

                    {formItems.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleRemoveItemRow(index)}
                        className="size-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        ✕
                      </Button>
                    )}
                  </div>
                );
              })}

              <div className="flex items-center justify-between p-3 rounded-xl bg-muted font-semibold text-xs">
                <span>Grand Total:</span>
                <span className="text-sm font-bold text-emerald-700">
                  {formatInr(calculatedGrandTotal)}
                </span>
              </div>
            </div>

            <DialogFooter className="pt-3">
              <Button type="button" variant="outline" onClick={() => setCreateInvoiceOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Save Invoice & Proceed to Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Payment Receiving Modal */}
      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment for {activeInvoiceForPayment?.invoiceNumber}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSavePayment} className="space-y-4 pt-2">
            <div className="p-3 rounded-xl bg-muted/50 text-xs space-y-1">
              <div>
                Party:{" "}
                <span className="font-semibold text-foreground">
                  {activeInvoiceForPayment?.partyName}
                </span>
              </div>
              <div>
                Invoice Grand Total:{" "}
                <span className="font-bold text-emerald-700">
                  {formatInr(activeInvoiceForPayment?.grandTotal ?? 0)}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Payment Amount (₹) *</label>
              <Input
                type="number"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Payment Mode *</label>
              <Select
                value={payMode}
                onValueChange={(val: "Cash" | "UPI" | "Bank") => setPayMode(val)}
              >
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash">Cash</SelectItem>
                  <SelectItem value="UPI">UPI</SelectItem>
                  <SelectItem value="Bank">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Remarks / Transaction Ref</label>
              <Input
                placeholder="Optional remarks"
                value={payRemarks}
                onChange={(e) => setPayRemarks(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-3">
              <Button type="button" variant="outline" onClick={() => setPaymentModalOpen(false)}>
                Skip for Now
              </Button>
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Submit Payment & Unlock Download
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Invoice PDF Print Preview Modal */}
      {printPreviewInvoice && (
        <Dialog
          open={Boolean(printPreviewInvoice)}
          onOpenChange={() => setPrintPreviewInvoice(null)}
        >
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
              <DialogTitle className="flex items-center gap-2 text-base">
                <FileText className="size-5 text-emerald-600" /> Tax Invoice (
                {printPreviewInvoice.invoiceNumber})
              </DialogTitle>
              <Button
                size="sm"
                onClick={() => window.print()}
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Print / Download PDF
              </Button>
            </DialogHeader>

            <div className="p-6 bg-white text-slate-900 rounded-xl space-y-6 font-sans text-xs">
              <div className="flex justify-between border-b pb-4">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    SHOBHIT SALES AGENCIES
                  </h2>
                  <p className="text-slate-500">Marketing Sales Division</p>
                </div>
                <div className="text-right">
                  <div className="font-bold font-mono text-sm">
                    {printPreviewInvoice.invoiceNumber}
                  </div>
                  <div className="text-slate-500">Date: {printPreviewInvoice.createdAt}</div>
                  <div className="text-slate-500">
                    Salesperson: {printPreviewInvoice.employeeName}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="font-semibold text-slate-700">Customer Details:</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {printPreviewInvoice.partyName}
                  </div>
                  <div className="text-slate-600">Phone: {printPreviewInvoice.phone || "—"}</div>
                  <div className="text-slate-600">
                    Address: {printPreviewInvoice.address || "—"}
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    Paid Successfully
                  </span>
                </div>
              </div>

              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b text-[11px] font-bold text-slate-700">
                      <th className="p-2.5">Item Name / Code</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Rate (₹)</th>
                      <th className="p-2.5 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printPreviewInvoice.items.map((it) => (
                      <tr key={it.id} className="border-b">
                        <td className="p-2.5">
                          <div className="font-semibold">{it.itemName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{it.itemCode}</div>
                        </td>
                        <td className="p-2.5 text-center font-medium">{it.quantity}</td>
                        <td className="p-2.5 text-right font-mono">{it.rate.toFixed(2)}</td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          {it.rowTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center pt-2 border-t">
                <div className="text-[11px] text-slate-500">
                  Thank you for your business with Shobhit Sales Agencies.
                </div>
                <div className="text-right space-y-1">
                  <div className="text-sm font-bold">
                    Grand Total: {formatInr(printPreviewInvoice.grandTotal)}
                  </div>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

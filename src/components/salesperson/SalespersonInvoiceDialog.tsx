import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, FileText, Printer, CheckCircle2, X } from "lucide-react";
import { createSalespersonInvoiceFn } from "@/utils/salesperson-server-fns";
import {
  downloadSalespersonInvoicePdf,
  printSalespersonInvoice,
} from "@/utils/salesperson-invoice-pdf";
import type {
  PaymentMode,
  SalespersonAuthSession,
  SalespersonInvoice,
  SalespersonStockBalance,
} from "@/utils/salesperson-types";

type InvoiceLineDraft = {
  itemCode: string;
  itemName: string;
  uom: string;
  qty: number;
  rate: number;
};

export function SalespersonInvoiceDialog({
  open,
  onClose,
  session,
  stockBalances = [],
  onInvoiceCreated,
}: {
  open: boolean;
  onClose: () => void;
  session: SalespersonAuthSession;
  stockBalances?: ReadonlyArray<SalespersonStockBalance>;
  onInvoiceCreated: () => Promise<void> | void;
}) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("Cash");
  const [initialPayment, setInitialPayment] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<InvoiceLineDraft[]>([
    { itemCode: "", itemName: "", uom: "PCS", qty: 1, rate: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState<SalespersonInvoice | null>(null);

  if (!open) return null;

  const handleItemSelect = (index: number, code: string) => {
    const found = stockBalances.find((b) => b.itemCode.toUpperCase() === code.toUpperCase());
    const next = [...lines];
    const current = next[index];
    if (!current) return;

    if (found) {
      current.itemCode = found.itemCode;
      current.itemName = found.itemName;
      current.uom = found.uom;
      current.rate = found.defaultRate;
    } else {
      current.itemCode = code;
      current.itemName = code;
    }
    setLines(next);
  };

  const addLine = () => {
    setLines([...lines, { itemCode: "", itemName: "", uom: "PCS", qty: 1, rate: 0 }]);
  };

  const removeLine = (idx: number) => {
    if (lines.length === 1) return;
    setLines(lines.filter((_, i) => i !== idx));
  };

  const subtotal = lines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      toast.error("Customer Name is required.");
      return;
    }
    if (lines.length === 0) {
      toast.error("Add at least one item.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createSalespersonInvoiceFn({
        data: {
          token: session.token,
          invoice: {
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            customerAddress: customerAddress.trim(),
            invoiceDate,
            paymentMode,
            initialPayment: Number(initialPayment) || 0,
            notes: notes.trim(),
            items: lines.map((l) => ({
              itemCode: l.itemCode,
              itemName: l.itemName || l.itemCode,
              uom: l.uom || "PCS",
              qty: Number(l.qty) || 0,
              rate: Number(l.rate) || 0,
            })),
          },
        },
        headers: { "x-sales-auth": `Bearer ${session.token}` },
      });

      if (!res.ok || !res.invoice) {
        toast.error(res.error ?? "Failed to create invoice.");
        return;
      }

      toast.success(`Invoice ${res.invoice.invoiceNumber} created successfully!`);
      setCreatedInvoice(res.invoice);
      await onInvoiceCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create invoice.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setPaymentMode("Cash");
    setInitialPayment(0);
    setNotes("");
    setLines([{ itemCode: "", itemName: "", uom: "PCS", qty: 1, rate: 0 }]);
    setCreatedInvoice(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Create Selling Invoice
            </h2>
            <p className="text-xs text-slate-500">
              Issue customer invoice from your assigned live stock balance.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {createdInvoice ? (
            <div className="space-y-6 py-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  Invoice {createdInvoice.invoiceNumber} Generated!
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Customer: <span className="font-medium">{createdInvoice.customerName}</span> ·
                  Grand Total: Rs.{" "}
                  {createdInvoice.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void downloadSalespersonInvoicePdf(createdInvoice)}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  <FileText className="h-4 w-4" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => printSalespersonInvoice(createdInvoice)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" /> Print Invoice
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Done / Close
                </button>
              </div>
            </div>
          ) : (
            <form id="salesperson-invoice-form" onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Rahul Stores"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Customer Phone
                  </label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Invoice Date
                  </label>
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Customer Address
                </label>
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Street, City, Pincode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Assigned Stock Items
                  </h4>
                  <button
                    type="button"
                    onClick={addLine}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    <Plus className="h-4 w-4" /> Add Item
                  </button>
                </div>

                <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm text-slate-700">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Item</th>
                        <th className="px-3 py-2.5">Available</th>
                        <th className="px-3 py-2.5 w-28">Quantity</th>
                        <th className="px-3 py-2.5 w-32">Rate (Rs.)</th>
                        <th className="px-3 py-2.5 text-right w-28">Amount</th>
                        <th className="px-3 py-2.5 w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {lines.map((line, idx) => {
                        const matchingBal = stockBalances.find(
                          (b) => b.itemCode.toUpperCase() === line.itemCode.toUpperCase(),
                        );
                        const available = matchingBal ? matchingBal.availableQty : 0;
                        const lineAmt = (Number(line.qty) || 0) * (Number(line.rate) || 0);

                        return (
                          <tr key={idx} className="bg-white">
                            <td className="px-3 py-2">
                              <select
                                required
                                value={line.itemCode}
                                onChange={(e) => handleItemSelect(idx, e.target.value)}
                                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                              >
                                <option value="">Select Item from Stock...</option>
                                {stockBalances.map((b) => (
                                  <option key={b.itemCode} value={b.itemCode}>
                                    {b.itemName} ({b.itemCode}) · Avail: {b.availableQty} {b.uom}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-xs font-medium text-slate-600">
                              {available} {matchingBal?.uom ?? "PCS"}
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                required
                                value={line.qty}
                                onChange={(e) => {
                                  const next = [...lines];
                                  if (next[idx]) next[idx].qty = Number(e.target.value);
                                  setLines(next);
                                }}
                                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                required
                                value={line.rate}
                                onChange={(e) => {
                                  const next = [...lines];
                                  if (next[idx]) next[idx].rate = Number(e.target.value);
                                  setLines(next);
                                }}
                                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">
                              Rs. {lineAmt.toFixed(2)}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {lines.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeLine(idx)}
                                  className="text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden space-y-3">
                  {lines.map((line, idx) => {
                    const matchingBal = stockBalances.find(
                      (b) => b.itemCode.toUpperCase() === line.itemCode.toUpperCase(),
                    );
                    const available = matchingBal ? matchingBal.availableQty : 0;
                    const lineAmt = (Number(line.qty) || 0) * (Number(line.rate) || 0);

                    return (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            Item #{idx + 1} · Avail: {available} {matchingBal?.uom ?? "PCS"}
                          </span>
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeLine(idx)}
                              aria-label={`Remove line ${idx + 1}`}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <select
                          required
                          value={line.itemCode}
                          onChange={(e) => handleItemSelect(idx, e.target.value)}
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="">Select Item from Stock...</option>
                          {stockBalances.map((b) => (
                            <option key={b.itemCode} value={b.itemCode}>
                              {b.itemName} ({b.itemCode}) · Avail: {b.availableQty} {b.uom}
                            </option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Quantity
                            </label>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              required
                              value={line.qty}
                              onChange={(e) => {
                                const next = [...lines];
                                if (next[idx]) next[idx].qty = Number(e.target.value);
                                setLines(next);
                              }}
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Rate (Rs.)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              value={line.rate}
                              onChange={(e) => {
                                const next = [...lines];
                                if (next[idx]) next[idx].rate = Number(e.target.value);
                                setLines(next);
                              }}
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-xs">
                          <span className="text-slate-500">Line Amount</span>
                          <span className="font-mono font-bold text-slate-900">
                            Rs. {lineAmt.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Credit">Credit (Due)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Initial Payment Received (Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={initialPayment}
                    onChange={(e) => setInitialPayment(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col justify-end text-right">
                  <div className="text-xs text-slate-500">Grand Total</div>
                  <div className="text-xl font-bold text-slate-900">Rs. {subtotal.toFixed(2)}</div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Notes / Terms
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional delivery notes or payment terms"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </form>
          )}
        </div>

        {!createdInvoice && (
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4 bg-slate-50 rounded-b-xl">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="salesperson-invoice-form"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Generating..." : "Generate Invoice"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

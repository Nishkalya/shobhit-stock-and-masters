import { useState } from "react";
import { toast } from "sonner";
import { X, CreditCard } from "lucide-react";
import { createSalespersonPaymentFn } from "@/utils/salesperson-server-fns";
import type {
  PaymentMode,
  SalespersonAuthSession,
  SalespersonInvoice,
} from "@/utils/salesperson-types";

export function SalespersonPaymentDialog({
  open,
  onClose,
  session,
  invoices = [],
  onPaymentRecorded,
}: {
  open: boolean;
  onClose: () => void;
  session: SalespersonAuthSession;
  invoices?: ReadonlyArray<SalespersonInvoice>;
  onPaymentRecorded: () => Promise<void> | void;
}) {
  const [invoiceId, setInvoiceId] = useState("");
  const [amount, setAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("Cash");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const unpaidInvoices = invoices.filter((i) => i.balanceDue > 0);
  const selectedInvoice = unpaidInvoices.find((i) => i.id === invoiceId);

  const handleSelectInvoice = (id: string) => {
    setInvoiceId(id);
    const inv = invoices.find((i) => i.id === id);
    if (inv) {
      setAmount(inv.balanceDue);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceId) {
      toast.error("Please select an invoice.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid payment amount.");
      return;
    }
    if (selectedInvoice && amount > selectedInvoice.balanceDue) {
      toast.error(
        `Payment amount cannot exceed balance due (Rs. ${selectedInvoice.balanceDue.toFixed(2)}).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await createSalespersonPaymentFn({
        data: {
          token: session.token,
          payment: {
            invoiceId,
            amount,
            paymentMode,
            referenceNumber: referenceNumber.trim(),
            paymentDate,
            notes: notes.trim(),
          },
        },
        headers: { "x-sales-auth": `Bearer ${session.token}` },
      });

      if (!res.ok || !res.payment) {
        toast.error(res.error ?? "Failed to record payment.");
        return;
      }

      toast.success(`Payment receipt ${res.payment.paymentNumber} recorded successfully!`);
      await onPaymentRecorded();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record payment.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
              <CreditCard className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Record Collection Payment
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Log cash or bank receipt against outstanding invoice.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-4 sm:p-6">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Select Invoice *
            </label>
            <select
              required
              value={invoiceId}
              onChange={(e) => handleSelectInvoice(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Select Unpaid / Partial Invoice...</option>
              {unpaidInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} · {inv.customerName} (Due: Rs.{" "}
                  {inv.balanceDue.toLocaleString("en-IN")})
                </option>
              ))}
            </select>
          </div>

          {selectedInvoice && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div className="flex justify-between">
                <span>Grand Total:</span>
                <span className="font-medium">Rs. {selectedInvoice.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Already Paid:</span>
                <span className="font-medium">Rs. {selectedInvoice.receivedAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-semibold pt-1 border-t border-slate-200">
                <span>Balance Due:</span>
                <span>Rs. {selectedInvoice.balanceDue.toFixed(2)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Collection Amount (Rs.) *
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Reference / Transaction ID
              </label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. UPI Ref / Receipt No"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-6 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

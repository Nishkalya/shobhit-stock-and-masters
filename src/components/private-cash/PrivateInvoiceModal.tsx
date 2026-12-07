import { FileDown, Printer } from "lucide-react";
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
import { formatMoneyInr, type PrivateInvoice } from "@/utils/private-cash-inventory";
import { downloadPrivateInvoicePdf, printPrivateInvoice } from "@/utils/private-invoice-pdf";

function formatDisplayDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return new Date(`${iso}T12:00:00`).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  return iso;
}

export function PrivateInvoiceStatusBadge({ status }: { status: PrivateInvoice["status"] }) {
  if (status === "Paid") {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
        Paid
      </span>
    );
  }
  if (status === "Partial Paid") {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        Partial Paid
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
      Unpaid
    </span>
  );
}

export function PrivateInvoiceModal({
  invoice,
  open,
  onOpenChange,
}: {
  invoice: PrivateInvoice | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!invoice) return null;

  const handleDownloadPdf = async () => {
    try {
      await downloadPrivateInvoicePdf(invoice);
      toast.success(`Downloaded ${invoice.invoiceNumber}.pdf`);
    } catch {
      toast.error("Could not generate PDF. Please try again.");
    }
  };

  const handlePrint = () => {
    printPrivateInvoice(invoice);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[780px]">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <span>Invoice {invoice.invoiceNumber}</span>
            <PrivateInvoiceStatusBadge status={invoice.status} />
          </DialogTitle>
          <DialogDescription>
            Non-GST Private Sales Invoice generated for {invoice.customerName}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 sm:space-y-5 rounded-lg border border-border bg-card p-3.5 sm:p-5 text-sm">
          {/* Header with Logo & Business Name */}
          <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-start">
            <div className="flex items-center gap-3">
              {invoice.businessLogoUrl && (
                <img
                  src={invoice.businessLogoUrl}
                  alt={invoice.businessName}
                  className="size-14 shrink-0 rounded-md border border-border object-cover"
                />
              )}
              <div>
                <h2 className="text-lg font-bold text-foreground">{invoice.businessName}</h2>
                <p className="text-xs text-muted-foreground">Private Sales Invoice (Without GST)</p>
              </div>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Invoice Number
              </p>
              <p className="font-mono text-base font-bold text-foreground">
                {invoice.invoiceNumber}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Date:{" "}
                <span className="font-medium text-foreground">
                  {formatDisplayDate(invoice.date)}
                </span>
              </p>
            </div>
          </div>

          {/* Customer & Payment Details */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-muted/30 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Customer Details
              </p>
              <p className="mt-1 font-semibold text-foreground">{invoice.customerName}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Phone: {invoice.customerPhone || "—"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Address: {invoice.customerAddress || "—"}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Payment Details
              </p>
              <div className="mt-1.5 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payment Mode:</span>
                  <span className="font-semibold text-foreground">{invoice.paymentMode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Received Amount:</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {formatMoneyInr(invoice.receivedAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Balance Due:</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      invoice.balanceDue > 0 ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {formatMoneyInr(invoice.balanceDue)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Items Table (No GST column) */}
          <div className="hidden sm:block overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[520px] border-collapse text-left text-sm">
              <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Item Name</th>
                  <th className="px-3 py-2.5 text-right">Quantity</th>
                  <th className="px-3 py-2.5 text-right">Rate</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoice.items.map((line, index) => (
                  <tr key={line.id}>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{index + 1}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-foreground">{line.itemName}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{line.itemCode}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.quantity} {line.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatMoneyInr(line.rate)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatMoneyInr(line.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden divide-y divide-border rounded-md border border-border">
            {invoice.items.map((line, index) => (
              <div key={line.id} className="p-3 space-y-1 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground break-words">
                      #{index + 1} · {line.itemName}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">{line.itemCode}</p>
                  </div>
                  <span className="font-mono font-semibold text-foreground shrink-0">
                    {formatMoneyInr(line.amount)}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground font-mono">
                  {line.quantity} {line.unit} × {formatMoneyInr(line.rate)}
                </p>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="text-xs text-muted-foreground">
              {invoice.notes ? (
                <p>
                  <strong className="text-foreground">Notes:</strong> {invoice.notes}
                </p>
              ) : (
                <p>Non-GST invoice for private records.</p>
              )}
            </div>
            <div className="w-full space-y-1.5 rounded-md border border-border bg-muted/30 p-3.5 sm:w-64">
              <div className="flex items-center justify-between border-b border-border pb-1.5 text-base font-bold">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatMoneyInr(invoice.grandTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Paid / Received</span>
                <span className="tabular-nums">{formatMoneyInr(invoice.receivedAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-sm font-bold">
                <span>Balance Due</span>
                <span
                  className={`tabular-nums ${
                    invoice.balanceDue > 0 ? "text-rose-700" : "text-emerald-700"
                  }`}
                >
                  {formatMoneyInr(invoice.balanceDue)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handlePrint}
              className="gap-2 cursor-pointer"
            >
              <Printer className="size-4" aria-hidden="true" />
              Print Invoice
            </Button>
            <Button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="gap-2 cursor-pointer"
            >
              <FileDown className="size-4" aria-hidden="true" />
              Download PDF
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

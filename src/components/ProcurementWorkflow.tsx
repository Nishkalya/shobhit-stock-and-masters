import { useMemo, useState, useEffect, useRef, type FormEvent } from "react";
import { jsPDF } from "jspdf";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  ClipboardCheck,
  Eye,
  FileDown,
  History,
  Lock,
  LockOpen,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  canDownloadPurchaseOrderPdf,
  getProcurementStatusLabel,
  getPurchaseRequestLockState,
} from "@/utils/procurement-lock";
import { useUserAuth } from "./LoginAuthGate";
import {
  calculatePurchaseLineAmounts,
  calculatePurchaseOrderTotals,
  GST_RATE_OPTIONS,
  normalizeGstPercent,
} from "@/utils/procurement-totals";
import { getItemPurchaseRateHistory } from "@/utils/purchase-rate-history";
import type { ReceiptRecordLike } from "@/utils/receiving-balance";
import type { SaleOrder } from "@/utils/sale-orders";

export type ProcurementStatus =
  "Purchase Request Created" | "Approved" | "Sent to Vendor" | "Completed / Fully Received";

export type POItem = {
  id: string;
  itemName: string;
  code: string;
  expectedQty: number;
  indentQty?: number | undefined;
  indentSize?: string | undefined;
  uom?: string | undefined;
  rate?: number | undefined;
  gstPercent?: number | undefined;
};

export type PurchaseOrder = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: ProcurementStatus;
  items: POItem[];
};

export type SupplierMasterOption = {
  id: string;
  code: string;
  name: string;
  phone?: string | undefined;
};

export type ItemMasterOption = {
  id: string;
  code: string;
  name: string;
  size?: string | undefined;
  rate?: number | undefined;
  uom?: string | undefined;
};

export type UomMasterOption = {
  id: string;
  code: string;
  name: string;
};

type StatusFilter = "All" | ProcurementStatus;

const STATUS_META: Record<
  ProcurementStatus,
  {
    badgeClass: string;
  }
> = {
  "Purchase Request Created": {
    badgeClass: "border-border bg-muted text-foreground",
  },
  Approved: {
    badgeClass: "border-primary/40 bg-primary/10 text-primary",
  },
  "Sent to Vendor": {
    badgeClass: "border-success/40 bg-success/10 text-success",
  },
  "Completed / Fully Received": {
    badgeClass: "border-emerald-600/30 bg-emerald-50 text-emerald-700",
  },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function toIsoDate(displayOrIso: string): string {
  const trimmed = displayOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  return todayIso();
}

function formatDisplayDate(isoOrText: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrText)) {
    return new Date(`${isoOrText}T12:00:00`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return isoOrText || "Today";
}

function getNextPurchaseRequestNumber(existingOrders: PurchaseOrder[]): string {
  let maxNum = 100;
  for (const order of existingOrders) {
    const match = order.poNumber.match(/(\d+)/);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `PO-${maxNum + 1}`;
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPdfRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function normalizeWhatsAppDigits(rawPhone: string | undefined): string {
  const digits = (rawPhone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

function buildWhatsAppPoUrl(order: PurchaseOrder, rawPhone: string): string {
  const digits = normalizeWhatsAppDigits(rawPhone);
  const totals = calculatePurchaseOrderTotals(order.items);
  const itemLines = order.items
    .slice(0, 12)
    .map((item, idx) => {
      const qty = item.indentQty ?? item.expectedQty;
      const uom = item.uom ? ` ${item.uom}` : "";
      const ratePart =
        item.rate !== undefined && Number.isFinite(item.rate) ? ` @ ${formatInr(item.rate)}` : "";
      return `${idx + 1}. ${item.itemName} - ${qty}${uom}${ratePart}`;
    })
    .join("\n");
  const extraCount =
    order.items.length > 12 ? `\n...and ${order.items.length - 12} more items` : "";
  const message = [
    `Hello ${order.supplierName},`,
    `Please find Purchase Order *${order.poNumber}* (${order.date}) from *SHOBHIT SALES AGENCIES*.`,
    "",
    itemLines + extraCount,
    "",
    totals.grandTotal > 0 ? `*Grand Total:* ${formatInr(totals.grandTotal)}` : "",
    "Please find the downloaded PO PDF attached.",
  ]
    .filter((line) => line !== "")
    .join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function openExternalUrlViaAnchor(url: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function generatePurchaseRequestPdf(order: PurchaseOrder) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(17, 24, 39);
  doc.text("SHOBHIT SALES AGENCIES", margin, y);

  doc.setFontSize(12.5);
  doc.text("PURCHASE ORDER", pageWidth - margin, y, { align: "right" });

  y += 4;
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);

  // PO Metadata Box
  y += 6;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, "FD");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("PO Number", margin + 5, y + 6.5);
  doc.text("Order Date", margin + 52, y + 6.5);
  doc.text("Vendor / Supplier", margin + 96, y + 6.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(order.poNumber || "PO", margin + 5, y + 13.5);
  doc.text(order.date || "Today", margin + 52, y + 13.5);

  const vendorLines = doc.splitTextToSize(order.supplierName || "Vendor", contentWidth - 102);
  doc.text(vendorLines[0] ?? order.supplierName, margin + 96, y + 13.5);
  if (vendorLines[1]) {
    doc.setFontSize(9);
    doc.text(vendorLines[1], margin + 96, y + 19);
  }

  // Table Header (Total width = 180mm: # 10 | Item/Size 58 | UOM 18 | Qty 16 | Rate 24 | GST 18 | Amount 36)
  y += 30;
  const colX = {
    num: margin,
    desc: margin + 10,
    uom: margin + 68,
    qty: margin + 102,
    rate: margin + 126,
    gst: margin + 144,
    amount: pageWidth - margin,
  };

  function drawTableHeader(topY: number) {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, topY, contentWidth, 9, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text("#", colX.num + 2.5, topY + 6);
    doc.text("Item Description / Size", colX.desc + 2, topY + 6);
    doc.text("UOM", colX.uom + 2, topY + 6);
    doc.text("Qty", colX.qty - 2, topY + 6, { align: "right" });
    doc.text("Rate", colX.rate - 2, topY + 6, { align: "right" });
    doc.text("GST", colX.gst - 2, topY + 6, { align: "right" });
    doc.text("Amount", colX.amount - 2.5, topY + 6, { align: "right" });
  }

  drawTableHeader(y);
  y += 9;

  // Table Rows
  const summary = calculatePurchaseOrderTotals(order.items);
  order.items.forEach((item, index) => {
    const qty = Number(item.indentQty ?? item.expectedQty ?? 0);
    const calc = calculatePurchaseLineAmounts({
      qty,
      rate: item.rate ?? 0,
      gstPercent: item.gstPercent ?? 0,
    });

    const itemNameText = item.itemName || "Unnamed Item";
    const metaParts = [item.code || "ITM"];
    if (item.indentSize && item.indentSize !== "—") {
      metaParts.push(`Size: ${item.indentSize}`);
    }
    const wrappedName = doc.splitTextToSize(itemNameText, 54) as string[];
    const rowHeight = Math.max(11, wrappedName.length * 4.5 + 6);

    if (y + rowHeight > pageHeight - 48) {
      doc.addPage();
      y = 20;
      drawTableHeader(y);
      y += 9;
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, rowHeight, "S");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), colX.num + 2.5, y + 6);

    doc.setFont("helvetica", "bold");
    doc.text(wrappedName, colX.desc + 2, y + 5.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(metaParts.join(" · "), colX.desc + 2, y + 5.2 + wrappedName.length * 4.3);

    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text((item.uom || "—").slice(0, 10), colX.uom + 2, y + 6);
    doc.text(String(calc.qty), colX.qty - 2, y + 6, { align: "right" });
    doc.text(calc.rate > 0 ? formatPdfRs(calc.rate) : "—", colX.rate - 2, y + 6, {
      align: "right",
    });
    doc.text(`${calc.gstPercent}%`, colX.gst - 2, y + 6, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(formatPdfRs(calc.lineTotal), colX.amount - 2.5, y + 6, { align: "right" });

    y += rowHeight;
  });

  // Totals Block
  if (y + 38 > pageHeight - 25) {
    doc.addPage();
    y = 20;
  }

  y += 4;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 26, 2, 2, "FD");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Line Items: ${order.items.length}`, margin + 5, y + 7);
  doc.text(`Total Quantity: ${summary.totalQty}`, margin + 5, y + 13.5);
  doc.text(`Status: ${getProcurementStatusLabel(order.status)}`, margin + 5, y + 20);

  doc.text("Subtotal (Excl. GST):", pageWidth - margin - 46, y + 7, { align: "right" });
  doc.text("Total GST:", pageWidth - margin - 46, y + 13.5, { align: "right" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(formatPdfRs(summary.subtotal), pageWidth - margin - 4, y + 7, { align: "right" });
  doc.text(formatPdfRs(summary.gstAmount), pageWidth - margin - 4, y + 13.5, { align: "right" });
  doc.text("Grand Total:", pageWidth - margin - 46, y + 21, { align: "right" });
  doc.text(formatPdfRs(summary.grandTotal), pageWidth - margin - 4, y + 21, { align: "right" });

  // Footer & Signature
  const footerY = Math.max(y + 36, pageHeight - 28);
  doc.setDrawColor(212, 212, 216);
  doc.line(pageWidth - margin - 55, footerY, pageWidth - margin, footerY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated on ${new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })} · Purchase Order (PO)`,
    margin,
    footerY + 5,
  );
  doc.text("Authorized Signatory", pageWidth - margin, footerY + 5, { align: "right" });

  const safeFileSlug = (order.poNumber || "PO").replace(/[^a-zA-Z0-9_-]+/g, "-");
  doc.save(`Purchase-Order-${safeFileSlug}.pdf`);
}

function PurchaseOrderFormatDialog({
  order,
  onClose,
}: {
  order: PurchaseOrder | null;
  onClose: () => void;
}) {
  const totals = useMemo(() => (order ? calculatePurchaseOrderTotals(order.items) : null), [order]);

  return (
    <Dialog
      open={Boolean(order)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">
        {order && totals && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eye className="size-5 text-primary" aria-hidden="true" />
                Purchase Order Format View — {order.poNumber}
              </DialogTitle>
              <DialogDescription>
                Structured PO preview with item rates, GST slabs, tax amounts, and order grand
                total.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-xl border border-border bg-white p-5 sm:p-6 space-y-5 text-slate-900 shadow-2xs">
              {/* Company Letterhead */}
              <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    SHOBHIT SALES AGENCIES
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">Official Purchase Order Document</p>
                </div>
                <div className="sm:text-right">
                  <span className="inline-flex rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold tracking-wide text-slate-800 uppercase">
                    Purchase Order
                  </span>
                  <p className="mt-1.5 font-mono text-sm font-bold text-slate-900">
                    {order.poNumber}
                  </p>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3 text-xs">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Vendor / Supplier
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {order.supplierName || "Not selected"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    PO Date
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                    {order.date}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Status &amp; Summary
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {getProcurementStatusLabel(order.status)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {order.items.length} {order.items.length === 1 ? "item" : "items"} ·{" "}
                    {totals.totalQty} total units
                  </p>
                </div>
              </div>

              {/* PO Line Items Table (Desktop / Tablet) */}
              <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-semibold text-slate-600">
                    <tr>
                      <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                      <th className="py-2.5 px-2.5 min-w-[200px]">Item Description / Size</th>
                      <th className="py-2.5 px-2.5 w-20">UOM</th>
                      <th className="py-2.5 px-2.5 text-right w-16">Qty</th>
                      <th className="py-2.5 px-2.5 text-right w-24">Rate</th>
                      <th className="py-2.5 px-2.5 text-right w-16">GST %</th>
                      <th className="py-2.5 px-2.5 text-right w-24">GST Amt</th>
                      <th className="py-2.5 pl-2.5 pr-3 text-right w-28">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {order.items.map((item, idx) => {
                      const qty = item.indentQty ?? item.expectedQty ?? 0;
                      const calc = calculatePurchaseLineAmounts({
                        qty,
                        rate: item.rate ?? 0,
                        gstPercent: item.gstPercent ?? 0,
                      });
                      const metaParts = [item.code];
                      if (item.indentSize && item.indentSize !== "—") {
                        metaParts.push(`Size: ${item.indentSize}`);
                      }

                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 pl-3 pr-2 font-mono text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-2.5">
                            <p className="font-semibold text-slate-900">{item.itemName}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {metaParts.filter(Boolean).join(" · ")}
                            </p>
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-600">{item.uom || "—"}</td>
                          <td className="py-2.5 px-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {calc.qty}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-900">
                            {calc.rate > 0 ? formatInr(calc.rate) : "—"}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                            {calc.gstPercent}%
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-600">
                            {formatInr(calc.gstAmount)}
                          </td>
                          <td className="py-2.5 pl-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatInr(calc.lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* PO Line Items Cards (Mobile) */}
              <div className="sm:hidden divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {order.items.map((item, idx) => {
                  const qty = item.indentQty ?? item.expectedQty ?? 0;
                  const calc = calculatePurchaseLineAmounts({
                    qty,
                    rate: item.rate ?? 0,
                    gstPercent: item.gstPercent ?? 0,
                  });
                  return (
                    <div key={item.id} className="p-3 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 break-words">
                            {idx + 1}. {item.itemName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {item.code}
                            {item.indentSize && item.indentSize !== "—"
                              ? ` · Size: ${item.indentSize}`
                              : ""}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                          {formatInr(calc.lineTotal)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono pt-1 border-t border-slate-100">
                        <span>
                          Qty: {calc.qty} {item.uom || ""}
                        </span>
                        <span>
                          Rate: {calc.rate > 0 ? formatInr(calc.rate) : "—"} · GST {calc.gstPercent}
                          %
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* PO Totals & Terms */}
              <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-7 space-y-2 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">Terms &amp; Instructions</p>
                  <p>
                    1. Please reference PO Number{" "}
                    <span className="font-mono font-semibold text-slate-900">{order.poNumber}</span>{" "}
                    on your delivery challan and GST tax invoice.
                  </p>
                  <p>2. Material must match approved item specifications, size, and quantity.</p>
                </div>

                <div className="sm:col-span-5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Subtotal (Taxable)</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatInr(totals.subtotal)}
                    </span>
                  </div>
                  {totals.breakdownByGst
                    .filter((b) => b.gstPercent > 0)
                    .map((b) => (
                      <div
                        key={b.gstPercent}
                        className="flex items-center justify-between text-[11px] text-slate-500"
                      >
                        <span>
                          GST {b.gstPercent}% on {formatInr(b.taxableAmount)}
                        </span>
                        <span className="font-mono tabular-nums">{formatInr(b.taxAmount)}</span>
                      </div>
                    ))}
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Total GST</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatInr(totals.gstAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span className="font-mono text-primary tabular-nums">
                      {formatInr(totals.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-4 text-xs text-slate-500">
                <span>Prepared via Shobhit Sales Agencies ERP</span>
                <span className="font-semibold text-slate-700">Authorized Signatory</span>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:items-center">
              {!canDownloadPurchaseOrderPdf(order.status) && (
                <span className="text-xs text-amber-700 font-medium sm:mr-auto">
                  Approve this Purchase Order to unlock Print &amp; PDF Download.
                </span>
              )}
              <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
                Close
              </Button>
              {canDownloadPurchaseOrderPdf(order.status) && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => window.print()}
                    className="cursor-pointer"
                  >
                    <Printer className="size-4" aria-hidden="true" />
                    Print PO
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      generatePurchaseRequestPdf(order);
                      toast.success(`PO Format PDF downloaded for ${order.poNumber}.`);
                    }}
                    className="cursor-pointer font-semibold"
                  >
                    <FileDown className="size-4" aria-hidden="true" />
                    Download PO PDF
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const PO_WIP_DRAFT_STORAGE_KEY = "ssa_po_wip_draft_v1";

type IndentDraftRow = {
  id: string;
  masterId: string;
  itemName: string;
  code: string;
  indentSize: string;
  rate: string;
  gstPercent: string;
  uom: string;
  indentQty: string;
};

type StoredPoWipDraft = {
  supplierName: string;
  date: string;
  rows: IndentDraftRow[];
};

export function ProcurementWorkflow({
  purchaseOrders,
  goodsReceipts,
  saleOrders,
  supplierOptions,
  itemOptions,
  uomOptions = [],
  isSaving,
  onCreateIndent,
  onUpdateIndent,
  onQuickCreateItemMaster,
  onSaveVendorPhone,
  onApproveOrder,
  onReopenOrder,
  onSendToVendor,
  onSwitchToReceiving,
}: {
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: Array<
    ReceiptRecordLike & { grnNumber?: string | undefined; poNumbers?: string[] | undefined }
  >;
  saleOrders: SaleOrder[];
  supplierOptions: SupplierMasterOption[];
  itemOptions: ItemMasterOption[];
  uomOptions?: UomMasterOption[] | undefined;
  isSaving: boolean;
  onCreateIndent: (payload: {
    indentNumber: string;
    supplierName: string;
    date: string;
    items: POItem[];
  }) => Promise<PurchaseOrder | boolean | null>;
  onUpdateIndent: (
    orderId: string,
    payload: {
      supplierName: string;
      date: string;
      items: POItem[];
    },
  ) => Promise<PurchaseOrder | boolean | null>;
  onQuickCreateItemMaster?: (payload: {
    code: string;
    name: string;
    size?: string | undefined;
    uom?: string | undefined;
  }) => Promise<ItemMasterOption | null>;
  onSaveVendorPhone?: (payload: {
    vendorId?: string | undefined;
    supplierName: string;
    phone: string;
  }) => Promise<string | null>;
  onApproveOrder: (orderId: string) => Promise<boolean>;
  onReopenOrder: (orderId: string, authorizedByRole: boolean) => Promise<boolean>;
  onSendToVendor: (orderId: string) => Promise<boolean>;
  onSwitchToReceiving?: () => void;
}) {
  const { canCreate, canEdit, canApprove } = useUserAuth();
  const canCreatePo = canCreate("procurement");
  const canEditPo = canEdit("procurement");
  const canApprovePo = canApprove("purchaseIndentApproval");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("Purchase Request Created");
  const [searchQuery, setSearchQuery] = useState("");
  const [sendingOrderId, setSendingOrderId] = useState<string | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  // Reopen authorization dialog
  const [reopenTargetOrder, setReopenTargetOrder] = useState<PurchaseOrder | null>(null);
  const [reopenRoleConfirmed, setReopenRoleConfirmed] = useState(false);

  // Vendor WhatsApp prompt when Party Master has no phone saved yet
  const [whatsappPromptOrder, setWhatsappPromptOrder] = useState<PurchaseOrder | null>(null);
  const [whatsappPhoneInput, setWhatsappPhoneInput] = useState("");
  const [isSavingVendorPhone, setIsSavingVendorPhone] = useState(false);

  function toggleOrderExpanded(orderId: string) {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  }

  // Full-page Create / Edit Purchase Order view
  const [indentPageOpen, setIndentPageOpen] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [indentNumber, setIndentNumber] = useState("");
  const [indentSupplier, setIndentSupplier] = useState("");
  const [indentDate, setIndentDate] = useState(todayIso);
  const [indentRows, setIndentRows] = useState<IndentDraftRow[]>([]);
  const [vendorPopoverOpen, setVendorPopoverOpen] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [itemPickerSearch, setItemPickerSearch] = useState("");
  const [highlightedSearchIdx, setHighlightedSearchIdx] = useState(0);
  const [openRateHistoryRowId, setOpenRateHistoryRowId] = useState<string | null>(null);
  const [openRowItemPopoverId, setOpenRowItemPopoverId] = useState<string | null>(null);
  const [rowItemSearch, setRowItemSearch] = useState("");
  const [poPreviewOrder, setPoPreviewOrder] = useState<PurchaseOrder | null>(null);
  const [restoredDraftBanner, setRestoredDraftBanner] = useState(false);
  const [validationErrors, setValidationErrors] = useState<{
    supplier?: string | undefined;
    items?: string | undefined;
  }>({});

  // Quick Add New Item Dialog (with permission option for Item Master)
  const [newItemDialogOpen, setNewItemDialogOpen] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemCode, setNewItemCode] = useState("");
  const [newItemSize, setNewItemSize] = useState("");
  const [newItemUom, setNewItemUom] = useState("");
  const [newItemRate, setNewItemRate] = useState("");
  const [newItemGst, setNewItemGst] = useState("0");
  const [newItemSaveToMaster, setNewItemSaveToMaster] = useState(true);
  const [isCreatingMasterItem, setIsCreatingMasterItem] = useState(false);

  const itemSearchInputRef = useRef<HTMLInputElement>(null);
  const rowQtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rowRateInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const counts = useMemo(() => {
    let created = 0;
    let approved = 0;
    let sent = 0;
    let completed = 0;
    for (const order of purchaseOrders) {
      if (order.status === "Completed / Fully Received") {
        completed += 1;
      } else if (order.status === "Sent to Vendor") {
        sent += 1;
      } else if (order.status === "Approved") {
        approved += 1;
      } else {
        created += 1;
      }
    }
    return { created, approved, sent, completed };
  }, [purchaseOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchaseOrders.filter((order) => {
      const matchesStatus = statusFilter === "All" || order.status === statusFilter;
      const matchesQuery =
        q.length === 0 ||
        order.poNumber.toLowerCase().includes(q) ||
        order.supplierName.toLowerCase().includes(q) ||
        order.items.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        );
      return matchesStatus && matchesQuery;
    });
  }, [purchaseOrders, statusFilter, searchQuery]);

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return supplierOptions;
    return supplierOptions.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
    );
  }, [supplierOptions, vendorSearch]);

  const filteredMasterItems = useMemo(() => {
    const q = itemPickerSearch.trim().toLowerCase();
    if (!q) return itemOptions;
    return itemOptions.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        (item.size ?? "").toLowerCase().includes(q) ||
        (item.uom ?? "").toLowerCase().includes(q),
    );
  }, [itemOptions, itemPickerSearch]);

  const filteredRowMasterItems = useMemo(() => {
    const q = rowItemSearch.trim().toLowerCase();
    if (!q) return itemOptions;
    return itemOptions.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        (item.size ?? "").toLowerCase().includes(q) ||
        (item.uom ?? "").toLowerCase().includes(q),
    );
  }, [itemOptions, rowItemSearch]);

  const selectedVendorOption = supplierOptions.find((s) => s.name === indentSupplier);
  const itemPickerContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      if (
        itemPickerContainerRef.current &&
        !itemPickerContainerRef.current.contains(event.target as Node)
      ) {
        setItemPickerOpen(false);
      }
    }

    if (itemPickerOpen) {
      document.addEventListener("mousedown", handleDocumentClick);
      return () => {
        document.removeEventListener("mousedown", handleDocumentClick);
      };
    }
  }, [itemPickerOpen]);

  const availableUomNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const u of uomOptions) {
      const clean = u.name.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        names.push(clean);
      }
    }
    for (const item of itemOptions) {
      const clean = (item.uom ?? "").trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        names.push(clean);
      }
    }
    return names;
  }, [uomOptions, itemOptions]);

  function focusRowInputAfterAdd(rowId: string, hasRate: boolean) {
    window.requestAnimationFrame(() => {
      const target = hasRate ? rowQtyInputRefs.current[rowId] : rowRateInputRefs.current[rowId];
      if (target) {
        target.focus();
        target.select();
      }
    });
  }

  function resolveMasterItemDefaults(item: ItemMasterOption): {
    rate: string;
    gstPercent: string;
    uom: string;
  } {
    const rateHistory = getItemPurchaseRateHistory(
      { code: item.code, itemName: item.name },
      purchaseOrders,
      itemOptions,
      { excludeOrderId: editingOrderId, limit: 5 },
    );
    const latestRateEntry = rateHistory.entries[0];
    const resolvedRateNum =
      latestRateEntry?.rate !== undefined && Number.isFinite(latestRateEntry.rate)
        ? latestRateEntry.rate
        : item.rate !== undefined && Number.isFinite(item.rate)
          ? item.rate
          : undefined;

    let resolvedGst = 0;
    const targetCode = (item.code ?? "").trim().toLowerCase();
    const targetName = item.name.trim().toLowerCase();
    const latestOrderId = latestRateEntry?.orderId;
    const latestOrder = latestOrderId
      ? purchaseOrders.find((o) => o.id === latestOrderId)
      : undefined;
    const searchOrderPool = latestOrder ? [latestOrder, ...purchaseOrders] : purchaseOrders;
    for (const po of searchOrderPool) {
      if (editingOrderId && po.id === editingOrderId) continue;
      const matchedLine = po.items.find((poIt) => {
        const c = (poIt.code ?? "").trim().toLowerCase();
        if (targetCode && c) return c === targetCode;
        return poIt.itemName.trim().toLowerCase() === targetName;
      });
      if (matchedLine?.gstPercent !== undefined && Number.isFinite(matchedLine.gstPercent)) {
        resolvedGst = normalizeGstPercent(matchedLine.gstPercent);
        break;
      }
    }

    return {
      rate: resolvedRateNum !== undefined ? String(resolvedRateNum) : "",
      gstPercent: String(resolvedGst),
      uom: item.uom || latestRateEntry?.uom || "",
    };
  }

  function addMasterItemToIndent(item: ItemMasterOption) {
    const existingRow = indentRows.find(
      (r) => r.masterId === item.id || (item.code && r.code === item.code),
    );
    setValidationErrors((prev) => (prev.items ? { ...prev, items: undefined } : prev));
    if (existingRow) {
      const nextQty = Math.max(1, (Number(existingRow.indentQty) || 0) + 1);
      setIndentRows((rows) =>
        rows.map((r) => (r.id === existingRow.id ? { ...r, indentQty: String(nextQty) } : r)),
      );
      focusRowInputAfterAdd(existingRow.id, Boolean(existingRow.rate.trim()));
    } else {
      const defaults = resolveMasterItemDefaults(item);
      const newRowId = globalThis.crypto.randomUUID();
      setIndentRows((rows) => [
        ...rows,
        {
          id: newRowId,
          masterId: item.id,
          itemName: item.name,
          code: item.code,
          indentSize: item.size || "—",
          rate: defaults.rate,
          gstPercent: defaults.gstPercent,
          uom: defaults.uom,
          indentQty: "1",
        },
      ]);
      focusRowInputAfterAdd(newRowId, Boolean(defaults.rate));
    }
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setHighlightedSearchIdx(0);
  }

  function getSuggestedNextItemCode(): string {
    let maxNum = 0;
    for (const item of itemOptions) {
      const match = item.code.match(/(\d+)/);
      if (match?.[1]) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }
    const nextNum = Math.max(1, maxNum + 1);
    return `ITM-${String(nextNum).padStart(2, "0")}`;
  }

  function openNewItemDialogWithName(initialName: string) {
    setNewItemName(initialName.trim());
    setNewItemCode(getSuggestedNextItemCode());
    setNewItemSize("");
    setNewItemUom(availableUomNames[0] ?? "");
    setNewItemRate("");
    setNewItemGst("0");
    setNewItemSaveToMaster(Boolean(onQuickCreateItemMaster));
    setItemPickerOpen(false);
    setNewItemDialogOpen(true);
  }

  async function handleConfirmAddNewItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = newItemName.trim();
    const cleanCode = newItemCode.trim() || getSuggestedNextItemCode();
    if (!cleanName) {
      toast.error("Please enter an item name.");
      return;
    }

    let resolvedMasterId = "";
    let resolvedCode = cleanCode;
    let resolvedName = cleanName;
    let resolvedSize = newItemSize.trim() || "—";
    let resolvedUom = newItemUom.trim();

    if (newItemSaveToMaster && onQuickCreateItemMaster) {
      setIsCreatingMasterItem(true);
      try {
        const createdMaster = await onQuickCreateItemMaster({
          code: cleanCode,
          name: cleanName,
          size: newItemSize.trim() || undefined,
          uom: cleanUomOrUndefined(newItemUom),
        });
        if (!createdMaster) {
          return;
        }
        resolvedMasterId = createdMaster.id;
        resolvedCode = createdMaster.code;
        resolvedName = createdMaster.name;
        resolvedSize = createdMaster.size || "—";
        resolvedUom = createdMaster.uom || resolvedUom;
      } finally {
        setIsCreatingMasterItem(false);
      }
    }

    const newRowId = globalThis.crypto.randomUUID();
    setValidationErrors((prev) => (prev.items ? { ...prev, items: undefined } : prev));
    setIndentRows((rows) => [
      ...rows,
      {
        id: newRowId,
        masterId: resolvedMasterId,
        itemName: resolvedName,
        code: resolvedCode,
        indentSize: resolvedSize,
        rate: newItemRate.trim(),
        gstPercent: String(normalizeGstPercent(newItemGst)),
        uom: resolvedUom,
        indentQty: "1",
      },
    ]);
    setNewItemDialogOpen(false);
    setItemPickerSearch("");
    setHighlightedSearchIdx(0);
    focusRowInputAfterAdd(newRowId, Boolean(newItemRate.trim()));
  }

  function cleanUomOrUndefined(uom: string): string | undefined {
    const trimmed = uom.trim();
    return trimmed && trimmed !== "__NONE__" && trimmed !== "—" ? trimmed : undefined;
  }

  function replaceRowWithMasterItem(rowId: string, item: ItemMasterOption) {
    const defaults = resolveMasterItemDefaults(item);
    setIndentRows((rows) =>
      rows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              masterId: item.id,
              itemName: item.name,
              code: item.code,
              indentSize: item.size || "—",
              rate: defaults.rate,
              gstPercent: defaults.gstPercent !== "0" ? defaults.gstPercent : r.gstPercent,
              uom: defaults.uom || r.uom || "",
            }
          : r,
      ),
    );
    setOpenRowItemPopoverId(null);
    setRowItemSearch("");
  }

  function replaceRowWithCustomName(rowId: string, name: string) {
    const cleanName = name.trim();
    if (!cleanName) return;
    setIndentRows((rows) =>
      rows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              masterId: "",
              itemName: cleanName,
              indentSize: "—",
            }
          : r,
      ),
    );
    setOpenRowItemPopoverId(null);
    setRowItemSearch("");
  }

  function clearStoredWipDraft() {
    try {
      window.localStorage.removeItem(PO_WIP_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage failures
    }
    setRestoredDraftBanner(false);
  }

  function openNewIndentPage() {
    setEditingOrderId(null);
    setIndentNumber(getNextPurchaseRequestNumber(purchaseOrders));
    let nextSupplier = "";
    let nextDate = todayIso();
    let nextRows: IndentDraftRow[] = [];
    let hasRestoredDraft = false;

    try {
      const rawDraft = window.localStorage.getItem(PO_WIP_DRAFT_STORAGE_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft) as Partial<StoredPoWipDraft>;
        if (
          parsed &&
          (Boolean(parsed.supplierName) || (Array.isArray(parsed.rows) && parsed.rows.length > 0))
        ) {
          nextSupplier = typeof parsed.supplierName === "string" ? parsed.supplierName : "";
          nextDate =
            typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
              ? parsed.date
              : todayIso();
          nextRows = Array.isArray(parsed.rows) ? parsed.rows : [];
          hasRestoredDraft = true;
        }
      }
    } catch {
      // Ignore corrupted draft
    }

    setIndentSupplier(nextSupplier);
    setIndentDate(nextDate);
    setIndentRows(nextRows);
    setRestoredDraftBanner(hasRestoredDraft);
    setValidationErrors({});
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setHighlightedSearchIdx(0);
    setOpenRateHistoryRowId(null);
    setOpenRowItemPopoverId(null);
    setRowItemSearch("");
    setIndentPageOpen(true);
  }

  function openEditIndentPage(order: PurchaseOrder) {
    const lockState = getPurchaseRequestLockState(order, goodsReceipts, saleOrders);
    if (!lockState.isEditable) {
      toast.error(lockState.reason);
      return;
    }

    setEditingOrderId(order.id);
    setIndentNumber(order.poNumber);
    setIndentSupplier(order.supplierName);
    setIndentDate(toIsoDate(order.date));
    setIndentRows(
      order.items.map((item) => {
        const matchedMaster = itemOptions.find(
          (m) =>
            (item.code && m.code.trim().toLowerCase() === item.code.trim().toLowerCase()) ||
            m.name.trim().toLowerCase() === item.itemName.trim().toLowerCase(),
        );
        const resolvedRate =
          item.rate !== undefined && Number.isFinite(item.rate)
            ? String(item.rate)
            : matchedMaster?.rate !== undefined && Number.isFinite(matchedMaster.rate)
              ? String(matchedMaster.rate)
              : "";
        return {
          id: item.id || globalThis.crypto.randomUUID(),
          masterId: matchedMaster?.id ?? "",
          itemName: item.itemName,
          code: item.code,
          indentSize: item.indentSize || matchedMaster?.size || "—",
          rate: resolvedRate,
          gstPercent: String(normalizeGstPercent(item.gstPercent ?? 0)),
          uom: item.uom || matchedMaster?.uom || "",
          indentQty: String(Math.max(1, Number(item.indentQty ?? item.expectedQty ?? 1))),
        };
      }),
    );
    setRestoredDraftBanner(false);
    setValidationErrors({});
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setHighlightedSearchIdx(0);
    setOpenRateHistoryRowId(null);
    setOpenRowItemPopoverId(null);
    setRowItemSearch("");
    setIndentPageOpen(true);
  }

  function parseIndentRowsForSave(): POItem[] | null {
    const parsedItems: POItem[] = [];
    for (const row of indentRows) {
      const name = row.itemName.trim();
      const qty = Number(row.indentQty);
      if (!name || !Number.isFinite(qty) || qty <= 0) continue;

      const trimmedRate = row.rate.trim();
      let parsedRate: number | undefined;
      if (trimmedRate !== "") {
        const numericRate = Number(trimmedRate);
        if (!Number.isFinite(numericRate) || numericRate < 0) {
          toast.error(`Please enter a valid non-negative rate for ${name}.`);
          return null;
        }
        parsedRate = numericRate;
      }

      const cleanSize = row.indentSize.trim();
      const cleanUom = row.uom.trim();
      parsedItems.push({
        id: row.id,
        itemName: name,
        code: row.code.trim() || "ITM",
        expectedQty: qty,
        indentQty: qty,
        indentSize: cleanSize && cleanSize !== "—" ? cleanSize : undefined,
        uom: cleanUom && cleanUom !== "—" ? cleanUom : undefined,
        rate: parsedRate,
        gstPercent: normalizeGstPercent(row.gstPercent),
      });
    }
    return parsedItems;
  }

  async function savePurchaseOrder(mode: "create" | "draft") {
    const cleanSupplier = indentSupplier.trim();
    const cleanNumber = indentNumber.trim();
    const parsedItems = parseIndentRowsForSave();
    if (parsedItems === null) return;

    if (mode === "draft" && !editingOrderId && (!cleanSupplier || parsedItems.length === 0)) {
      if (!cleanSupplier && indentRows.length === 0) {
        toast.error("Select a vendor or add an item before saving a draft.");
        return;
      }
      try {
        const draftPayload: StoredPoWipDraft = {
          supplierName: cleanSupplier,
          date: indentDate,
          rows: indentRows,
        };
        window.localStorage.setItem(PO_WIP_DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
        toast.success("Purchase Order draft saved locally.");
        setIndentPageOpen(false);
      } catch {
        toast.error("Could not save local draft.");
      }
      return;
    }

    const errors: { supplier?: string; items?: string } = {};
    if (!cleanSupplier) {
      errors.supplier = "Please select a vendor.";
    }
    if (parsedItems.length === 0) {
      errors.items = "Add at least one item with quantity greater than 0.";
    }
    if (errors.supplier || errors.items) {
      setValidationErrors(errors);
      return;
    }
    setValidationErrors({});

    const displayDate = formatDisplayDate(indentDate);

    if (editingOrderId) {
      const result = await onUpdateIndent(editingOrderId, {
        supplierName: cleanSupplier,
        date: displayDate,
        items: parsedItems,
      });
      if (result) {
        const updatedOrder: PurchaseOrder =
          typeof result === "object"
            ? result
            : {
                id: editingOrderId,
                poNumber: cleanNumber,
                supplierName: cleanSupplier,
                date: displayDate,
                status: "Purchase Request Created",
                items: parsedItems,
              };
        setEditingOrderId(null);
        setIndentPageOpen(false);
        if (mode === "create") {
          setPoPreviewOrder(updatedOrder);
        }
      }
      return;
    }

    const finalPiNumber = cleanNumber || getNextPurchaseRequestNumber(purchaseOrders);
    const result = await onCreateIndent({
      indentNumber: finalPiNumber,
      supplierName: cleanSupplier,
      date: displayDate,
      items: parsedItems,
    });
    if (result) {
      clearStoredWipDraft();
      const createdOrder: PurchaseOrder =
        typeof result === "object"
          ? result
          : {
              id: globalThis.crypto.randomUUID(),
              poNumber: finalPiNumber,
              supplierName: cleanSupplier,
              date: displayDate,
              status: "Purchase Request Created",
              items: parsedItems,
            };
      setIndentPageOpen(false);
      setStatusFilter("Purchase Request Created");
      if (mode === "create") {
        setPoPreviewOrder(createdOrder);
      }
    }
  }

  async function submitIndentForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await savePurchaseOrder("create");
  }

  function findVendorForOrder(supplierName: string): SupplierMasterOption | undefined {
    const normalizedTarget = supplierName.trim().toLowerCase();
    if (!normalizedTarget) return undefined;
    return supplierOptions.find((s) => s.name.trim().toLowerCase() === normalizedTarget);
  }

  async function handleSendToVendorClick(order: PurchaseOrder) {
    try {
      generatePurchaseRequestPdf(order);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not generate PDF.";
      toast.error(`PDF generation failed: ${message}`);
      return;
    }

    const matchedVendor = findVendorForOrder(order.supplierName);
    const vendorPhone = matchedVendor?.phone?.trim() ?? "";
    const whatsappDigits = normalizeWhatsAppDigits(vendorPhone);

    if (!whatsappDigits) {
      setWhatsappPhoneInput(vendorPhone);
      setWhatsappPromptOrder(order);
      return;
    }

    openExternalUrlViaAnchor(buildWhatsAppPoUrl(order, vendorPhone));

    if (order.status === "Sent to Vendor") {
      toast.success(
        `PO PDF downloaded & WhatsApp opened for ${order.supplierName} (${vendorPhone}).`,
      );
      return;
    }

    setSendingOrderId(order.id);
    try {
      await onSendToVendor(order.id);
    } finally {
      setSendingOrderId(null);
    }
  }

  async function handleSavePhoneAndOpenWhatsApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!whatsappPromptOrder) return;

    const cleanPhone = whatsappPhoneInput.trim();
    const digits = normalizeWhatsAppDigits(cleanPhone);
    if (!digits) {
      toast.error("Please enter a valid 10-digit WhatsApp / phone number.");
      return;
    }

    const targetOrder = whatsappPromptOrder;
    const matchedVendor = findVendorForOrder(targetOrder.supplierName);

    openExternalUrlViaAnchor(buildWhatsAppPoUrl(targetOrder, cleanPhone));

    setIsSavingVendorPhone(true);
    try {
      if (onSaveVendorPhone) {
        await onSaveVendorPhone({
          vendorId: matchedVendor?.id,
          supplierName: targetOrder.supplierName,
          phone: cleanPhone,
        });
      }
      if (targetOrder.status !== "Sent to Vendor") {
        await onSendToVendor(targetOrder.id);
      } else {
        toast.success(`WhatsApp opened for ${targetOrder.supplierName}.`);
      }
      setWhatsappPromptOrder(null);
      setWhatsappPhoneInput("");
    } finally {
      setIsSavingVendorPhone(false);
    }
  }

  if (indentPageOpen) {
    const trimmedVendorSearch = vendorSearch.trim();
    const hasExactVendorMatch = supplierOptions.some(
      (s) => s.name.toLowerCase() === trimmedVendorSearch.toLowerCase(),
    );
    const trimmedItemSearch = itemPickerSearch.trim();
    const hasExactItemMatch = itemOptions.some(
      (i) =>
        i.name.toLowerCase() === trimmedItemSearch.toLowerCase() ||
        i.code.toLowerCase() === trimmedItemSearch.toLowerCase(),
    );
    const showNewItemOption = Boolean(trimmedItemSearch && !hasExactItemMatch);
    const totalSearchSelectableCount = filteredMasterItems.length + (showNewItemOption ? 1 : 0);
    const clampedHighlightIdx =
      totalSearchSelectableCount > 0
        ? Math.max(0, Math.min(highlightedSearchIdx, totalSearchSelectableCount - 1))
        : -1;
    const isEditing = Boolean(editingOrderId);
    const draftTotals = calculatePurchaseOrderTotals(indentRows);

    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingOrderId(null);
                setIndentPageOpen(false);
              }}
              className="-ml-2 h-8 sm:h-9 px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Purchase Orders
            </Button>
            <span className="hidden sm:inline text-border select-none" aria-hidden="true">
              /
            </span>
            <h1 className="text-xl sm:text-2xl font-semibold text-foreground">
              {isEditing ? `Edit Purchase Order · ${indentNumber}` : "Create Purchase Order"}
            </h1>
          </div>

          {restoredDraftBanner && !isEditing && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Draft restored</span>
              <button
                type="button"
                onClick={() => {
                  clearStoredWipDraft();
                  setIndentSupplier("");
                  setIndentDate(todayIso());
                  setIndentRows([]);
                }}
                className="font-medium text-primary hover:underline cursor-pointer"
              >
                Discard
              </button>
            </div>
          )}
        </header>

        <form onSubmit={submitIndentForm} noValidate className="space-y-5">
          {/* Purchase Order Header: PO Number, Vendor / Supplier, Purchase Date */}
          <section
            aria-label="Purchase Order Header"
            className="rounded-lg border border-border bg-white p-4 sm:p-5"
          >
            <div className="grid gap-4 md:grid-cols-12">
              <div className="space-y-1.5 md:col-span-3">
                <label
                  htmlFor="indent-number"
                  className="block text-sm font-medium text-foreground"
                >
                  PO Number
                </label>
                <Input
                  id="indent-number"
                  value={indentNumber}
                  readOnly
                  aria-readonly="true"
                  className="h-11 bg-muted/40 font-mono font-semibold text-foreground cursor-default"
                />
              </div>

              <div className="space-y-1.5 md:col-span-6">
                <label
                  htmlFor="indent-vendor"
                  className="block text-sm font-medium text-foreground"
                >
                  Vendor / Supplier
                </label>
                <Popover open={vendorPopoverOpen} onOpenChange={setVendorPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      id="indent-vendor"
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={vendorPopoverOpen}
                      aria-invalid={Boolean(validationErrors.supplier)}
                      className={`h-11 w-full justify-between bg-white px-3.5 font-normal cursor-pointer ${
                        validationErrors.supplier
                          ? "border-destructive focus-visible:ring-destructive"
                          : ""
                      }`}
                    >
                      {indentSupplier ? (
                        <span className="flex items-center gap-2 truncate text-foreground font-medium">
                          <span className="truncate">{indentSupplier}</span>
                          {selectedVendorOption && (
                            <span className="font-mono text-xs text-muted-foreground">
                              {selectedVendorOption.code}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Select vendor...</span>
                      )}
                      <ChevronsUpDown
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-(--radix-popover-trigger-width) min-w-[240px] max-w-[calc(100vw-2rem)] p-0"
                  >
                    <Command shouldFilter={false}>
                      <CommandInput
                        value={vendorSearch}
                        onValueChange={setVendorSearch}
                        placeholder="Search vendor..."
                      />
                      <CommandList>
                        {filteredVendors.length === 0 && !trimmedVendorSearch && (
                          <CommandEmpty>No vendors found.</CommandEmpty>
                        )}
                        {filteredVendors.length > 0 && (
                          <CommandGroup>
                            {filteredVendors.map((sup) => {
                              const isSelected = indentSupplier === sup.name;
                              return (
                                <CommandItem
                                  key={sup.id}
                                  value={sup.name}
                                  onSelect={() => {
                                    setIndentSupplier(sup.name);
                                    setVendorSearch("");
                                    setVendorPopoverOpen(false);
                                    setValidationErrors((prev) =>
                                      prev.supplier ? { ...prev, supplier: undefined } : prev,
                                    );
                                  }}
                                  className="flex items-center justify-between py-2.5 cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Check
                                      className={`size-4 shrink-0 ${
                                        isSelected ? "opacity-100 text-primary" : "opacity-0"
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span className="truncate font-medium text-foreground">
                                      {sup.name}
                                    </span>
                                  </div>
                                  <span className="font-mono text-xs text-muted-foreground shrink-0">
                                    {sup.code}
                                  </span>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        )}
                        {trimmedVendorSearch && !hasExactVendorMatch && (
                          <CommandGroup>
                            <CommandItem
                              value={`custom-${trimmedVendorSearch}`}
                              onSelect={() => {
                                setIndentSupplier(trimmedVendorSearch);
                                setVendorSearch("");
                                setVendorPopoverOpen(false);
                                setValidationErrors((prev) =>
                                  prev.supplier ? { ...prev, supplier: undefined } : prev,
                                );
                              }}
                              className="py-2.5 cursor-pointer"
                            >
                              <Plus className="size-4 text-primary" aria-hidden="true" />
                              <span>Use &ldquo;{trimmedVendorSearch}&rdquo;</span>
                            </CommandItem>
                          </CommandGroup>
                        )}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {validationErrors.supplier && (
                  <p className="text-xs font-medium text-destructive">
                    {validationErrors.supplier}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 md:col-span-3">
                <label htmlFor="indent-date" className="block text-sm font-medium text-foreground">
                  Purchase Date
                </label>
                <Input
                  id="indent-date"
                  type="date"
                  value={indentDate}
                  onChange={(e) => setIndentDate(e.target.value)}
                  className="h-11 bg-white"
                  required
                />
              </div>
            </div>
          </section>

          {/* Add Items Search Bar + Simple Item Table */}
          <section aria-label="Purchase Order Items" className="space-y-4">
            <div className="relative w-full" ref={itemPickerContainerRef}>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  ref={itemSearchInputRef}
                  type="text"
                  aria-label="Search and add items"
                  value={itemPickerSearch}
                  onChange={(e) => {
                    setItemPickerSearch(e.target.value);
                    setHighlightedSearchIdx(0);
                    setItemPickerOpen(true);
                  }}
                  onFocus={() => setItemPickerOpen(true)}
                  onClick={() => setItemPickerOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setItemPickerOpen(true);
                      if (totalSearchSelectableCount > 0) {
                        setHighlightedSearchIdx((prev) =>
                          prev + 1 < totalSearchSelectableCount ? prev + 1 : 0,
                        );
                      }
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setItemPickerOpen(true);
                      if (totalSearchSelectableCount > 0) {
                        setHighlightedSearchIdx((prev) =>
                          prev - 1 >= 0 ? prev - 1 : totalSearchSelectableCount - 1,
                        );
                      }
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      if (
                        clampedHighlightIdx >= 0 &&
                        clampedHighlightIdx < filteredMasterItems.length
                      ) {
                        addMasterItemToIndent(filteredMasterItems[clampedHighlightIdx]);
                      } else if (showNewItemOption && trimmedItemSearch) {
                        openNewItemDialogWithName(trimmedItemSearch);
                      }
                    } else if (e.key === "Escape") {
                      setItemPickerOpen(false);
                    }
                  }}
                  placeholder="Search item by name, code, or size..."
                  className="h-12 pl-10 pr-10 text-sm bg-white border-border shadow-2xs font-normal"
                />
                {itemPickerSearch && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Clear item search"
                    onClick={() => {
                      setItemPickerSearch("");
                      setHighlightedSearchIdx(0);
                      itemSearchInputRef.current?.focus();
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {itemPickerOpen && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-border bg-white p-1.5 shadow-lg text-foreground">
                  {filteredMasterItems.length > 0 && (
                    <div className="divide-y divide-border/40">
                      {filteredMasterItems.map((item, idx) => {
                        const isHighlighted = clampedHighlightIdx === idx;
                        const defaults = resolveMasterItemDefaults(item);
                        const metaParts = [item.code, item.size, item.uom].filter(Boolean);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setHighlightedSearchIdx(idx)}
                            onClick={() => addMasterItemToIndent(item)}
                            className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left rounded-md transition-colors cursor-pointer ${
                              isHighlighted ? "bg-accent" : "hover:bg-muted/60"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-sm text-foreground">
                                {item.name}
                              </p>
                              {metaParts.length > 0 && (
                                <p className="truncate text-xs text-muted-foreground font-mono mt-0.5">
                                  {metaParts.join(" · ")}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              {defaults.rate && (
                                <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                                  ₹{Number(defaults.rate).toFixed(2)}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                                <Plus className="size-3.5" aria-hidden="true" />
                                Add
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showNewItemOption && (
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightedSearchIdx(filteredMasterItems.length)}
                      onClick={() => openNewItemDialogWithName(trimmedItemSearch)}
                      className={`mt-1 flex w-full items-center justify-between gap-2 rounded-md border border-dashed border-primary/30 px-3 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                        clampedHighlightIdx === filteredMasterItems.length
                          ? "bg-primary/10 text-primary"
                          : "bg-primary/5 text-primary hover:bg-primary/10"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-medium truncate">
                        <Plus className="size-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          Add &ldquo;{trimmedItemSearch}&rdquo; as new item
                        </span>
                      </span>
                      <span className="text-xs font-medium shrink-0">New Item</span>
                    </button>
                  )}

                  {filteredMasterItems.length === 0 && !trimmedItemSearch && (
                    <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                      No items in Item Master yet. Type an item name above to add one.
                    </div>
                  )}
                </div>
              )}
            </div>

            {validationErrors.items && (
              <p className="text-xs font-medium text-destructive">{validationErrors.items}</p>
            )}

            {indentRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-white px-6 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  Search above to add items to this Purchase Order.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop / Tablet Simple Item Table: Item | Rate | GST | UOM | Qty | Amount | Action */}
                <div className="hidden md:block overflow-x-auto rounded-lg border border-border bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="py-3 pl-4 pr-2 min-w-[210px]">Item</th>
                        <th className="py-3 px-2 w-32">Rate</th>
                        <th className="py-3 px-2 w-24">GST</th>
                        <th className="py-3 px-2 w-28">UOM</th>
                        <th className="py-3 px-2 w-24">Qty</th>
                        <th className="py-3 px-2 w-32 text-right">Amount</th>
                        <th className="py-3 pl-2 pr-4 w-16 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {indentRows.map((row, idx) => {
                        const rateHistory = getItemPurchaseRateHistory(
                          { code: row.code, itemName: row.itemName },
                          purchaseOrders,
                          itemOptions,
                          { excludeOrderId: editingOrderId, limit: 5 },
                        );
                        const hasRowUomOption =
                          row.uom &&
                          row.uom !== "—" &&
                          !availableUomNames.some(
                            (u) => u.toLowerCase() === row.uom.trim().toLowerCase(),
                          );
                        const lineAmounts = calculatePurchaseLineAmounts({
                          qty: row.indentQty,
                          rate: row.rate,
                          gstPercent: row.gstPercent,
                        });
                        const subMeta = [
                          row.code || undefined,
                          row.indentSize && row.indentSize !== "—" ? row.indentSize : undefined,
                        ]
                          .filter(Boolean)
                          .join(" · ");

                        return (
                          <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                            <td className="py-2.5 pl-4 pr-2">
                              <Popover
                                open={openRowItemPopoverId === row.id}
                                onOpenChange={(open) => {
                                  if (open) {
                                    setRowItemSearch("");
                                    setOpenRowItemPopoverId(row.id);
                                  } else {
                                    setOpenRowItemPopoverId((prev) =>
                                      prev === row.id ? null : prev,
                                    );
                                    setRowItemSearch("");
                                  }
                                }}
                              >
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label={`Change item ${idx + 1}: ${row.itemName}`}
                                    className="group flex w-full max-w-[280px] items-center justify-between gap-2 rounded-md px-2 py-1.5 -ml-2 text-left hover:bg-muted/60 cursor-pointer transition-colors"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-medium text-foreground text-sm">
                                        {row.itemName}
                                      </p>
                                      {subMeta && (
                                        <p className="truncate font-mono text-xs text-muted-foreground">
                                          {subMeta}
                                        </p>
                                      )}
                                    </div>
                                    <ChevronsUpDown
                                      className="size-3.5 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100"
                                      aria-hidden="true"
                                    />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent
                                  align="start"
                                  className="w-(--radix-popover-trigger-width) min-w-[260px] max-w-[calc(100vw-2rem)] p-0"
                                >
                                  <Command shouldFilter={false}>
                                    <CommandInput
                                      value={rowItemSearch}
                                      onValueChange={setRowItemSearch}
                                      placeholder="Search item..."
                                    />
                                    <CommandList>
                                      {filteredRowMasterItems.length === 0 &&
                                        !rowItemSearch.trim() && (
                                          <CommandEmpty>No items found.</CommandEmpty>
                                        )}
                                      {filteredRowMasterItems.length > 0 && (
                                        <CommandGroup>
                                          {filteredRowMasterItems.map((item) => {
                                            const isSelected =
                                              row.masterId === item.id ||
                                              (Boolean(item.code) && row.code === item.code);
                                            const sizeOrUom = [item.size, item.uom]
                                              .filter(Boolean)
                                              .join(" · ");
                                            return (
                                              <CommandItem
                                                key={item.id}
                                                value={`${item.id}-${item.code}-${item.name}`}
                                                onSelect={() =>
                                                  replaceRowWithMasterItem(row.id, item)
                                                }
                                                className="flex items-center justify-between gap-2 py-2 cursor-pointer"
                                              >
                                                <div className="flex items-center gap-2 min-w-0">
                                                  <Check
                                                    className={`size-4 shrink-0 ${
                                                      isSelected
                                                        ? "opacity-100 text-primary"
                                                        : "opacity-0"
                                                    }`}
                                                    aria-hidden="true"
                                                  />
                                                  <div className="min-w-0">
                                                    <p className="truncate font-medium text-foreground text-sm">
                                                      {item.name}
                                                    </p>
                                                    <p className="truncate font-mono text-xs text-muted-foreground">
                                                      {item.code}
                                                      {sizeOrUom ? ` · ${sizeOrUom}` : ""}
                                                    </p>
                                                  </div>
                                                </div>
                                              </CommandItem>
                                            );
                                          })}
                                        </CommandGroup>
                                      )}
                                      {rowItemSearch.trim() &&
                                        !itemOptions.some(
                                          (i) =>
                                            i.name.toLowerCase() ===
                                            rowItemSearch.trim().toLowerCase(),
                                        ) && (
                                          <CommandGroup>
                                            <CommandItem
                                              value={`custom-${rowItemSearch.trim()}`}
                                              onSelect={() =>
                                                replaceRowWithCustomName(row.id, rowItemSearch)
                                              }
                                              className="py-2 cursor-pointer"
                                            >
                                              <Plus
                                                className="size-4 text-primary"
                                                aria-hidden="true"
                                              />
                                              <span>Use &ldquo;{rowItemSearch.trim()}&rdquo;</span>
                                            </CommandItem>
                                          </CommandGroup>
                                        )}
                                    </CommandList>
                                  </Command>
                                </PopoverContent>
                              </Popover>
                            </td>
                            <td className="py-2.5 px-2">
                              <Popover
                                open={openRateHistoryRowId === row.id}
                                onOpenChange={(open) => {
                                  if (!open) {
                                    setOpenRateHistoryRowId((prev) =>
                                      prev === row.id ? null : prev,
                                    );
                                  }
                                }}
                              >
                                <PopoverAnchor asChild>
                                  <div
                                    className="relative flex items-center"
                                    data-rate-row-id={row.id}
                                  >
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">
                                      ₹
                                    </span>
                                    <Input
                                      ref={(el) => {
                                        rowRateInputRefs.current[row.id] = el;
                                      }}
                                      aria-label={`Item ${idx + 1} rate`}
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={row.rate}
                                      placeholder="0.00"
                                      onKeyDown={(e) => {
                                        if (e.key === "Escape") {
                                          setOpenRateHistoryRowId(null);
                                        } else if (e.key === "Enter") {
                                          e.preventDefault();
                                          rowQtyInputRefs.current[row.id]?.focus();
                                          rowQtyInputRefs.current[row.id]?.select();
                                        }
                                      }}
                                      onChange={(e) =>
                                        setIndentRows((rows) =>
                                          rows.map((r) =>
                                            r.id === row.id ? { ...r, rate: e.target.value } : r,
                                          ),
                                        )
                                      }
                                      className="h-10 w-28 pl-6 pr-7 bg-white font-mono text-right tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      aria-label={`View recent rates for ${row.itemName}`}
                                      title="Recent purchase rates"
                                      onClick={() =>
                                        setOpenRateHistoryRowId((prev) =>
                                          prev === row.id ? null : row.id,
                                        )
                                      }
                                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-primary cursor-pointer rounded"
                                    >
                                      <History className="size-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </PopoverAnchor>
                                <PopoverContent
                                  side="bottom"
                                  align="start"
                                  sideOffset={6}
                                  onOpenAutoFocus={(e) => e.preventDefault()}
                                  className="w-[calc(100vw-2rem)] max-w-72 p-0 bg-white border-border shadow-lg"
                                >
                                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                                    <span className="text-xs font-semibold text-foreground">
                                      Recent Purchase Rates
                                    </span>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      aria-label="Close rate history"
                                      onClick={() => setOpenRateHistoryRowId(null)}
                                      className="size-6 text-muted-foreground cursor-pointer"
                                    >
                                      <X className="size-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                  <div className="max-h-44 overflow-y-auto p-1">
                                    {rateHistory.entries.length > 0 ? (
                                      rateHistory.entries.map((entry) => (
                                        <button
                                          key={`${entry.orderId}-${entry.piNumber}`}
                                          type="button"
                                          onClick={() => {
                                            setIndentRows((rows) =>
                                              rows.map((r) =>
                                                r.id === row.id
                                                  ? { ...r, rate: String(entry.rate) }
                                                  : r,
                                              ),
                                            );
                                            setOpenRateHistoryRowId(null);
                                          }}
                                          className="flex w-full items-center justify-between gap-2 rounded px-2.5 py-2 text-left hover:bg-accent cursor-pointer"
                                        >
                                          <div className="min-w-0">
                                            <p className="truncate text-xs font-medium text-foreground">
                                              {entry.supplierName}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground font-mono">
                                              {entry.piNumber} · {entry.date}
                                            </p>
                                          </div>
                                          <span className="font-mono text-xs font-semibold text-foreground shrink-0 tabular-nums">
                                            ₹{entry.rate.toFixed(2)}
                                          </span>
                                        </button>
                                      ))
                                    ) : (
                                      <p className="px-3 py-3 text-center text-xs text-muted-foreground">
                                        No previous purchase rates recorded.
                                      </p>
                                    )}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </td>
                            <td className="py-2.5 px-2">
                              <Select
                                value={String(normalizeGstPercent(row.gstPercent))}
                                onValueChange={(value) =>
                                  setIndentRows((rows) =>
                                    rows.map((r) =>
                                      r.id === row.id ? { ...r, gstPercent: value } : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger
                                  aria-label={`Item ${idx + 1} GST`}
                                  className="h-10 w-24 bg-white text-xs font-mono font-medium cursor-pointer"
                                >
                                  <SelectValue placeholder="0%" />
                                </SelectTrigger>
                                <SelectContent>
                                  {!GST_RATE_OPTIONS.some(
                                    (slab) => slab === normalizeGstPercent(row.gstPercent),
                                  ) && (
                                    <SelectItem value={String(normalizeGstPercent(row.gstPercent))}>
                                      {normalizeGstPercent(row.gstPercent)}%
                                    </SelectItem>
                                  )}
                                  {GST_RATE_OPTIONS.map((slab) => (
                                    <SelectItem key={slab} value={String(slab)}>
                                      {slab}%
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="py-2.5 px-2">
                              <Select
                                value={row.uom && row.uom !== "—" ? row.uom : "__NONE__"}
                                onValueChange={(value) =>
                                  setIndentRows((rows) =>
                                    rows.map((r) =>
                                      r.id === row.id
                                        ? { ...r, uom: value === "__NONE__" ? "" : value }
                                        : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger
                                  aria-label={`Item ${idx + 1} UOM`}
                                  className="h-10 w-24 bg-white text-xs font-medium cursor-pointer"
                                >
                                  <SelectValue placeholder="UOM" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__NONE__">—</SelectItem>
                                  {hasRowUomOption && (
                                    <SelectItem value={row.uom}>{row.uom}</SelectItem>
                                  )}
                                  {availableUomNames.map((uomName) => (
                                    <SelectItem key={uomName} value={uomName}>
                                      {uomName}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="py-2.5 px-2">
                              <Input
                                ref={(el) => {
                                  rowQtyInputRefs.current[row.id] = el;
                                }}
                                aria-label={`Item ${idx + 1} quantity`}
                                type="number"
                                min="1"
                                step="1"
                                value={row.indentQty}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    itemSearchInputRef.current?.focus();
                                  }
                                }}
                                onChange={(e) =>
                                  setIndentRows((rows) =>
                                    rows.map((r) =>
                                      r.id === row.id ? { ...r, indentQty: e.target.value } : r,
                                    ),
                                  )
                                }
                                className="h-10 w-20 text-center bg-white font-mono tabular-nums"
                                required
                              />
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                              {formatInr(lineAmounts.lineTotal)}
                            </td>
                            <td className="py-2.5 pl-2 pr-4 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remove item ${idx + 1}`}
                                onClick={() => {
                                  setOpenRateHistoryRowId((prev) =>
                                    prev === row.id ? null : prev,
                                  );
                                  setOpenRowItemPopoverId((prev) =>
                                    prev === row.id ? null : prev,
                                  );
                                  setIndentRows((rows) => rows.filter((r) => r.id !== row.id));
                                }}
                                className="size-9 text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards */}
                <div className="md:hidden space-y-3">
                  {indentRows.map((row, idx) => {
                    const hasRowUomOption =
                      row.uom &&
                      row.uom !== "—" &&
                      !availableUomNames.some(
                        (u) => u.toLowerCase() === row.uom.trim().toLowerCase(),
                      );
                    const lineAmounts = calculatePurchaseLineAmounts({
                      qty: row.indentQty,
                      rate: row.rate,
                      gstPercent: row.gstPercent,
                    });
                    const subMeta = [
                      row.code || undefined,
                      row.indentSize && row.indentSize !== "—" ? row.indentSize : undefined,
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <div
                        key={row.id}
                        className="rounded-lg border border-border bg-white p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium text-sm text-foreground break-words">
                              {row.itemName}
                            </p>
                            {subMeta && (
                              <p className="font-mono text-xs text-muted-foreground break-words">
                                {subMeta}
                              </p>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove item ${idx + 1}`}
                            onClick={() => {
                              setOpenRateHistoryRowId((prev) => (prev === row.id ? null : prev));
                              setOpenRowItemPopoverId((prev) => (prev === row.id ? null : prev));
                              setIndentRows((rows) => rows.filter((r) => r.id !== row.id));
                            }}
                            className="size-9 text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-muted-foreground">
                              Rate
                            </label>
                            <Input
                              aria-label={`Mobile Item ${idx + 1} rate`}
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.rate}
                              placeholder="0.00"
                              onChange={(e) =>
                                setIndentRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id ? { ...r, rate: e.target.value } : r,
                                  ),
                                )
                              }
                              className="h-10 w-full bg-white font-mono text-sm tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-muted-foreground">Qty</label>
                            <Input
                              aria-label={`Mobile Item ${idx + 1} quantity`}
                              type="number"
                              min="1"
                              step="1"
                              value={row.indentQty}
                              onChange={(e) =>
                                setIndentRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id ? { ...r, indentQty: e.target.value } : r,
                                  ),
                                )
                              }
                              className="h-10 w-full bg-white font-mono text-sm tabular-nums"
                              required
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-muted-foreground">GST</label>
                            <Select
                              value={String(normalizeGstPercent(row.gstPercent))}
                              onValueChange={(value) =>
                                setIndentRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id ? { ...r, gstPercent: value } : r,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-10 w-full bg-white text-xs font-mono">
                                <SelectValue placeholder="0%" />
                              </SelectTrigger>
                              <SelectContent>
                                {GST_RATE_OPTIONS.map((slab) => (
                                  <SelectItem key={slab} value={String(slab)}>
                                    {slab}%
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-muted-foreground">UOM</label>
                            <Select
                              value={row.uom && row.uom !== "—" ? row.uom : "__NONE__"}
                              onValueChange={(value) =>
                                setIndentRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id
                                      ? { ...r, uom: value === "__NONE__" ? "" : value }
                                      : r,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-10 w-full bg-white text-xs font-medium">
                                <SelectValue placeholder="UOM" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__NONE__">—</SelectItem>
                                {hasRowUomOption && (
                                  <SelectItem value={row.uom}>{row.uom}</SelectItem>
                                )}
                                {availableUomNames.map((uomName) => (
                                  <SelectItem key={uomName} value={uomName}>
                                    {uomName}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-border/60">
                          <span className="text-xs text-muted-foreground">Amount</span>
                          <span className="font-mono font-semibold text-sm text-foreground tabular-nums">
                            {formatInr(lineAmounts.lineTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Order Summary: Subtotal, Total GST, Grand Total */}
            {indentRows.length > 0 && (
              <div className="flex justify-end">
                <div className="w-full sm:w-80 rounded-lg border border-border bg-white p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {formatInr(draftTotals.subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Total GST</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {formatInr(draftTotals.gstAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-primary/10 border border-primary/20 px-3 py-2.5">
                    <span className="font-semibold text-foreground">Grand Total</span>
                    <span className="font-mono text-base font-bold text-primary tabular-nums">
                      {formatInr(draftTotals.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Bottom Action Buttons */}
          <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingOrderId(null);
                setIndentPageOpen(false);
              }}
              className="h-11 px-5 text-sm font-medium cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => savePurchaseOrder("draft")}
              className="h-11 px-5 text-sm font-medium cursor-pointer"
            >
              Save as Draft
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className="h-11 px-6 text-sm font-semibold cursor-pointer"
            >
              <Check className="size-4" aria-hidden="true" />
              {isSaving ? "Saving..." : isEditing ? "Save Purchase Order" : "Create Purchase Order"}
            </Button>
          </div>
        </form>

        {/* Quick Add New Item Dialog */}
        <Dialog open={newItemDialogOpen} onOpenChange={setNewItemDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add New Item</DialogTitle>
              <DialogDescription className="sr-only">
                Add a new item to this Purchase Order.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleConfirmAddNewItem} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="po-new-item-name" className="text-sm font-medium text-foreground">
                  Item Name
                </label>
                <Input
                  id="po-new-item-name"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Enter item name"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="po-new-item-code" className="text-sm font-medium text-foreground">
                    Item Code
                  </label>
                  <Input
                    id="po-new-item-code"
                    value={newItemCode}
                    onChange={(e) => setNewItemCode(e.target.value)}
                    placeholder="ITM-01"
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="po-new-item-size" className="text-sm font-medium text-foreground">
                    Size
                  </label>
                  <Input
                    id="po-new-item-size"
                    value={newItemSize}
                    onChange={(e) => setNewItemSize(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="po-new-item-rate" className="text-sm font-medium text-foreground">
                    Rate (₹)
                  </label>
                  <Input
                    id="po-new-item-rate"
                    type="number"
                    min="0"
                    step="0.01"
                    value={newItemRate}
                    onChange={(e) => setNewItemRate(e.target.value)}
                    placeholder="0.00"
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground block">GST</label>
                  <Select value={newItemGst} onValueChange={setNewItemGst}>
                    <SelectTrigger className="w-full font-mono">
                      <SelectValue placeholder="0%" />
                    </SelectTrigger>
                    <SelectContent>
                      {GST_RATE_OPTIONS.map((slab) => (
                        <SelectItem key={slab} value={String(slab)}>
                          {slab}%
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground block">UOM</label>
                  <Select
                    value={newItemUom || "__NONE__"}
                    onValueChange={(v) => setNewItemUom(v === "__NONE__" ? "" : v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="UOM" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__NONE__">—</SelectItem>
                      {availableUomNames.map((uomName) => (
                        <SelectItem key={uomName} value={uomName}>
                          {uomName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {onQuickCreateItemMaster && (
                <label className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 p-3 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newItemSaveToMaster}
                    onChange={(e) => setNewItemSaveToMaster(e.target.checked)}
                    className="mt-0.5 size-4 rounded border-border accent-primary cursor-pointer"
                  />
                  <span className="text-foreground leading-snug">
                    Save to Item Master (authorized permission)
                  </span>
                </label>
              )}

              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setNewItemDialogOpen(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isCreatingMasterItem} className="cursor-pointer">
                  {isCreatingMasterItem ? "Saving..." : "Add Item"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <PurchaseOrderFormatDialog order={poPreviewOrder} onClose={() => setPoPreviewOrder(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Purchase Order</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onSwitchToReceiving && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToReceiving}
              className="h-12 px-4 text-sm font-medium cursor-pointer"
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              View Purchase Receiving
            </Button>
          )}
          {canCreatePo && (
            <Button
              type="button"
              onClick={openNewIndentPage}
              className="h-12 px-6 text-base font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus aria-hidden="true" className="size-5" />
              Create New Purchase Order
            </Button>
          )}
        </div>
      </header>

      {/* Simple Status Filter + Search */}
      <section
        aria-label="Purchase Order filters"
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar min-w-0 flex-1 py-0.5">
          {(
            [
              {
                value: "Purchase Request Created" as StatusFilter,
                label: `PO Create (${counts.created})`,
              },
              {
                value: "Approved" as StatusFilter,
                label: `Approval (${counts.approved})`,
              },
              {
                value: "Sent to Vendor" as StatusFilter,
                label: `Sending Vendor (${counts.sent})`,
              },
              {
                value: "All" as StatusFilter,
                label: `All Purchase Orders (${purchaseOrders.length})`,
              },
              {
                value: "Completed / Fully Received" as StatusFilter,
                label: `Complete (${counts.completed})`,
              },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.value}
              type="button"
              variant={statusFilter === tab.value ? "default" : "outline"}
              onClick={() => setStatusFilter(tab.value)}
              className="h-10 px-4 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 lg:w-72 shrink-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by PO no, vendor, or item..."
            className="h-10 pl-10 text-sm"
          />
        </div>
      </section>

      {/* Purchase Orders List */}
      <section aria-label="Purchase Orders list" className="space-y-2.5">
        {filteredOrders.map((order) => {
          const meta = STATUS_META[order.status];
          const lockState = getPurchaseRequestLockState(order, goodsReceipts, saleOrders);
          const isSendingThis = sendingOrderId === order.id;
          const isExpanded = expandedOrderIds.has(order.id);
          const orderTotals = calculatePurchaseOrderTotals(order.items);
          const totalQty = orderTotals.totalQty;

          return (
            <article
              key={order.id}
              className="rounded-lg border border-border bg-card shadow-2xs transition-all hover:border-border/80"
            >
              {/* Single-line Compact Header */}
              <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3">
                {/* Left group: PI Number, Vendor Name, Status & Lock badges */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                  <span className="font-mono text-sm font-bold text-foreground shrink-0">
                    {order.poNumber}
                  </span>
                  <span className="text-muted-foreground/40 hidden sm:inline select-none">·</span>
                  <h2 className="text-sm font-semibold text-foreground truncate max-w-[180px] sm:max-w-[240px]">
                    {order.supplierName}
                  </h2>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold shrink-0 ${meta.badgeClass}`}
                  >
                    {getProcurementStatusLabel(order.status)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                      lockState.isEditable
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-emerald-200 bg-emerald-50 text-emerald-800"
                    }`}
                    title={lockState.reason}
                  >
                    {lockState.isEditable ? (
                      <LockOpen className="size-3" aria-hidden="true" />
                    ) : (
                      <Lock className="size-3" aria-hidden="true" />
                    )}
                    {lockState.badgeLabel}
                  </span>
                  {orderTotals.grandTotal > 0 && (
                    <span className="font-mono text-xs font-semibold text-foreground shrink-0 tabular-nums">
                      {formatInr(orderTotals.grandTotal)}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground hidden lg:inline">
                    {order.date}
                  </span>
                </div>

                {/* Right group: PO View + Edit PO + Approve / Send to Vendor + Reopen + See more */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPoPreviewOrder(order)}
                    aria-label={`Open PO Format View for ${order.poNumber}`}
                    className="h-8 px-2.5 text-xs font-medium cursor-pointer flex items-center gap-1.5"
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    PO View
                  </Button>
                  {lockState.isEditable && canEditPo && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => openEditIndentPage(order)}
                      aria-label={`Edit PO ${order.poNumber}`}
                      className="h-8 px-2.5 text-xs font-medium cursor-pointer flex items-center gap-1.5"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      Edit PO
                    </Button>
                  )}

                  {order.status === "Purchase Request Created" && canApprovePo && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => onApproveOrder(order.id)}
                      className="h-8 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      Approve
                    </Button>
                  )}

                  {(order.status === "Approved" || order.status === "Sent to Vendor") && (
                    <Button
                      type="button"
                      size="sm"
                      variant={order.status === "Sent to Vendor" ? "outline" : "default"}
                      disabled={isSendingThis || isSaving}
                      onClick={() => handleSendToVendorClick(order)}
                      className="h-8 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                    >
                      <MessageCircle className="size-3.5" aria-hidden="true" />
                      {isSendingThis ? "Sending..." : "Send to Vendor"}
                    </Button>
                  )}

                  {lockState.canReopen && canApprovePo && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => {
                        setReopenRoleConfirmed(false);
                        setReopenTargetOrder(order);
                      }}
                      aria-label={`Reopen ${order.poNumber}`}
                      title="Reopen approved PO for editing (Authorized Role)"
                      className="h-8 px-2.5 text-xs font-medium text-amber-800 border-amber-300 bg-amber-50/70 hover:bg-amber-100 cursor-pointer flex items-center gap-1"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      Reopen
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleOrderExpanded(order.id)}
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? `Hide items for ${order.poNumber}`
                        : `See items for ${order.poNumber}`
                    }
                    className="h-8 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer flex items-center gap-1.5"
                  >
                    <span>{isExpanded ? "Hide" : "See more"}</span>
                    <span className="text-[11px] font-mono text-muted-foreground/80">
                      ({order.items.length})
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>

              {/* Collapsible Itemized Details (Hidden by default) */}
              {isExpanded && (
                <div className="border-t border-border/80 bg-muted/10 p-4 sm:px-5 sm:py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Itemized Items ({order.items.length}{" "}
                      {order.items.length === 1 ? "item" : "items"})
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono font-medium">
                      <span>Total Qty: {totalQty}</span>
                      <span>Subtotal: {formatInr(orderTotals.subtotal)}</span>
                      <span>GST: {formatInr(orderTotals.gstAmount)}</span>
                      <span className="font-bold text-primary">
                        Grand Total: {formatInr(orderTotals.grandTotal)}
                      </span>
                    </div>
                  </div>
                  <div className="hidden md:block overflow-x-auto rounded-md border border-border bg-card">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 w-28">Code</th>
                          <th className="py-2.5 px-3 w-32">Size / Unit</th>
                          <th className="py-2.5 px-3 text-right w-24">Rate</th>
                          <th className="py-2.5 px-3 text-right w-20">GST</th>
                          <th className="py-2.5 px-3 w-24">Unit/UOM</th>
                          <th className="py-2.5 px-3 text-right w-20">Quantity</th>
                          <th className="py-2.5 pl-3 pr-4 text-right w-28">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {order.items.map((item, idx) => {
                          const qty = item.indentQty ?? item.expectedQty;
                          const sizeText = item.indentSize || "—";
                          const uomText = item.uom || "—";
                          const calc = calculatePurchaseLineAmounts({
                            qty,
                            rate: item.rate ?? 0,
                            gstPercent: item.gstPercent ?? 0,
                          });
                          return (
                            <tr key={item.id} className="text-xs">
                              <td className="py-2.5 pl-3 pr-2 font-mono text-muted-foreground tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-foreground">
                                {item.itemName}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-muted-foreground">
                                {item.code}
                              </td>
                              <td className="py-2.5 px-3 text-muted-foreground">{sizeText}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-foreground">
                                {item.rate !== undefined && Number.isFinite(item.rate)
                                  ? formatInr(item.rate)
                                  : "—"}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted-foreground">
                                {calc.gstPercent}%
                              </td>
                              <td className="py-2.5 px-3 text-muted-foreground">{uomText}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                                {qty}
                              </td>
                              <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums text-foreground">
                                {formatInr(calc.lineTotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Itemized Cards */}
                  <div className="md:hidden divide-y divide-border rounded-md border border-border bg-card">
                    {order.items.map((item, idx) => {
                      const qty = item.indentQty ?? item.expectedQty;
                      const calc = calculatePurchaseLineAmounts({
                        qty,
                        rate: item.rate ?? 0,
                        gstPercent: item.gstPercent ?? 0,
                      });
                      return (
                        <div key={item.id} className="p-3 space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground break-words">
                                {idx + 1}. {item.itemName}
                              </p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {item.code}
                                {item.indentSize && item.indentSize !== "—"
                                  ? ` · ${item.indentSize}`
                                  : ""}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-foreground shrink-0 tabular-nums">
                              {formatInr(calc.lineTotal)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground pt-1 border-t border-border/50">
                            <span>
                              Qty: {qty} {item.uom || ""}
                            </span>
                            <span>
                              Rate:{" "}
                              {item.rate !== undefined && Number.isFinite(item.rate)
                                ? formatInr(item.rate)
                                : "—"}{" "}
                              · GST {calc.gstPercent}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filteredOrders.length === 0 && (
          <div className="rounded-lg border border-border bg-card px-6 py-12 text-center space-y-4">
            <ClipboardCheck
              aria-hidden="true"
              className="mx-auto size-10 text-muted-foreground/60"
            />
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                {purchaseOrders.length === 0
                  ? "No Purchase Orders created yet"
                  : statusFilter === "Purchase Request Created" && !searchQuery.trim()
                    ? "No pending Purchase Orders in PO Create"
                    : "No matching Purchase Orders"}
              </p>
            </div>
            {canCreatePo && (
              <Button
                type="button"
                onClick={openNewIndentPage}
                className="h-11 px-5 text-sm font-semibold cursor-pointer"
              >
                <Plus aria-hidden="true" className="size-4" />
                {purchaseOrders.length === 0
                  ? "Create First Purchase Order"
                  : "Create New Purchase Order"}
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Authorized Role Confirmation Dialog to Reopen an Approved PO */}
      <Dialog
        open={Boolean(reopenTargetOrder)}
        onOpenChange={(open) => {
          if (!open) {
            setReopenTargetOrder(null);
            setReopenRoleConfirmed(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reopen Approved Purchase Order</DialogTitle>
            <DialogDescription className="sr-only">
              Reopen {reopenTargetOrder?.poNumber} for editing.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={reopenRoleConfirmed}
                onChange={(e) => setReopenRoleConfirmed(e.target.checked)}
                className="mt-0.5 size-4 rounded border-border accent-primary cursor-pointer"
              />
              <span className="text-foreground leading-snug">
                Confirm Manager / Admin authorization to reopen{" "}
                <strong className="font-mono">{reopenTargetOrder?.poNumber}</strong>
              </span>
            </label>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReopenTargetOrder(null);
                setReopenRoleConfirmed(false);
              }}
              className="cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!reopenRoleConfirmed || isSaving}
              onClick={async () => {
                if (!reopenTargetOrder) return;
                const ok = await onReopenOrder(reopenTargetOrder.id, reopenRoleConfirmed);
                if (ok) {
                  setReopenTargetOrder(null);
                  setReopenRoleConfirmed(false);
                }
              }}
              className="cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {isSaving ? "Reopening..." : "Confirm & Reopen PO"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PurchaseOrderFormatDialog order={poPreviewOrder} onClose={() => setPoPreviewOrder(null)} />

      {/* Save Vendor WhatsApp Number Dialog when Party Master has no phone */}
      <Dialog
        open={Boolean(whatsappPromptOrder)}
        onOpenChange={(open) => {
          if (!open && !isSavingVendorPhone) {
            setWhatsappPromptOrder(null);
            setWhatsappPhoneInput("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleSavePhoneAndOpenWhatsApp} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Vendor WhatsApp Number</DialogTitle>
              <DialogDescription className="sr-only">
                Save phone number for {whatsappPromptOrder?.supplierName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-whatsapp-phone"
                className="block text-sm font-medium text-foreground"
              >
                Phone / WhatsApp Number
              </label>
              <div className="relative">
                <Phone
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="vendor-whatsapp-phone"
                  type="tel"
                  value={whatsappPhoneInput}
                  onChange={(e) => setWhatsappPhoneInput(e.target.value)}
                  placeholder="e.g. 9876543210 or +91 9876543210"
                  autoFocus
                  className="h-10 pl-9 font-mono"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSavingVendorPhone}
                onClick={() => {
                  setWhatsappPromptOrder(null);
                  setWhatsappPhoneInput("");
                }}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSavingVendorPhone || isSaving}
                className="cursor-pointer flex items-center gap-1.5"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {isSavingVendorPhone ? "Saving..." : "Save & Open WhatsApp"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

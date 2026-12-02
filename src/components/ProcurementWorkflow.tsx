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
  FileDown,
  History,
  Lock,
  LockOpen,
  Minus,
  Pencil,
  Plus,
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
import { getPurchaseRequestLockState } from "@/utils/procurement-lock";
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
  return `PI-${maxNum + 1}`;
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

  doc.setFontSize(13);
  doc.text("PURCHASE REQUEST (PI)", pageWidth - margin, y, { align: "right" });

  y += 4;
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);

  // Purchase Request Metadata Box
  y += 8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, "FD");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("PI Number", margin + 5, y + 7);
  doc.text("Purchase Request Date", margin + 56, y + 7);
  doc.text("Vendor / Supplier", margin + 108, y + 7);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(order.poNumber || "PI", margin + 5, y + 14);
  doc.text(order.date || "Today", margin + 56, y + 14);

  const vendorLines = doc.splitTextToSize(order.supplierName || "Vendor", contentWidth - 113);
  doc.text(vendorLines[0] ?? order.supplierName, margin + 108, y + 14);
  if (vendorLines[1]) {
    doc.setFontSize(9.5);
    doc.text(vendorLines[1], margin + 108, y + 19.5);
  }

  // Table Header
  y += 33;
  const colX = {
    num: margin,
    code: margin + 12,
    name: margin + 40,
    size: margin + 125,
    qty: pageWidth - margin,
  };

  function drawTableHeader(topY: number) {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, topY, contentWidth, 9, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text("#", colX.num + 3, topY + 6);
    doc.text("Code", colX.code + 2, topY + 6);
    doc.text("Item Description", colX.name + 2, topY + 6);
    doc.text("Size / Unit", colX.size + 2, topY + 6);
    doc.text("Quantity", colX.qty - 3, topY + 6, { align: "right" });
  }

  drawTableHeader(y);
  y += 9;

  // Table Rows
  let totalQty = 0;
  order.items.forEach((item, index) => {
    const qty = Number(item.indentQty ?? item.expectedQty ?? 0);
    totalQty += qty;

    const itemNameText = item.itemName || "Unnamed Item";
    const wrappedName = doc.splitTextToSize(itemNameText, 82) as string[];
    const sizeText = item.indentSize || item.uom || "—";
    const rowHeight = Math.max(9, wrappedName.length * 4.8 + 4);

    if (y + rowHeight > pageHeight - 34) {
      doc.addPage();
      y = 20;
      drawTableHeader(y);
      y += 9;
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, rowHeight, "S");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), colX.num + 3, y + 6);

    doc.setFont("courier", "normal");
    doc.setFontSize(9);
    doc.text(item.code || "ITM", colX.code + 2, y + 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(wrappedName, colX.name + 2, y + 5.8);

    doc.text(String(sizeText).slice(0, 22), colX.size + 2, y + 6);

    doc.setFont("helvetica", "bold");
    doc.text(String(qty), colX.qty - 3, y + 6, { align: "right" });

    y += rowHeight;
  });

  // Total Bar
  if (y + 28 > pageHeight - 20) {
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentWidth, 10, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Line Items: ${order.items.length}`, margin + 4, y + 6.5);
  doc.text(`Total Quantity: ${totalQty}`, colX.qty - 3, y + 6.5, { align: "right" });

  // Footer & Signature
  const footerY = Math.max(y + 28, pageHeight - 28);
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
    })} · Purchase Request (PI)`,
    margin,
    footerY + 5,
  );
  doc.text("Authorized Signatory", pageWidth - margin, footerY + 5, { align: "right" });

  const safeFileSlug = (order.poNumber || "PI").replace(/[^a-zA-Z0-9_-]+/g, "-");
  doc.save(`Purchase-Request-${safeFileSlug}.pdf`);
}

type IndentDraftRow = {
  id: string;
  masterId: string;
  itemName: string;
  code: string;
  indentSize: string;
  rate: string;
  uom: string;
  indentQty: string;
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
  }) => Promise<boolean>;
  onUpdateIndent: (
    orderId: string,
    payload: {
      supplierName: string;
      date: string;
      items: POItem[];
    },
  ) => Promise<boolean>;
  onApproveOrder: (orderId: string) => Promise<boolean>;
  onReopenOrder: (orderId: string, authorizedByRole: boolean) => Promise<boolean>;
  onSendToVendor: (orderId: string) => Promise<boolean>;
  onSwitchToReceiving?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("Purchase Request Created");
  const [searchQuery, setSearchQuery] = useState("");
  const [sendingOrderId, setSendingOrderId] = useState<string | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  // Reopen authorization dialog
  const [reopenTargetOrder, setReopenTargetOrder] = useState<PurchaseOrder | null>(null);
  const [reopenRoleConfirmed, setReopenRoleConfirmed] = useState(false);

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

  // Full-page Create / Edit Indent view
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
  const [openRateHistoryRowId, setOpenRateHistoryRowId] = useState<string | null>(null);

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

  function addMasterItemToIndent(item: ItemMasterOption) {
    const existingRow = indentRows.find(
      (r) => r.masterId === item.id || (item.code && r.code === item.code),
    );
    if (existingRow) {
      const nextQty = Math.max(1, (Number(existingRow.indentQty) || 0) + 1);
      setIndentRows((rows) =>
        rows.map((r) => (r.id === existingRow.id ? { ...r, indentQty: String(nextQty) } : r)),
      );
      toast.success(`Increased ${item.name} quantity to ${nextQty}.`);
    } else {
      setIndentRows((rows) => [
        ...rows,
        {
          id: globalThis.crypto.randomUUID(),
          masterId: item.id,
          itemName: item.name,
          code: item.code,
          indentSize: item.size || "—",
          rate: item.rate !== undefined && Number.isFinite(item.rate) ? String(item.rate) : "",
          uom: item.uom || "",
          indentQty: "1",
        },
      ]);
      toast.success(`Added ${item.name} to request.`);
    }
    setItemPickerSearch("");
    setItemPickerOpen(false);
  }

  function addCustomItemByName(name: string) {
    const cleanName = name.trim();
    if (!cleanName) return;
    const existingRow = indentRows.find(
      (r) => r.itemName.toLowerCase() === cleanName.toLowerCase(),
    );
    if (existingRow) {
      const nextQty = Math.max(1, (Number(existingRow.indentQty) || 0) + 1);
      setIndentRows((rows) =>
        rows.map((r) => (r.id === existingRow.id ? { ...r, indentQty: String(nextQty) } : r)),
      );
      toast.success(`Increased ${cleanName} quantity to ${nextQty}.`);
    } else {
      setIndentRows((rows) => [
        ...rows,
        {
          id: globalThis.crypto.randomUUID(),
          masterId: "",
          itemName: cleanName,
          code: `ITM-${Math.floor(100 + Math.random() * 900)}`,
          indentSize: "—",
          rate: "",
          uom: "",
          indentQty: "1",
        },
      ]);
      toast.success(`Added ${cleanName} to request.`);
    }
    setItemPickerSearch("");
    setItemPickerOpen(false);
  }

  function openNewIndentPage() {
    setEditingOrderId(null);
    setIndentNumber(getNextPurchaseRequestNumber(purchaseOrders));
    setIndentSupplier("");
    setIndentDate(todayIso());
    setIndentRows([]);
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setOpenRateHistoryRowId(null);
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
          uom: item.uom || matchedMaster?.uom || "",
          indentQty: String(Math.max(1, Number(item.indentQty ?? item.expectedQty ?? 1))),
        };
      }),
    );
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setOpenRateHistoryRowId(null);
    setIndentPageOpen(true);
  }

  function adjustRowQty(rowId: string, delta: number) {
    setIndentRows((rows) =>
      rows.map((r) => {
        if (r.id !== rowId) return r;
        const current = Math.max(1, Number(r.indentQty) || 1);
        const next = Math.max(1, current + delta);
        return { ...r, indentQty: String(next) };
      }),
    );
  }

  async function submitIndentForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanSupplier = indentSupplier.trim();
    const cleanNumber = indentNumber.trim();
    if (!cleanSupplier) {
      toast.error("Please search and select a vendor.");
      return;
    }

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
          return;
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
      });
    }

    if (parsedItems.length === 0) {
      toast.error("Please add at least one item with a quantity greater than 0.");
      return;
    }

    if (editingOrderId) {
      const ok = await onUpdateIndent(editingOrderId, {
        supplierName: cleanSupplier,
        date: formatDisplayDate(indentDate),
        items: parsedItems,
      });
      if (ok) {
        setEditingOrderId(null);
        setIndentPageOpen(false);
      }
      return;
    }

    const finalPiNumber = cleanNumber || getNextPurchaseRequestNumber(purchaseOrders);
    const ok = await onCreateIndent({
      indentNumber: finalPiNumber,
      supplierName: cleanSupplier,
      date: formatDisplayDate(indentDate),
      items: parsedItems,
    });
    if (ok) {
      setIndentPageOpen(false);
      setStatusFilter("Purchase Request Created");
    }
  }

  async function handleSendToVendorClick(order: PurchaseOrder) {
    try {
      generatePurchaseRequestPdf(order);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not generate PDF.";
      toast.error(`PDF generation failed: ${message}`);
      return;
    }

    if (order.status === "Sent to Vendor") {
      toast.success(`Purchase Request (PI) PDF downloaded for ${order.poNumber}.`);
      return;
    }

    setSendingOrderId(order.id);
    try {
      await onSendToVendor(order.id);
    } finally {
      setSendingOrderId(null);
    }
  }

  if (indentPageOpen) {
    const trimmedVendorSearch = vendorSearch.trim();
    const hasExactVendorMatch = supplierOptions.some(
      (s) => s.name.toLowerCase() === trimmedVendorSearch.toLowerCase(),
    );
    const trimmedItemSearch = itemPickerSearch.trim();
    const hasExactItemMatch = itemOptions.some(
      (i) => i.name.toLowerCase() === trimmedItemSearch.toLowerCase(),
    );
    const isEditing = Boolean(editingOrderId);

    return (
      <div className="space-y-6">
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditingOrderId(null);
                setIndentPageOpen(false);
              }}
              className="-ml-3 h-9 px-3 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Procurement
            </Button>
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Workspace / Procurement / Purchase Request (PI)
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
                {isEditing
                  ? `Edit Purchase Request (${indentNumber})`
                  : "Create New Purchase Request"}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {isEditing
                  ? "Update vendor, date, line items, or quantities while this Purchase Request is Pending Approval."
                  : "Create a Purchase Request (PI) for your vendor. Once approved, line items and quantities are locked."}
              </p>
            </div>
          </div>
        </header>

        <form onSubmit={submitIndentForm} className="space-y-6">
          {/* Section 1: Purchase Request (PI) & Vendor Details */}
          <section
            aria-label="Purchase Request details"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">
                1. Purchase Request (PI) & Vendor Details
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                PI number is generated automatically. Search and select a vendor from your contacts.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-12">
              <div className="space-y-1.5 md:col-span-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="indent-number" className="text-sm font-medium text-foreground">
                    PI Number
                  </label>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Auto-generated
                  </span>
                </div>
                <Input
                  id="indent-number"
                  value={indentNumber}
                  readOnly
                  aria-readonly="true"
                  className="h-11 bg-muted/40 font-mono font-semibold text-foreground cursor-default"
                />
              </div>

              <div className="space-y-1.5 md:col-span-6">
                <label htmlFor="indent-vendor" className="text-sm font-medium text-foreground">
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
                      className="h-11 w-full justify-between bg-background px-3.5 font-normal cursor-pointer"
                    >
                      {indentSupplier ? (
                        <span className="flex items-center gap-2 truncate text-foreground font-medium">
                          <span className="truncate">{indentSupplier}</span>
                          {selectedVendorOption && (
                            <span className="font-mono text-xs text-muted-foreground">
                              ({selectedVendorOption.code})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Search and select a vendor...</span>
                      )}
                      <ChevronsUpDown
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-(--radix-popover-trigger-width) min-w-[260px] p-0"
                  >
                    <Command shouldFilter={false}>
                      <CommandInput
                        value={vendorSearch}
                        onValueChange={setVendorSearch}
                        placeholder="Search vendor by name or code..."
                      />
                      <CommandList>
                        {filteredVendors.length === 0 && !trimmedVendorSearch && (
                          <CommandEmpty>
                            No vendors found. Type a name above or add Vendors in Party Masters.
                          </CommandEmpty>
                        )}
                        {filteredVendors.length > 0 && (
                          <CommandGroup heading="Vendors">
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
                          <CommandGroup heading="Custom Vendor">
                            <CommandItem
                              value={`custom-${trimmedVendorSearch}`}
                              onSelect={() => {
                                setIndentSupplier(trimmedVendorSearch);
                                setVendorSearch("");
                                setVendorPopoverOpen(false);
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
              </div>

              <div className="space-y-1.5 md:col-span-3">
                <label htmlFor="indent-date" className="text-sm font-medium text-foreground">
                  Purchase Request Date
                </label>
                <Input
                  id="indent-date"
                  type="date"
                  value={indentDate}
                  onChange={(e) => setIndentDate(e.target.value)}
                  className="h-11 bg-background"
                  required
                />
              </div>
            </div>
          </section>

          {/* Section 2: Simplified Item Selection */}
          <section
            aria-label="Purchase Request items"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">2. Select Items</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Search and pick items from your Masters, or type an item name to add.
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-muted-foreground tabular-nums">
                {indentRows.length} {indentRows.length === 1 ? "item" : "items"} in list
              </span>
            </div>

            {/* Direct item search input with dropdown right below */}
            <div className="relative w-full" ref={itemPickerContainerRef}>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="text"
                  value={itemPickerSearch}
                  onChange={(e) => {
                    setItemPickerSearch(e.target.value);
                    setItemPickerOpen(true);
                  }}
                  onFocus={() => setItemPickerOpen(true)}
                  onClick={() => setItemPickerOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (filteredMasterItems.length > 0) {
                        addMasterItemToIndent(filteredMasterItems[0]);
                      } else if (trimmedItemSearch) {
                        addCustomItemByName(trimmedItemSearch);
                      }
                    } else if (e.key === "Escape") {
                      setItemPickerOpen(false);
                    }
                  }}
                  placeholder="Search item from Masters by name or code, or type a new item name..."
                  className="h-11 pl-10 pr-10 text-sm bg-background font-normal"
                />
                {itemPickerSearch && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setItemPickerSearch("");
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {itemPickerOpen && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1.5 shadow-xl text-card-foreground">
                  {trimmedItemSearch && !hasExactItemMatch && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => addCustomItemByName(trimmedItemSearch)}
                      className="flex items-center justify-between gap-2 rounded-md px-3 py-2.5 text-sm text-primary hover:bg-primary/10 cursor-pointer border border-primary/20 bg-primary/5 mb-1.5 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className="font-semibold truncate">
                          Add &ldquo;{trimmedItemSearch}&rdquo; as new item
                        </span>
                      </div>
                      <span className="text-[11px] font-medium bg-primary/10 text-primary px-2 py-0.5 rounded shrink-0">
                        New Item
                      </span>
                    </div>
                  )}

                  {filteredMasterItems.length > 0 && (
                    <div>
                      <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Items in Masters ({filteredMasterItems.length})
                      </p>
                      <div className="divide-y divide-border/40">
                        {filteredMasterItems.map((item) => {
                          const alreadyAdded = indentRows.some(
                            (r) => r.masterId === item.id || (item.code && r.code === item.code),
                          );
                          const sizeOrUom = item.size || item.uom;
                          return (
                            <div
                              key={item.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => addMasterItemToIndent(item)}
                              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md hover:bg-accent cursor-pointer transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-foreground text-sm">
                                  {item.name}
                                </p>
                                <p className="text-xs text-muted-foreground font-mono">
                                  {item.code}
                                  {sizeOrUom ? ` · ${sizeOrUom}` : ""}
                                  {item.rate !== undefined ? ` · ₹${item.rate}` : ""}
                                </p>
                              </div>
                              {alreadyAdded ? (
                                <span className="inline-flex items-center gap-1 rounded bg-success/10 px-2.5 py-1 text-xs font-semibold text-success shrink-0">
                                  <Check className="size-3.5" aria-hidden="true" />
                                  Added (+1)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded border border-primary/20 bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary shrink-0 hover:bg-primary hover:text-primary-foreground transition-colors">
                                  <Plus className="size-3.5" aria-hidden="true" />
                                  Select Item
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filteredMasterItems.length === 0 && !trimmedItemSearch && (
                    <div className="px-4 py-8 text-center space-y-1">
                      <p className="text-sm font-medium text-foreground">No items in Masters yet</p>
                      <p className="text-xs text-muted-foreground">
                        Type an item name above to add it directly to this Purchase Request.
                      </p>
                    </div>
                  )}

                  {filteredMasterItems.length === 0 && trimmedItemSearch && (
                    <div className="px-3.5 py-3 text-xs text-muted-foreground bg-muted/20 rounded-md mt-1 text-center">
                      No items matching &ldquo;{trimmedItemSearch}&rdquo; in Masters. Click above to
                      add it as a new item.
                    </div>
                  )}
                </div>
              )}
            </div>

            {indentRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-foreground">No items selected yet</p>
                <p className="text-xs text-muted-foreground">
                  Use the search bar above to search and pick items from your Masters, or type an
                  item name.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/40 border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="py-3 pl-4 pr-2 font-medium w-10">#</th>
                      <th className="py-3 px-3 font-medium min-w-[200px]">Item Description</th>
                      <th className="py-3 px-3 font-medium w-36">Size / Unit</th>
                      <th className="py-3 px-3 font-medium w-36">Rate</th>
                      <th className="py-3 px-3 font-medium w-36">Unit/UOM</th>
                      <th className="py-3 px-3 font-medium w-44">Quantity</th>
                      <th className="py-3 pl-2 pr-4 font-medium w-14 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-background">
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

                      return (
                        <tr key={row.id}>
                          <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3">
                            <div className="space-y-0.5">
                              <p className="font-semibold text-foreground text-sm">
                                {row.itemName}
                              </p>
                              {row.code && (
                                <p className="font-mono text-xs text-muted-foreground">
                                  Code: {row.code}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-sm text-foreground">
                            {row.indentSize && row.indentSize !== "—" ? row.indentSize : "—"}
                          </td>
                          <td className="py-3 px-3">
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
                                <div className="relative" data-rate-row-id={row.id}>
                                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">
                                    ₹
                                  </span>
                                  <Input
                                    aria-label={`Item ${idx + 1} rate`}
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={row.rate}
                                    placeholder="0.00"
                                    title="Click to view recent purchase rates"
                                    onFocus={() => setOpenRateHistoryRowId(row.id)}
                                    onClick={() => setOpenRateHistoryRowId(row.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        setOpenRateHistoryRowId(null);
                                      }
                                    }}
                                    onChange={(e) =>
                                      setIndentRows((rows) =>
                                        rows.map((r) =>
                                          r.id === row.id ? { ...r, rate: e.target.value } : r,
                                        ),
                                      )
                                    }
                                    className="h-9 w-28 pl-6 pr-2 bg-background font-mono text-right tabular-nums cursor-pointer"
                                  />
                                </div>
                              </PopoverAnchor>
                              <PopoverContent
                                side="bottom"
                                align="start"
                                sideOffset={6}
                                onOpenAutoFocus={(e) => e.preventDefault()}
                                onInteractOutside={(e) => {
                                  const target = e.target as HTMLElement | null;
                                  if (target?.closest(`[data-rate-row-id="${row.id}"]`)) {
                                    e.preventDefault();
                                  }
                                }}
                                className="w-80 p-0 bg-card border-border shadow-lg"
                              >
                                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-3.5 py-2.5">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                      <History
                                        className="size-3.5 shrink-0 text-primary"
                                        aria-hidden="true"
                                      />
                                      <span>Purchase Rate History</span>
                                    </div>
                                    <p className="truncate text-[11px] text-muted-foreground mt-0.5">
                                      {row.itemName}
                                      {row.code ? ` · ${row.code}` : ""}
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Close rate history"
                                    onClick={() => setOpenRateHistoryRowId(null)}
                                    className="size-6 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    <X className="size-3.5" aria-hidden="true" />
                                  </Button>
                                </div>

                                <div className="max-h-48 overflow-y-auto p-1.5">
                                  {rateHistory.entries.length > 0 ? (
                                    <div className="divide-y divide-border/50">
                                      {rateHistory.entries.map((entry) => (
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
                                          className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent cursor-pointer"
                                        >
                                          <div className="min-w-0">
                                            <p className="truncate text-xs font-semibold text-foreground">
                                              {entry.supplierName}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                              {entry.date}
                                              <span aria-hidden="true"> · </span>
                                              <span className="font-mono">{entry.piNumber}</span>
                                            </p>
                                          </div>
                                          <div className="shrink-0 text-right">
                                            <p className="font-mono text-xs font-semibold text-foreground tabular-nums">
                                              ₹{entry.rate.toFixed(2)}
                                            </p>
                                            {entry.uom && (
                                              <p className="text-[10px] text-muted-foreground">
                                                / {entry.uom}
                                              </p>
                                            )}
                                          </div>
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                                      No previous purchase rates recorded for this item yet.
                                    </div>
                                  )}
                                </div>

                                {rateHistory.masterRate !== undefined && (
                                  <div className="border-t border-border bg-muted/20 px-2.5 py-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIndentRows((rows) =>
                                          rows.map((r) =>
                                            r.id === row.id
                                              ? { ...r, rate: String(rateHistory.masterRate) }
                                              : r,
                                          ),
                                        );
                                        setOpenRateHistoryRowId(null);
                                      }}
                                      className="flex w-full items-center justify-between rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
                                    >
                                      <span>Item Master Rate</span>
                                      <span className="font-mono font-semibold text-foreground tabular-nums">
                                        ₹{rateHistory.masterRate.toFixed(2)}
                                      </span>
                                    </button>
                                  </div>
                                )}
                              </PopoverContent>
                            </Popover>
                          </td>
                          <td className="py-3 px-3">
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
                                aria-label={`Item ${idx + 1} unit of measurement`}
                                className="h-9 w-32 bg-background text-xs font-medium cursor-pointer"
                              >
                                <SelectValue placeholder="Select UOM" />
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
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={`Decrease quantity for item ${idx + 1}`}
                                onClick={() => adjustRowQty(row.id, -1)}
                                className="size-9 shrink-0 cursor-pointer"
                              >
                                <Minus className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Input
                                aria-label={`Item ${idx + 1} quantity`}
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
                                className="h-9 w-20 text-center bg-background font-mono tabular-nums"
                                required
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={`Increase quantity for item ${idx + 1}`}
                                onClick={() => adjustRowQty(row.id, 1)}
                                className="size-9 shrink-0 cursor-pointer"
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove item ${idx + 1}`}
                              onClick={() => {
                                setOpenRateHistoryRowId((prev) => (prev === row.id ? null : prev));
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
            )}
          </section>

          <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingOrderId(null);
                setIndentPageOpen(false);
              }}
              className="h-11 px-6 text-sm font-medium cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className="h-11 px-7 text-sm font-semibold cursor-pointer"
            >
              <Check className="size-4" aria-hidden="true" />
              {isSaving ? "Saving..." : isEditing ? "Save Changes" : "Create Purchase Request"}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Workspace / Procurement</p>
          <h1 className="mt-2 text-3xl font-semibold leading-tight text-foreground">
            Purchase Request
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Create a Purchase Request (PI) with your required items and click &ldquo;Send to
            Vendor&rdquo; to immediately generate its PDF printout.
          </p>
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
          <Button
            type="button"
            onClick={openNewIndentPage}
            className="h-12 px-6 text-base font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus aria-hidden="true" className="size-5" />
            Create New Purchase Request
          </Button>
        </div>
      </header>

      {/* Simple Status Filter + Search */}
      <section
        aria-label="Purchase Request filters"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                value: "Purchase Request Created" as StatusFilter,
                label: `PI Create (${counts.created})`,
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
                label: `All Purchase Requests (${purchaseOrders.length})`,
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
              className="h-10 px-4 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by PI no, vendor, or item..."
            className="h-10 pl-10 text-sm"
          />
        </div>
      </section>

      {/* Purchase Requests List */}
      <section aria-label="Purchase Requests list" className="space-y-2.5">
        {filteredOrders.map((order) => {
          const meta = STATUS_META[order.status];
          const lockState = getPurchaseRequestLockState(order, goodsReceipts, saleOrders);
          const isSendingThis = sendingOrderId === order.id;
          const isExpanded = expandedOrderIds.has(order.id);
          const totalQty = order.items.reduce(
            (sum, item) => sum + (item.indentQty ?? item.expectedQty ?? 0),
            0,
          );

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
                    {order.status}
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
                  <span className="text-xs text-muted-foreground hidden lg:inline">
                    {order.date}
                  </span>
                </div>

                {/* Right group: Edit / Lock + Approve / Send to Vendor + Reopen + See more */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                  {lockState.isEditable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => openEditIndentPage(order)}
                      aria-label={`Edit PR ${order.poNumber}`}
                      className="h-8 px-2.5 text-xs font-medium cursor-pointer flex items-center gap-1.5"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      Edit PR
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      aria-label={`Editing locked for ${order.poNumber}`}
                      title={lockState.reason}
                      className="h-8 px-2.5 text-xs font-medium opacity-60 cursor-not-allowed flex items-center gap-1.5"
                    >
                      <Lock className="size-3" aria-hidden="true" />
                      Locked
                    </Button>
                  )}

                  {order.status === "Purchase Request Created" && (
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
                      className="h-8 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <FileDown className="size-3.5" aria-hidden="true" />
                      {isSendingThis ? "Generating PDF..." : "Send to Vendor"}
                    </Button>
                  )}

                  {lockState.canReopen && (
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
                      title="Reopen approved PR for editing (Authorized Role)"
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
                  {!lockState.isEditable && (
                    <div className="rounded-md border border-border bg-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <Lock className="size-3.5 text-emerald-700" aria-hidden="true" />
                        {lockState.reason}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Itemized Items ({order.items.length}{" "}
                      {order.items.length === 1 ? "item" : "items"})
                    </span>
                    <span className="font-mono font-medium">Total Qty: {totalQty}</span>
                  </div>
                  <div className="overflow-x-auto rounded-md border border-border bg-card">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 w-28">Code</th>
                          <th className="py-2.5 px-3 w-36">Size / Unit</th>
                          <th className="py-2.5 px-3 text-right w-24">Rate</th>
                          <th className="py-2.5 px-3 w-28">Unit/UOM</th>
                          <th className="py-2.5 pl-3 pr-4 text-right w-24">Quantity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {order.items.map((item, idx) => {
                          const qty = item.indentQty ?? item.expectedQty;
                          const sizeText = item.indentSize || "—";
                          const uomText = item.uom || "—";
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
                                  ? `₹${item.rate.toFixed(2)}`
                                  : "—"}
                              </td>
                              <td className="py-2.5 px-3 text-muted-foreground">{uomText}</td>
                              <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums text-foreground">
                                {qty}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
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
                  ? "No Purchase Requests created yet"
                  : statusFilter === "Purchase Request Created" && !searchQuery.trim()
                    ? "No pending Purchase Requests in PI Create"
                    : "No matching Purchase Requests"}
              </p>
              <p className="text-sm text-muted-foreground">
                Create a Purchase Request (PI) with your required items and send its PDF directly to
                the vendor.
              </p>
            </div>
            <Button
              type="button"
              onClick={openNewIndentPage}
              className="h-11 px-5 text-sm font-semibold cursor-pointer"
            >
              <Plus aria-hidden="true" className="size-4" />
              {purchaseOrders.length === 0
                ? "Create First Purchase Request"
                : "Create New Purchase Request"}
            </Button>
          </div>
        )}
      </section>

      {/* Authorized Role Confirmation Dialog to Reopen an Approved PR */}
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
            <DialogTitle>Reopen Approved Purchase Request</DialogTitle>
            <DialogDescription>
              Reopening{" "}
              <strong className="font-mono text-foreground">{reopenTargetOrder?.poNumber}</strong>{" "}
              returns its status to <strong>Purchase Request Created (Pending Approval)</strong> so
              line items and quantities can be edited again.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 space-y-2.5">
            <p className="font-medium">
              Authorized Role Verification Required (Procurement Manager / Admin)
            </p>
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={reopenRoleConfirmed}
                onChange={(e) => setReopenRoleConfirmed(e.target.checked)}
                className="mt-0.5 size-4 rounded border-border accent-primary cursor-pointer"
              />
              <span className="text-foreground leading-snug">
                I confirm I am acting as an authorized Procurement Manager / Admin to unlock and
                reopen this Purchase Request.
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
              {isSaving ? "Reopening..." : "Confirm & Reopen PR"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

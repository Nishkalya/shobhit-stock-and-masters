import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { jsPDF } from "jspdf";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  ClipboardCheck,
  FileDown,
  Minus,
  Plus,
  Receipt,
  Search,
  Trash2,
  Truck,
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
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  getAvailableStockMap,
  getEligiblePIsForSaleOrder,
  getNextSaleOrderNumber,
  validateSaleOrderDraft,
  type EligiblePIForSO,
  type InventoryStockLike,
  type SaleOrder,
  type SaleOrderBackingSource,
  type SaleOrderItem,
  type SaleOrderStatus,
} from "@/utils/sale-orders";
import type { ItemMasterOption, PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import { getProcurementStatusLabel } from "@/utils/procurement-lock";

export type PartyMasterOption = {
  id: string;
  code: string;
  name: string;
  partyType?: string | undefined;
};

type SaleOrderDraftRow = {
  id: string;
  masterId?: string | undefined;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  rate?: number | undefined;
  piNumber?: string | undefined;
  piItemId?: string | undefined;
  maxAllowedQty: number;
  qty: string;
};

type StatusFilter = "All" | SaleOrderStatus;

const SO_STATUS_META: Record<SaleOrderStatus, { badgeClass: string }> = {
  Draft: {
    badgeClass: "border-border bg-muted text-foreground",
  },
  Confirmed: {
    badgeClass: "border-primary/40 bg-primary/10 text-primary",
  },
  Dispatched: {
    badgeClass: "border-emerald-600/30 bg-emerald-50 text-emerald-700",
  },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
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

function generateSaleOrderPdf(order: SaleOrder) {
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

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(17, 24, 39);
  doc.text("SHOBHIT SALES AGENCIES", margin, y);

  doc.setFontSize(13);
  doc.text("SALE ORDER (SO)", pageWidth - margin, y, { align: "right" });

  y += 4;
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);

  y += 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text("CUSTOMER / PARTY", margin, y);
  doc.text("ORDER DETAILS", pageWidth / 2 + 10, y);

  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 39);
  doc.text(order.partyName, margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`SO Number: ${order.soNumber}`, pageWidth / 2 + 10, y);
  y += 5;
  doc.text(`Date: ${order.date}`, pageWidth / 2 + 10, y);
  y += 5;
  doc.text(`Status: ${order.status}`, pageWidth / 2 + 10, y);

  if (order.backingSource) {
    y += 5;
    const sourceLabel =
      order.backingSource === "Direct Shipment"
        ? `Direct Ship (${order.sourceGrnNumber || "GRN"})`
        : order.backingSource === "PI"
          ? `PO-Backed${order.sourcePiNumbers?.length ? ` (${order.sourcePiNumbers.join(", ")})` : ""}`
          : "Warehouse Stock";
    doc.text(`Source: ${sourceLabel}`, pageWidth / 2 + 10, y);
  }

  if (order.notes) {
    y += 7;
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Note: ${order.notes}`, contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4;
  }

  y += 8;
  const colIdx = margin;
  const colItem = margin + 10;
  const colCode = margin + 92;
  const colSize = margin + 122;
  const colQty = margin + contentWidth - 4;

  doc.setFillColor(244, 244, 245);
  doc.rect(margin, y - 5, contentWidth, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text("#", colIdx + 2, y);
  doc.text("Item Name", colItem, y);
  doc.text("Code", colCode, y);
  doc.text("Size / Unit", colSize, y);
  doc.text("Qty", colQty, y, { align: "right" });

  y += 7;
  doc.setFont("helvetica", "normal");
  doc.setTextColor(24, 24, 27);

  let totalQty = 0;
  order.items.forEach((item, index) => {
    if (y > pageHeight - 25) {
      doc.addPage();
      y = 20;
    }

    totalQty += item.qty;
    const sizeText = item.size || item.uom || "-";
    const itemLines = doc.splitTextToSize(item.itemName || "Item", 78);

    doc.text(String(index + 1), colIdx + 2, y);
    doc.text(itemLines, colItem, y);
    doc.text(item.code || "-", colCode, y);
    doc.text(sizeText.slice(0, 22), colSize, y);
    doc.text(String(item.qty), colQty, y, { align: "right" });

    const rowHeight = Math.max(7, itemLines.length * 4.5 + 2);
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowHeight - 3.5, pageWidth - margin, y + rowHeight - 3.5);
    y += rowHeight;
  });

  y += 4;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Total Items: ${order.items.length}`, margin, y);
  doc.text(`Total Quantity: ${totalQty}`, colQty, y, { align: "right" });

  const safeSo = order.soNumber.replace(/[^a-z0-9-_]/gi, "_");
  doc.save(`${safeSo}.pdf`);
}

export function SalesOrderModule({
  saleOrders,
  partyOptions,
  itemOptions,
  purchaseOrders,
  goodsReceipts,
  inventoryItems,
  focusedSaleOrderId,
  onClearFocusedSaleOrder,
  onCreateSaleOrder,
  onUpdateSaleOrderStatus,
  onSwitchToReceiving,
  onSwitchToPI,
}: {
  saleOrders: SaleOrder[];
  partyOptions: PartyMasterOption[];
  itemOptions: ItemMasterOption[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  inventoryItems: InventoryStockLike[];
  focusedSaleOrderId?: string | null | undefined;
  onClearFocusedSaleOrder?: () => void;
  onCreateSaleOrder: (payload: {
    soNumber: string;
    partyId?: string | undefined;
    partyName: string;
    date: string;
    backingSource: "PI" | "Stock";
    notes?: string | undefined;
    sourcePiNumbers?: string[] | undefined;
    items: SaleOrderItem[];
  }) => boolean;
  onUpdateSaleOrderStatus: (saleOrderId: string, status: SaleOrderStatus) => void;
  onDeleteSaleOrder?: (saleOrderId: string) => void;
  onSwitchToReceiving?: () => void;
  onSwitchToPI?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  // Full-page Create Sale Order form state
  const [createPageOpen, setCreatePageOpen] = useState(false);
  const [backingSource, setBackingSource] = useState<"PI" | "Stock">("PI");
  const [soNumber, setSoNumber] = useState("");
  const [soPartyId, setSoPartyId] = useState<string | undefined>(undefined);
  const [soPartyName, setSoPartyName] = useState("");
  const [soDate, setSoDate] = useState(todayIso);
  const [soNotes, setSoNotes] = useState("");
  const [soRows, setSoRows] = useState<SaleOrderDraftRow[]>([]);

  const [partyPopoverOpen, setPartyPopoverOpen] = useState(false);
  const [partySearch, setPartySearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const pickerContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusedSaleOrderId) {
      setCreatePageOpen(false);
      setStatusFilter("All");
      setSearchQuery("");
      setExpandedOrderIds((prev) => {
        const next = new Set(prev);
        next.add(focusedSaleOrderId);
        return next;
      });
    }
  }, [focusedSaleOrderId]);

  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      if (
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(event.target as Node)
      ) {
        setPickerOpen(false);
      }
    }
    if (pickerOpen) {
      document.addEventListener("mousedown", handleDocumentClick);
      return () => document.removeEventListener("mousedown", handleDocumentClick);
    }
  }, [pickerOpen]);

  const availableStockMap = useMemo(
    () => getAvailableStockMap(inventoryItems, saleOrders),
    [inventoryItems, saleOrders],
  );

  const eligiblePIs = useMemo(
    () => getEligiblePIsForSaleOrder(purchaseOrders, goodsReceipts, saleOrders),
    [purchaseOrders, goodsReceipts, saleOrders],
  );

  const inStockMasterItems = useMemo(() => {
    return itemOptions.filter(
      (item) => (availableStockMap.get(item.code.trim().toLowerCase()) ?? 0) > 0,
    );
  }, [itemOptions, availableStockMap]);

  const counts = useMemo(() => {
    let draft = 0;
    let confirmed = 0;
    let dispatched = 0;
    for (const order of saleOrders) {
      if (order.status === "Dispatched") dispatched += 1;
      else if (order.status === "Confirmed") confirmed += 1;
      else draft += 1;
    }
    return { draft, confirmed, dispatched };
  }, [saleOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return saleOrders.filter((order) => {
      const matchesStatus = statusFilter === "All" || order.status === statusFilter;
      const matchesQuery =
        !q ||
        order.soNumber.toLowerCase().includes(q) ||
        order.partyName.toLowerCase().includes(q) ||
        (order.sourceGrnNumber ?? "").toLowerCase().includes(q) ||
        (order.sourcePiNumbers ?? []).some((pi) => pi.toLowerCase().includes(q)) ||
        order.items.some(
          (i) =>
            i.itemName.toLowerCase().includes(q) ||
            i.code.toLowerCase().includes(q) ||
            (i.piNumber ?? "").toLowerCase().includes(q),
        );
      return matchesStatus && matchesQuery;
    });
  }, [saleOrders, statusFilter, searchQuery]);

  // Prioritize Customer / Both parties first, then others
  const sortedParties = useMemo(() => {
    return [...partyOptions].sort((a, b) => {
      const aCust = a.partyType === "Customer" || a.partyType === "Both" ? 0 : 1;
      const bCust = b.partyType === "Customer" || b.partyType === "Both" ? 0 : 1;
      if (aCust !== bCust) return aCust - bCust;
      return a.name.localeCompare(b.name);
    });
  }, [partyOptions]);

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return sortedParties;
    return sortedParties.filter(
      (p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q),
    );
  }, [sortedParties, partySearch]);

  const filteredEligiblePIs = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const addedPiNumbers = new Set(
      soRows.map((r) => (r.piNumber ?? "").toLowerCase()).filter(Boolean),
    );

    return eligiblePIs.filter((po) => {
      if (addedPiNumbers.has(po.poNumber.toLowerCase())) return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        po.items.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        )
      );
    });
  }, [eligiblePIs, soRows, pickerSearch]);

  const filteredStockItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = !q
      ? itemOptions
      : itemOptions.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.code.toLowerCase().includes(q) ||
            (item.size ?? "").toLowerCase().includes(q) ||
            (item.uom ?? "").toLowerCase().includes(q),
        );
    // Show items with available stock first
    return [...list].sort((a, b) => {
      const aStock = availableStockMap.get(a.code.trim().toLowerCase()) ?? 0;
      const bStock = availableStockMap.get(b.code.trim().toLowerCase()) ?? 0;
      if (aStock > 0 !== bStock > 0) return aStock > 0 ? -1 : 1;
      return bStock - aStock;
    });
  }, [itemOptions, pickerSearch, availableStockMap]);

  function toggleOrderExpanded(orderId: string) {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
    if (focusedSaleOrderId === orderId && onClearFocusedSaleOrder) {
      onClearFocusedSaleOrder();
    }
  }

  function openNewSaleOrderPage() {
    setSoNumber(getNextSaleOrderNumber(saleOrders));
    setBackingSource(
      eligiblePIs.length > 0 ? "PI" : inStockMasterItems.length > 0 ? "Stock" : "PI",
    );
    setSoPartyId(undefined);
    setSoPartyName("");
    setSoDate(todayIso());
    setSoNotes("");
    setSoRows([]);
    setPartySearch("");
    setPickerSearch("");
    setPickerOpen(false);
    setCreatePageOpen(true);
  }

  function handleChangeBackingSource(nextSource: "PI" | "Stock") {
    if (nextSource === backingSource) return;
    if (soRows.length > 0) {
      toast.info("Switched backing source. Previous item selection was cleared.");
    }
    setBackingSource(nextSource);
    setSoRows([]);
    setPickerSearch("");
    setPickerOpen(false);
  }

  function addEligiblePIItemsToSaleOrder(pi: EligiblePIForSO) {
    const existingKeys = new Set(
      soRows.map(
        (r) => `${(r.piNumber ?? "").toLowerCase()}::${r.piItemId ?? r.code.toLowerCase()}`,
      ),
    );
    const rowsToAdd: SaleOrderDraftRow[] = [];

    for (const item of pi.items) {
      const key = `${pi.poNumber.toLowerCase()}::${item.piItemId || item.code.toLowerCase()}`;
      if (existingKeys.has(key)) continue;

      const matchedMaster = itemOptions.find(
        (m) => m.code.trim().toLowerCase() === item.code.trim().toLowerCase(),
      );
      rowsToAdd.push({
        id: globalThis.crypto.randomUUID(),
        masterId: matchedMaster?.id,
        itemName: item.itemName,
        code: item.code,
        size: item.size,
        uom: item.uom,
        rate: matchedMaster?.rate,
        piNumber: pi.poNumber,
        piItemId: item.piItemId,
        maxAllowedQty: item.availableForSOQty,
        qty: String(item.availableForSOQty),
      });
    }

    if (rowsToAdd.length === 0) {
      toast.info(`${pi.poNumber} items are already added.`);
    } else {
      setSoRows((prev) => [...prev, ...rowsToAdd]);
      toast.success(`Added ${pi.poNumber} (${rowsToAdd.length} backed items) to Sale Order.`);
    }
    setPickerSearch("");
    setPickerOpen(false);
  }

  function addStockItemToSaleOrder(item: ItemMasterOption) {
    const availableStock = availableStockMap.get(item.code.trim().toLowerCase()) ?? 0;
    if (availableStock <= 0) {
      toast.error(
        `${item.name} has 0 available warehouse stock. Create a Purchase Order (PO) first.`,
      );
      return;
    }

    const existingRow = soRows.find(
      (r) =>
        r.masterId === item.id || (item.code && r.code.toLowerCase() === item.code.toLowerCase()),
    );
    if (existingRow) {
      const currentQty = Number(existingRow.qty) || 0;
      if (currentQty >= availableStock) {
        toast.warning(
          `Cannot add more ${item.name}. Available warehouse stock is ${availableStock}.`,
        );
        return;
      }
      const nextQty = Math.min(availableStock, currentQty + 1);
      setSoRows((rows) =>
        rows.map((r) =>
          r.id === existingRow.id
            ? { ...r, qty: String(nextQty), maxAllowedQty: availableStock }
            : r,
        ),
      );
      toast.success(
        `Updated ${item.name} quantity to ${nextQty} (of ${availableStock} available).`,
      );
    } else {
      setSoRows((rows) => [
        ...rows,
        {
          id: globalThis.crypto.randomUUID(),
          masterId: item.id,
          itemName: item.name,
          code: item.code,
          size: item.size,
          uom: item.uom,
          rate: item.rate,
          maxAllowedQty: availableStock,
          qty: "1",
        },
      ]);
      toast.success(`Added ${item.name} (${availableStock} available in stock).`);
    }
    setPickerSearch("");
    setPickerOpen(false);
  }

  function handleSaveSaleOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const party = soPartyName.trim();
    if (!party) {
      toast.error("Please select or enter a Target Party / Customer.");
      return;
    }

    const parsedItems: SaleOrderItem[] = [];
    for (const row of soRows) {
      const qty = Number(row.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        toast.error(`Enter a valid quantity (> 0) for ${row.itemName}.`);
        return;
      }
      if (qty > row.maxAllowedQty) {
        toast.error(
          `Quantity (${qty}) for ${row.itemName} exceeds available ${
            backingSource === "PI" ? `quantity on ${row.piNumber}` : "warehouse stock"
          } (${row.maxAllowedQty}).`,
        );
        return;
      }
      parsedItems.push({
        id: row.id,
        itemName: row.itemName,
        code: row.code,
        size: row.size,
        uom: row.uom,
        rate: row.rate,
        qty,
        piNumber: row.piNumber,
        piItemId: row.piItemId,
        backingSource,
      });
    }

    const validation = validateSaleOrderDraft({
      backingSource,
      items: parsedItems,
      purchaseOrders,
      goodsReceipts,
      inventoryItems,
      existingSaleOrders: saleOrders,
    });

    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }

    const sourcePiNumbers =
      backingSource === "PI"
        ? Array.from(new Set(parsedItems.map((i) => i.piNumber).filter(Boolean) as string[]))
        : undefined;

    const ok = onCreateSaleOrder({
      soNumber: soNumber.trim() || getNextSaleOrderNumber(saleOrders),
      partyId: soPartyId,
      partyName: party,
      date: formatDisplayDate(soDate),
      backingSource,
      notes: soNotes.trim() || undefined,
      sourcePiNumbers,
      items: parsedItems,
    });
    if (ok) {
      setCreatePageOpen(false);
    }
  }

  // -------------------------------------------------------------
  // VIEW 1: CREATE SALE ORDER FORM
  // -------------------------------------------------------------
  if (createPageOpen) {
    const trimmedPartySearch = partySearch.trim();
    const hasExactPartyMatch = partyOptions.some(
      (p) => p.name.toLowerCase() === trimmedPartySearch.toLowerCase(),
    );
    const totalUnits = soRows.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    const hasInvalidQtyRow = soRows.some((r) => {
      const q = Number(r.qty);
      return !Number.isFinite(q) || q <= 0 || q > r.maxAllowedQty;
    });

    return (
      <div className="space-y-6">
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreatePageOpen(false)}
              className="-ml-3 h-9 px-3 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Sale Orders
            </Button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
                Create New Sale Order
              </h1>
            </div>
          </div>
        </header>

        <form onSubmit={handleSaveSaleOrder} className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5 shadow-2xs">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                1. Backing Source &amp; Customer Details
              </h2>
            </div>

            {/* Backing Source Selector */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Sale Order Backing Source *</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleChangeBackingSource("PI")}
                  aria-pressed={backingSource === "PI"}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-all cursor-pointer ${
                    backingSource === "PI"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-background hover:bg-muted/30"
                  }`}
                >
                  <div
                    className={`grid size-9 shrink-0 place-items-center rounded-md ${
                      backingSource === "PI"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <ClipboardCheck className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        Existing Purchase Order (PO)
                      </p>
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                        {eligiblePIs.length} {eligiblePIs.length === 1 ? "PO" : "POs"} available
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Backed by an open PO up to its remaining unallocated pending quantity.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleChangeBackingSource("Stock")}
                  aria-pressed={backingSource === "Stock"}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-all cursor-pointer ${
                    backingSource === "Stock"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-background hover:bg-muted/30"
                  }`}
                >
                  <div
                    className={`grid size-9 shrink-0 place-items-center rounded-md ${
                      backingSource === "Stock"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Boxes className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        Available Warehouse Stock
                      </p>
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                        {inStockMasterItems.length} in stock
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Fulfilled directly from on-hand inventory up to available stock quantity.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <label htmlFor="so-number" className="text-xs font-medium text-foreground">
                  Sale Order Number
                </label>
                <Input
                  id="so-number"
                  value={soNumber}
                  onChange={(e) => setSoNumber(e.target.value)}
                  className="h-10 font-mono font-semibold bg-background"
                  required
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <label className="text-xs font-medium text-foreground">Party / Customer *</label>
                <Popover open={partyPopoverOpen} onOpenChange={setPartyPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={partyPopoverOpen}
                      className="h-10 w-full justify-between px-3 font-normal text-left bg-background cursor-pointer"
                    >
                      {soPartyName ? (
                        <span className="truncate font-medium text-foreground">{soPartyName}</span>
                      ) : (
                        <span className="text-muted-foreground">Select or enter party...</span>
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
                        value={partySearch}
                        onValueChange={setPartySearch}
                        placeholder="Search party or type name..."
                      />
                      <CommandList>
                        {filteredParties.length === 0 && !trimmedPartySearch && (
                          <CommandEmpty>No parties found in Masters.</CommandEmpty>
                        )}
                        {filteredParties.length > 0 && (
                          <CommandGroup heading="Parties (Masters)">
                            {filteredParties.map((pty) => (
                              <CommandItem
                                key={pty.id}
                                value={pty.name}
                                onSelect={() => {
                                  setSoPartyId(pty.id);
                                  setSoPartyName(pty.name);
                                  setPartySearch("");
                                  setPartyPopoverOpen(false);
                                }}
                                className="flex items-center justify-between py-2 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-foreground truncate">{pty.name}</p>
                                  <p className="text-[11px] text-muted-foreground font-mono">
                                    {pty.code}
                                    {pty.partyType ? ` · ${pty.partyType}` : ""}
                                  </p>
                                </div>
                                {soPartyName === pty.name && (
                                  <Check className="size-4 text-primary shrink-0" />
                                )}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        )}
                        {trimmedPartySearch && !hasExactPartyMatch && (
                          <CommandGroup heading="Custom Party">
                            <CommandItem
                              value={trimmedPartySearch}
                              onSelect={() => {
                                setSoPartyId(undefined);
                                setSoPartyName(trimmedPartySearch);
                                setPartySearch("");
                                setPartyPopoverOpen(false);
                              }}
                              className="cursor-pointer py-2"
                            >
                              <Plus className="size-4 mr-1.5 text-primary" />
                              Use &ldquo;{trimmedPartySearch}&rdquo;
                            </CommandItem>
                          </CommandGroup>
                        )}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="so-date" className="text-xs font-medium text-foreground">
                  Order Date
                </label>
                <Input
                  id="so-date"
                  type="date"
                  value={soDate}
                  onChange={(e) => setSoDate(e.target.value)}
                  className="h-10 bg-background"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="so-notes" className="text-xs font-medium text-foreground">
                  Reference / Notes (Optional)
                </label>
                <Input
                  id="so-notes"
                  placeholder="Optional reference or remarks"
                  value={soNotes}
                  onChange={(e) => setSoNotes(e.target.value)}
                  className="h-10 bg-background"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5 shadow-2xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {backingSource === "PI"
                    ? "2. Select Purchase Order (PO) & Quantities"
                    : "2. Select In-Stock Items & Quantities"}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {backingSource === "PI"
                    ? "Only POs with available pending quantity are listed. Quantities cannot exceed the PO balance."
                    : "Only items with available warehouse stock (> 0) can be added. Quantities cannot exceed available stock."}
                </p>
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                {soRows.length} items · {totalUnits} units
              </span>
            </div>

            {/* Empty Guard Banner if chosen source has 0 eligible items/POs */}
            {backingSource === "PI" && eligiblePIs.length === 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="size-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-foreground">
                      No active Purchase Orders (PO) with available quantity found
                    </p>
                    <p className="text-muted-foreground">
                      A Sale Order cannot be created before a PO exists unless warehouse stock is
                      available. Create a Purchase Order (PO) first or switch to Available Warehouse
                      Stock.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {inStockMasterItems.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleChangeBackingSource("Stock")}
                      className="h-8 text-xs cursor-pointer bg-background"
                    >
                      Use Warehouse Stock ({inStockMasterItems.length})
                    </Button>
                  )}
                  {onSwitchToPI && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={onSwitchToPI}
                      className="h-8 text-xs cursor-pointer"
                    >
                      Go to Purchase Orders (PO)
                    </Button>
                  )}
                </div>
              </div>
            )}

            {backingSource === "Stock" && inStockMasterItems.length === 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="size-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-foreground">
                      No warehouse stock is currently available
                    </p>
                    <p className="text-muted-foreground">
                      All inventory items have 0 available units. Back this Sale Order with an
                      existing Purchase Order (PO) or create a PO first.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {eligiblePIs.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleChangeBackingSource("PI")}
                      className="h-8 text-xs cursor-pointer bg-background"
                    >
                      Use Existing PO ({eligiblePIs.length})
                    </Button>
                  )}
                  {onSwitchToPI && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={onSwitchToPI}
                      className="h-8 text-xs cursor-pointer"
                    >
                      Create Purchase Order (PO)
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="relative" ref={pickerContainerRef}>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => {
                    setPickerSearch(e.target.value);
                    setPickerOpen(true);
                  }}
                  onFocus={() => setPickerOpen(true)}
                  onClick={() => setPickerOpen(true)}
                  placeholder={
                    backingSource === "PI"
                      ? "Search eligible PO number (e.g. PO-101), vendor, or item..."
                      : "Search items by name or code to check available warehouse stock..."
                  }
                  className="h-11 pl-10 pr-10 text-sm bg-background"
                />
                {pickerSearch && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setPickerSearch("")}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {pickerOpen && backingSource === "PI" && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1.5 shadow-xl">
                  {filteredEligiblePIs.length > 0 ? (
                    filteredEligiblePIs.map((pi) => {
                      const totalAvailable = pi.items.reduce(
                        (sum, it) => sum + it.availableForSOQty,
                        0,
                      );
                      return (
                        <button
                          key={pi.id}
                          type="button"
                          onClick={() => addEligiblePIItemsToSaleOrder(pi)}
                          className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md hover:bg-accent cursor-pointer transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm text-foreground">
                                {pi.poNumber}
                              </span>
                              <span className="inline-flex rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                {getProcurementStatusLabel(pi.status)}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {pi.supplierName} · {pi.items.length} eligible{" "}
                              {pi.items.length === 1 ? "item" : "items"} ({totalAvailable} units
                              available)
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shrink-0">
                            <Plus className="size-3.5" aria-hidden="true" /> Select PO
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                      {eligiblePIs.length === 0
                        ? "No Purchase Orders with available pending quantity."
                        : pickerSearch
                          ? `No eligible PO matches "${pickerSearch}".`
                          : "All eligible POs have already been added."}
                    </p>
                  )}
                </div>
              )}

              {pickerOpen && backingSource === "Stock" && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1.5 shadow-xl">
                  {filteredStockItems.length > 0 ? (
                    filteredStockItems.map((item) => {
                      const avail = availableStockMap.get(item.code.trim().toLowerCase()) ?? 0;
                      const outOfStock = avail <= 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => addStockItemToSaleOrder(item)}
                          className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-md transition-colors ${
                            outOfStock
                              ? "opacity-60 hover:bg-muted/40 cursor-not-allowed"
                              : "hover:bg-accent cursor-pointer"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {item.name}
                            </p>
                            <p className="text-xs text-muted-foreground font-mono truncate">
                              {item.code}
                              {item.size ? ` · ${item.size}` : ""}
                              {item.uom ? ` · ${item.uom}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                                outOfStock
                                  ? "border-border bg-muted text-muted-foreground"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {outOfStock ? "Out of Stock (0)" : `Avail: ${avail}`}
                            </span>
                            {!outOfStock && (
                              <span className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
                                <Plus className="size-3" /> Add
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                      No matching items found in Masters.
                    </p>
                  )}
                </div>
              )}
            </div>

            {soRows.length > 0 && (
              <>
                <div className="hidden md:block overflow-x-auto rounded-lg border border-border bg-background">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/30 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                        <th className="py-2.5 px-3">Item</th>
                        <th className="py-2.5 px-3 w-36">
                          {backingSource === "PI" ? "Backing PO" : "Size / Unit"}
                        </th>
                        <th className="py-2.5 px-3 w-36 text-center">
                          {backingSource === "PI" ? "Available PO Qty" : "Available Stock"}
                        </th>
                        <th className="py-2.5 px-3 w-52 text-center">SO Quantity</th>
                        <th className="py-2.5 pl-2 pr-4 w-12 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {soRows.map((row, idx) => {
                        const numericQty = Number(row.qty);
                        const exceedsMax =
                          Number.isFinite(numericQty) && numericQty > row.maxAllowedQty;
                        const invalidLow = !Number.isFinite(numericQty) || numericQty <= 0;

                        return (
                          <tr key={row.id}>
                            <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-semibold text-foreground">{row.itemName}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {row.code}
                                {row.size || row.uom ? ` · ${row.size || row.uom}` : ""}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs text-muted-foreground">
                              {backingSource === "PI" ? (
                                <span className="inline-flex rounded border border-border bg-muted/60 px-2 py-0.5 font-mono font-semibold text-foreground">
                                  {row.piNumber || "—"}
                                </span>
                              ) : (
                                row.size || row.uom || "—"
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                              {row.maxAllowedQty}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-col items-center gap-1">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    disabled={numericQty <= 1}
                                    onClick={() =>
                                      setSoRows((rows) =>
                                        rows.map((r) =>
                                          r.id === row.id
                                            ? {
                                                ...r,
                                                qty: String(Math.max(1, (Number(r.qty) || 1) - 1)),
                                              }
                                            : r,
                                        ),
                                      )
                                    }
                                    className="size-8 cursor-pointer"
                                  >
                                    <Minus className="size-3.5" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min="1"
                                    max={row.maxAllowedQty}
                                    step="1"
                                    aria-label={`SO quantity for ${row.itemName}`}
                                    value={row.qty}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const num = Number(val);
                                      if (Number.isFinite(num) && num > row.maxAllowedQty) {
                                        toast.warning(
                                          `Maximum allowed quantity for ${row.itemName} is ${row.maxAllowedQty}.`,
                                        );
                                      }
                                      setSoRows((rows) =>
                                        rows.map((r) => (r.id === row.id ? { ...r, qty: val } : r)),
                                      );
                                    }}
                                    className={`h-8 w-20 text-center font-mono font-semibold bg-background ${
                                      exceedsMax || invalidLow
                                        ? "border-destructive text-destructive"
                                        : ""
                                    }`}
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    disabled={numericQty >= row.maxAllowedQty}
                                    onClick={() =>
                                      setSoRows((rows) =>
                                        rows.map((r) =>
                                          r.id === row.id
                                            ? {
                                                ...r,
                                                qty: String(
                                                  Math.min(
                                                    row.maxAllowedQty,
                                                    (Number(r.qty) || 0) + 1,
                                                  ),
                                                ),
                                              }
                                            : r,
                                        ),
                                      )
                                    }
                                    className="size-8 cursor-pointer"
                                  >
                                    <Plus className="size-3.5" />
                                  </Button>
                                </div>
                                {exceedsMax && (
                                  <p className="text-[11px] font-medium text-destructive">
                                    Exceeds max ({row.maxAllowedQty})
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  setSoRows((rows) => rows.filter((r) => r.id !== row.id))
                                }
                                className="size-8 text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card View for SO Form Items */}
                <div className="md:hidden space-y-2.5">
                  {soRows.map((row, idx) => {
                    const numericQty = Number(row.qty);
                    const exceedsMax =
                      Number.isFinite(numericQty) && numericQty > row.maxAllowedQty;
                    const invalidLow = !Number.isFinite(numericQty) || numericQty <= 0;

                    return (
                      <div
                        key={row.id}
                        className="rounded-lg border border-border bg-background p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] font-mono text-muted-foreground">
                              #{idx + 1} · {row.code}
                            </span>
                            <p className="font-semibold text-sm text-foreground break-words">
                              {row.itemName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {backingSource === "PI"
                                ? `PO: ${row.piNumber || "—"}`
                                : row.size || row.uom || "—"}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${row.itemName}`}
                            onClick={() => setSoRows((rows) => rows.filter((r) => r.id !== row.id))}
                            className="size-9 text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                          <div className="text-xs">
                            <span className="text-muted-foreground">
                              {backingSource === "PI" ? "Avail PO: " : "Avail Stock: "}
                            </span>
                            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                              {row.maxAllowedQty}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={numericQty <= 1}
                              onClick={() =>
                                setSoRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id
                                      ? {
                                          ...r,
                                          qty: String(Math.max(1, (Number(r.qty) || 1) - 1)),
                                        }
                                      : r,
                                  ),
                                )
                              }
                              className="size-9 cursor-pointer"
                            >
                              <Minus className="size-3.5" />
                            </Button>
                            <Input
                              type="number"
                              min="1"
                              max={row.maxAllowedQty}
                              step="1"
                              aria-label={`Mobile SO quantity for ${row.itemName}`}
                              value={row.qty}
                              onChange={(e) => {
                                const val = e.target.value;
                                const num = Number(val);
                                if (Number.isFinite(num) && num > row.maxAllowedQty) {
                                  toast.warning(
                                    `Maximum allowed quantity for ${row.itemName} is ${row.maxAllowedQty}.`,
                                  );
                                }
                                setSoRows((rows) =>
                                  rows.map((r) => (r.id === row.id ? { ...r, qty: val } : r)),
                                );
                              }}
                              className={`h-9 w-16 text-center font-mono font-semibold bg-background ${
                                exceedsMax || invalidLow
                                  ? "border-destructive text-destructive"
                                  : ""
                              }`}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={numericQty >= row.maxAllowedQty}
                              onClick={() =>
                                setSoRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id
                                      ? {
                                          ...r,
                                          qty: String(
                                            Math.min(row.maxAllowedQty, (Number(r.qty) || 0) + 1),
                                          ),
                                        }
                                      : r,
                                  ),
                                )
                              }
                              className="size-9 cursor-pointer"
                            >
                              <Plus className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                        {exceedsMax && (
                          <p className="text-[11px] font-medium text-destructive text-right">
                            Exceeds max ({row.maxAllowedQty})
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreatePageOpen(false)}
              className="h-11 px-5 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!soPartyName.trim() || soRows.length === 0 || hasInvalidQtyRow}
              className="h-11 px-6 font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              <Check className="size-4" aria-hidden="true" />
              Save Sale Order
            </Button>
          </div>
        </form>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW 2: SALE ORDERS LIST
  // -------------------------------------------------------------
  function renderSourceBadge(order: SaleOrder) {
    if (order.sourceGrnNumber || order.backingSource === "Direct Shipment") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 shrink-0">
          <Truck className="size-3" aria-hidden="true" />
          Direct Ship ({order.sourceGrnNumber || "GRN"})
        </span>
      );
    }
    const effectiveSource: SaleOrderBackingSource =
      order.backingSource ?? (order.sourcePiNumbers?.length ? "PI" : "Stock");

    if (effectiveSource === "PI") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 shrink-0">
          <ClipboardCheck className="size-3" aria-hidden="true" />
          PO-Backed
          {order.sourcePiNumbers?.length ? ` (${order.sourcePiNumbers.join(", ")})` : ""}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 shrink-0">
        <Boxes className="size-3" aria-hidden="true" />
        Stock-Backed
      </span>
    );
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Sale Orders (SO)</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onSwitchToReceiving && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToReceiving}
              className="h-11 px-4 text-sm font-medium cursor-pointer"
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              View Purchase Receiving
            </Button>
          )}
          <Button
            type="button"
            onClick={openNewSaleOrderPage}
            className="h-11 px-6 text-sm font-semibold whitespace-nowrap cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Plus aria-hidden="true" className="size-5" />
            Create Sale Order
          </Button>
        </div>
      </header>

      <section
        aria-label="Sale Order filters"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { value: "All" as StatusFilter, label: `All Sale Orders (${saleOrders.length})` },
              { value: "Confirmed" as StatusFilter, label: `Confirmed (${counts.confirmed})` },
              { value: "Dispatched" as StatusFilter, label: `Dispatched (${counts.dispatched})` },
              { value: "Draft" as StatusFilter, label: `Draft (${counts.draft})` },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.value}
              type="button"
              variant={statusFilter === tab.value ? "default" : "outline"}
              onClick={() => setStatusFilter(tab.value)}
              className="h-10 px-4 text-sm font-medium cursor-pointer"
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
            placeholder="Search by SO no, party, GRN, or PO..."
            className="h-10 pl-10 text-sm bg-background"
          />
        </div>
      </section>

      <section aria-label="Sale Orders list" className="space-y-3">
        {filteredOrders.map((order) => {
          const isExpanded = expandedOrderIds.has(order.id);
          const isFocused = focusedSaleOrderId === order.id;
          const totalQty = order.items.reduce((sum, item) => sum + item.qty, 0);
          const meta = SO_STATUS_META[order.status];

          return (
            <article
              key={order.id}
              className={`rounded-lg border bg-card shadow-2xs transition-all ${
                isFocused
                  ? "border-primary ring-2 ring-primary/20"
                  : "border-border hover:border-border/80"
              }`}
            >
              <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 min-w-0">
                  <span className="font-mono text-sm font-bold text-foreground shrink-0">
                    {order.soNumber}
                  </span>
                  <span className="text-muted-foreground/40 hidden sm:inline select-none">·</span>
                  <h2 className="text-sm font-semibold text-foreground truncate max-w-[200px] sm:max-w-[280px]">
                    {order.partyName}
                  </h2>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold shrink-0 ${meta.badgeClass}`}
                  >
                    {order.status}
                  </span>
                  {renderSourceBadge(order)}
                  <span className="text-xs text-muted-foreground hidden lg:inline">
                    {order.date}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  <span className="text-xs font-mono text-muted-foreground mr-1 hidden sm:inline">
                    {totalQty} units ({order.items.length}{" "}
                    {order.items.length === 1 ? "item" : "items"})
                  </span>

                  {order.status === "Confirmed" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onUpdateSaleOrderStatus(order.id, "Dispatched")}
                      className="h-8 px-3 text-xs font-medium cursor-pointer"
                    >
                      Mark Dispatched
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => generateSaleOrderPdf(order)}
                    className="h-8 px-3 text-xs font-medium cursor-pointer"
                  >
                    <FileDown className="size-3.5" aria-hidden="true" />
                    PDF
                  </Button>

                  {onDeleteSaleOrder && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete Sale Order ${order.soNumber} and its dispatch data?`,
                          )
                        ) {
                          onDeleteSaleOrder(order.id);
                        }
                      }}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                      title="Delete Sale Order & Dispatch Data"
                    >
                      <Trash2 className="size-3.5" />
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
                        ? `Hide items for ${order.soNumber}`
                        : `See items for ${order.soNumber}`
                    }
                    className="h-8 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer flex items-center gap-1.5"
                  >
                    <span>{isExpanded ? "Hide" : "See items"}</span>
                    {isExpanded ? (
                      <ChevronUp className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-border/80 bg-muted/10 p-4 sm:px-5 sm:py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-3">
                      {order.sourceGrnNumber && (
                        <span>
                          Linked Receiving:{" "}
                          <strong className="font-mono text-foreground">
                            {order.sourceGrnNumber}
                          </strong>
                        </span>
                      )}
                      {order.sourcePiNumbers && order.sourcePiNumbers.length > 0 && (
                        <span>
                          Linked PO(s):{" "}
                          <strong className="font-mono text-foreground">
                            {order.sourcePiNumbers.join(", ")}
                          </strong>
                        </span>
                      )}
                      {order.notes && <span className="italic">{order.notes}</span>}
                    </div>
                    <span className="font-mono font-medium">Total Qty: {totalQty}</span>
                  </div>

                  <div className="hidden md:block overflow-x-auto rounded-md border border-border bg-card">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 w-32">Code</th>
                          <th className="py-2.5 px-3 w-32">Size / Unit</th>
                          <th className="py-2.5 px-3 w-32">Backing Source</th>
                          <th className="py-2.5 pl-3 pr-4 text-right w-24 font-semibold text-foreground">
                            Qty
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {order.items.map((item, idx) => (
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
                            <td className="py-2.5 px-3 text-muted-foreground">
                              {item.size || item.uom || "—"}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-muted-foreground">
                              {item.piNumber ||
                                (item.backingSource === "Stock" || order.backingSource === "Stock"
                                  ? "Warehouse Stock"
                                  : "—")}
                            </td>
                            <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums text-foreground">
                              {item.qty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Expanded SO Items Cards */}
                  <div className="md:hidden divide-y divide-border rounded-md border border-border bg-card">
                    {order.items.map((item, idx) => (
                      <div key={item.id} className="p-3 space-y-1 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground break-words">
                              {idx + 1}. {item.itemName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {item.code}
                              {item.size || item.uom ? ` · ${item.size || item.uom}` : ""}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-foreground shrink-0 tabular-nums">
                            Qty: {item.qty}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground pt-1 border-t border-border/50">
                          Source:{" "}
                          {item.piNumber ||
                            (item.backingSource === "Stock" || order.backingSource === "Stock"
                              ? "Warehouse Stock"
                              : "—")}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filteredOrders.length === 0 && (
          <div className="rounded-xl border border-border bg-card px-6 py-12 text-center space-y-3">
            <Receipt aria-hidden="true" className="mx-auto size-10 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                {saleOrders.length === 0 ? "No Sale Orders created yet" : "No matching Sale Orders"}
              </p>
            </div>
            {saleOrders.length === 0 && (
              <Button
                type="button"
                onClick={openNewSaleOrderPage}
                className="h-10 px-5 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-4" aria-hidden="true" />
                Create First Sale Order
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

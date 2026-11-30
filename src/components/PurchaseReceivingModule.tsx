import { useState, useMemo, useRef, useEffect, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Minus,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PurchaseOrder } from "./ProcurementWorkflow";
import {
  calculateHistoryItemPendingBalance,
  calculatePendingBalanceAfterCurrent,
  clampReceivedQty,
  getPendingItemsForPI,
  isPIPendingReceiving,
} from "@/utils/receiving-balance";

export type GoodsReceiptItem = {
  id: string;
  piNumber: string;
  piItemId: string;
  supplierName: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  receivedQty: number;
};

export type GoodsReceipt = {
  id: string;
  grnNumber: string;
  poNumbers: string[];
  supplierNames: string[];
  date: string;
  notes?: string | undefined;
  items: GoodsReceiptItem[];
};

type StackedPIItem = {
  id: string;
  piItemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  previouslyReceivedQty: number;
  pendingQty: number;
  receivedQty: number;
};

type StackedPI = {
  piNumber: string;
  supplierName: string;
  date: string;
  items: StackedPIItem[];
};

function getNextReceivingNumber(existing: GoodsReceipt[]): string {
  const numbers = existing
    .map((r) => {
      const match = r.grnNumber.match(/RCV-(\d+)/i) || r.grnNumber.match(/GRN-(\d+)/i);
      return match ? Number(match[1]) : 0;
    })
    .filter((n) => Number.isFinite(n) && n > 0);
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  return `RCV-${String(max + 1).padStart(3, "0")}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PurchaseReceivingModule({
  purchaseOrders,
  goodsReceipts,
  isSaving,
  onSaveReceiving,
  onSwitchToPI,
}: {
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  isSaving: boolean;
  onSaveReceiving: (receipt: {
    grnNumber: string;
    poNumbers: string[];
    supplierNames: string[];
    date: string;
    notes: string;
    items: GoodsReceiptItem[];
  }) => Promise<boolean>;
  onSwitchToPI?: () => void;
}) {
  // State: whether creation view is open
  const [createViewOpen, setCreateViewOpen] = useState(false);

  // Form states for Create Receiving
  const [receivingNumber, setReceivingNumber] = useState("");
  const [receivingDate, setReceivingDate] = useState(todayIso);
  const [vehicleChallanNo, setVehicleChallanNo] = useState("");
  const [receivingNotes, setReceivingNotes] = useState("");

  // Multi-PI Search & Stacked items
  const [piSearchQuery, setPiSearchQuery] = useState("");
  const [piPickerOpen, setPiPickerOpen] = useState(false);
  const [selectedPIs, setSelectedPIs] = useState<StackedPI[]>([]);
  const piPickerContainerRef = useRef<HTMLDivElement>(null);

  // Filter & Search in Receiving Overview
  const [overviewSearch, setOverviewSearch] = useState("");
  const [expandedReceiptIds, setExpandedReceiptIds] = useState<Set<string>>(new Set());

  // Close PI picker on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        piPickerContainerRef.current &&
        !piPickerContainerRef.current.contains(e.target as Node)
      ) {
        setPiPickerOpen(false);
      }
    }
    if (piPickerOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [piPickerOpen]);

  // Only PIs that still have at least one item with Pending Balance > 0
  const pendingPIs = useMemo(() => {
    return purchaseOrders.filter((po) => isPIPendingReceiving(po, goodsReceipts));
  }, [purchaseOrders, goodsReceipts]);

  // Available PIs for selection (filtering pending PIs by search query)
  const availablePIs = useMemo(() => {
    const q = piSearchQuery.trim().toLowerCase();
    const alreadySelectedNumbers = new Set(selectedPIs.map((p) => p.piNumber.toLowerCase()));

    return pendingPIs.filter((po) => {
      // Exclude already added PIs
      if (alreadySelectedNumbers.has(po.poNumber.toLowerCase())) return false;
      if (!q) return true;
      const pendingItems = getPendingItemsForPI(po, goodsReceipts);
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        pendingItems.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        )
      );
    });
  }, [pendingPIs, goodsReceipts, selectedPIs, piSearchQuery]);

  // Overview list filtering
  const filteredReceipts = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    if (!q) return goodsReceipts;
    return goodsReceipts.filter(
      (r) =>
        r.grnNumber.toLowerCase().includes(q) ||
        r.poNumbers.some((p) => p.toLowerCase().includes(q)) ||
        r.supplierNames.some((s) => s.toLowerCase().includes(q)) ||
        r.items.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        ),
    );
  }, [goodsReceipts, overviewSearch]);

  function openCreateReceiving() {
    setReceivingNumber(getNextReceivingNumber(goodsReceipts));
    setReceivingDate(todayIso());
    setVehicleChallanNo("");
    setReceivingNotes("");
    setSelectedPIs([]);
    setPiSearchQuery("");
    setPiPickerOpen(false);
    setCreateViewOpen(true);
  }

  // Handle selecting a PI and stacking only its pending items with remaining quantities
  function handleSelectPI(po: PurchaseOrder) {
    if (selectedPIs.some((p) => p.piNumber === po.poNumber)) {
      toast.info(`PI ${po.poNumber} is already added to this receiving.`);
      setPiPickerOpen(false);
      return;
    }

    const pendingItems = getPendingItemsForPI(po, goodsReceipts);
    if (pendingItems.length === 0) {
      toast.info(`All items in ${po.poNumber} have already been fully received.`);
      setPiPickerOpen(false);
      return;
    }

    const items: StackedPIItem[] = pendingItems.map((it) => ({
      id: globalThis.crypto.randomUUID(),
      piItemId: it.piItemId,
      itemName: it.itemName,
      code: it.code,
      size: it.size,
      uom: it.uom,
      orderedQty: it.orderedQty,
      previouslyReceivedQty: it.previouslyReceivedQty,
      pendingQty: it.pendingQty,
      receivedQty: it.pendingQty, // Default to remaining pending balance
    }));

    const newStacked: StackedPI = {
      piNumber: po.poNumber,
      supplierName: po.supplierName,
      date: po.date,
      items,
    };

    setSelectedPIs((prev) => [...prev, newStacked]);
    setPiSearchQuery("");
    setPiPickerOpen(false);
    toast.success(`Appended ${po.poNumber} (${items.length} pending items) to receiving list.`);
  }

  // Remove a stacked PI and its items
  function removeStackedPI(piNumber: string) {
    setSelectedPIs((prev) => prev.filter((p) => p.piNumber !== piNumber));
    toast.info(`Removed ${piNumber} and its items.`);
  }

  // Update received quantity for an item within a stacked PI (clamped to pendingQty)
  function handleQtyChange(piNumber: string, itemId: string, val: number) {
    setSelectedPIs((prev) =>
      prev.map((pi) => {
        if (pi.piNumber !== piNumber) return pi;
        return {
          ...pi,
          items: pi.items.map((it) => {
            if (it.id !== itemId) return it;
            const clamped = clampReceivedQty(val, it.pendingQty);
            if (val > it.pendingQty) {
              toast.warning(
                `Cannot receive more than pending balance (${it.pendingQty}) for ${it.itemName}.`,
              );
            }
            return { ...it, receivedQty: clamped };
          }),
        };
      }),
    );
  }

  // Fill all items of a PI to their remaining pending quantity
  function fillAllPendingQty(piNumber: string) {
    setSelectedPIs((prev) =>
      prev.map((pi) => {
        if (pi.piNumber !== piNumber) return pi;
        return {
          ...pi,
          items: pi.items.map((it) => ({ ...it, receivedQty: it.pendingQty })),
        };
      }),
    );
    toast.success(`Reset all quantities for ${piNumber} to remaining pending amounts.`);
  }

  // Remove single line item
  function removeLineItem(piNumber: string, itemId: string) {
    setSelectedPIs((prev) =>
      prev
        .map((pi) => {
          if (pi.piNumber !== piNumber) return pi;
          return {
            ...pi,
            items: pi.items.filter((it) => it.id !== itemId),
          };
        })
        .filter((pi) => pi.items.length > 0),
    );
  }

  // Toggle receipt card expansion in overview
  function toggleReceiptExpanded(receiptId: string) {
    setExpandedReceiptIds((prev) => {
      const next = new Set(prev);
      if (next.has(receiptId)) next.delete(receiptId);
      else next.add(receiptId);
      return next;
    });
  }

  // Summary calculations
  const totalItemsCount = selectedPIs.reduce((sum, pi) => sum + pi.items.length, 0);
  const totalPendingUnits = selectedPIs.reduce(
    (sum, pi) => sum + pi.items.reduce((iSum, it) => iSum + it.pendingQty, 0),
    0,
  );
  const totalReceivedUnits = selectedPIs.reduce(
    (sum, pi) => sum + pi.items.reduce((iSum, it) => iSum + it.receivedQty, 0),
    0,
  );
  const totalRemainingBalanceUnits = Math.max(0, totalPendingUnits - totalReceivedUnits);

  // Submit Receiving Form
  async function handleSubmitReceiving(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (selectedPIs.length === 0) {
      toast.error("Please search and select at least one Purchase Request (PI).");
      return;
    }

    if (totalItemsCount === 0) {
      toast.error("No pending items found to receive. Please add at least one PI with items.");
      return;
    }

    // Flatten items for receipt, strictly enforcing receivedQty <= pendingQty
    const finalItems: GoodsReceiptItem[] = [];
    for (const pi of selectedPIs) {
      for (const it of pi.items) {
        const safeReceived = clampReceivedQty(it.receivedQty, it.pendingQty);
        if (safeReceived > 0) {
          finalItems.push({
            id: it.id,
            piNumber: pi.piNumber,
            piItemId: it.piItemId,
            supplierName: pi.supplierName,
            itemName: it.itemName,
            code: it.code,
            size: it.size,
            uom: it.uom,
            orderedQty: it.orderedQty,
            receivedQty: safeReceived,
          });
        }
      }
    }

    if (finalItems.length === 0) {
      toast.error("Please enter a received quantity greater than 0 for at least one item.");
      return;
    }

    const poNumbers = selectedPIs.map((p) => p.piNumber);
    const supplierNames = Array.from(new Set(selectedPIs.map((p) => p.supplierName)));
    const fullNotes = [
      vehicleChallanNo ? `Challan/Vehicle: ${vehicleChallanNo.trim()}` : null,
      receivingNotes.trim() ? receivingNotes.trim() : null,
    ]
      .filter(Boolean)
      .join(" · ");

    const ok = await onSaveReceiving({
      grnNumber: receivingNumber || getNextReceivingNumber(goodsReceipts),
      poNumbers,
      supplierNames,
      date: receivingDate,
      notes: fullNotes,
      items: finalItems,
    });

    if (ok) {
      setCreateViewOpen(false);
    }
  }

  // -------------------------------------------------------------
  // VIEW 1: CREATE RECEIVING FORM (Full-page clean workflow)
  // -------------------------------------------------------------
  if (createViewOpen) {
    return (
      <div className="space-y-6">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreateViewOpen(false)}
              className="-ml-3 h-9 px-3 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Receiving List
            </Button>
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Workspace / Procurement / Purchase Receiving
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
                Create Goods Receiving (GRN)
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Select one or multiple Purchase Requests (PI) to receive incoming goods, verify
                quantities, and update stock.
              </p>
            </div>
          </div>
        </header>

        <form onSubmit={handleSubmitReceiving} className="space-y-6">
          {/* Section 1: Receiving Details */}
          <section
            aria-label="Receiving Details"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xs"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">1. Receiving Details</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Receiving / GRN number and date for this goods receipt.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <label htmlFor="rcv-number" className="text-xs font-medium text-foreground">
                  Receiving / GRN Number
                </label>
                <Input
                  id="rcv-number"
                  value={receivingNumber}
                  onChange={(e) => setReceivingNumber(e.target.value)}
                  className="h-10 font-mono font-semibold text-foreground bg-background"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rcv-date" className="text-xs font-medium text-foreground">
                  Receiving Date
                </label>
                <Input
                  id="rcv-date"
                  type="date"
                  value={receivingDate}
                  onChange={(e) => setReceivingDate(e.target.value)}
                  className="h-10 bg-background"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rcv-challan" className="text-xs font-medium text-foreground">
                  Challan / Vehicle No (Optional)
                </label>
                <Input
                  id="rcv-challan"
                  placeholder="e.g. DC-9841 / MH-04-1234"
                  value={vehicleChallanNo}
                  onChange={(e) => setVehicleChallanNo(e.target.value)}
                  className="h-10 bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rcv-notes" className="text-xs font-medium text-foreground">
                  Remarks / Notes (Optional)
                </label>
                <Input
                  id="rcv-notes"
                  placeholder="e.g. Received in Godown A in good condition"
                  value={receivingNotes}
                  onChange={(e) => setReceivingNotes(e.target.value)}
                  className="h-10 bg-background"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Multi-PI Search & Selector */}
          <section
            aria-label="Select Purchase Indents"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xs"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  2. Search &amp; Select Purchase Indents (PI)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Search and pick one or more PIs. Each selected PI&rsquo;s items will stack below
                  automatically.
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                {selectedPIs.length} {selectedPIs.length === 1 ? "PI" : "PIs"} selected
              </span>
            </div>

            {/* Selected PI Chips at top */}
            {selectedPIs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-muted-foreground">Selected PIs:</span>
                {selectedPIs.map((pi) => (
                  <span
                    key={pi.piNumber}
                    className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
                  >
                    <span>{pi.piNumber}</span>
                    <span className="font-normal text-primary/70">· {pi.supplierName}</span>
                    <span className="font-mono text-[11px] text-primary/70">
                      ({pi.items.length} items)
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStackedPI(pi.piNumber)}
                      title={`Remove ${pi.piNumber}`}
                      className="ml-1 rounded-full p-0.5 hover:bg-primary/20 text-primary cursor-pointer transition-colors"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Multi-PI Search Input with Dropdown right below */}
            <div className="relative w-full" ref={piPickerContainerRef}>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="text"
                  value={piSearchQuery}
                  onChange={(e) => {
                    setPiSearchQuery(e.target.value);
                    setPiPickerOpen(true);
                  }}
                  onFocus={() => setPiPickerOpen(true)}
                  onClick={() => setPiPickerOpen(true)}
                  placeholder="Type PI number (e.g. PI-001) or vendor name to search and add..."
                  className="h-11 pl-10 pr-10 text-sm bg-background"
                />
                {piSearchQuery && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setPiSearchQuery("")}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {piPickerOpen && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1.5 shadow-xl text-card-foreground">
                  {availablePIs.length > 0 ? (
                    <div>
                      <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Available Purchase Requests ({availablePIs.length})
                      </p>
                      <div className="divide-y divide-border/40">
                        {availablePIs.map((po) => {
                          const pendingItems = getPendingItemsForPI(po, goodsReceipts);
                          const totalPendingForPI = pendingItems.reduce(
                            (sum, item) => sum + item.pendingQty,
                            0,
                          );
                          return (
                            <button
                              key={po.id}
                              type="button"
                              onClick={() => handleSelectPI(po)}
                              className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md hover:bg-accent cursor-pointer transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-sm text-foreground">
                                    {po.poNumber}
                                  </span>
                                  <span className="inline-flex rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                    {po.status}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground truncate mt-0.5">
                                  {po.supplierName} · {pendingItems.length} pending{" "}
                                  {pendingItems.length === 1 ? "item" : "items"} (
                                  {totalPendingForPI} units) · Created {po.date}
                                </p>
                              </div>
                              <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shrink-0">
                                <Plus className="size-3.5" aria-hidden="true" />
                                Select PI
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 py-6 text-center text-xs text-muted-foreground space-y-1">
                      <p className="font-medium text-foreground text-sm">
                        {piSearchQuery
                          ? "No matching pending PIs found"
                          : pendingPIs.length === 0
                            ? "No pending PIs available"
                            : "All pending PIs already added"}
                      </p>
                      <p>
                        {piSearchQuery
                          ? `No pending purchase requests match "${piSearchQuery}".`
                          : pendingPIs.length === 0
                            ? "All Purchase Requests have been 100% received."
                            : "All available pending purchase requests have been appended to this receiving."}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 3: Dynamic Item Listing & Stacking */}
          <section aria-label="Receiving Items" className="space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  3. Stacked Receiving Items List
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pending items from selected PIs stacked below. Received quantities cannot exceed
                  remaining pending balances.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  Total Items: <strong className="text-foreground">{totalItemsCount}</strong>
                </span>
                <span>·</span>
                <span>
                  Pending: <strong className="text-foreground">{totalPendingUnits}</strong>
                </span>
                <span>·</span>
                <span>
                  Receiving Now: <strong className="text-success">{totalReceivedUnits}</strong>
                </span>
                <span>·</span>
                <span>
                  Remaining Balance:{" "}
                  <strong className="text-amber-700">{totalRemainingBalanceUnits}</strong>
                </span>
              </div>
            </div>

            {selectedPIs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center space-y-3">
                <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary mx-auto">
                  <ArrowDownToLine className="size-6" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-sm mx-auto">
                  <p className="text-base font-semibold text-foreground">No PIs selected yet</p>
                  <p className="text-xs text-muted-foreground">
                    Use the search box above to search and select Purchase Requests (PIs). Their
                    pending items will stack here for quantity verification.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {selectedPIs.map((pi, piIdx) => (
                  <article
                    key={pi.piNumber}
                    className="rounded-xl border border-border bg-card overflow-hidden shadow-2xs"
                  >
                    {/* PI Group Header */}
                    <div className="flex flex-col gap-3 bg-muted/30 px-5 py-3.5 border-b border-border sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="grid size-6 place-items-center rounded bg-primary/10 font-mono text-xs font-bold text-primary">
                          #{piIdx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-bold text-foreground">
                            {pi.piNumber}
                          </span>
                          <span className="text-muted-foreground/40">·</span>
                          <span className="font-semibold text-foreground text-sm">
                            {pi.supplierName}
                          </span>
                        </div>
                        <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground font-mono">
                          {pi.items.length} pending {pi.items.length === 1 ? "item" : "items"}
                        </span>
                        <span className="text-xs text-muted-foreground hidden md:inline">
                          Date: {pi.date}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fillAllPendingQty(pi.piNumber)}
                          className="h-8 px-2.5 text-xs font-medium cursor-pointer"
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          Fill All Pending
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeStackedPI(pi.piNumber)}
                          className="h-8 px-2.5 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          Remove PI
                        </Button>
                      </div>
                    </div>

                    {/* PI Stacked Items Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/15 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                            <th className="py-2.5 px-3 min-w-[200px]">Item Description</th>
                            <th className="py-2.5 px-3 w-32">Size / Unit</th>
                            <th className="py-2.5 px-3 w-32 text-center">Receivable Qty</th>
                            <th className="py-2.5 px-3 w-48 text-center">Received Qty</th>
                            <th className="py-2.5 px-3 w-32 text-center">Pending Balance</th>
                            <th className="py-2.5 px-3 w-32 text-center">Receipt Status</th>
                            <th className="py-2.5 pl-2 pr-4 w-12 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border bg-background">
                          {pi.items.map((it, idx) => {
                            const sizeOrUom = it.size || it.uom || "—";
                            const pendingBalance = calculatePendingBalanceAfterCurrent(
                              it.pendingQty,
                              it.receivedQty,
                            );
                            const isFull = it.receivedQty === it.pendingQty;
                            const isPartial = it.receivedQty > 0 && it.receivedQty < it.pendingQty;
                            const isZero = it.receivedQty === 0;

                            return (
                              <tr key={it.id} className="transition-colors hover:bg-muted/20">
                                <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="space-y-0.5">
                                    <p className="font-semibold text-foreground text-sm">
                                      {it.itemName}
                                    </p>
                                    <p className="font-mono text-xs text-muted-foreground">
                                      {it.code}
                                    </p>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-xs text-muted-foreground">
                                  {sizeOrUom}
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                                    {it.pendingQty}
                                  </span>
                                  {it.previouslyReceivedQty > 0 && (
                                    <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                      Ord {it.orderedQty} · Prev {it.previouslyReceivedQty}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Decrease received quantity for ${it.itemName}`}
                                      disabled={it.receivedQty <= 0}
                                      onClick={() =>
                                        handleQtyChange(
                                          pi.piNumber,
                                          it.id,
                                          Math.max(0, it.receivedQty - 1),
                                        )
                                      }
                                      className="size-8 shrink-0 cursor-pointer"
                                    >
                                      <Minus className="size-3.5" aria-hidden="true" />
                                    </Button>
                                    <Input
                                      type="number"
                                      min="0"
                                      max={it.pendingQty}
                                      step="1"
                                      aria-label={`Received quantity for ${it.itemName}`}
                                      value={it.receivedQty}
                                      onChange={(e) =>
                                        handleQtyChange(
                                          pi.piNumber,
                                          it.id,
                                          Number(e.target.value) || 0,
                                        )
                                      }
                                      className="h-8 w-20 text-center font-mono font-semibold tabular-nums bg-background"
                                    />
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Increase received quantity for ${it.itemName}`}
                                      disabled={it.receivedQty >= it.pendingQty}
                                      onClick={() =>
                                        handleQtyChange(pi.piNumber, it.id, it.receivedQty + 1)
                                      }
                                      className="size-8 shrink-0 cursor-pointer"
                                    >
                                      <Plus className="size-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`font-mono text-sm font-semibold tabular-nums ${
                                      pendingBalance === 0 ? "text-success" : "text-amber-700"
                                    }`}
                                  >
                                    {pendingBalance}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  {isFull && (
                                    <span className="inline-flex items-center rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                                      Full
                                    </span>
                                  )}
                                  {isPartial && (
                                    <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                      Partial ({it.receivedQty}/{it.pendingQty})
                                    </span>
                                  )}
                                  {isZero && (
                                    <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                      Not Received (0)
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 pl-2 pr-4 text-right">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Remove ${it.itemName}`}
                                    onClick={() => removeLineItem(pi.piNumber, it.id)}
                                    className="size-8 text-muted-foreground hover:text-destructive cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Form Actions Footer */}
          <div className="sticky bottom-0 z-10 -mx-6 -mb-6 bg-background/95 backdrop-blur-sm p-4 sm:p-5 border-t border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-b-xl shadow-lg">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-muted-foreground">
                Stacked PIs: <strong className="text-foreground">{selectedPIs.length}</strong>
              </span>
              <span className="text-muted-foreground">
                Total Items: <strong className="text-foreground">{totalItemsCount}</strong>
              </span>
              <span className="text-muted-foreground">
                Total Units Received:{" "}
                <strong className="text-success text-base">{totalReceivedUnits}</strong>
              </span>
              <span className="text-muted-foreground">
                Pending Balance:{" "}
                <strong className="text-amber-700">{totalRemainingBalanceUnits}</strong>
              </span>
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateViewOpen(false)}
                className="h-11 px-5 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSaving || selectedPIs.length === 0 || totalReceivedUnits === 0}
                className="h-11 px-6 font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <PackageCheck className="size-4" aria-hidden="true" />
                {isSaving ? "Saving Receiving..." : "Confirm & Save Receiving"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW 2: RECEIVING OVERVIEW & HISTORY (Default List)
  // -------------------------------------------------------------
  return (
    <div className="space-y-8">
      {/* Top Header */}
      <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Workspace / Procurement</p>
          <h1 className="mt-2 text-3xl font-semibold leading-tight text-foreground">
            Purchase Receiving
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Receive and verify incoming items against multiple Purchase Requests (PI), log Goods
            Receipt Notes (GRN), and update warehouse inventory stock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onSwitchToPI && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToPI}
              className="h-11 px-4 text-sm font-medium cursor-pointer"
            >
              <FileText className="size-4" aria-hidden="true" />
              View Purchase Requests (PI)
            </Button>
          )}
          <Button
            type="button"
            onClick={openCreateReceiving}
            className="h-11 px-6 text-sm font-semibold whitespace-nowrap cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Plus aria-hidden="true" className="size-5" />
            Create Receiving
          </Button>
        </div>
      </header>

      {/* Summary Metrics Bar */}
      <section
        aria-label="Receiving statistics"
        className="grid gap-3 border-b border-border pb-6 sm:grid-cols-3 sm:gap-6"
      >
        <div className="rounded-lg border border-border bg-card p-4 space-y-1 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Total Goods Receipts (GRN)</p>
          <p className="font-mono text-2xl font-bold text-foreground">{goodsReceipts.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">Available PIs to Receive</p>
          <p className="font-mono text-2xl font-bold text-foreground">{pendingPIs.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1 shadow-2xs">
          <p className="text-xs font-medium text-muted-foreground">
            Total Items Received (All-Time)
          </p>
          <p className="font-mono text-2xl font-bold text-success">
            {goodsReceipts.reduce(
              (sum, grn) => sum + grn.items.reduce((iSum, it) => iSum + it.receivedQty, 0),
              0,
            )}
          </p>
        </div>
      </section>

      {/* Search Bar */}
      <section
        aria-label="Search receivings"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <p className="text-sm font-semibold text-foreground">
          Receiving History ({filteredReceipts.length})
        </p>
        <div className="relative w-full sm:max-w-xs">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={overviewSearch}
            onChange={(e) => setOverviewSearch(e.target.value)}
            placeholder="Search by RCV no, PI no, vendor, or item..."
            className="h-10 pl-10 text-sm bg-background"
          />
        </div>
      </section>

      {/* List of Goods Receipts */}
      <section aria-label="Goods receipts list" className="space-y-3">
        {filteredReceipts.map((rcv) => {
          const isExpanded = expandedReceiptIds.has(rcv.id);
          const totalUnitsInReceipt = rcv.items.reduce((sum, it) => sum + it.receivedQty, 0);

          return (
            <article
              key={rcv.id}
              className="rounded-lg border border-border bg-card shadow-2xs transition-all hover:border-border/80"
            >
              {/* Single-line Compact Header */}
              <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
                {/* Left group */}
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 min-w-0">
                  <span className="font-mono text-sm font-bold text-foreground shrink-0">
                    {rcv.grnNumber}
                  </span>
                  <span className="text-muted-foreground/40 hidden sm:inline select-none">·</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {rcv.poNumbers.map((poNum) => (
                      <span
                        key={poNum}
                        className="inline-flex items-center rounded border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs font-semibold text-foreground"
                      >
                        {poNum}
                      </span>
                    ))}
                  </div>
                  <span className="text-muted-foreground/40 hidden sm:inline select-none">·</span>
                  <p className="text-sm font-semibold text-foreground truncate max-w-[200px] sm:max-w-[280px]">
                    {rcv.supplierNames.join(", ")}
                  </p>
                  <span className="text-xs text-muted-foreground hidden lg:inline">{rcv.date}</span>
                </div>

                {/* Right group */}
                <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                  <span className="text-xs font-mono font-medium text-muted-foreground">
                    <strong className="text-success">{totalUnitsInReceipt}</strong> units (
                    {rcv.items.length} {rcv.items.length === 1 ? "item" : "items"})
                  </span>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleReceiptExpanded(rcv.id)}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? "Hide items list" : "See items list"}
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

              {/* Collapsible Details */}
              {isExpanded && (
                <div className="border-t border-border/80 bg-muted/10 p-4 sm:px-5 sm:py-4 space-y-3">
                  {rcv.notes && (
                    <p className="text-xs text-muted-foreground italic">Note: {rcv.notes}</p>
                  )}

                  <div className="overflow-x-auto rounded-md border border-border bg-card">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                        <tr>
                          <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                          <th className="py-2.5 px-3">PI Number</th>
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 w-32">Code</th>
                          <th className="py-2.5 px-3 w-28">Size / Unit</th>
                          <th className="py-2.5 px-3 w-24 text-center">Ordered</th>
                          <th className="py-2.5 px-3 text-right w-28 font-semibold text-foreground">
                            Received Qty
                          </th>
                          <th className="py-2.5 pl-3 pr-4 text-right w-32 font-semibold text-foreground">
                            Pending Balance
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {rcv.items.map((it, idx) => {
                          const balanceInfo = calculateHistoryItemPendingBalance(
                            it,
                            goodsReceipts,
                            purchaseOrders,
                          );
                          return (
                            <tr key={it.id} className="text-xs">
                              <td className="py-2.5 pl-3 pr-2 font-mono text-muted-foreground tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-foreground">
                                {it.piNumber}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-foreground">
                                {it.itemName}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-muted-foreground">
                                {it.code}
                              </td>
                              <td className="py-2.5 px-3 text-muted-foreground">
                                {it.size || it.uom || "—"}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-muted-foreground">
                                {balanceInfo.orderedQty}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-success">
                                {it.receivedQty}
                              </td>
                              <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums">
                                <span
                                  className={
                                    balanceInfo.pendingBalance === 0
                                      ? "text-success"
                                      : "text-amber-700"
                                  }
                                >
                                  {balanceInfo.pendingBalance}
                                </span>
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

        {filteredReceipts.length === 0 && (
          <div className="rounded-xl border border-border bg-card px-6 py-12 text-center space-y-3">
            <ClipboardCheck
              aria-hidden="true"
              className="mx-auto size-10 text-muted-foreground/60"
            />
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                {goodsReceipts.length === 0
                  ? "No Goods Receipts created yet"
                  : "No matching Goods Receipts"}
              </p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {goodsReceipts.length === 0
                  ? 'Click "Create Receiving" above to receive goods against one or multiple Purchase Requests (PI).'
                  : "Try adjusting your search query."}
              </p>
            </div>
            {goodsReceipts.length === 0 && (
              <Button
                type="button"
                onClick={openCreateReceiving}
                className="h-10 px-5 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-4" aria-hidden="true" />
                Create Receiving
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

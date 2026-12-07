import { useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronsUpDown,
  CircleAlert,
  ClipboardCheck,
  Eye,
  X,
} from "lucide-react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import type { SaleOrder } from "@/utils/sale-orders";
import {
  buildItemLedgerReport,
  type LedgerInventoryItem,
  type LedgerMasterItem,
  type LedgerStockMovement,
  type LedgerTransactionRow,
} from "@/utils/item-ledger";

function formatInr(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getDefaultFromDate(): string {
  const d = new Date();
  d.setMonth(d.getMonth() - 3);
  return d.toISOString().slice(0, 10);
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ItemLedgerView({
  inventoryItems,
  masterItems,
  purchaseOrders,
  goodsReceipts,
  stockMovements,
  saleOrders,
  selectedItemCode,
  onSelectItemCode,
  onClose,
}: {
  inventoryItems: LedgerInventoryItem[];
  masterItems: LedgerMasterItem[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  stockMovements: LedgerStockMovement[];
  saleOrders: SaleOrder[];
  selectedItemCode: string | null;
  onSelectItemCode: (code: string) => void;
  onClose: () => void;
}) {
  const initialCode = selectedItemCode ?? inventoryItems[0]?.code ?? "";
  const [draftItemCode, setDraftItemCode] = useState(initialCode);
  const [draftFromDate, setDraftFromDate] = useState(getDefaultFromDate);
  const [draftToDate, setDraftToDate] = useState(getTodayIso);

  const [appliedItemCode, setAppliedItemCode] = useState(initialCode);
  const [appliedFromDate, setAppliedFromDate] = useState(getDefaultFromDate);
  const [appliedToDate, setAppliedToDate] = useState(getTodayIso);

  const [itemSelectorOpen, setItemSelectorOpen] = useState(false);
  const [activeRowDetail, setActiveRowDetail] = useState<LedgerTransactionRow | null>(null);

  const masterByCode = useMemo(() => {
    const map = new Map<string, LedgerMasterItem>();
    for (const m of masterItems) {
      map.set(m.code.trim().toLowerCase(), m);
    }
    return map;
  }, [masterItems]);

  const effectiveCode = appliedItemCode || selectedItemCode || inventoryItems[0]?.code || "";

  const report = useMemo(() => {
    return buildItemLedgerReport({
      itemCode: effectiveCode,
      fromDate: appliedFromDate,
      toDate: appliedToDate,
      inventoryItems,
      masterItems,
      purchaseOrders,
      goodsReceipts,
      stockMovements,
      saleOrders,
    });
  }, [
    effectiveCode,
    appliedFromDate,
    appliedToDate,
    inventoryItems,
    masterItems,
    purchaseOrders,
    goodsReceipts,
    stockMovements,
    saleOrders,
  ]);

  const draftMaster = masterByCode.get(draftItemCode.trim().toLowerCase());
  const draftInv = inventoryItems.find(
    (i) => i.code.trim().toLowerCase() === draftItemCode.trim().toLowerCase(),
  );

  function handleApplyFilter() {
    const nextCode = draftItemCode || inventoryItems[0]?.code || "";
    setAppliedItemCode(nextCode);
    setAppliedFromDate(draftFromDate);
    setAppliedToDate(draftToDate);
    if (nextCode) {
      onSelectItemCode(nextCode);
    }
  }

  const fromDateDisplay = report.fromDate || "Start";
  const toDateDisplay = report.toDate || getTodayIso();

  return (
    <div className="space-y-6">
      {/* 1. Header & Navigation */}
      <header className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-9 px-3 gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Inventory Summary
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-9 px-3 gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="size-4" aria-hidden="true" />
            Close Full-Screen View
          </Button>
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-foreground">
            Item Ledger
          </h1>
        </div>
      </header>

      {/* 2. Filter & Action Bar */}
      <section
        aria-label="Ledger filter controls"
        className="rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="space-y-1.5 md:col-span-5">
            <label htmlFor="ledger-item-selector" className="text-xs font-medium text-foreground">
              Item <span className="text-destructive">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              <Popover open={itemSelectorOpen} onOpenChange={setItemSelectorOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="ledger-item-selector"
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={itemSelectorOpen}
                    className="h-10 flex-1 min-w-0 justify-between px-3 font-normal bg-background cursor-pointer"
                  >
                    <span className="truncate text-left text-sm text-foreground">
                      {draftInv ? (
                        <>
                          {draftInv.code} - {draftInv.name}
                          {draftMaster?.size ? ` - ${draftMaster.size}` : ""}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Select an item...</span>
                      )}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 text-muted-foreground" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[var(--radix-popover-trigger-width)] min-w-[260px] max-w-[calc(100vw-2rem)] p-0"
                  align="start"
                >
                  <Command>
                    <CommandInput placeholder="Search by code, name or specs..." />
                    <CommandList className="max-h-64">
                      <CommandEmpty>No matching items found.</CommandEmpty>
                      <CommandGroup>
                        {inventoryItems.map((inv) => {
                          const m = masterByCode.get(inv.code.trim().toLowerCase());
                          const isSelected =
                            inv.code.trim().toLowerCase() === draftItemCode.trim().toLowerCase();
                          return (
                            <CommandItem
                              key={inv.id}
                              value={`${inv.code} ${inv.name} ${m?.size ?? ""} ${inv.location}`}
                              onSelect={() => {
                                setDraftItemCode(inv.code);
                                setItemSelectorOpen(false);
                              }}
                              className="cursor-pointer"
                            >
                              <Check
                                className={`mr-2 size-4 shrink-0 ${
                                  isSelected ? "opacity-100 text-primary" : "opacity-0"
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate font-medium text-xs text-foreground">
                                    {inv.code} - {inv.name}
                                    {m?.size ? ` - ${m.size}` : ""}
                                  </span>
                                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                                    {inv.onHand} {m?.uom ?? "Units"}
                                  </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {inv.location}
                                </p>
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {draftItemCode && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Clear selected item"
                  onClick={() => setDraftItemCode("")}
                  className="h-10 w-10 shrink-0 bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="ledger-from-date" className="text-xs font-medium text-foreground">
              From Date
            </label>
            <Input
              id="ledger-from-date"
              type="date"
              value={draftFromDate}
              onChange={(e) => setDraftFromDate(e.target.value)}
              className="h-10 bg-background tabular-nums"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="ledger-to-date" className="text-xs font-medium text-foreground">
              To Date
            </label>
            <Input
              id="ledger-to-date"
              type="date"
              value={draftToDate}
              onChange={(e) => setDraftToDate(e.target.value)}
              className="h-10 bg-background tabular-nums"
            />
          </div>

          <div className="md:col-span-3 flex justify-end">
            <Button
              type="button"
              onClick={handleApplyFilter}
              className="h-10 w-full md:w-auto px-5 bg-orange-600 hover:bg-orange-700 text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="size-4" aria-hidden="true" />
              View Ledger
            </Button>
          </div>
        </div>
      </section>

      {/* Summary KPI Cards (4-column row) */}
      <section aria-label="Selected item summary" className="space-y-4">
        <div className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold text-foreground">{report.itemName}</h2>
                <span className="inline-flex items-center rounded border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                  {report.itemCode}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {report.specs ? (
                  <>
                    Specs: <strong className="text-foreground">{report.specs}</strong> ·{" "}
                  </>
                ) : null}
                UOM: <strong className="text-foreground">{report.uom}</strong> · Location:{" "}
                <strong className="text-foreground">{report.location}</strong> · Reorder threshold:{" "}
                <strong className="text-foreground tabular-nums">{report.reorderAt}</strong>
              </p>
            </div>

            <div className="rounded-md border border-border bg-muted/40 px-4 py-2.5 sm:text-right shrink-0">
              <p className="text-xs font-medium text-muted-foreground">Current On-Hand Stock</p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-700">
                {report.currentOnHand}{" "}
                <span className="text-xs font-medium text-muted-foreground">{report.uom}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-md border border-border bg-background p-4">
              <p className="text-xs font-medium text-muted-foreground">Opening Balance</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
                {report.openingQty}{" "}
                <span className="text-xs font-normal text-muted-foreground">{report.uom}</span>
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {formatInr(report.openingValue)}
              </p>
            </div>

            <div className="rounded-md border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">Total IN</p>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {report.totalInCount} {report.totalInCount === 1 ? "receipt" : "receipts"}
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
                +{report.totalInQty}{" "}
                <span className="text-xs font-normal text-muted-foreground">{report.uom}</span>
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {formatInr(report.totalInValue)}
              </p>
            </div>

            <div className="rounded-md border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">Total OUT</p>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {report.totalOutCount} {report.totalOutCount === 1 ? "issue" : "issues"}
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-red-600">
                −{report.totalOutQty}{" "}
                <span className="text-xs font-normal text-muted-foreground">{report.uom}</span>
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {formatInr(report.totalOutValue)}
              </p>
            </div>

            <div className="rounded-md border border-border bg-background p-4">
              <p className="text-xs font-medium text-muted-foreground">Closing Balance</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-blue-600">
                {report.closingQty}{" "}
                <span className="text-xs font-normal text-muted-foreground">{report.uom}</span>
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {formatInr(report.closingValue)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Reconciliation / Tally Banner & Store Breakdown Table */}
      <section aria-label="Reconciliation tally and store breakdown" className="space-y-3">
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            report.isReconciled
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-amber-300 bg-amber-50 text-amber-950"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 font-semibold">
            {report.isReconciled ? (
              <Check className="size-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <CircleAlert className="size-4 text-amber-700 shrink-0" aria-hidden="true" />
            )}
            <span>
              {report.isReconciled
                ? "TALLY: Item Ledger closing = Stock Ledger balance"
                : `VARIANCE: Item Ledger closing (${report.closingQty}) ≠ Stock Ledger balance (${report.currentOnHand})`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-xs">
            <span>
              Item Ledger (as of {toDateDisplay}):{" "}
              <strong className="font-bold">{report.closingQty}</strong>
            </span>
            <span>
              Stock Ledger (as of {toDateDisplay}):{" "}
              <strong className="font-bold">{report.currentOnHand}</strong>
            </span>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-muted/70 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Store</th>
                  <th className="px-4 py-2.5 font-medium">UOM</th>
                  <th className="px-4 py-2.5 text-right font-medium">Item Ledger</th>
                  <th className="px-4 py-2.5 text-right font-medium">Stock Ledger</th>
                  <th className="px-4 py-2.5 text-right font-medium">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.storeBreakdown.map((row) => (
                  <tr key={row.store} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-medium text-foreground">{row.store}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{row.uom}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {row.itemLedgerQty}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {row.stockLedgerQty}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        row.diff === 0 ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {row.diff > 0 ? `+${row.diff}` : row.diff}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden divide-y divide-border">
            {report.storeBreakdown.map((row) => (
              <div key={row.store} className="p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground break-words">{row.store}</span>
                  <span className="text-muted-foreground shrink-0">{row.uom}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div>
                    <span className="text-muted-foreground block text-[10px]">Item Ledger</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {row.itemLedgerQty}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px]">Stock Ledger</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {row.stockLedgerQty}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-muted-foreground block text-[10px]">Diff</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        row.diff === 0 ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {row.diff > 0 ? `+${row.diff}` : row.diff}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Selected Item Context Banner & Detailed Transaction History Table */}
      <section aria-label="Main transaction ledger" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <div>
            <strong>{report.itemCode}</strong> · {report.itemName} · Date Range:{" "}
            <span className="font-mono tabular-nums">
              {fromDateDisplay} to {toDateDisplay}
            </span>
          </div>
          <p className="text-amber-900">
            Click any row to see full details. Green rows are Indent Clearance (cross-verified).
          </p>
        </div>

        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead className="bg-muted/70 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-3 py-3 font-medium">Date</th>
                  <th className="px-3 py-3 font-medium">Transaction</th>
                  <th className="px-3 py-3 font-medium">Doc / Reference</th>
                  <th className="px-3 py-3 font-medium">Order No</th>
                  <th className="px-3 py-3 font-medium">Party / User</th>
                  <th className="px-3 py-3 font-medium">Store</th>
                  <th className="px-3 py-3 text-right font-medium">IN Qty</th>
                  <th className="px-3 py-3 text-right font-medium">OUT Qty</th>
                  <th className="px-3 py-3 text-right font-medium">Rate</th>
                  <th className="px-3 py-3 text-right font-medium">Value</th>
                  <th className="px-3 py-3 text-right font-medium">Balance</th>
                  <th className="px-3 py-3 text-center font-medium w-10">
                    <span className="sr-only">Inspect</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {/* Opening Balance Summary Row */}
                <tr className="bg-muted/35 font-medium">
                  <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                    {fromDateDisplay}
                  </td>
                  <td className="px-3 py-2.5 text-foreground" colSpan={5}>
                    Opening Balance (before {fromDateDisplay})
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    —
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    —
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    {formatInr(report.defaultRate)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                    {formatInr(report.openingValue)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-foreground">
                    {report.openingQty}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>

                {report.transactions.map((row) => {
                  const isInTx = row.inQty > 0 && row.outQty === 0;
                  const isOutTx = row.outQty > 0;
                  const isDealloc = row.transaction.toLowerCase().includes("deallocation");
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setActiveRowDetail(row)}
                      className={`transition-colors ${
                        row.isIndentClearance
                          ? "bg-emerald-50/90 hover:bg-emerald-100/80"
                          : "hover:bg-muted/40"
                      } cursor-pointer`}
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                        {row.date}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-medium ${
                          isDealloc
                            ? "text-amber-700"
                            : isInTx
                              ? "text-emerald-700"
                              : isOutTx
                                ? "text-red-600"
                                : "text-foreground"
                        }`}
                      >
                        {row.transaction}
                        {row.crossVerified ? (
                          <span className="ml-1.5 text-[11px] font-normal text-emerald-700">
                            {" "}
                            (Indent Clearance)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-medium text-foreground">
                        {row.docRef}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-muted-foreground">{row.orderNo}</td>
                      <td className="px-3 py-2.5 text-foreground">{row.partyOrUser}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{row.store}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-600">
                        {row.inQty > 0 ? `+${row.inQty}` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-red-600">
                        {row.outQty > 0 ? `−${row.outQty}` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                        {formatInr(row.rate)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                        {formatInr(row.value)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-blue-600">
                        {row.balance}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveRowDetail(row);
                          }}
                          aria-label={`View details for ${row.transaction} ${row.docRef}`}
                          className="inline-flex size-7 items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {report.transactions.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-4 py-8 text-center text-muted-foreground">
                      No stock ledger transactions recorded in the selected date range.
                    </td>
                  </tr>
                )}

                {/* Closing Balance Summary Row */}
                <tr className="bg-muted/50 font-semibold border-t border-border">
                  <td className="px-3 py-3 font-mono tabular-nums text-muted-foreground">
                    {toDateDisplay}
                  </td>
                  <td className="px-3 py-3 text-foreground" colSpan={5}>
                    Closing Balance (as of {toDateDisplay})
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-600">
                    +{report.totalInQty}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600">
                    −{report.totalOutQty}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-muted-foreground">
                    {formatInr(report.defaultRate)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-foreground">
                    {formatInr(report.closingValue)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-blue-600">
                    {report.closingQty}
                  </td>
                  <td className="px-3 py-3" />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Transactions Card View for Phones */}
          <div className="divide-y divide-border md:hidden">
            {/* Opening Balance Card */}
            <div className="p-3 bg-muted/20 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">Opening Balance</span>
                <span className="font-mono text-muted-foreground">{fromDateDisplay}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Value: {formatInr(report.openingValue)}</span>
                <span className="font-bold text-foreground font-mono tabular-nums">
                  {report.openingQty} units
                </span>
              </div>
            </div>

            {report.transactions.map((row) => {
              const isInTx = row.inQty > 0 && row.outQty === 0;
              const isOutTx = row.outQty > 0;
              const isDealloc = row.transaction.toLowerCase().includes("deallocation");
              return (
                <div
                  key={row.id}
                  onClick={() => setActiveRowDetail(row)}
                  className={`p-3 space-y-2 cursor-pointer transition-colors ${
                    row.isIndentClearance ? "bg-emerald-50/70" : "hover:bg-muted/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`font-semibold text-xs ${
                            isDealloc
                              ? "text-amber-700"
                              : isInTx
                                ? "text-emerald-700"
                                : isOutTx
                                  ? "text-red-600"
                                  : "text-foreground"
                          }`}
                        >
                          {row.transaction}
                        </span>
                        {row.isIndentClearance && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-medium">
                            Clearance
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                        {row.date} · {row.docRef || "—"}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-bold text-sm text-blue-600 tabular-nums">
                        Bal: {row.balance}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground truncate">
                    Party: <span className="text-foreground">{row.partyUser || "—"}</span>
                    {row.orderNo && ` · Order: ${row.orderNo}`}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-border/50 text-[11px] font-mono">
                    <div>
                      <span className="text-muted-foreground block text-[10px]">IN / OUT</span>
                      {row.inQty > 0 && (
                        <span className="text-emerald-600 font-semibold tabular-nums">
                          +{row.inQty}
                        </span>
                      )}
                      {row.outQty > 0 && (
                        <span className="text-red-600 font-semibold tabular-nums">
                          −{row.outQty}
                        </span>
                      )}
                      {row.inQty === 0 && row.outQty === 0 && (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px]">RATE</span>
                      <span className="text-foreground tabular-nums">{formatInr(row.rate)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-muted-foreground block text-[10px]">VALUE</span>
                      <span className="text-foreground font-semibold tabular-nums">
                        {formatInr(row.value)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {report.transactions.length === 0 && (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No stock ledger transactions recorded in the selected date range.
              </div>
            )}

            {/* Closing Balance Card */}
            <div className="p-3 bg-muted/40 space-y-1 text-xs border-t border-border">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">Closing Balance</span>
                <span className="font-mono text-muted-foreground">{toDateDisplay}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Value: {formatInr(report.closingValue)}</span>
                <span className="font-bold text-blue-600 font-mono tabular-nums">
                  {report.closingQty} units
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Incoming Vendor Receipts & Outgoing Movements Breakdown Tables */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-3 min-w-0">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
            <ArrowDownToLine className="size-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>Incoming Vendor Receipts &amp; Purchase History</span>
          </h3>
          <div className="hidden sm:block overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/70 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">GRN Ref</th>
                  <th className="px-3 py-2.5 font-medium">Supplier Name</th>
                  <th className="px-3 py-2.5 font-medium">PO Ref</th>
                  <th className="px-3 py-2.5 text-right font-medium">Received Qty</th>
                  <th className="px-3 py-2.5 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.incomingReceipts.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/40">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                      {row.date}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-foreground">
                      {row.grnNumber}
                      {row.refType === "Direct Shipment" ? (
                        <span className="block text-[10px] font-sans font-normal text-amber-700">
                          Direct Shipment
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-foreground">{row.supplierName}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-muted-foreground">
                      {row.piNumber}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-emerald-600 tabular-nums">
                      +{row.qty}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                      {formatInr(row.rate)}
                    </td>
                  </tr>
                ))}
                {report.incomingReceipts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                      No incoming vendor receipts recorded for this item in range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden divide-y divide-border rounded-md border border-border">
            {report.incomingReceipts.map((row) => (
              <div key={row.id} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-foreground">{row.grnNumber}</p>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {row.date} · PO {row.piNumber}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <span className="font-bold text-emerald-600 tabular-nums">+{row.qty}</span>
                    <p className="text-[11px] text-foreground tabular-nums">
                      {formatInr(row.rate)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="truncate font-medium text-foreground">{row.supplierName}</span>
                  {row.refType === "Direct Shipment" && (
                    <span className="text-[10px] font-medium text-amber-700 shrink-0">
                      Direct Shipment
                    </span>
                  )}
                </div>
              </div>
            ))}
            {report.incomingReceipts.length === 0 && (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                No incoming vendor receipts recorded for this item in range.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-3 min-w-0">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
            <ArrowUpFromLine className="size-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>Outgoing Movements &amp; Sale Orders</span>
          </h3>
          <div className="hidden sm:block overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/70 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Reference / SO</th>
                  <th className="px-3 py-2.5 font-medium">Party / Destination</th>
                  <th className="px-3 py-2.5 font-medium">Direction</th>
                  <th className="px-3 py-2.5 text-right font-medium">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.outgoingMovements.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/40">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                      {row.date}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-foreground">
                      {row.reference}
                      {row.status ? (
                        <span className="block text-[10px] font-sans font-normal text-muted-foreground">
                          {row.status}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-foreground">{row.partyOrDestination}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                          row.direction === "Receive"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {row.direction}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        row.direction === "Receive" ? "text-emerald-600" : "text-red-600"
                      }`}
                    >
                      {row.direction === "Receive" ? "+" : "−"}
                      {row.quantity}
                    </td>
                  </tr>
                ))}
                {report.outgoingMovements.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                      No outgoing movements or sale orders recorded for this item in range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden divide-y divide-border rounded-md border border-border">
            {report.outgoingMovements.map((row) => (
              <div key={row.id} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-foreground break-words">
                      {row.reference}
                    </p>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {row.date}
                      {row.status ? ` · ${row.status}` : ""}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        row.direction === "Receive" ? "text-emerald-600" : "text-red-600"
                      }`}
                    >
                      {row.direction === "Receive" ? "+" : "−"}
                      {row.quantity}
                    </span>
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        row.direction === "Receive"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {row.direction}
                    </span>
                  </div>
                </div>
                <p className="text-muted-foreground truncate">{row.partyOrDestination}</p>
              </div>
            ))}
            {report.outgoingMovements.length === 0 && (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                No outgoing movements or sale orders recorded for this item in range.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Transaction Row Detail Modal */}
      <Dialog
        open={activeRowDetail !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRowDetail(null);
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Transaction Detail — {activeRowDetail?.docRef}</DialogTitle>
            <DialogDescription>
              Full traceability record for {report.itemCode} ({report.itemName})
            </DialogDescription>
          </DialogHeader>
          {activeRowDetail && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-border bg-muted/30 p-3.5">
                <div>
                  <p className="text-muted-foreground">Transaction Type</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    {activeRowDetail.transaction}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Date</p>
                  <p className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                    {activeRowDetail.date}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Doc / Reference</p>
                  <p className="mt-0.5 font-mono font-semibold text-foreground">
                    {activeRowDetail.docRef}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Order No / PO</p>
                  <p className="mt-0.5 font-mono font-semibold text-foreground">
                    {activeRowDetail.orderNo}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Party / User</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    {activeRowDetail.partyOrUser}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Store</p>
                  <p className="mt-0.5 font-semibold text-foreground">{activeRowDetail.store}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Quantity Change</p>
                  <p className="mt-0.5 font-mono font-bold tabular-nums text-foreground">
                    {activeRowDetail.inQty > 0
                      ? `+${activeRowDetail.inQty} ${report.uom} (IN)`
                      : `−${activeRowDetail.outQty} ${report.uom} (OUT)`}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Running Balance</p>
                  <p className="mt-0.5 font-mono font-bold tabular-nums text-blue-600">
                    {activeRowDetail.balance} {report.uom}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Rate</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                    {formatInr(activeRowDetail.rate)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Total Value</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                    {formatInr(activeRowDetail.value)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3.5 py-2.5">
                <span className="text-muted-foreground">Cross-Verification</span>
                <span
                  className={`font-semibold ${
                    activeRowDetail.crossVerified ? "text-emerald-700" : "text-muted-foreground"
                  }`}
                >
                  {activeRowDetail.crossVerified
                    ? "Order Clearance — Cross-Verified with PO"
                    : activeRowDetail.details.approvalStatus || "Standard Ledger Entry"}
                </span>
              </div>

              {activeRowDetail.details.notes ? (
                <div className="rounded-md border border-border bg-background p-3">
                  <p className="text-muted-foreground mb-1">Notes</p>
                  <p className="text-foreground">{activeRowDetail.details.notes}</p>
                </div>
              ) : null}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveRowDetail(null)}
              className="cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

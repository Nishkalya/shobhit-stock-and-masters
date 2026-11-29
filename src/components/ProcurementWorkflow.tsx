import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronsUpDown,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  Truck,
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type ProcurementStatus =
  "Indent Sent" | "Packing List Received" | "Final PO" | "GRN & Billed";

export type POItem = {
  id: string;
  itemName: string;
  code: string;
  expectedQty: number;
  indentQty?: number | undefined;
  indentSize?: string | undefined;
  packedQty?: number | undefined;
  packedSize?: string | undefined;
  uom?: string | undefined;
  unitRate?: number | undefined;
  isVendorAdded?: boolean | undefined;
};

export type PurchaseOrder = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: ProcurementStatus;
  items: POItem[];
};

export type ReceivedItemDetail = {
  itemName: string;
  code: string;
  size?: string | undefined;
  expectedQty: number;
  receivedQty: number;
  unitRate?: number | undefined;
  lineTotal?: number | undefined;
  isExtra: boolean;
};

export type GoodsReceipt = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  items: ReceivedItemDetail[];
  notes: string;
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
  uom?: string | undefined;
};

type StepFilter = "All" | ProcurementStatus;

const STEP_ORDER: ProcurementStatus[] = [
  "Indent Sent",
  "Packing List Received",
  "Final PO",
  "GRN & Billed",
];

const STEP_META: Record<
  ProcurementStatus,
  {
    stepNumber: number;
    shortTitle: string;
    helper: string;
    badgeClass: string;
  }
> = {
  "Indent Sent": {
    stepNumber: 1,
    shortTitle: "Indent Sent",
    helper: "Rough request sent — flexible",
    badgeClass: "border-border bg-muted text-foreground",
  },
  "Packing List Received": {
    stepNumber: 2,
    shortTitle: "Packing List Received",
    helper: "Vendor actual dispatch logged",
    badgeClass: "border-warning/40 bg-warning/10 text-warning",
  },
  "Final PO": {
    stepNumber: 3,
    shortTitle: "Final PO",
    helper: "Confirmed from packing list",
    badgeClass: "border-primary/30 bg-primary/10 text-primary",
  },
  "GRN & Billed": {
    stepNumber: 4,
    shortTitle: "GRN & Billed",
    helper: "Goods received & bill ready",
    badgeClass: "border-success/40 bg-success/10 text-success",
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

function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getNextOrderNumber(
  prefix: "IND" | "PO" | "BILL",
  existingOrders: PurchaseOrder[],
): string {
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
  return `${prefix}-${maxNum + 1}`;
}

function suggestPoNumberFromIndent(indentNumber: string, existingOrders: PurchaseOrder[]): string {
  const match = indentNumber.match(/^IND[-_\s]*(.+)$/i);
  if (match?.[1]) {
    return `PO-${match[1]}`;
  }
  return getNextOrderNumber("PO", existingOrders);
}

function suggestBillNumber(poNumber: string, receipts: GoodsReceipt[]): string {
  const match = poNumber.match(/(\d+)/);
  if (match?.[1]) {
    return `BILL-${match[1]}`;
  }
  return `BILL-${101 + receipts.length}`;
}

function countPackingDifferences(items: POItem[]): number {
  return items.filter((item) => {
    if (item.isVendorAdded) return true;
    const indentQty = item.indentQty ?? item.expectedQty;
    const packedQty = item.packedQty ?? item.expectedQty;
    const indentSize = (item.indentSize ?? "").trim().toLowerCase();
    const packedSize = (item.packedSize ?? indentSize).trim().toLowerCase();
    return indentQty !== packedQty || indentSize !== packedSize;
  }).length;
}

type IndentDraftRow = {
  id: string;
  masterId: string;
  itemName: string;
  code: string;
  indentSize: string;
  uom: string;
  indentQty: string;
};

type PackingDraftRow = {
  id: string;
  itemName: string;
  code: string;
  indentQty: number;
  indentSize: string;
  uom: string;
  packedQty: string;
  packedSize: string;
  unitRate: string;
  isVendorAdded: boolean;
};

type GrnDraftRow = {
  id: string;
  itemName: string;
  code: string;
  size: string;
  expectedQty: number;
  receivedQty: string;
  unitRate: number;
  isExtra: boolean;
};

export function ProcurementWorkflow({
  purchaseOrders,
  goodsReceipts,
  supplierOptions,
  itemOptions,
  isSaving,
  onCreateIndent,
  onUpdateIndent,
  onSavePackingList,
  onGenerateFinalPo,
  onRecordGrnAndBill,
}: {
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  supplierOptions: SupplierMasterOption[];
  itemOptions: ItemMasterOption[];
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
  onSavePackingList: (orderId: string, items: POItem[]) => Promise<boolean>;
  onGenerateFinalPo: (
    orderId: string,
    payload: {
      poNumber: string;
      date: string;
      items: POItem[];
    },
  ) => Promise<boolean>;
  onRecordGrnAndBill: (payload: {
    order: PurchaseOrder;
    billNumber: string;
    receiptDate: string;
    items: ReceivedItemDetail[];
  }) => Promise<boolean>;
}) {
  const [stepFilter, setStepFilter] = useState<StepFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");

  // Step 1: Create / Edit Indent full-page view
  const [indentPageOpen, setIndentPageOpen] = useState(false);
  const [editingIndentOrder, setEditingIndentOrder] = useState<PurchaseOrder | null>(null);
  const [indentNumber, setIndentNumber] = useState("");
  const [indentSupplier, setIndentSupplier] = useState("");
  const [indentDate, setIndentDate] = useState(todayIso);
  const [indentRows, setIndentRows] = useState<IndentDraftRow[]>([]);
  const [vendorPopoverOpen, setVendorPopoverOpen] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [itemPickerSearch, setItemPickerSearch] = useState("");

  // Step 2: Vendor Packing List dialog
  const [packingDialogOpen, setPackingDialogOpen] = useState(false);
  const [packingOrder, setPackingOrder] = useState<PurchaseOrder | null>(null);
  const [packingRows, setPackingRows] = useState<PackingDraftRow[]>([]);
  const [extraPackMasterId, setExtraPackMasterId] = useState("");
  const [extraPackName, setExtraPackName] = useState("");
  const [extraPackCode, setExtraPackCode] = useState("");
  const [extraPackSize, setExtraPackSize] = useState("");
  const [extraPackQty, setExtraPackQty] = useState("1");
  const [extraPackRate, setExtraPackRate] = useState("0");

  // Step 3: Generate Final PO dialog
  const [finalPoDialogOpen, setFinalPoDialogOpen] = useState(false);
  const [finalPoOrder, setFinalPoOrder] = useState<PurchaseOrder | null>(null);
  const [finalPoNumber, setFinalPoNumber] = useState("");
  const [finalPoDate, setFinalPoDate] = useState(todayIso);

  // Step 4: GRN & Vendor Billing dialog
  const [grnDialogOpen, setGrnDialogOpen] = useState(false);
  const [grnOrder, setGrnOrder] = useState<PurchaseOrder | null>(null);
  const [grnRows, setGrnRows] = useState<GrnDraftRow[]>([]);
  const [grnBillNumber, setGrnBillNumber] = useState("");
  const [grnDate, setGrnDate] = useState(todayIso);
  const [extraDockName, setExtraDockName] = useState("");
  const [extraDockCode, setExtraDockCode] = useState("");
  const [extraDockQty, setExtraDockQty] = useState("1");
  const [extraDockRate, setExtraDockRate] = useState("0");

  // View Completed GRN & Vendor Bill modal
  const [billViewReceipt, setBillViewReceipt] = useState<GoodsReceipt | null>(null);
  const [copiedBill, setCopiedBill] = useState(false);

  const stepCounts = useMemo(() => {
    const counts: Record<ProcurementStatus, number> = {
      "Indent Sent": 0,
      "Packing List Received": 0,
      "Final PO": 0,
      "GRN & Billed": 0,
    };
    for (const order of purchaseOrders) {
      counts[order.status] = (counts[order.status] ?? 0) + 1;
    }
    return counts;
  }, [purchaseOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchaseOrders.filter((order) => {
      const matchesStep = stepFilter === "All" || order.status === stepFilter;
      const matchesQuery =
        q.length === 0 ||
        order.poNumber.toLowerCase().includes(q) ||
        order.supplierName.toLowerCase().includes(q) ||
        order.items.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        );
      return matchesStep && matchesQuery;
    });
  }, [purchaseOrders, stepFilter, searchQuery]);

  /* -------------------------- Step 1 Helpers -------------------------- */
  function createBlankIndentRow(initialName = ""): IndentDraftRow {
    return {
      id: globalThis.crypto.randomUUID(),
      masterId: "",
      itemName: initialName,
      code: "",
      indentSize: "",
      uom: "",
      indentQty: "1",
    };
  }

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
          indentSize: item.size ?? item.uom ?? "",
          uom: item.uom ?? "",
          indentQty: "1",
        },
      ]);
    }
    setItemPickerSearch("");
    setItemPickerOpen(false);
  }

  function openNewIndentPage() {
    setEditingIndentOrder(null);
    setIndentNumber(getNextOrderNumber("IND", purchaseOrders));
    setIndentSupplier("");
    setIndentDate(todayIso());
    setIndentRows(itemOptions.length === 0 ? [createBlankIndentRow()] : []);
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
    setIndentPageOpen(true);
  }

  function openEditIndentPage(order: PurchaseOrder) {
    setEditingIndentOrder(order);
    setIndentNumber(order.poNumber);
    setIndentSupplier(order.supplierName);
    setIndentDate(todayIso());
    setIndentRows(
      order.items.map((item) => {
        const matchedMaster = itemOptions.find(
          (m) => m.code === item.code || m.name === item.itemName,
        );
        return {
          id: item.id,
          masterId: matchedMaster?.id ?? "",
          itemName: item.itemName,
          code: item.code,
          indentSize: item.indentSize ?? "",
          uom: item.uom ?? "",
          indentQty: String(item.indentQty ?? item.expectedQty ?? 1),
        };
      }),
    );
    setVendorSearch("");
    setVendorPopoverOpen(false);
    setItemPickerSearch("");
    setItemPickerOpen(false);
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
      parsedItems.push({
        id: row.id,
        itemName: name,
        code: row.code.trim() || "ITM",
        expectedQty: qty,
        indentQty: qty,
        indentSize: row.indentSize.trim() || undefined,
        uom: row.uom.trim() || undefined,
      });
    }

    if (parsedItems.length === 0) {
      toast.error("Please add at least one item with a quantity greater than 0.");
      return;
    }

    const displayDate = formatDisplayDate(indentDate);
    if (editingIndentOrder) {
      const ok = await onUpdateIndent(editingIndentOrder.id, {
        supplierName: cleanSupplier,
        date: displayDate,
        items: parsedItems,
      });
      if (ok) {
        setIndentPageOpen(false);
      }
      return;
    }

    const finalIndentNumber = cleanNumber || getNextOrderNumber("IND", purchaseOrders);
    const ok = await onCreateIndent({
      indentNumber: finalIndentNumber,
      supplierName: cleanSupplier,
      date: displayDate,
      items: parsedItems,
    });
    if (ok) {
      setIndentPageOpen(false);
      setStepFilter("All");
    }
  }

  /* -------------------------- Step 2 Helpers -------------------------- */
  function openPackingListDialog(order: PurchaseOrder) {
    setPackingOrder(order);
    setPackingRows(
      order.items.map((item) => ({
        id: item.id,
        itemName: item.itemName,
        code: item.code,
        indentQty: item.indentQty ?? item.expectedQty,
        indentSize: item.indentSize ?? "",
        uom: item.uom ?? "",
        packedQty: String(item.packedQty ?? item.expectedQty),
        packedSize: item.packedSize ?? item.indentSize ?? "",
        unitRate: String(item.unitRate ?? 0),
        isVendorAdded: Boolean(item.isVendorAdded),
      })),
    );
    setExtraPackMasterId("");
    setExtraPackName("");
    setExtraPackCode("");
    setExtraPackSize("");
    setExtraPackQty("1");
    setExtraPackRate("0");
    setPackingDialogOpen(true);
  }

  function addExtraPackingItem() {
    const name = extraPackName.trim();
    const qty = Number(extraPackQty);
    const rate = Number(extraPackRate);
    if (!name || !Number.isFinite(qty) || qty <= 0) {
      toast.error("Enter an item name and quantity greater than 0.");
      return;
    }
    setPackingRows((rows) => [
      ...rows,
      {
        id: globalThis.crypto.randomUUID(),
        itemName: name,
        code: extraPackCode.trim() || "EXT",
        indentQty: 0,
        indentSize: "",
        uom: "",
        packedQty: String(qty),
        packedSize: extraPackSize.trim(),
        unitRate: String(Number.isFinite(rate) && rate >= 0 ? rate : 0),
        isVendorAdded: true,
      },
    ]);
    setExtraPackMasterId("");
    setExtraPackName("");
    setExtraPackCode("");
    setExtraPackSize("");
    setExtraPackQty("1");
    setExtraPackRate("0");
  }

  async function submitPackingListForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!packingOrder) return;

    const updatedItems: POItem[] = packingRows.map((row) => {
      const pQty = Math.max(0, Number(row.packedQty) || 0);
      const rate = Math.max(0, Number(row.unitRate) || 0);
      return {
        id: row.id,
        itemName: row.itemName,
        code: row.code,
        expectedQty: pQty,
        indentQty: row.indentQty,
        indentSize: row.indentSize || undefined,
        packedQty: pQty,
        packedSize: row.packedSize.trim() || undefined,
        uom: row.uom || undefined,
        unitRate: rate,
        isVendorAdded: row.isVendorAdded,
      };
    });

    if (updatedItems.every((i) => (i.packedQty ?? 0) === 0)) {
      toast.error("At least one item must have a Packing List quantity greater than 0.");
      return;
    }

    const ok = await onSavePackingList(packingOrder.id, updatedItems);
    if (ok) {
      setPackingDialogOpen(false);
    }
  }

  /* -------------------------- Step 3 Helpers -------------------------- */
  function openFinalPoDialog(order: PurchaseOrder) {
    setFinalPoOrder(order);
    setFinalPoNumber(suggestPoNumberFromIndent(order.poNumber, purchaseOrders));
    setFinalPoDate(todayIso());
    setFinalPoDialogOpen(true);
  }

  async function submitFinalPoForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!finalPoOrder) return;
    const cleanPoNumber = finalPoNumber.trim();
    if (!cleanPoNumber) {
      toast.error("Please enter a Final PO Number.");
      return;
    }

    // Generate Final PO strictly from Vendor Packing List items (> 0 qty)
    const finalItems: POItem[] = finalPoOrder.items
      .filter((item) => (item.packedQty ?? item.expectedQty) > 0)
      .map((item) => {
        const confirmedQty = item.packedQty ?? item.expectedQty;
        return {
          ...item,
          expectedQty: confirmedQty,
          packedQty: confirmedQty,
          packedSize: item.packedSize ?? item.indentSize,
        };
      });

    if (finalItems.length === 0) {
      toast.error("Cannot create Final PO because all Packing List quantities are 0.");
      return;
    }

    const ok = await onGenerateFinalPo(finalPoOrder.id, {
      poNumber: cleanPoNumber,
      date: formatDisplayDate(finalPoDate),
      items: finalItems,
    });
    if (ok) {
      setFinalPoDialogOpen(false);
    }
  }

  /* -------------------------- Step 4 Helpers -------------------------- */
  function openGrnDialog(order: PurchaseOrder) {
    setGrnOrder(order);
    setGrnBillNumber(suggestBillNumber(order.poNumber, goodsReceipts));
    setGrnDate(todayIso());
    setGrnRows(
      order.items.map((item) => ({
        id: item.id,
        itemName: item.itemName,
        code: item.code,
        size: item.packedSize ?? item.indentSize ?? "",
        expectedQty: item.packedQty ?? item.expectedQty,
        receivedQty: String(item.packedQty ?? item.expectedQty),
        unitRate: Number(item.unitRate ?? 0),
        isExtra: false,
      })),
    );
    setExtraDockName("");
    setExtraDockCode("");
    setExtraDockQty("1");
    setExtraDockRate("0");
    setGrnDialogOpen(true);
  }

  function addExtraDockItem() {
    const name = extraDockName.trim();
    const qty = Number(extraDockQty);
    const rate = Number(extraDockRate);
    if (!name || !Number.isFinite(qty) || qty <= 0) {
      toast.error("Enter an extra item name and received quantity.");
      return;
    }
    setGrnRows((rows) => [
      ...rows,
      {
        id: globalThis.crypto.randomUUID(),
        itemName: name,
        code: extraDockCode.trim() || "EXT-01",
        size: "",
        expectedQty: 0,
        receivedQty: String(qty),
        unitRate: Number.isFinite(rate) && rate >= 0 ? rate : 0,
        isExtra: true,
      },
    ]);
    setExtraDockName("");
    setExtraDockCode("");
    setExtraDockQty("1");
    setExtraDockRate("0");
  }

  const grnLiveSummary = useMemo(() => {
    let totalExpected = 0;
    let totalReceived = 0;
    let totalBillAmount = 0;
    for (const row of grnRows) {
      const rec = Math.max(0, Number(row.receivedQty) || 0);
      totalExpected += row.expectedQty;
      totalReceived += rec;
      totalBillAmount += rec * row.unitRate;
    }
    return { totalExpected, totalReceived, totalBillAmount };
  }, [grnRows]);

  async function submitGrnAndBillForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grnOrder) return;
    const cleanBill = grnBillNumber.trim() || suggestBillNumber(grnOrder.poNumber, goodsReceipts);

    const verifiedItems: ReceivedItemDetail[] = grnRows.map((row) => {
      const recQty = Math.max(0, Number(row.receivedQty) || 0);
      const lineTotal = recQty * row.unitRate;
      return {
        itemName: row.itemName,
        code: row.code,
        size: row.size || undefined,
        expectedQty: row.expectedQty,
        receivedQty: recQty,
        unitRate: row.unitRate,
        lineTotal,
        isExtra: row.isExtra,
      };
    });

    const ok = await onRecordGrnAndBill({
      order: grnOrder,
      billNumber: cleanBill,
      receiptDate: formatDisplayDate(grnDate),
      items: verifiedItems,
    });
    if (ok) {
      setGrnDialogOpen(false);
    }
  }

  async function copyBillSummary(receipt: GoodsReceipt) {
    const totalQty = receipt.items.reduce((acc, i) => acc + i.receivedQty, 0);
    const totalAmt = receipt.items.reduce(
      (acc, i) => acc + (i.lineTotal ?? i.receivedQty * (i.unitRate ?? 0)),
      0,
    );
    const lines = [
      `VENDOR BILL & GRN SUMMARY`,
      `Order / PO: ${receipt.poNumber}`,
      `Vendor: ${receipt.supplierName}`,
      `Date: ${receipt.date}`,
      `${receipt.notes}`,
      `---`,
      ...receipt.items.map(
        (i) =>
          `${i.itemName} (${i.code}) | Received: ${i.receivedQty} | Rate: ${formatCurrency(i.unitRate ?? 0)} | Amount: ${formatCurrency(i.lineTotal ?? i.receivedQty * (i.unitRate ?? 0))}`,
      ),
      `---`,
      `Total Verified Received Qty: ${totalQty}`,
      `Final Payable Bill Total: ${formatCurrency(totalAmt)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedBill(true);
      toast.success("Vendor Bill summary copied.");
      setTimeout(() => setCopiedBill(false), 2000);
    } catch {
      toast.error("Could not copy automatically.");
    }
  }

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

  if (indentPageOpen) {
    const trimmedVendorSearch = vendorSearch.trim();
    const hasExactVendorMatch = supplierOptions.some(
      (s) => s.name.toLowerCase() === trimmedVendorSearch.toLowerCase(),
    );
    const trimmedItemSearch = itemPickerSearch.trim();
    const hasExactItemMatch = itemOptions.some(
      (i) => i.name.toLowerCase() === trimmedItemSearch.toLowerCase(),
    );

    return (
      <div className="space-y-6">
        {/* Full-Page Header */}
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIndentPageOpen(false)}
              className="-ml-3 h-9 px-3 text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Procurement
            </Button>
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Workspace / Procurement / Step 1
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
                {editingIndentOrder
                  ? `Adjust Indent · ${editingIndentOrder.poNumber}`
                  : "Create New Indent"}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Send an initial, flexible requirement to your vendor. Items and quantities can be
                updated later when the Packing List arrives.
              </p>
            </div>
          </div>
        </header>

        <form onSubmit={submitIndentForm} className="space-y-6">
          {/* Card 1: Basic Indent Details */}
          <section
            aria-label="Indent details"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">
                1. Indent & Vendor Details
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Indent number is generated automatically. Search and select a vendor from your
                contacts.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-12">
              {/* Auto-generated Indent Number */}
              <div className="space-y-1.5 md:col-span-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="indent-number" className="text-sm font-medium text-foreground">
                    Indent Number
                  </label>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {editingIndentOrder ? "Existing" : "Auto-generated"}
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

              {/* Searchable Vendor / Supplier Combobox */}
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

              {/* Indent Date */}
              <div className="space-y-1.5 md:col-span-3">
                <label htmlFor="indent-date" className="text-sm font-medium text-foreground">
                  Indent Date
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

          {/* Card 2: Simplified Item Selection */}
          <section
            aria-label="Estimated items requested"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">2. Select Items</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Search and pick items from your Masters, or add a new item directly.
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-muted-foreground tabular-nums">
                {indentRows.length} {indentRows.length === 1 ? "item" : "items"} in list
              </span>
            </div>

            {/* Quick-Pick Searchable Master Selector + Add Custom Button */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Popover open={itemPickerOpen} onOpenChange={setItemPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={itemPickerOpen}
                    className="h-11 flex-1 justify-between bg-background px-3.5 font-normal cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-muted-foreground truncate">
                      <Search className="size-4 shrink-0" aria-hidden="true" />
                      <span>
                        {itemOptions.length > 0
                          ? "Pick an item from Masters..."
                          : "Type an item name to add..."}
                      </span>
                    </span>
                    <ChevronsUpDown
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-(--radix-popover-trigger-width) min-w-[280px] p-0"
                >
                  <Command shouldFilter={false}>
                    <CommandInput
                      value={itemPickerSearch}
                      onValueChange={setItemPickerSearch}
                      placeholder="Search items by name, code, or size..."
                    />
                    <CommandList>
                      {filteredMasterItems.length === 0 && !trimmedItemSearch && (
                        <CommandEmpty>
                          No items in Masters yet. Use &ldquo;Add Custom Item&rdquo; or type a name
                          above.
                        </CommandEmpty>
                      )}
                      {filteredMasterItems.length > 0 && (
                        <CommandGroup heading="Item Masters">
                          {filteredMasterItems.map((item) => {
                            const alreadyAdded = indentRows.some(
                              (r) => r.masterId === item.id || (item.code && r.code === item.code),
                            );
                            const sizeOrUom = item.size || item.uom;
                            return (
                              <CommandItem
                                key={item.id}
                                value={item.id}
                                onSelect={() => addMasterItemToIndent(item)}
                                className="flex items-center justify-between gap-3 py-2.5 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-foreground">
                                    {item.name}
                                  </p>
                                  <p className="text-xs text-muted-foreground font-mono">
                                    {item.code}
                                    {sizeOrUom ? ` · ${sizeOrUom}` : ""}
                                  </p>
                                </div>
                                {alreadyAdded ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-success shrink-0">
                                    <Check className="size-3.5" aria-hidden="true" />
                                    Added (+1)
                                  </span>
                                ) : (
                                  <span className="text-xs font-medium text-primary shrink-0">
                                    + Add
                                  </span>
                                )}
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      )}
                      {trimmedItemSearch && !hasExactItemMatch && (
                        <CommandGroup heading="Custom Item">
                          <CommandItem
                            value={`new-${trimmedItemSearch}`}
                            onSelect={() => {
                              setIndentRows((rows) => [
                                ...rows,
                                createBlankIndentRow(trimmedItemSearch),
                              ]);
                              setItemPickerSearch("");
                              setItemPickerOpen(false);
                            }}
                            className="py-2.5 cursor-pointer"
                          >
                            <Plus className="size-4 text-primary" aria-hidden="true" />
                            <span>Add &ldquo;{trimmedItemSearch}&rdquo; as new item</span>
                          </CommandItem>
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              <Button
                type="button"
                variant="outline"
                onClick={() => setIndentRows((rows) => [...rows, createBlankIndentRow()])}
                className="h-11 px-4 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add Custom Item
              </Button>
            </div>

            {/* Clean Added Items List */}
            {indentRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-foreground">No items added yet</p>
                <p className="text-xs text-muted-foreground">
                  Use &ldquo;Pick an item from Masters...&rdquo; above or click &ldquo;Add Custom
                  Item&rdquo; to enter an item manually.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/40 border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="py-3 pl-4 pr-2 font-medium w-10">#</th>
                      <th className="py-3 px-3 font-medium min-w-[220px]">Item Name</th>
                      <th className="py-3 px-3 font-medium w-40">Size / Unit</th>
                      <th className="py-3 px-3 font-medium w-44">Est. Quantity</th>
                      <th className="py-3 pl-2 pr-4 font-medium w-14 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-background">
                    {indentRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          <div className="space-y-1">
                            <Input
                              aria-label={`Item ${idx + 1} name`}
                              value={row.itemName}
                              onChange={(e) =>
                                setIndentRows((rows) =>
                                  rows.map((r) =>
                                    r.id === row.id ? { ...r, itemName: e.target.value } : r,
                                  ),
                                )
                              }
                              placeholder="Enter item name"
                              className="h-10 bg-background"
                              required
                            />
                            {row.code && (
                              <p className="font-mono text-[11px] text-muted-foreground px-1">
                                Code: {row.code}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <Input
                            aria-label={`Item ${idx + 1} size or unit`}
                            value={row.indentSize}
                            onChange={(e) =>
                              setIndentRows((rows) =>
                                rows.map((r) =>
                                  r.id === row.id ? { ...r, indentSize: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="e.g., 10m, kg"
                            className="h-10 bg-background"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              aria-label={`Decrease quantity for item ${idx + 1}`}
                              onClick={() => adjustRowQty(row.id, -1)}
                              className="size-10 shrink-0 cursor-pointer"
                            >
                              <Minus className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Input
                              aria-label={`Item ${idx + 1} estimated quantity`}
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
                              className="h-10 w-20 text-center bg-background font-mono tabular-nums"
                              required
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              aria-label={`Increase quantity for item ${idx + 1}`}
                              onClick={() => adjustRowQty(row.id, 1)}
                              className="size-10 shrink-0 cursor-pointer"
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
                            onClick={() =>
                              setIndentRows((rows) => rows.filter((r) => r.id !== row.id))
                            }
                            className="size-10 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Sticky / Clean Bottom Form Actions */}
          <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIndentPageOpen(false)}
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
              {isSaving
                ? "Saving..."
                : editingIndentOrder
                  ? "Save Adjusted Indent"
                  : "Save & Send Indent"}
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
            4-Step Procurement
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Easy step-by-step buying: 1. Indent → 2. Vendor Packing List → 3. Final PO → 4. GRN &
            Vendor Bill
          </p>
        </div>
        <Button
          type="button"
          onClick={openNewIndentPage}
          className="h-12 px-6 text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus aria-hidden="true" className="size-5" />
          Step 1: Create New Indent
        </Button>
      </header>

      {/* 4-Step Guided Filter Strip */}
      <section aria-label="Procurement workflow steps" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-foreground">Click any step below to filter:</p>
          <Button
            type="button"
            variant={stepFilter === "All" ? "default" : "outline"}
            onClick={() => setStepFilter("All")}
            className="h-10 px-4 text-sm font-medium cursor-pointer"
          >
            Show All Orders ({purchaseOrders.length})
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEP_ORDER.map((status) => {
            const meta = STEP_META[status];
            const isActive = stepFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStepFilter(isActive ? "All" : status)}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  isActive
                    ? "border-primary bg-primary/5"
                    : "border-border bg-card hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    STEP {meta.stepNumber}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-foreground">
                    {stepCounts[status]}
                  </span>
                </div>
                <p className="mt-1.5 text-base font-semibold text-foreground">{meta.shortTitle}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{meta.helper}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by Indent / PO number, vendor, or item..."
          className="h-11 pl-10 text-sm"
        />
      </div>

      {/* Orders Pipeline List */}
      <section aria-label="Procurement orders list" className="space-y-4">
        {filteredOrders.map((order) => {
          const meta = STEP_META[order.status];
          const diffCount = countPackingDifferences(order.items);
          const matchingReceipt = goodsReceipts.find((r) => r.poNumber === order.poNumber);

          return (
            <article
              key={order.id}
              className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-5"
            >
              {/* Order Card Header */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-foreground">
                      {order.poNumber}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                    >
                      {order.status}
                    </span>
                    {order.status === "Indent Sent" && (
                      <span className="text-xs text-muted-foreground">
                        Flexible draft — can be edited
                      </span>
                    )}
                    {order.status === "Packing List Received" && diffCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                        <AlertTriangle className="size-3.5" aria-hidden="true" />
                        {diffCount} difference{diffCount > 1 ? "s" : ""} vs Indent
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-semibold text-foreground">{order.supplierName}</h2>
                  <p className="text-xs text-muted-foreground">Updated on {order.date}</p>
                </div>

                {/* Big Beginner-Friendly Step Actions */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {order.status === "Indent Sent" && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openEditIndentPage(order)}
                        className="h-11 px-4 text-sm font-medium cursor-pointer"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Adjust Indent
                      </Button>
                      <Button
                        type="button"
                        onClick={() => openPackingListDialog(order)}
                        className="h-11 px-5 text-sm font-semibold cursor-pointer"
                      >
                        <Truck className="size-4" aria-hidden="true" />
                        Step 2: Enter Packing List
                      </Button>
                    </>
                  )}

                  {order.status === "Packing List Received" && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openPackingListDialog(order)}
                        className="h-11 px-4 text-sm font-medium cursor-pointer"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Edit Packing List
                      </Button>
                      <Button
                        type="button"
                        onClick={() => openFinalPoDialog(order)}
                        className="h-11 px-5 text-sm font-semibold cursor-pointer"
                      >
                        <FileCheck2 className="size-4" aria-hidden="true" />
                        Step 3: Create Final PO
                      </Button>
                    </>
                  )}

                  {order.status === "Final PO" && (
                    <Button
                      type="button"
                      onClick={() => openGrnDialog(order)}
                      className="h-11 px-5 text-sm font-semibold cursor-pointer"
                    >
                      <PackageCheck className="size-4" aria-hidden="true" />
                      Step 4: Record GRN & Bill
                    </Button>
                  )}

                  {order.status === "GRN & Billed" && matchingReceipt && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setBillViewReceipt(matchingReceipt)}
                      className="h-11 px-5 text-sm font-semibold cursor-pointer"
                    >
                      <Receipt className="size-4" aria-hidden="true" />
                      View GRN & Vendor Bill
                    </Button>
                  )}
                </div>
              </div>

              {/* 4-Step Visual Progress Strip */}
              <div className="grid grid-cols-2 gap-2 border-y border-border py-3 sm:grid-cols-4">
                {STEP_ORDER.map((stepStatus, idx) => {
                  const isDone = meta.stepNumber > idx + 1;
                  const isCurrent = meta.stepNumber === idx + 1;
                  return (
                    <div
                      key={stepStatus}
                      className={`flex items-center gap-2 text-xs ${
                        isCurrent
                          ? "font-semibold text-foreground"
                          : isDone
                            ? "font-medium text-success"
                            : "text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                          isDone
                            ? "bg-success text-white"
                            : isCurrent
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {isDone ? <Check className="size-3" aria-hidden="true" /> : idx + 1}
                      </span>
                      <span className="truncate">{stepStatus}</span>
                    </div>
                  );
                })}
              </div>

              {/* Simple Items Breakdown Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Item</th>
                      <th className="py-2 px-3 font-medium">Indent (Est.)</th>
                      <th className="py-2 px-3 font-medium">Vendor Packing List</th>
                      <th className="py-2 px-3 font-medium">Rate</th>
                      <th className="py-2 pl-3 font-medium">Difference / Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {order.items.map((item) => {
                      const indentQty = item.indentQty ?? item.expectedQty;
                      const hasPacked = item.packedQty !== undefined;
                      const packedQty = item.packedQty ?? item.expectedQty;
                      const indentSize = item.indentSize ?? "";
                      const packedSize = item.packedSize ?? indentSize;
                      const qtyDiff = hasPacked ? packedQty - indentQty : 0;
                      const sizeChanged =
                        hasPacked &&
                        indentSize.trim().toLowerCase() !== packedSize.trim().toLowerCase();

                      return (
                        <tr key={item.id} className="text-xs sm:text-sm">
                          <td className="py-2.5 pr-4">
                            <span className="font-medium text-foreground">{item.itemName}</span>{" "}
                            <span className="font-mono text-xs text-muted-foreground">
                              ({item.code})
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-muted-foreground">
                            {item.isVendorAdded ? (
                              "—"
                            ) : (
                              <>
                                {indentQty}
                                {indentSize ? ` · ${indentSize}` : ""}
                              </>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-foreground">
                            {hasPacked || order.status !== "Indent Sent" ? (
                              <>
                                {packedQty}
                                {packedSize ? ` · ${packedSize}` : ""}
                              </>
                            ) : (
                              <span className="font-sans text-xs text-muted-foreground">
                                Waiting for vendor
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-muted-foreground">
                            {item.unitRate && item.unitRate > 0
                              ? formatCurrency(item.unitRate)
                              : "—"}
                          </td>
                          <td className="py-2.5 pl-3 text-xs">
                            {order.status === "Indent Sent" ? (
                              <span className="text-muted-foreground">Draft request</span>
                            ) : item.isVendorAdded ? (
                              <span className="font-medium text-warning">
                                Added by vendor (not in Indent)
                              </span>
                            ) : packedQty === 0 ? (
                              <span className="font-medium text-destructive">
                                Not supplied (was {indentQty})
                              </span>
                            ) : qtyDiff !== 0 || sizeChanged ? (
                              <span className="font-medium text-warning">
                                {qtyDiff !== 0
                                  ? `Qty ${qtyDiff > 0 ? `+${qtyDiff}` : qtyDiff} vs Indent`
                                  : ""}
                                {qtyDiff !== 0 && sizeChanged ? " · " : ""}
                                {sizeChanged ? `Size ${indentSize || "—"} → ${packedSize}` : ""}
                              </span>
                            ) : (
                              <span className="font-medium text-success">Matches Indent</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
                  ? "No procurement orders yet"
                  : "No orders match this step or search"}
              </p>
              <p className="text-sm text-muted-foreground">
                Start by creating Step 1 (Indent) with your estimated items and quantities.
              </p>
            </div>
            <Button
              type="button"
              onClick={openNewIndentPage}
              className="h-11 px-5 text-sm font-semibold cursor-pointer"
            >
              <Plus aria-hidden="true" className="size-4" />
              Step 1: Create First Indent
            </Button>
          </div>
        )}
      </section>

      {/* Step 4 History: GRN & Vendor Billing Records */}
      {goodsReceipts.length > 0 && (
        <section aria-label="GRN and Vendor Billing History" className="space-y-4 pt-4">
          <div className="border-b border-border pb-3">
            <h2 className="text-lg font-semibold text-foreground">Completed GRNs & Vendor Bills</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Every invoice total below is calculated strictly from verified received GRN
              quantities.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {goodsReceipts.map((gr) => {
              const totalReceived = gr.items.reduce((sum, i) => sum + i.receivedQty, 0);
              const totalPayable = gr.items.reduce(
                (sum, i) => sum + (i.lineTotal ?? i.receivedQty * (i.unitRate ?? 0)),
                0,
              );
              return (
                <div
                  key={gr.id}
                  className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {gr.poNumber}
                      </span>
                      <span className="rounded-md border border-success/40 bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
                        GRN & Billed
                      </span>
                    </div>
                    <p className="text-base font-semibold text-foreground">{gr.supplierName}</p>
                    <p className="text-xs text-muted-foreground">
                      Received {gr.date} · {gr.notes}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3">
                    <div className="text-xs text-muted-foreground">
                      Verified Qty:{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {totalReceived}
                      </span>
                      {" · "}
                      Bill:{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {formatCurrency(totalPayable)}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setBillViewReceipt(gr)}
                      className="h-9 px-3 text-xs font-semibold cursor-pointer"
                    >
                      Open Bill
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ================================================================== */}
      {/* DIALOG 2: Step 2 - Vendor Packing List (Actual Dispatch Details)   */}
      {/* ================================================================== */}
      <Dialog open={packingDialogOpen} onOpenChange={setPackingDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[760px]">
          <DialogHeader>
            <DialogTitle className="text-xl">
              Step 2: Enter Vendor Packing List ({packingOrder?.poNumber})
            </DialogTitle>
            <DialogDescription>
              Enter what {packingOrder?.supplierName} is actually sending (actual items, sizes,
              quantities, and unit rate). Any difference from your Indent is highlighted below.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submitPackingListForm} className="space-y-5">
            <div className="space-y-3">
              {packingRows.map((row) => {
                const pQty = Math.max(0, Number(row.packedQty) || 0);
                const qtyDiff = pQty - row.indentQty;
                const sizeChanged =
                  row.indentSize.trim().toLowerCase() !== row.packedSize.trim().toLowerCase();

                return (
                  <div
                    key={row.id}
                    className={`rounded-lg border p-4 space-y-3 ${
                      row.isVendorAdded || qtyDiff !== 0 || sizeChanged
                        ? "border-warning/50 bg-warning/5"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {row.itemName}{" "}
                          <span className="font-mono text-xs text-muted-foreground">
                            ({row.code})
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.isVendorAdded
                            ? "Added by Vendor (not in original Indent)"
                            : `Original Indent Request: ${row.indentQty} units${row.indentSize ? ` · Size ${row.indentSize}` : ""}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {row.isVendorAdded ? (
                          <span className="text-xs font-semibold text-warning">Vendor Added</span>
                        ) : pQty === 0 ? (
                          <span className="text-xs font-semibold text-destructive">
                            Out of Stock (0 vs {row.indentQty})
                          </span>
                        ) : qtyDiff !== 0 || sizeChanged ? (
                          <span className="text-xs font-semibold text-warning">
                            Changed ({qtyDiff >= 0 ? `+${qtyDiff}` : qtyDiff} qty
                            {sizeChanged ? ", size updated" : ""})
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-success">Matches Indent</span>
                        )}

                        {row.isVendorAdded && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setPackingRows((rows) => rows.filter((r) => r.id !== row.id))
                            }
                            className="h-8 px-2 text-xs text-destructive"
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Actual Qty Sending
                        </span>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={row.packedQty}
                          onChange={(e) =>
                            setPackingRows((rows) =>
                              rows.map((r) =>
                                r.id === row.id ? { ...r, packedQty: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-11 bg-background font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground">Actual Size</span>
                        <Input
                          value={row.packedSize}
                          onChange={(e) =>
                            setPackingRows((rows) =>
                              rows.map((r) =>
                                r.id === row.id ? { ...r, packedSize: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="e.g., 10m or Large"
                          className="h-11 bg-background"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Unit Rate (₹ optional)
                        </span>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.unitRate}
                          onChange={(e) =>
                            setPackingRows((rows) =>
                              rows.map((r) =>
                                r.id === row.id ? { ...r, unitRate: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-11 bg-background font-mono"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Vendor Extra / Replacement Item */}
            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
              <p className="text-sm font-semibold text-foreground">
                Did the vendor add an extra or replacement item?
              </p>

              {itemOptions.length > 0 && (
                <Select
                  value={extraPackMasterId || "__manual__"}
                  onValueChange={(val) => {
                    if (val === "__manual__") {
                      setExtraPackMasterId("");
                    } else {
                      const found = itemOptions.find((m) => m.id === val);
                      if (found) {
                        setExtraPackMasterId(found.id);
                        setExtraPackName(found.name);
                        setExtraPackCode(found.code);
                        setExtraPackSize(found.size ?? "");
                      }
                    }
                  }}
                >
                  <SelectTrigger className="h-10 bg-background">
                    <SelectValue placeholder="Pick from Item Masters or type below" />
                  </SelectTrigger>
                  <SelectContent>
                    {itemOptions.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.code})
                      </SelectItem>
                    ))}
                    <SelectItem value="__manual__">Type extra item manually...</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <div className="grid gap-2 sm:grid-cols-5">
                <Input
                  placeholder="Item name"
                  value={extraPackName}
                  onChange={(e) => setExtraPackName(e.target.value)}
                  className="h-10 bg-background sm:col-span-2"
                />
                <Input
                  placeholder="Size"
                  value={extraPackSize}
                  onChange={(e) => setExtraPackSize(e.target.value)}
                  className="h-10 bg-background"
                />
                <Input
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={extraPackQty}
                  onChange={(e) => setExtraPackQty(e.target.value)}
                  className="h-10 bg-background font-mono"
                />
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Rate ₹"
                  value={extraPackRate}
                  onChange={(e) => setExtraPackRate(e.target.value)}
                  className="h-10 bg-background font-mono"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={addExtraPackingItem}
                className="h-10 px-4 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add to Vendor Packing List
              </Button>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPackingDialogOpen(false)}
                className="h-11 px-5"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving} className="h-11 px-6 text-sm font-semibold">
                <Check className="size-4" aria-hidden="true" />
                {isSaving ? "Saving..." : "Save Vendor Packing List"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ================================================================== */}
      {/* DIALOG 3: Step 3 - Generate Final PO from Packing List             */}
      {/* ================================================================== */}
      <Dialog open={finalPoDialogOpen} onOpenChange={setFinalPoDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[660px]">
          <DialogHeader>
            <DialogTitle className="text-xl">Step 3: Generate Final Purchase Order</DialogTitle>
            <DialogDescription>
              This Final PO is generated strictly from the confirmed Vendor Packing List (not the
              rough Indent) so your PO matches actual supplied goods.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submitFinalPoForm} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="final-po-number" className="text-sm font-medium text-foreground">
                  Final PO Number
                </label>
                <Input
                  id="final-po-number"
                  value={finalPoNumber}
                  onChange={(e) => setFinalPoNumber(e.target.value)}
                  className="h-11 font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="final-po-date" className="text-sm font-medium text-foreground">
                  Final PO Date
                </label>
                <Input
                  id="final-po-date"
                  type="date"
                  value={finalPoDate}
                  onChange={(e) => setFinalPoDate(e.target.value)}
                  className="h-11"
                  required
                />
              </div>
            </div>

            <div className="rounded-lg border border-border overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Item</th>
                    <th className="px-3 py-2.5 font-medium">Indent Qty</th>
                    <th className="px-3 py-2.5 font-medium">Final PO Qty (Packing List)</th>
                    <th className="px-3 py-2.5 font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {finalPoOrder?.items
                    .filter((item) => (item.packedQty ?? item.expectedQty) > 0)
                    .map((item) => {
                      const confirmedQty = item.packedQty ?? item.expectedQty;
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5 font-medium text-foreground">
                            {item.itemName} ({item.code})
                            {item.packedSize ? (
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                · {item.packedSize}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                            {item.isVendorAdded ? "—" : (item.indentQty ?? item.expectedQty)}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-foreground">
                            {confirmedQty}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                            {formatCurrency(item.unitRate ?? 0)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFinalPoDialogOpen(false)}
                className="h-11 px-5"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving} className="h-11 px-6 text-sm font-semibold">
                <ArrowRight className="size-4" aria-hidden="true" />
                {isSaving ? "Creating PO..." : "Confirm & Save Final PO"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ================================================================== */}
      {/* DIALOG 4: Step 4 - Goods Receipt Note (GRN) & Vendor Billing       */}
      {/* ================================================================== */}
      <Dialog open={grnDialogOpen} onOpenChange={setGrnDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[740px]">
          <DialogHeader>
            <DialogTitle className="text-xl">
              Step 4: Record GRN & Vendor Bill ({grnOrder?.poNumber})
            </DialogTitle>
            <DialogDescription>
              Verify the physical goods arriving from {grnOrder?.supplierName}. Inventory and Stock
              Movements will update automatically, and the Vendor Bill is calculated strictly from
              your verified GRN quantities.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submitGrnAndBillForm} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="grn-bill-no" className="text-sm font-medium text-foreground">
                  Vendor Bill / Invoice Number
                </label>
                <Input
                  id="grn-bill-no"
                  value={grnBillNumber}
                  onChange={(e) => setGrnBillNumber(e.target.value)}
                  className="h-11 font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="grn-date" className="text-sm font-medium text-foreground">
                  Goods Receipt Date
                </label>
                <Input
                  id="grn-date"
                  type="date"
                  value={grnDate}
                  onChange={(e) => setGrnDate(e.target.value)}
                  className="h-11"
                  required
                />
              </div>
            </div>

            <div className="space-y-3">
              {grnRows.map((row) => {
                const rec = Math.max(0, Number(row.receivedQty) || 0);
                const diff = rec - row.expectedQty;
                const lineAmount = rec * row.unitRate;
                return (
                  <div
                    key={row.id}
                    className="rounded-lg border border-border bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-foreground">
                        {row.itemName}{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({row.code})
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.isExtra
                          ? "Extra item arrived at dock"
                          : `Final PO Qty: ${row.expectedQty}${row.size ? ` · Size ${row.size}` : ""}`}{" "}
                        · Rate: {formatCurrency(row.unitRate)}
                      </p>
                      {!row.isExtra && diff !== 0 && (
                        <p
                          className={`text-xs font-medium ${diff < 0 ? "text-destructive" : "text-warning"}`}
                        >
                          {diff < 0 ? `Shortage: ${diff} units` : `Extra received: +${diff} units`}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="w-32 space-y-1">
                        <span className="text-xs font-medium text-foreground">Received Qty</span>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={row.receivedQty}
                          onChange={(e) =>
                            setGrnRows((rows) =>
                              rows.map((r) =>
                                r.id === row.id ? { ...r, receivedQty: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-11 font-mono"
                        />
                      </div>
                      <div className="min-w-[96px] text-right">
                        <span className="text-xs text-muted-foreground block">Line Bill</span>
                        <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                          {formatCurrency(lineAmount)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Extra Item at Dock */}
            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
              <p className="text-xs font-semibold text-foreground">
                Add any extra unlisted item physically received (optional)
              </p>
              <div className="grid gap-2 sm:grid-cols-4">
                <Input
                  placeholder="Item name"
                  value={extraDockName}
                  onChange={(e) => setExtraDockName(e.target.value)}
                  className="h-10 bg-background"
                />
                <Input
                  placeholder="Code"
                  value={extraDockCode}
                  onChange={(e) => setExtraDockCode(e.target.value)}
                  className="h-10 bg-background font-mono"
                />
                <Input
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={extraDockQty}
                  onChange={(e) => setExtraDockQty(e.target.value)}
                  className="h-10 bg-background font-mono"
                />
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Rate ₹"
                  value={extraDockRate}
                  onChange={(e) => setExtraDockRate(e.target.value)}
                  className="h-10 bg-background font-mono"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addExtraDockItem}
                className="h-9 px-3 text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add Extra Received Item
              </Button>
            </div>

            {/* Live Vendor Billing Summary Box */}
            <div className="rounded-lg border border-border bg-muted/40 p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Verified GRN Billing Summary (Calculated Strictly on Received Qty)
                </p>
                <p className="mt-1 text-sm text-foreground">
                  PO Expected:{" "}
                  <span className="font-mono font-semibold tabular-nums">
                    {grnLiveSummary.totalExpected}
                  </span>{" "}
                  · Verified Received:{" "}
                  <span className="font-mono font-semibold tabular-nums">
                    {grnLiveSummary.totalReceived}
                  </span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Final Vendor Bill Total</p>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground">
                  {formatCurrency(grnLiveSummary.totalBillAmount)}
                </p>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setGrnDialogOpen(false)}
                className="h-11 px-5"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving} className="h-11 px-6 text-sm font-semibold">
                <Check className="size-4" aria-hidden="true" />
                {isSaving ? "Saving GRN & Stock..." : "Save GRN, Update Stock & Generate Bill"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ================================================================== */}
      {/* DIALOG 5: View Completed GRN & Final Vendor Bill Summary           */}
      {/* ================================================================== */}
      <Dialog
        open={billViewReceipt !== null}
        onOpenChange={(open) => {
          if (!open) setBillViewReceipt(null);
        }}
      >
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[680px]">
          <DialogHeader>
            <DialogTitle className="text-xl">
              GRN & Vendor Bill Summary ({billViewReceipt?.poNumber})
            </DialogTitle>
            <DialogDescription>
              Final Vendor Invoice summary generated strictly from verified GRN quantities.
            </DialogDescription>
          </DialogHeader>

          {billViewReceipt && (
            <div className="space-y-5">
              <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Vendor</p>
                  <p className="font-semibold text-foreground">{billViewReceipt.supplierName}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">GRN Date & Reference</p>
                  <p className="font-medium text-foreground">
                    {billViewReceipt.date} · {billViewReceipt.notes}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-muted/60 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Item</th>
                      <th className="px-3 py-2.5 font-medium">PO Qty</th>
                      <th className="px-3 py-2.5 font-medium">Verified GRN Qty</th>
                      <th className="px-3 py-2.5 font-medium">Rate</th>
                      <th className="px-3 py-2.5 font-medium text-right">Bill Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {billViewReceipt.items.map((item, idx) => {
                      const rate = item.unitRate ?? 0;
                      const lineTotal = item.lineTotal ?? item.receivedQty * rate;
                      return (
                        <tr key={idx}>
                          <td className="px-3 py-2.5 font-medium text-foreground">
                            {item.itemName}{" "}
                            <span className="font-mono text-xs text-muted-foreground">
                              ({item.code})
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                            {item.expectedQty}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-foreground">
                            {item.receivedQty}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                            {formatCurrency(rate)}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-right text-foreground">
                            {formatCurrency(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-border bg-muted/40">
                    <tr>
                      <td colSpan={2} className="px-3 py-3 font-semibold text-foreground">
                        Final Bill Total (Verified GRN)
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums font-bold text-foreground">
                        {billViewReceipt.items.reduce((s, i) => s + i.receivedQty, 0)}
                      </td>
                      <td />
                      <td className="px-3 py-3 font-mono tabular-nums text-base font-bold text-right text-foreground">
                        {formatCurrency(
                          billViewReceipt.items.reduce(
                            (s, i) => s + (i.lineTotal ?? i.receivedQty * (i.unitRate ?? 0)),
                            0,
                          ),
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copyBillSummary(billViewReceipt)}
                  className="h-11 px-4 gap-2 cursor-pointer"
                >
                  {copiedBill ? (
                    <>
                      <Check className="size-4 text-success" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-4" aria-hidden="true" />
                      Copy Bill Summary
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  onClick={() => setBillViewReceipt(null)}
                  className="h-11 px-5"
                >
                  Done
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useState, useMemo, useRef, useEffect, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  ClipboardCheck,
  CreditCard,
  FileText,
  IndianRupee,
  Lock,
  LockOpen,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Warehouse,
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUserAuth } from "./LoginAuthGate";
import type {
  ItemMasterOption,
  PurchaseOrder,
  SupplierMasterOption,
  UomMasterOption,
} from "./ProcurementWorkflow";
import { getProcurementStatusLabel } from "@/utils/procurement-lock";
import type { PartyMasterOption } from "./SalesOrderModule";
import {
  calculateEditableBoundsForReceiptItem,
  calculateHistoryItemPendingBalance,
  calculatePendingBalanceAfterCurrent,
  calculateReceivingDashboardKPIs,
  canSendReceiptToBill,
  getAvailablePIsForReceiving,
  getPendingItemsForPI,
  getPendingPIRows,
  isExtraReceiptItem,
  isPIReadyForReceiving,
  isReceiptReadyToSendBill,
  sanitizeReceivedQty,
} from "@/utils/receiving-balance";
import {
  canEditGoodsReceiptQuantities,
  roundCurrency,
  validateDirectShipmentReceipt,
  type ReceiptApprovalStatus,
  type ReceivingMode,
  type ShortageCreditNote,
  type VendorBillRecord,
} from "@/utils/sale-orders";

export type GoodsReceiptItem = {
  id: string;
  piNumber: string;
  piItemId: string;
  supplierName: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  rate?: number | undefined;
  orderedQty: number;
  receivedQty: number;
  isExtraItem?: boolean | undefined;
};

export type GoodsReceipt = {
  id: string;
  grnNumber: string;
  poNumbers: string[];
  supplierNames: string[];
  date: string;
  notes?: string | undefined;
  receivingMode?: ReceivingMode | undefined;
  approvalStatus?: ReceiptApprovalStatus | undefined;
  creditNotes?: ShortageCreditNote[] | undefined;
  vendorBill?: VendorBillRecord | undefined;
  targetPartyId?: string | undefined;
  targetPartyName?: string | undefined;
  partyConfirmationNote?: string | undefined;
  linkedSaleOrderId?: string | undefined;
  linkedSaleOrderNumber?: string | undefined;
  items: GoodsReceiptItem[];
};

type StackedPIItem = {
  id: string;
  piItemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  rate?: number | undefined;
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

type StackedExtraItem = {
  id: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom: string;
  receivedQty: number;
  rate?: number | undefined;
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

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type ReceivingKpiFilter =
  "all" | "total-grns" | "available-pis" | "pending-approvals" | "pending-send-bill";

export function PurchaseReceivingModule({
  purchaseOrders,
  goodsReceipts,
  partyOptions,
  itemOptions = [],
  uomOptions = [],
  supplierOptions = [],
  isSaving,
  isRefreshing,
  onRefresh,
  onSaveReceiving,
  onUpdateReceivingQuantities,
  onApproveReceipt,
  onAddShortageCreditNote,
  onSendBill,
  onOpenSentBill,
  onSwitchToPI,
  onOpenSaleOrder,
  onSwitchToSaleOrders,
}: {
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  partyOptions: PartyMasterOption[];
  itemOptions?: ItemMasterOption[];
  uomOptions?: UomMasterOption[];
  supplierOptions?: SupplierMasterOption[];
  isSaving: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
  onSaveReceiving: (receipt: {
    grnNumber: string;
    poNumbers: string[];
    supplierNames: string[];
    date: string;
    notes: string;
    receivingMode: ReceivingMode;
    targetPartyId?: string | undefined;
    targetPartyName?: string | undefined;
    partyConfirmationNote?: string | undefined;
    items: GoodsReceiptItem[];
  }) => Promise<boolean>;
  onUpdateReceivingQuantities?: (payload: {
    receiptId: string;
    updatedItems: GoodsReceiptItem[];
    adjustmentNote?: string | undefined;
  }) => Promise<boolean>;
  onApproveReceipt?: (receiptId: string) => Promise<boolean>;
  onAddShortageCreditNote?: (payload: {
    receiptId: string;
    itemId: string;
    shortageQty: number;
    reason: string;
  }) => Promise<boolean>;
  onSendBill?: (receiptId: string) => Promise<boolean>;
  onOpenSentBill?: (receiptId: string) => void;
  onSwitchToPI?: () => void;
  onOpenSaleOrder?: (saleOrderId: string) => void;
  onSwitchToSaleOrders?: () => void;
}) {
  const { canCreate, canEdit, canApprove } = useUserAuth();
  const canCreateGrn = canCreate("receiving");
  const canEditGrn = canEdit("receiving");
  const canApproveGrn = canApprove("grnStockIntakeApproval");

  // State: whether creation view is open
  const [createViewOpen, setCreateViewOpen] = useState(false);

  // Form states for Create Receiving
  const [receivingNumber, setReceivingNumber] = useState("");
  const [receivingDate, setReceivingDate] = useState(todayIso);
  const [vehicleChallanNo, setVehicleChallanNo] = useState("");
  const [receivingNotes, setReceivingNotes] = useState("");
  const [receivingMode, setReceivingMode] = useState<ReceivingMode>("Warehouse");
  const [targetPartyId, setTargetPartyId] = useState<string | undefined>(undefined);
  const [targetPartyName, setTargetPartyName] = useState("");
  const [partyConfirmationNote, setPartyConfirmationNote] = useState("");
  const [partyPopoverOpen, setPartyPopoverOpen] = useState(false);
  const [partySearch, setPartySearch] = useState("");

  // Multi-PI Search, Vendor Display & Stacked / Extra items
  const [piSearchQuery, setPiSearchQuery] = useState("");
  const [piPickerOpen, setPiPickerOpen] = useState(false);
  const [selectedPIs, setSelectedPIs] = useState<StackedPI[]>([]);
  const [manualVendorName, setManualVendorName] = useState("");
  const [vendorPopoverOpen, setVendorPopoverOpen] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [extraItems, setExtraItems] = useState<StackedExtraItem[]>([]);
  const piPickerContainerRef = useRef<HTMLDivElement>(null);

  // Add Extra Item modal state
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [extraItemMasterCode, setExtraItemMasterCode] = useState("__custom__");
  const [extraItemName, setExtraItemName] = useState("");
  const [extraItemCode, setExtraItemCode] = useState("");
  const [extraItemQty, setExtraItemQty] = useState("1");
  const [extraItemUom, setExtraItemUom] = useState("SHEET");
  const [extraItemRate, setExtraItemRate] = useState("");

  // Filter, Search & KPI Drill-down in Receiving Overview
  const [overviewSearch, setOverviewSearch] = useState("");
  const [activeKpiFilter, setActiveKpiFilter] = useState<ReceivingKpiFilter>("all");
  const [isLocalRefreshing, setIsLocalRefreshing] = useState(false);
  const [expandedReceiptIds, setExpandedReceiptIds] = useState<Set<string>>(new Set());

  // Inline quantity editing state in Receiving History (Draft / Pending GRNs only)
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [editedQtyMap, setEditedQtyMap] = useState<Record<string, string>>({});
  const [adjustmentNote, setAdjustmentNote] = useState("");

  // Dedicated Shortage / Credit Note panel state for Approved / Locked GRNs
  const [creditNoteReceiptId, setCreditNoteReceiptId] = useState<string | null>(null);
  const [creditNoteItemId, setCreditNoteItemId] = useState("");
  const [creditNoteQty, setCreditNoteQty] = useState("1");
  const [creditNoteReason, setCreditNoteReason] = useState("");

  const refreshing = Boolean(isRefreshing || isLocalRefreshing);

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

  // Only PIs with status "Sent to Vendor" that still have at least one item with Pending Balance > 0
  const pendingPIs = useMemo(() => {
    return getAvailablePIsForReceiving(purchaseOrders, goodsReceipts);
  }, [purchaseOrders, goodsReceipts]);

  const kpis = useMemo(() => {
    return calculateReceivingDashboardKPIs(purchaseOrders, goodsReceipts);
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

  const sortedVendors = useMemo(() => {
    if (supplierOptions.length > 0) {
      return [...supplierOptions].sort((a, b) => a.name.localeCompare(b.name));
    }
    return partyOptions
      .filter((p) => p.partyType === "Vendor" || p.partyType === "Both")
      .map((p) => ({ id: p.id, code: p.code, name: p.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [supplierOptions, partyOptions]);

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return sortedVendors;
    return sortedVendors.filter(
      (v) => v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q),
    );
  }, [sortedVendors, vendorSearch]);

  const uomChoiceList = useMemo(() => {
    const defaults = ["SHEET", "PCS", "KG", "ROLL", "BOX", "PACK", "SET", "MTR"];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const u of uomOptions) {
      const code = u.code.trim().toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        list.push(code);
      }
    }
    for (const d of defaults) {
      if (!seen.has(d)) {
        seen.add(d);
        list.push(d);
      }
    }
    return list;
  }, [uomOptions]);

  // Overview list filtering
  const filteredReceipts = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    if (!q) return goodsReceipts;
    return goodsReceipts.filter(
      (r) =>
        r.grnNumber.toLowerCase().includes(q) ||
        r.poNumbers.some((p) => p.toLowerCase().includes(q)) ||
        r.supplierNames.some((s) => s.toLowerCase().includes(q)) ||
        (r.targetPartyName ?? "").toLowerCase().includes(q) ||
        (r.linkedSaleOrderNumber ?? "").toLowerCase().includes(q) ||
        r.items.some(
          (i) => i.itemName.toLowerCase().includes(q) || i.code.toLowerCase().includes(q),
        ),
    );
  }, [goodsReceipts, overviewSearch]);

  const pendingPIRows = useMemo(() => {
    const rows = getPendingPIRows(purchaseOrders, goodsReceipts);
    const q = overviewSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (row) =>
        row.piNumber.toLowerCase().includes(q) ||
        row.supplierName.toLowerCase().includes(q) ||
        row.piStatus.toLowerCase().includes(q) ||
        row.pendingItems.some(
          (it) => it.itemName.toLowerCase().includes(q) || it.code.toLowerCase().includes(q),
        ),
    );
  }, [purchaseOrders, goodsReceipts, overviewSearch]);

  const availablePIRows = useMemo(() => {
    return pendingPIRows.filter((row) => row.piStatus.trim() === "Sent to Vendor");
  }, [pendingPIRows]);

  const pendingApprovalReceipts = useMemo(() => {
    return filteredReceipts.filter((r) => r.approvalStatus !== "Approved");
  }, [filteredReceipts]);

  const pendingSendBillReceipts = useMemo(() => {
    return filteredReceipts.filter((r) => isReceiptReadyToSendBill(r));
  }, [filteredReceipts]);

  const pendingApprovalPRs = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    const pending = purchaseOrders.filter((po) => po.status === "Purchase Request Created");
    if (!q) return pending;
    return pending.filter(
      (po) =>
        po.poNumber.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        po.items.some(
          (it) => it.itemName.toLowerCase().includes(q) || it.code.toLowerCase().includes(q),
        ),
    );
  }, [purchaseOrders, overviewSearch]);

  const displayedReceipts = useMemo(() => {
    if (activeKpiFilter === "pending-approvals") {
      return pendingApprovalReceipts;
    }
    if (activeKpiFilter === "pending-send-bill") {
      return pendingSendBillReceipts;
    }
    return filteredReceipts;
  }, [activeKpiFilter, pendingApprovalReceipts, pendingSendBillReceipts, filteredReceipts]);

  function toggleKpiFilter(filterKey: Exclude<ReceivingKpiFilter, "all">) {
    setActiveKpiFilter((prev) => (prev === filterKey ? "all" : filterKey));
  }

  function clearAllFilters() {
    setActiveKpiFilter("all");
    setOverviewSearch("");
  }

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setIsLocalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsLocalRefreshing(false);
    }
  }

  function openCreateReceiving(preselectPO?: PurchaseOrder) {
    setReceivingNumber(getNextReceivingNumber(goodsReceipts));
    setReceivingDate(todayIso());
    setVehicleChallanNo("");
    setReceivingNotes("");
    setReceivingMode("Warehouse");
    setTargetPartyId(undefined);
    setTargetPartyName("");
    setPartyConfirmationNote("");
    setPartySearch("");
    setPartyPopoverOpen(false);
    setPiSearchQuery("");
    setPiPickerOpen(false);
    setManualVendorName("");
    setVendorPopoverOpen(false);
    setVendorSearch("");
    setExtraItems([]);
    setExtraModalOpen(false);

    if (preselectPO) {
      if (!isPIReadyForReceiving(preselectPO)) {
        toast.info(
          `PO ${preselectPO.poNumber} has status "${getProcurementStatusLabel(preselectPO.status)}". Only POs with status "Sent to Vendor" can be received.`,
        );
        setSelectedPIs([]);
      } else {
        const pendingItems = getPendingItemsForPI(preselectPO, goodsReceipts);
        if (pendingItems.length > 0) {
          setSelectedPIs([
            {
              piNumber: preselectPO.poNumber,
              supplierName: preselectPO.supplierName,
              date: preselectPO.date,
              items: pendingItems.map((it) => ({
                id: globalThis.crypto.randomUUID(),
                piItemId: it.piItemId,
                itemName: it.itemName,
                code: it.code,
                size: it.size,
                uom: it.uom,
                rate: it.rate,
                orderedQty: it.orderedQty,
                previouslyReceivedQty: it.previouslyReceivedQty,
                pendingQty: it.pendingQty,
                receivedQty: it.pendingQty,
              })),
            },
          ]);
        } else {
          setSelectedPIs([]);
        }
      }
    } else {
      setSelectedPIs([]);
    }

    setCreateViewOpen(true);
  }

  // Handle selecting a PI and stacking only its pending items with remaining quantities
  function handleSelectPI(po: PurchaseOrder) {
    if (!isPIReadyForReceiving(po)) {
      toast.info(
        `PO ${po.poNumber} has status "${getProcurementStatusLabel(po.status)}". Only POs with status "Sent to Vendor" can be selected.`,
      );
      setPiPickerOpen(false);
      return;
    }

    if (selectedPIs.some((p) => p.piNumber === po.poNumber)) {
      toast.info(`PO ${po.poNumber} is already added to this receiving.`);
      setPiPickerOpen(false);
      return;
    }

    const pendingItems = getPendingItemsForPI(po, goodsReceipts);
    if (pendingItems.length === 0) {
      toast.info(`All items in ${po.poNumber} have already been received and closed.`);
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
      rate: it.rate,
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

  // Update received quantity for an item within a stacked PI (over-quantity allowed)
  function handleQtyChange(piNumber: string, itemId: string, val: number) {
    const safeQty = sanitizeReceivedQty(val);
    setSelectedPIs((prev) =>
      prev.map((pi) => {
        if (pi.piNumber !== piNumber) return pi;
        return {
          ...pi,
          items: pi.items.map((it) => (it.id === itemId ? { ...it, receivedQty: safeQty } : it)),
        };
      }),
    );
  }

  // Update receiving rate for an item within a stacked PI
  function handleRateChange(piNumber: string, itemId: string, rawVal: string) {
    const trimmed = rawVal.trim();
    const parsed = trimmed === "" ? undefined : Math.max(0, Number(trimmed) || 0);
    setSelectedPIs((prev) =>
      prev.map((pi) => {
        if (pi.piNumber !== piNumber) return pi;
        return {
          ...pi,
          items: pi.items.map((it) => (it.id === itemId ? { ...it, rate: parsed } : it)),
        };
      }),
    );
  }

  // Update receiving rate for a direct extra item
  function handleExtraRateChange(extraId: string, rawVal: string) {
    const trimmed = rawVal.trim();
    const parsed = trimmed === "" ? undefined : Math.max(0, Number(trimmed) || 0);
    setExtraItems((prev) => prev.map((it) => (it.id === extraId ? { ...it, rate: parsed } : it)));
  }

  // Fill all items of a PI to their remaining pending quantity
  function fillAllPendingQty(piNumber: string) {
    setSelectedPIs((prev) =>
      prev.map((pi) => {
        if (pi.piNumber !== piNumber) return pi;
        return {
          ...pi,
          items: pi.items.map((it) => ({
            ...it,
            receivedQty: it.pendingQty,
          })),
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

  function openAddExtraModal() {
    setExtraItemMasterCode("__custom__");
    setExtraItemName("");
    setExtraItemCode("");
    setExtraItemQty("1");
    setExtraItemUom(uomChoiceList[0] ?? "SHEET");
    setExtraItemRate("");
    setExtraModalOpen(true);
  }

  function handleSelectExtraMasterItem(masterCode: string) {
    setExtraItemMasterCode(masterCode);
    if (masterCode === "__custom__") return;
    const found = itemOptions.find((i) => i.code === masterCode);
    if (found) {
      setExtraItemName(found.name);
      setExtraItemCode(found.code);
      if (found.uom && found.uom !== "—") {
        setExtraItemUom(found.uom.toUpperCase());
      }
      if (found.rate !== undefined && Number.isFinite(found.rate)) {
        setExtraItemRate(String(found.rate));
      }
    }
  }

  function handleAddExtraItemSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const desc = extraItemName.trim();
    if (!desc) {
      toast.error("Please enter an Item Description.");
      return;
    }
    const qty = Number(extraItemQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Please enter a valid Quantity greater than 0.");
      return;
    }
    const uom = extraItemUom.trim() || "PCS";
    const parsedRate = extraItemRate.trim() !== "" ? Number(extraItemRate) : undefined;
    if (parsedRate !== undefined && (!Number.isFinite(parsedRate) || parsedRate < 0)) {
      toast.error("Please enter a valid non-negative Rate.");
      return;
    }
    const generatedCode =
      extraItemCode.trim() || `EXT-${String(extraItems.length + 1).padStart(2, "0")}`;

    const nextExtra: StackedExtraItem = {
      id: globalThis.crypto.randomUUID(),
      itemName: desc,
      code: generatedCode,
      uom,
      receivedQty: qty,
      rate: parsedRate !== undefined ? roundCurrency(parsedRate) : undefined,
    };

    setExtraItems((prev) => [...prev, nextExtra]);
    setExtraModalOpen(false);
    toast.success(`Added extra item "${desc}" (${qty} ${uom}) to receiving list.`);
  }

  function handleExtraQtyChange(itemId: string, val: number) {
    const safeQty = sanitizeReceivedQty(val);
    setExtraItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, receivedQty: safeQty } : it)),
    );
  }

  function removeExtraItem(itemId: string) {
    setExtraItems((prev) => prev.filter((it) => it.id !== itemId));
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

  function startEditingReceipt(rcv: GoodsReceipt) {
    const lockCheck = canEditGoodsReceiptQuantities(rcv.approvalStatus);
    if (!lockCheck.allowed) {
      toast.error(lockCheck.error);
      return;
    }
    const initialMap: Record<string, string> = {};
    for (const item of rcv.items) {
      initialMap[item.id] = String(item.receivedQty);
    }
    setEditedQtyMap(initialMap);
    setAdjustmentNote("");
    setCreditNoteReceiptId(null);
    setEditingReceiptId(rcv.id);
    setExpandedReceiptIds((prev) => {
      const next = new Set(prev);
      next.add(rcv.id);
      return next;
    });
  }

  function cancelEditingReceipt() {
    setEditingReceiptId(null);
    setEditedQtyMap({});
    setAdjustmentNote("");
  }

  function openCreditNotePanel(rcv: GoodsReceipt) {
    const firstReceivableItem = rcv.items.find((it) => it.receivedQty > 0) ?? rcv.items[0];
    setEditingReceiptId(null);
    setCreditNoteReceiptId(rcv.id);
    setCreditNoteItemId(firstReceivableItem?.id ?? "");
    setCreditNoteQty("1");
    setCreditNoteReason("");
    setExpandedReceiptIds((prev) => {
      const next = new Set(prev);
      next.add(rcv.id);
      return next;
    });
  }

  function cancelCreditNotePanel() {
    setCreditNoteReceiptId(null);
    setCreditNoteItemId("");
    setCreditNoteQty("1");
    setCreditNoteReason("");
  }

  async function submitCreditNote(rcv: GoodsReceipt) {
    if (!onAddShortageCreditNote) return;
    const targetItem = rcv.items.find((it) => it.id === creditNoteItemId);
    if (!targetItem) {
      toast.error("Please select an item for the Shortage / Credit Note.");
      return;
    }
    const qty = Number(creditNoteQty);
    if (!Number.isFinite(qty) || qty <= 0 || qty > targetItem.receivedQty) {
      toast.error(
        `Shortage quantity must be between 1 and ${targetItem.receivedQty} for ${targetItem.itemName}.`,
      );
      return;
    }
    if (!creditNoteReason.trim()) {
      toast.error("Please enter a shortage reason or credit note reference.");
      return;
    }

    const ok = await onAddShortageCreditNote({
      receiptId: rcv.id,
      itemId: targetItem.id,
      shortageQty: qty,
      reason: creditNoteReason.trim(),
    });
    if (ok) {
      cancelCreditNotePanel();
    }
  }

  async function saveEditedReceipt(rcv: GoodsReceipt) {
    if (!onUpdateReceivingQuantities) return;

    const lockCheck = canEditGoodsReceiptQuantities(rcv.approvalStatus);
    if (!lockCheck.allowed) {
      toast.error(lockCheck.error);
      cancelEditingReceipt();
      return;
    }

    const updatedItems: GoodsReceiptItem[] = [];
    for (const item of rcv.items) {
      const raw = editedQtyMap[item.id] ?? String(item.receivedQty);
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        toast.error(`Enter a valid non-negative quantity for ${item.itemName}.`);
        return;
      }

      updatedItems.push({
        ...item,
        receivedQty: parsed,
      });
    }

    const ok = await onUpdateReceivingQuantities({
      receiptId: rcv.id,
      updatedItems,
      adjustmentNote: adjustmentNote.trim() || undefined,
    });

    if (ok) {
      cancelEditingReceipt();
    }
  }

  // Summary calculations
  const derivedVendorNames = Array.from(new Set(selectedPIs.map((p) => p.supplierName)));
  const resolvedVendorDisplay =
    derivedVendorNames.length > 0 ? derivedVendorNames.join(", ") : manualVendorName.trim();

  const totalItemsCount =
    selectedPIs.reduce((sum, pi) => sum + pi.items.length, 0) + extraItems.length;
  const totalPendingUnits = selectedPIs.reduce(
    (sum, pi) => sum + pi.items.reduce((iSum, it) => iSum + it.pendingQty, 0),
    0,
  );
  const totalReceivedUnits =
    selectedPIs.reduce(
      (sum, pi) =>
        sum + pi.items.reduce((iSum, it) => iSum + sanitizeReceivedQty(it.receivedQty), 0),
      0,
    ) + extraItems.reduce((sum, it) => sum + it.receivedQty, 0);
  const totalRemainingBalanceUnits = selectedPIs.reduce(
    (sum, pi) =>
      sum +
      pi.items.reduce(
        (iSum, it) =>
          iSum +
          calculatePendingBalanceAfterCurrent(it.pendingQty, sanitizeReceivedQty(it.receivedQty)),
        0,
      ),
    0,
  );

  // Submit Receiving Form (saved as Pending Approval; Send to Bill is gated until Approved & Locked)
  async function handleSubmitReceiving(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (selectedPIs.length === 0 && extraItems.length === 0) {
      toast.error("Please select at least one Purchase Order (PO) or add Extra Items to receive.");
      return;
    }

    if (totalItemsCount === 0) {
      toast.error("No items found to receive. Add a PO or an Extra Item.");
      return;
    }

    const fallbackSupplier = resolvedVendorDisplay || "Direct / Unlinked";

    // Flatten PI items (over-quantity allowed) and direct extra items
    const finalItems: GoodsReceiptItem[] = [];
    for (const pi of selectedPIs) {
      for (const it of pi.items) {
        const safeReceived = sanitizeReceivedQty(it.receivedQty);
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
            rate: it.rate !== undefined ? roundCurrency(it.rate) : undefined,
            orderedQty: it.orderedQty,
            receivedQty: safeReceived,
          });
        }
      }
    }

    for (const ex of extraItems) {
      const safeReceived = sanitizeReceivedQty(ex.receivedQty);
      if (safeReceived > 0) {
        finalItems.push({
          id: ex.id,
          piNumber: "EXTRA",
          piItemId: "",
          supplierName: fallbackSupplier,
          itemName: ex.itemName,
          code: ex.code,
          size: ex.size,
          uom: ex.uom,
          rate: ex.rate,
          orderedQty: 0,
          receivedQty: safeReceived,
          isExtraItem: true,
        });
      }
    }

    if (finalItems.length === 0) {
      toast.error("Please enter a received quantity greater than 0 for at least one item.");
      return;
    }

    if (receivingMode === "Direct Shipment") {
      const dsCheck = validateDirectShipmentReceipt({
        targetPartyName,
        items: finalItems,
        purchaseOrders,
        goodsReceipts,
      });
      if (!dsCheck.valid) {
        toast.error(dsCheck.error);
        return;
      }
    }

    const poNumbers = selectedPIs.length > 0 ? selectedPIs.map((p) => p.piNumber) : ["EXTRA"];
    const supplierNames = derivedVendorNames.length > 0 ? derivedVendorNames : [fallbackSupplier];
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
      receivingMode,
      targetPartyId: receivingMode === "Direct Shipment" ? targetPartyId : undefined,
      targetPartyName: receivingMode === "Direct Shipment" ? targetPartyName.trim() : undefined,
      partyConfirmationNote:
        receivingMode === "Direct Shipment" ? partyConfirmationNote.trim() || undefined : undefined,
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
    const trimmedPartySearch = partySearch.trim();
    const hasExactPartyMatch = partyOptions.some(
      (p) => p.name.toLowerCase() === trimmedPartySearch.toLowerCase(),
    );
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
              <h1 className="text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
                Create Goods Receiving (GRN)
              </h1>
            </div>
          </div>
        </header>

        <form onSubmit={handleSubmitReceiving} className="space-y-6">
          {/* Section 1: Receiving Details & Mode */}
          <section
            aria-label="Receiving Details"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5 shadow-2xs"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">
                1. Receiving Type &amp; Details
              </h2>
            </div>

            {/* Receiving Type / Mode Selector */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Receiving Type / Mode</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setReceivingMode("Warehouse")}
                  aria-pressed={receivingMode === "Warehouse"}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-all cursor-pointer ${
                    receivingMode === "Warehouse"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-background hover:bg-muted/30"
                  }`}
                >
                  <div
                    className={`grid size-9 shrink-0 place-items-center rounded-md ${
                      receivingMode === "Warehouse"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Warehouse className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      Warehouse Receiving (Standard)
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Goods arrive at your warehouse/godown and add to on-hand inventory stock.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setReceivingMode("Direct Shipment")}
                  aria-pressed={receivingMode === "Direct Shipment"}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-all cursor-pointer ${
                    receivingMode === "Direct Shipment"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-background hover:bg-muted/30"
                  }`}
                >
                  <div
                    className={`grid size-9 shrink-0 place-items-center rounded-md ${
                      receivingMode === "Direct Shipment"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Truck className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      Direct Shipment (Party-to-Party)
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Vendor ships directly to target party. Auto-creates a linked Sale Order (SO)
                      without changing warehouse stock.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {receivingMode === "Direct Shipment" && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <Truck className="size-4 text-primary" aria-hidden="true" />
                      Party-to-Party Direct Shipment Details
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Target Party / Customer *
                    </label>
                    <Popover open={partyPopoverOpen} onOpenChange={setPartyPopoverOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          aria-expanded={partyPopoverOpen}
                          className="h-10 w-full justify-between px-3 font-normal text-left bg-background cursor-pointer"
                        >
                          {targetPartyName ? (
                            <span className="truncate font-medium text-foreground">
                              {targetPartyName}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              Select or enter target party...
                            </span>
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
                            placeholder="Search party or type custom name..."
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
                                      setTargetPartyId(pty.id);
                                      setTargetPartyName(pty.name);
                                      setPartySearch("");
                                      setPartyPopoverOpen(false);
                                    }}
                                    className="flex items-center justify-between py-2 cursor-pointer"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-medium text-foreground truncate">
                                        {pty.name}
                                      </p>
                                      <p className="text-[11px] text-muted-foreground font-mono">
                                        {pty.code}
                                        {pty.partyType ? ` · ${pty.partyType}` : ""}
                                      </p>
                                    </div>
                                    {targetPartyName === pty.name && (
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
                                    setTargetPartyId(undefined);
                                    setTargetPartyName(trimmedPartySearch);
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
                    <label
                      htmlFor="party-conf-note"
                      className="text-xs font-medium text-foreground"
                    >
                      Party Confirmation / Reference Note (Optional)
                    </label>
                    <Input
                      id="party-conf-note"
                      placeholder="e.g. Party confirmed delivery via LR-8821"
                      value={partyConfirmationNote}
                      onChange={(e) => setPartyConfirmationNote(e.target.value)}
                      className="h-10 bg-background"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="rcv-vendor" className="text-xs font-medium text-foreground">
                    Vendor / Party Name
                  </label>
                  {derivedVendorNames.length > 0 && (
                    <span className="text-[11px] font-medium text-primary">From selected PO</span>
                  )}
                </div>
                {derivedVendorNames.length > 0 ? (
                  <div
                    id="rcv-vendor"
                    aria-label="Vendor or Party Name"
                    className="flex h-10 w-full items-center gap-2 rounded-md border border-border bg-muted/40 px-3 text-sm font-semibold text-foreground"
                  >
                    <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{derivedVendorNames.join(", ")}</span>
                  </div>
                ) : (
                  <Popover open={vendorPopoverOpen} onOpenChange={setVendorPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        id="rcv-vendor"
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={vendorPopoverOpen}
                        className="h-10 w-full justify-between px-3 font-normal text-left bg-background cursor-pointer"
                      >
                        {manualVendorName ? (
                          <span className="truncate font-medium text-foreground flex items-center gap-2">
                            <Building2 className="size-3.5 shrink-0 text-primary" />
                            {manualVendorName}
                          </span>
                        ) : (
                          <span className="text-muted-foreground truncate">
                            Auto-filled on PO select or pick vendor...
                          </span>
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
                          placeholder="Search vendor or type party name..."
                        />
                        <CommandList>
                          {filteredVendors.length === 0 && !vendorSearch.trim() && (
                            <CommandEmpty>No vendors found in Masters.</CommandEmpty>
                          )}
                          {filteredVendors.length > 0 && (
                            <CommandGroup heading="Vendors (Masters)">
                              {filteredVendors.map((v) => (
                                <CommandItem
                                  key={v.id}
                                  value={v.name}
                                  onSelect={() => {
                                    setManualVendorName(v.name);
                                    setVendorSearch("");
                                    setVendorPopoverOpen(false);
                                  }}
                                  className="flex items-center justify-between py-2 cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-foreground truncate">{v.name}</p>
                                    <p className="text-[11px] text-muted-foreground font-mono">
                                      {v.code}
                                    </p>
                                  </div>
                                  {manualVendorName === v.name && (
                                    <Check className="size-4 text-primary shrink-0" />
                                  )}
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          )}
                          {vendorSearch.trim() &&
                            !sortedVendors.some(
                              (v) => v.name.toLowerCase() === vendorSearch.trim().toLowerCase(),
                            ) && (
                              <CommandGroup heading="Custom Vendor">
                                <CommandItem
                                  value={vendorSearch.trim()}
                                  onSelect={() => {
                                    setManualVendorName(vendorSearch.trim());
                                    setVendorSearch("");
                                    setVendorPopoverOpen(false);
                                  }}
                                  className="cursor-pointer py-2"
                                >
                                  <Plus className="size-4 mr-1.5 text-primary" />
                                  Use &ldquo;{vendorSearch.trim()}&rdquo;
                                </CommandItem>
                              </CommandGroup>
                            )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                )}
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
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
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
                  placeholder={
                    receivingMode === "Direct Shipment"
                      ? "e.g. Direct dispatch from vendor mill"
                      : "e.g. Received in Godown A in good condition"
                  }
                  value={receivingNotes}
                  onChange={(e) => setReceivingNotes(e.target.value)}
                  className="h-10 bg-background"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Multi-PO Search & Selector */}
          <section
            aria-label="Select Purchase Orders"
            className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-2xs"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  2. Search &amp; Select Purchase Orders (PO)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Search and pick one or more POs. Each selected PO&rsquo;s items will stack below
                  automatically.
                </p>
              </div>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                {selectedPIs.length} {selectedPIs.length === 1 ? "PO" : "POs"} selected
              </span>
            </div>

            {/* Selected PO Chips at top */}
            {selectedPIs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-muted-foreground">Selected POs:</span>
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

            {/* Multi-PO Search Input with Dropdown right below */}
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
                  placeholder="Type PO number (e.g. PO-101) or vendor name to search and add..."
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
                        Available Purchase Orders ({availablePIs.length})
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
                                    {getProcurementStatusLabel(po.status)}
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
                                Select PO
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
                          ? "No matching Sent to Vendor POs found"
                          : pendingPIs.length === 0
                            ? "No Sent to Vendor POs available"
                            : "All available POs already added"}
                      </p>
                      <p>
                        {piSearchQuery
                          ? `No "Sent to Vendor" purchase orders match "${piSearchQuery}".`
                          : pendingPIs.length === 0
                            ? 'Only Purchase Orders with status "Sent to Vendor" and pending items can be selected for receiving.'
                            : 'All available "Sent to Vendor" purchase orders have been appended to this receiving.'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 3: Dynamic Item Listing & Stacking */}
          <section aria-label="Receiving Items" className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  3. Stacked Receiving Items List
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Over-quantities are accepted. Accepting any quantity closes the item with zero
                  remaining pending balance.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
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
                    <strong
                      className={
                        totalRemainingBalanceUnits === 0 ? "text-success" : "text-amber-700"
                      }
                    >
                      {totalRemainingBalanceUnits}
                    </strong>
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openAddExtraModal}
                  className="h-9 px-3 text-xs font-semibold border-primary/40 text-primary hover:bg-primary/5 cursor-pointer shrink-0"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add Extra Item
                </Button>
              </div>
            </div>

            {selectedPIs.length === 0 && extraItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center space-y-3">
                <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary mx-auto">
                  <ArrowDownToLine className="size-6" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="text-base font-semibold text-foreground">No items added yet</p>
                  <p className="text-xs text-muted-foreground">
                    Select one or more Purchase Orders (POs) above, or add unlinked extra materials
                    directly using Add Extra Item.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={openAddExtraModal}
                  className="h-9 px-4 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add Extra Item
                </Button>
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
                          Remove PO
                        </Button>
                      </div>
                    </div>

                    {/* PI Stacked Items Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/15 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                            <th className="py-2.5 px-3 min-w-[200px]">Item Description</th>
                            <th className="py-2.5 px-3 w-32 text-center">Receivable Qty</th>
                            <th className="py-2.5 px-3 w-44 text-center">Received Qty</th>
                            <th className="py-2.5 px-3 w-40 text-center">Add Receiving Rate</th>
                            <th className="py-2.5 px-3 w-32 text-right">Total</th>
                            <th className="py-2.5 pl-2 pr-4 w-16 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border bg-background">
                          {pi.items.map((it, idx) => {
                            const unitRate =
                              it.rate !== undefined && Number.isFinite(it.rate) ? it.rate : 0;
                            const rowTotalAmount = roundCurrency(
                              sanitizeReceivedQty(it.receivedQty) * unitRate,
                            );
                            return (
                              <tr key={it.id} className="transition-colors hover:bg-muted/20">
                                <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-3">
                                  <p className="font-semibold text-foreground text-sm">
                                    {it.itemName}
                                  </p>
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
                                      step="any"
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
                                      onClick={() =>
                                        handleQtyChange(pi.piNumber, it.id, it.receivedQty + 1)
                                      }
                                      className="size-8 shrink-0 cursor-pointer"
                                    >
                                      <Plus className="size-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="relative mx-auto w-28">
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">
                                      ₹
                                    </span>
                                    <Input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      aria-label={`Add receiving rate for ${it.itemName}`}
                                      placeholder="0.00"
                                      value={it.rate !== undefined ? it.rate : ""}
                                      onChange={(e) =>
                                        handleRateChange(pi.piNumber, it.id, e.target.value)
                                      }
                                      className="h-8 w-full pl-6 pr-2 text-right font-mono font-semibold tabular-nums bg-background"
                                    />
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right">
                                  <span className="font-mono text-sm font-bold tabular-nums text-primary">
                                    {formatInr(rowTotalAmount)}
                                  </span>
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
                        <tfoot className="border-t border-border bg-muted/25 text-xs font-semibold">
                          <tr>
                            <td
                              colSpan={2}
                              className="py-2.5 pl-4 pr-3 text-right text-muted-foreground"
                            >
                              Total
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-foreground">
                              {pi.items.reduce((sum, it) => sum + it.pendingQty, 0)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-foreground">
                              {pi.items.reduce((sum, it) => sum + it.receivedQty, 0)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                              —
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-primary">
                              {formatInr(
                                roundCurrency(
                                  pi.items.reduce((sum, it) => {
                                    const rate =
                                      it.rate !== undefined && Number.isFinite(it.rate)
                                        ? it.rate
                                        : 0;
                                    return sum + sanitizeReceivedQty(it.receivedQty) * rate;
                                  }, 0),
                                ),
                              )}
                            </td>
                            <td className="py-2.5 pl-2 pr-4" />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border bg-background">
                      {pi.items.map((it, idx) => {
                        const unitRate =
                          it.rate !== undefined && Number.isFinite(it.rate) ? it.rate : 0;
                        const rowTotalAmount = roundCurrency(
                          sanitizeReceivedQty(it.receivedQty) * unitRate,
                        );
                        return (
                          <div key={it.id} className="p-3.5 space-y-2.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground text-sm break-words">
                                  #{idx + 1} · {it.itemName}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remove ${it.itemName}`}
                                onClick={() => removeLineItem(pi.piNumber, it.id)}
                                className="size-9 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                              <span className="text-muted-foreground">
                                Receivable:{" "}
                                <strong className="text-foreground">{it.pendingQty}</strong>
                              </span>
                              <span className="text-foreground">
                                Total:{" "}
                                <strong className="text-primary">
                                  {formatInr(rowTotalAmount)}
                                </strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
                              <div className="space-y-1">
                                <span className="block text-[11px] text-muted-foreground">
                                  Received Qty
                                </span>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  aria-label={`Mobile Received quantity for ${it.itemName}`}
                                  value={it.receivedQty}
                                  onChange={(e) =>
                                    handleQtyChange(pi.piNumber, it.id, Number(e.target.value) || 0)
                                  }
                                  className="h-9 w-full text-center font-mono font-semibold tabular-nums bg-background"
                                />
                              </div>
                              <div className="space-y-1">
                                <span className="block text-[11px] text-muted-foreground">
                                  Add Receiving Rate (₹)
                                </span>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  placeholder="0.00"
                                  aria-label={`Mobile Add receiving rate for ${it.itemName}`}
                                  value={it.rate !== undefined ? it.rate : ""}
                                  onChange={(e) =>
                                    handleRateChange(pi.piNumber, it.id, e.target.value)
                                  }
                                  className="h-9 w-full text-right font-mono font-semibold tabular-nums bg-background"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}

                {extraItems.length > 0 && (
                  <article className="rounded-xl border border-blue-200 bg-card overflow-hidden shadow-2xs">
                    <div className="flex flex-col gap-3 bg-blue-50/60 px-5 py-3.5 border-b border-blue-200/80 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center rounded bg-blue-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                          EXTRA
                        </span>
                        <span className="font-semibold text-foreground text-sm">
                          Direct Extra Materials (Not Linked to PO)
                        </span>
                        <span className="rounded bg-background border border-blue-200 px-2 py-0.5 text-xs text-muted-foreground font-mono">
                          {extraItems.length} {extraItems.length === 1 ? "item" : "items"}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={openAddExtraModal}
                        className="h-8 px-2.5 text-xs font-medium bg-background cursor-pointer"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Add More Extra
                      </Button>
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/15 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                            <th className="py-2.5 px-3 min-w-[200px]">Item Description</th>
                            <th className="py-2.5 px-3 w-32 text-center">Receivable Qty</th>
                            <th className="py-2.5 px-3 w-44 text-center">Received Qty</th>
                            <th className="py-2.5 px-3 w-40 text-center">Add Receiving Rate</th>
                            <th className="py-2.5 px-3 w-32 text-right">Total</th>
                            <th className="py-2.5 pl-2 pr-4 w-16 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border bg-background">
                          {extraItems.map((ex, idx) => {
                            const unitRate =
                              ex.rate !== undefined && Number.isFinite(ex.rate) ? ex.rate : 0;
                            const rowTotalAmount = roundCurrency(
                              sanitizeReceivedQty(ex.receivedQty) * unitRate,
                            );
                            return (
                              <tr key={ex.id} className="transition-colors hover:bg-muted/20">
                                <td className="py-3 pl-4 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-3">
                                  <p className="font-semibold text-foreground text-sm">
                                    {ex.itemName}
                                  </p>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                    Direct Entry
                                  </span>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Decrease quantity for ${ex.itemName}`}
                                      disabled={ex.receivedQty <= 0}
                                      onClick={() =>
                                        handleExtraQtyChange(ex.id, Math.max(0, ex.receivedQty - 1))
                                      }
                                      className="size-8 shrink-0 cursor-pointer"
                                    >
                                      <Minus className="size-3.5" aria-hidden="true" />
                                    </Button>
                                    <Input
                                      type="number"
                                      min="0"
                                      step="any"
                                      aria-label={`Received quantity for ${ex.itemName}`}
                                      value={ex.receivedQty}
                                      onChange={(e) =>
                                        handleExtraQtyChange(ex.id, Number(e.target.value) || 0)
                                      }
                                      className="h-8 w-20 text-center font-mono font-semibold tabular-nums bg-background"
                                    />
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Increase quantity for ${ex.itemName}`}
                                      onClick={() =>
                                        handleExtraQtyChange(ex.id, ex.receivedQty + 1)
                                      }
                                      className="size-8 shrink-0 cursor-pointer"
                                    >
                                      <Plus className="size-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="relative mx-auto w-28">
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">
                                      ₹
                                    </span>
                                    <Input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      aria-label={`Add receiving rate for ${ex.itemName}`}
                                      placeholder="0.00"
                                      value={ex.rate !== undefined ? ex.rate : ""}
                                      onChange={(e) => handleExtraRateChange(ex.id, e.target.value)}
                                      className="h-8 w-full pl-6 pr-2 text-right font-mono font-semibold tabular-nums bg-background"
                                    />
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right">
                                  <span className="font-mono text-sm font-bold tabular-nums text-primary">
                                    {formatInr(rowTotalAmount)}
                                  </span>
                                </td>
                                <td className="py-3 pl-2 pr-4 text-right">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Remove ${ex.itemName}`}
                                    onClick={() => removeExtraItem(ex.id)}
                                    className="size-8 text-muted-foreground hover:text-destructive cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="border-t border-border bg-muted/25 text-xs font-semibold">
                          <tr>
                            <td
                              colSpan={2}
                              className="py-2.5 pl-4 pr-3 text-right text-muted-foreground"
                            >
                              Total
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                              —
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-foreground">
                              {extraItems.reduce((sum, ex) => sum + ex.receivedQty, 0)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                              —
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-primary">
                              {formatInr(
                                roundCurrency(
                                  extraItems.reduce((sum, ex) => {
                                    const rate =
                                      ex.rate !== undefined && Number.isFinite(ex.rate)
                                        ? ex.rate
                                        : 0;
                                    return sum + sanitizeReceivedQty(ex.receivedQty) * rate;
                                  }, 0),
                                ),
                              )}
                            </td>
                            <td className="py-2.5 pl-2 pr-4" />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border bg-background">
                      {extraItems.map((ex, idx) => {
                        const unitRate =
                          ex.rate !== undefined && Number.isFinite(ex.rate) ? ex.rate : 0;
                        const rowTotalAmount = roundCurrency(
                          sanitizeReceivedQty(ex.receivedQty) * unitRate,
                        );
                        return (
                          <div key={ex.id} className="p-3.5 space-y-2.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground text-sm break-words">
                                  #{idx + 1} · {ex.itemName}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remove ${ex.itemName}`}
                                onClick={() => removeExtraItem(ex.id)}
                                className="size-9 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                              <span className="text-muted-foreground">
                                Receivable: Direct Entry
                              </span>
                              <span className="text-foreground">
                                Total:{" "}
                                <strong className="text-primary">
                                  {formatInr(rowTotalAmount)}
                                </strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
                              <div className="space-y-1">
                                <span className="block text-[11px] text-muted-foreground">
                                  Received Qty
                                </span>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  aria-label={`Mobile Received quantity for ${ex.itemName}`}
                                  value={ex.receivedQty}
                                  onChange={(e) =>
                                    handleExtraQtyChange(ex.id, Number(e.target.value) || 0)
                                  }
                                  className="h-9 w-full text-center font-mono font-semibold tabular-nums bg-background"
                                />
                              </div>
                              <div className="space-y-1">
                                <span className="block text-[11px] text-muted-foreground">
                                  Add Receiving Rate (₹)
                                </span>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  placeholder="0.00"
                                  aria-label={`Mobile Add receiving rate for ${ex.itemName}`}
                                  value={ex.rate !== undefined ? ex.rate : ""}
                                  onChange={(e) => handleExtraRateChange(ex.id, e.target.value)}
                                  className="h-9 w-full text-right font-mono font-semibold tabular-nums bg-background"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                )}
              </div>
            )}
          </section>

          {/* Form Actions Footer */}
          <div className="sticky bottom-2 z-10 bg-background/95 backdrop-blur-sm p-4 sm:p-5 border border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl shadow-lg">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-muted-foreground">
                Mode:{" "}
                <strong className="text-foreground">
                  {receivingMode === "Direct Shipment" ? "Direct Shipment" : "Warehouse"}
                </strong>
              </span>
              {resolvedVendorDisplay && (
                <span className="text-muted-foreground">
                  Vendor: <strong className="text-foreground">{resolvedVendorDisplay}</strong>
                </span>
              )}
              <span className="text-muted-foreground">
                Stacked POs: <strong className="text-foreground">{selectedPIs.length}</strong>
              </span>
              <span className="text-muted-foreground">
                Total Items: <strong className="text-foreground">{totalItemsCount}</strong>
              </span>
              <span className="text-muted-foreground">
                {receivingMode === "Direct Shipment" ? "Units Shipped:" : "Total Units Received:"}{" "}
                <strong className="text-success text-base">{totalReceivedUnits}</strong>
              </span>
              <span className="text-muted-foreground">
                Total:{" "}
                <strong className="font-mono text-primary text-base">
                  {formatInr(
                    roundCurrency(
                      selectedPIs.reduce(
                        (piSum, pi) =>
                          piSum +
                          pi.items.reduce((sum, it) => {
                            const rate =
                              it.rate !== undefined && Number.isFinite(it.rate) ? it.rate : 0;
                            return sum + sanitizeReceivedQty(it.receivedQty) * rate;
                          }, 0),
                        0,
                      ) +
                        extraItems.reduce((sum, ex) => {
                          const rate =
                            ex.rate !== undefined && Number.isFinite(ex.rate) ? ex.rate : 0;
                          return sum + sanitizeReceivedQty(ex.receivedQty) * rate;
                        }, 0),
                    ),
                  )}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateViewOpen(false)}
                className="h-11 px-4 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  isSaving ||
                  (selectedPIs.length === 0 && extraItems.length === 0) ||
                  totalReceivedUnits === 0 ||
                  (receivingMode === "Direct Shipment" && !targetPartyName.trim())
                }
                className="h-11 px-5 font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                {receivingMode === "Direct Shipment" ? (
                  <Truck className="size-4" aria-hidden="true" />
                ) : (
                  <PackageCheck className="size-4" aria-hidden="true" />
                )}
                {isSaving
                  ? "Saving Receiving..."
                  : receivingMode === "Direct Shipment"
                    ? "Confirm Direct Shipment & Create SO"
                    : "Confirm & Save Receiving"}
              </Button>
            </div>
          </div>
        </form>

        {/* Add Extra Item Dialog */}
        <Dialog open={extraModalOpen} onOpenChange={setExtraModalOpen}>
          <DialogContent className="sm:max-w-[460px]">
            <DialogHeader>
              <DialogTitle>Add Extra Material (Direct Entry)</DialogTitle>
              <DialogDescription>
                Add an item received directly without a Purchase Order (PO). It will append to this
                receiving list.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddExtraItemSubmit} className="space-y-4">
              {itemOptions.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="extra-master-pick"
                    className="text-xs font-medium text-foreground"
                  >
                    Quick-Pick from Item Master (Optional)
                  </label>
                  <Select value={extraItemMasterCode} onValueChange={handleSelectExtraMasterItem}>
                    <SelectTrigger id="extra-master-pick">
                      <SelectValue placeholder="Custom item description..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__custom__">Enter Custom Description</SelectItem>
                      {itemOptions.map((item) => (
                        <SelectItem key={item.id} value={item.code}>
                          {item.name} ({item.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="extra-item-desc" className="text-xs font-medium text-foreground">
                  Item Description *
                </label>
                <Input
                  id="extra-item-desc"
                  placeholder="e.g. Corrugated Packing Box"
                  value={extraItemName}
                  onChange={(e) => setExtraItemName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="extra-item-qty" className="text-xs font-medium text-foreground">
                    Quantity *
                  </label>
                  <Input
                    id="extra-item-qty"
                    type="number"
                    min="0.01"
                    step="any"
                    value={extraItemQty}
                    onChange={(e) => setExtraItemQty(e.target.value)}
                    className="font-mono font-semibold"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="extra-item-uom" className="text-xs font-medium text-foreground">
                    UOM *
                  </label>
                  <Select value={extraItemUom} onValueChange={setExtraItemUom}>
                    <SelectTrigger id="extra-item-uom">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {uomChoiceList.map((u) => (
                        <SelectItem key={u} value={u}>
                          {u}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="extra-item-code" className="text-xs font-medium text-foreground">
                    Item Code (Optional)
                  </label>
                  <Input
                    id="extra-item-code"
                    placeholder={`Auto: EXT-${String(extraItems.length + 1).padStart(2, "0")}`}
                    value={extraItemCode}
                    onChange={(e) => setExtraItemCode(e.target.value)}
                    className="font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="extra-item-rate" className="text-xs font-medium text-foreground">
                    Rate ₹ (Optional)
                  </label>
                  <Input
                    id="extra-item-rate"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    value={extraItemRate}
                    onChange={(e) => setExtraItemRate(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExtraModalOpen(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button type="submit" className="cursor-pointer font-semibold">
                  <Plus className="size-4" aria-hidden="true" />
                  Append to Receiving List
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW 2: RECEIVING OVERVIEW & HISTORY (Default List)
  // -------------------------------------------------------------
  const kpiCards: Array<{
    key: Exclude<ReceivingKpiFilter, "all">;
    label: string;
    value: number;
    subtitle: string;
    valueColorClass: string;
    idleBorderClass: string;
  }> = [
    {
      key: "available-pis",
      label: "Available POs to Receive",
      value: kpis.availablePIsCount,
      subtitle: "Open for receiving",
      valueColorClass: "text-foreground",
      idleBorderClass: "border-border",
    },
    {
      key: "pending-approvals",
      label: "Pending Approvals",
      value: kpis.pendingReceiptApprovalsCount,
      subtitle: `${kpis.pendingReceiptApprovalsCount === 1 ? "GRN" : "GRNs"} awaiting lock${
        kpis.pendingPRApprovalsCount > 0 ? ` · ${kpis.pendingPRApprovalsCount} PO` : ""
      }`,
      valueColorClass: "text-blue-700",
      idleBorderClass: "border-blue-200/90",
    },
    {
      key: "total-grns",
      label: "Total Goods Receipts (GRN)",
      value: kpis.totalReceiptsCount,
      subtitle: "Recorded receipts",
      valueColorClass: "text-foreground",
      idleBorderClass: "border-border",
    },
    {
      key: "pending-send-bill",
      label: "Pending Send a Bill",
      value: kpis.pendingSendBillCount,
      subtitle: `${kpis.pendingSendBillCount === 1 ? "GRN" : "GRNs"} ready to bill`,
      valueColorClass: "text-emerald-700",
      idleBorderClass: "border-emerald-200/90",
    },
  ];

  const activeFilterSummary =
    activeKpiFilter === "total-grns"
      ? `All Goods Receipts (${displayedReceipts.length})`
      : activeKpiFilter === "available-pis"
        ? `Available POs to Receive (${availablePIRows.length})`
        : activeKpiFilter === "pending-approvals"
          ? `Pending Approvals (${pendingApprovalReceipts.length} GRNs${pendingApprovalPRs.length > 0 ? ` · ${pendingApprovalPRs.length} POs` : ""})`
          : activeKpiFilter === "pending-send-bill"
            ? `Pending Send a Bill (${pendingSendBillReceipts.length})`
            : null;

  const isTableDrilldown = activeKpiFilter === "available-pis";

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-semibold leading-tight text-foreground">
            Purchase Receiving
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing || isSaving}
              aria-label="Refresh Purchase Receiving data"
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          )}
          {onSwitchToPI && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToPI}
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <FileText className="size-4" aria-hidden="true" />
              View Purchase Orders (PO)
            </Button>
          )}
          {onSwitchToSaleOrders && (
            <Button
              type="button"
              variant="outline"
              onClick={onSwitchToSaleOrders}
              className="h-10 px-3.5 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <Receipt className="size-4" aria-hidden="true" />
              View Sale Orders (SO)
            </Button>
          )}
          {canCreateGrn && (
            <Button
              type="button"
              onClick={() => openCreateReceiving()}
              className="h-10 px-5 text-sm font-semibold whitespace-nowrap cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Plus aria-hidden="true" className="size-4" />
              Create Receiving
            </Button>
          )}
        </div>
      </header>

      {/* Compact 1x1 Clickable Summary Metrics Bar */}
      <section aria-label="Receiving statistics" className="border-b border-border pb-4 space-y-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 max-w-[504px]">
          {kpiCards.map((card) => {
            const isSelected = activeKpiFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => toggleKpiFilter(card.key)}
                aria-pressed={isSelected}
                aria-label={`${card.label}: ${card.value}. Click to view details`}
                className={`aspect-square h-20 sm:h-22 w-full rounded-lg border p-2 text-left flex flex-col justify-between transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? "border-primary bg-primary/[0.04] ring-2 ring-primary/25 shadow-xs"
                    : `${card.idleBorderClass} bg-card hover:border-foreground/30 hover:bg-muted/30 shadow-2xs`
                }`}
              >
                <span className="text-[10px] font-semibold text-foreground/85 leading-tight line-clamp-2">
                  {card.label}
                </span>
                <div className="space-y-0.5 min-w-0">
                  <p
                    className={`font-mono text-lg font-bold tabular-nums leading-none ${card.valueColorClass}`}
                  >
                    {card.value}
                  </p>
                  <p className="text-[9px] text-muted-foreground leading-none truncate">
                    {isSelected ? "Active filter" : card.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search Bar & Active Filter Header */}
      <section aria-label="Search receivings" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="text-sm font-semibold text-foreground">
              {activeFilterSummary
                ? activeFilterSummary
                : `Receiving History (${displayedReceipts.length})`}
            </p>
            {(activeKpiFilter !== "all" || overviewSearch.trim() !== "") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                className="h-7 px-2.5 text-xs font-medium cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Clear filter · View all
              </Button>
            )}
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={overviewSearch}
              onChange={(e) => setOverviewSearch(e.target.value)}
              placeholder="Search by RCV no, PO no, bill no, vendor..."
              className="h-10 pl-10 text-sm bg-background"
            />
          </div>
        </div>
      </section>

      {/* Drill-Down Detailed Table Views for Available POs */}
      {activeKpiFilter === "available-pis" && (
        <section
          aria-label="Available Purchase Orders drill-down"
          className="rounded-xl border border-border bg-card overflow-hidden shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Available Purchase Orders (POs) Ready for Receiving
              </h2>
            </div>
            {onSwitchToPI && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSwitchToPI}
                className="h-8 px-3 text-xs cursor-pointer"
              >
                Open Purchase Orders
              </Button>
            )}
          </div>

          {availablePIRows.length > 0 ? (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="py-2.5 pl-4 pr-3">PO Number</th>
                      <th className="py-2.5 px-3">Vendor</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Pending Line Items</th>
                      <th className="py-2.5 px-3 text-right">Ordered</th>
                      <th className="py-2.5 px-3 text-right">Received</th>
                      <th className="py-2.5 px-3 text-right">Pending Qty</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {availablePIRows.map((row) => {
                      const sourcePO = purchaseOrders.find((po) => po.id === row.piId);
                      const canReceive = sourcePO ? isPIReadyForReceiving(sourcePO) : false;
                      return (
                        <tr key={row.piId} className="hover:bg-muted/20">
                          <td className="py-3 pl-4 pr-3 font-mono font-bold text-foreground whitespace-nowrap">
                            {row.piNumber}
                          </td>
                          <td className="py-3 px-3 font-medium text-foreground">
                            {row.supplierName}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                            {row.piDate}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                            {getProcurementStatusLabel(row.piStatus)}
                          </td>
                          <td className="py-3 px-3 text-xs text-muted-foreground">
                            {row.pendingItems
                              .map((it) => `${it.itemName} (${it.pendingQty})`)
                              .join(", ")}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-muted-foreground">
                            {row.orderedTotal}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-success">
                            {row.receivedTotal}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-amber-700">
                            {row.pendingTotal}
                          </td>
                          <td className="py-3 pl-3 pr-4 text-right">
                            {canReceive ? (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openCreateReceiving(sourcePO)}
                                className="h-8 px-3 text-xs font-semibold cursor-pointer"
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                                Receive Now
                              </Button>
                            ) : (
                              <span
                                className="inline-flex items-center rounded border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
                                title="Only Purchase Orders with status 'Sent to Vendor' can be received"
                              >
                                Send to Vendor First
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards for POs ready for receiving */}
              <div className="divide-y divide-border md:hidden">
                {availablePIRows.map((row) => {
                  const sourcePO = purchaseOrders.find((po) => po.id === row.piId);
                  const canReceive = sourcePO ? isPIReadyForReceiving(sourcePO) : false;
                  return (
                    <div key={row.piId} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-sm text-foreground">
                            {row.piNumber}
                          </p>
                          <p className="text-xs font-medium text-foreground">{row.supplierName}</p>
                          <p className="text-[11px] text-muted-foreground">{row.piDate}</p>
                        </div>
                        <span className="inline-flex items-center rounded border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {getProcurementStatusLabel(row.piStatus)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-center text-xs font-mono">
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Ordered
                          </span>
                          <span className="font-medium text-foreground">{row.orderedTotal}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Received
                          </span>
                          <span className="font-medium text-success">{row.receivedTotal}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block font-sans">
                            Pending
                          </span>
                          <span className="font-bold text-amber-700">{row.pendingTotal}</span>
                        </div>
                      </div>

                      {row.pendingItems.length > 0 && (
                        <p className="text-xs text-muted-foreground truncate">
                          Items:{" "}
                          {row.pendingItems
                            .map((it) => `${it.itemName} (${it.pendingQty})`)
                            .join(", ")}
                        </p>
                      )}

                      <div className="pt-1 flex justify-end">
                        {canReceive ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openCreateReceiving(sourcePO)}
                            className="h-9 px-4 text-xs font-semibold cursor-pointer w-full sm:w-auto"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Receive Now
                          </Button>
                        ) : (
                          <span
                            className="inline-flex w-full justify-center items-center rounded border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground"
                            title="Only Purchase Orders with status 'Sent to Vendor' can be received"
                          >
                            Send to Vendor First
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">
                No Sent to Vendor Purchase Orders ready for receiving
              </p>
              <p className="text-xs text-muted-foreground">
                Only Purchase Orders with status &lsquo;Sent to Vendor&rsquo; and open pending items
                appear here.
              </p>
            </div>
          )}
        </section>
      )}

      {activeKpiFilter === "pending-approvals" && pendingApprovalPRs.length > 0 && (
        <section
          aria-label="Purchase Orders awaiting approval"
          className="rounded-xl border border-blue-200/80 bg-card overflow-hidden shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-blue-50/50 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Purchase Orders (PO) Awaiting Approval ({pendingApprovalPRs.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                These POs are currently pending approval in the Purchase Orders module.
              </p>
            </div>
            {onSwitchToPI && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSwitchToPI}
                className="h-8 px-3 text-xs font-medium cursor-pointer"
              >
                Review in Purchase Orders
              </Button>
            )}
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                <tr>
                  <th className="py-2 pl-4 pr-3">PO Number</th>
                  <th className="py-2 px-3">Vendor</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3 text-right">Line Items</th>
                  <th className="py-2 pl-3 pr-4 text-right">Total Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pendingApprovalPRs.map((po) => (
                  <tr key={po.id} className="hover:bg-muted/20">
                    <td className="py-2.5 pl-4 pr-3 font-mono font-bold text-foreground">
                      {po.poNumber}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">{po.supplierName}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{po.date}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {po.items.length}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums">
                      {po.items.reduce(
                        (s, it) => s + Number(it.indentQty ?? it.expectedQty ?? 0),
                        0,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-border sm:hidden">
            {pendingApprovalPRs.map((po) => (
              <div key={po.id} className="p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-xs text-foreground">{po.poNumber}</p>
                    <p className="text-xs font-medium text-foreground">{po.supplierName}</p>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">{po.date}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50">
                  <span>{po.items.length} line items</span>
                  <span className="font-mono font-semibold text-foreground">
                    Total:{" "}
                    {po.items.reduce((s, it) => s + Number(it.indentQty ?? it.expectedQty ?? 0), 0)}{" "}
                    units
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* List of Goods Receipts */}
      {!isTableDrilldown && (
        <section aria-label="Goods receipts list" className="space-y-3">
          {displayedReceipts.map((rcv) => {
            const isExpanded = expandedReceiptIds.has(rcv.id);
            const isEditing = editingReceiptId === rcv.id;
            const isAddingCreditNote = creditNoteReceiptId === rcv.id;
            const isApproved = rcv.approvalStatus === "Approved";
            const totalUnitsInReceipt = rcv.items.reduce((sum, it) => sum + it.receivedQty, 0);
            const isDirectShipment = rcv.receivingMode === "Direct Shipment";
            const creditNotes = rcv.creditNotes ?? [];
            const vendorBill = rcv.vendorBill;

            const hasEditErrors = isEditing
              ? rcv.items.some((it) => {
                  const val = Number(editedQtyMap[it.id] ?? it.receivedQty);
                  return !Number.isFinite(val) || val < 0;
                })
              : false;

            return (
              <article
                key={rcv.id}
                className={`rounded-lg border bg-card shadow-2xs transition-all ${
                  isEditing
                    ? "border-primary/60 ring-1 ring-primary/20"
                    : "border-border hover:border-border/80"
                }`}
              >
                {/* Single-line Compact Header */}
                <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
                  {/* Left group */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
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
                    <p className="text-sm font-semibold text-foreground truncate max-w-[180px] sm:max-w-[230px]">
                      {rcv.supplierNames.join(", ")}
                      {isDirectShipment && rcv.targetPartyName ? ` → ${rcv.targetPartyName}` : ""}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                        isApproved
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-amber-300 bg-amber-50 text-amber-800"
                      }`}
                      title={
                        isApproved
                          ? "Approved / Locked — quantities cannot be edited directly."
                          : "Draft / Pending — received quantities can be adjusted before approval."
                      }
                    >
                      {isApproved ? (
                        <Lock className="size-3" aria-hidden="true" />
                      ) : (
                        <LockOpen className="size-3" aria-hidden="true" />
                      )}
                      {isApproved ? "Approved / Locked" : "Draft / Pending"}
                    </span>
                    {isDirectShipment && rcv.linkedSaleOrderNumber && rcv.linkedSaleOrderId && (
                      <button
                        type="button"
                        onClick={() => onOpenSaleOrder?.(rcv.linkedSaleOrderId!)}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer shrink-0"
                      >
                        <Truck className="size-3" aria-hidden="true" />
                        Direct Ship → {rcv.linkedSaleOrderNumber}
                      </button>
                    )}
                    {vendorBill && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                          vendorBill.paymentStatus === "Paid"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : vendorBill.paymentStatus === "Partial"
                              ? "border-blue-200 bg-blue-50 text-blue-800"
                              : "border-amber-300 bg-amber-50 text-amber-800"
                        }`}
                      >
                        <IndianRupee className="size-3" aria-hidden="true" />
                        {vendorBill.billNumber} · {formatInr(vendorBill.totalAmount)} ·{" "}
                        {vendorBill.paymentStatus}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground hidden lg:inline">
                      {rcv.date}
                    </span>
                  </div>

                  {/* Right group */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                    <span className="text-xs font-mono font-medium text-muted-foreground mr-1">
                      <strong className="text-success">{totalUnitsInReceipt}</strong> units (
                      {rcv.items.length} {rcv.items.length === 1 ? "item" : "items"})
                    </span>

                    {onUpdateReceivingQuantities && !isApproved && !isEditing && canEditGrn && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => startEditingReceipt(rcv)}
                        aria-label={`Edit quantities for ${rcv.grnNumber}`}
                        className="h-8 px-2.5 text-xs font-medium cursor-pointer flex items-center gap-1.5"
                      >
                        <Pencil className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Edit Qty</span>
                      </Button>
                    )}

                    {!isApproved && onApproveReceipt && !isEditing && canApproveGrn && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => void onApproveReceipt(rcv.id)}
                        aria-label={`Approve and lock ${rcv.grnNumber}`}
                        className="h-8 px-3 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer flex items-center gap-1.5"
                      >
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Approve &amp; Lock</span>
                      </Button>
                    )}

                    {isApproved && onAddShortageCreditNote && !isAddingCreditNote && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => openCreditNotePanel(rcv)}
                        aria-label={`Record credit or shortage note for ${rcv.grnNumber}`}
                        className="h-8 px-2.5 text-xs font-medium text-blue-700 border-blue-200 bg-blue-50/70 hover:bg-blue-100 cursor-pointer flex items-center gap-1.5"
                      >
                        <FileText className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Credit / Shortage Note</span>
                      </Button>
                    )}

                    {onSendBill && !isEditing && canSendReceiptToBill(rcv) && (
                      <Button
                        type="button"
                        variant={vendorBill ? "outline" : "default"}
                        size="sm"
                        disabled={isSaving}
                        onClick={() =>
                          vendorBill && onOpenSentBill
                            ? onOpenSentBill(rcv.id)
                            : void onSendBill(rcv.id)
                        }
                        aria-label={
                          vendorBill
                            ? `View sent bill ${vendorBill.billNumber} for ${rcv.grnNumber}`
                            : `Send to Bill for ${rcv.grnNumber}`
                        }
                        className={`h-8 px-3 text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
                          vendorBill
                            ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100"
                            : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        <CreditCard className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {vendorBill ? `Bill Sent (${vendorBill.billNumber})` : "Send to Bill"}
                        </span>
                      </Button>
                    )}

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
                    {(rcv.notes || isDirectShipment || isApproved) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-3">
                          {isApproved && (
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                              <Lock className="size-3.5" aria-hidden="true" />
                              Approved / Locked GRN — quantities finalized
                            </span>
                          )}
                          {isDirectShipment && (
                            <span className="inline-flex items-center gap-1.5 font-medium text-blue-700">
                              <Truck className="size-3.5" aria-hidden="true" />
                              Direct Shipment to{" "}
                              <strong className="text-foreground">{rcv.targetPartyName}</strong>
                              {rcv.partyConfirmationNote
                                ? ` · Confirmation: ${rcv.partyConfirmationNote}`
                                : ""}
                            </span>
                          )}
                          {rcv.notes && <span className="italic">Note: {rcv.notes}</span>}
                        </div>
                        {isDirectShipment && rcv.linkedSaleOrderNumber && rcv.linkedSaleOrderId && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenSaleOrder?.(rcv.linkedSaleOrderId!)}
                            className="h-7 px-2.5 text-xs font-semibold text-primary cursor-pointer"
                          >
                            <Receipt className="size-3" aria-hidden="true" />
                            Open {rcv.linkedSaleOrderNumber}
                          </Button>
                        )}
                      </div>
                    )}

                    {isEditing && !isApproved && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-foreground">
                            Adjusting Quantities for {rcv.grnNumber}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {isDirectShipment
                              ? `Correct shortage or dispatch quantities below. Linked Sale Order ${
                                  rcv.linkedSaleOrderNumber || ""
                                } and PO pending balances will update automatically.`
                              : "Correct shortage or received quantities below. Warehouse inventory stock and PO pending balances will update automatically."}
                          </p>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
                          <Input
                            type="text"
                            value={adjustmentNote}
                            onChange={(e) => setAdjustmentNote(e.target.value)}
                            placeholder="Shortage / adjustment note (optional)"
                            aria-label="Shortage or adjustment note"
                            className="h-8 w-full sm:w-64 text-xs bg-background"
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={cancelEditingReceipt}
                              disabled={isSaving}
                              className="h-8 px-3 text-xs bg-background cursor-pointer"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void saveEditedReceipt(rcv)}
                              disabled={isSaving || hasEditErrors}
                              className="h-8 px-3.5 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                            >
                              <Check className="size-3.5" aria-hidden="true" />
                              {isSaving ? "Saving..." : "Save Adjustments"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    {isAddingCreditNote && isApproved && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-foreground">
                              Record Shortage / Credit Note for {rcv.grnNumber}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              This GRN is Approved &amp; Locked. Log a dedicated shortage credit
                              note for post-approval discrepancies reported by the party.
                            </p>
                          </div>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-12 sm:items-end">
                          <div className="sm:col-span-4 space-y-1">
                            <label
                              htmlFor={`cn-item-${rcv.id}`}
                              className="text-[11px] font-medium text-foreground"
                            >
                              Item
                            </label>
                            <select
                              id={`cn-item-${rcv.id}`}
                              value={creditNoteItemId}
                              onChange={(e) => setCreditNoteItemId(e.target.value)}
                              className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                            >
                              {rcv.items.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.itemName} ({it.piNumber} · Recv: {it.receivedQty})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label
                              htmlFor={`cn-qty-${rcv.id}`}
                              className="text-[11px] font-medium text-foreground"
                            >
                              Shortage Qty
                            </label>
                            <Input
                              id={`cn-qty-${rcv.id}`}
                              type="number"
                              min="1"
                              step="1"
                              value={creditNoteQty}
                              onChange={(e) => setCreditNoteQty(e.target.value)}
                              className="h-8 text-xs font-mono bg-background"
                            />
                          </div>
                          <div className="sm:col-span-4 space-y-1">
                            <label
                              htmlFor={`cn-reason-${rcv.id}`}
                              className="text-[11px] font-medium text-foreground"
                            >
                              Shortage Reason / Credit Ref
                            </label>
                            <Input
                              id={`cn-reason-${rcv.id}`}
                              type="text"
                              value={creditNoteReason}
                              onChange={(e) => setCreditNoteReason(e.target.value)}
                              placeholder="e.g. Party reported 2 units short in box"
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                          <div className="sm:col-span-2 flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={cancelCreditNotePanel}
                              disabled={isSaving}
                              className="h-8 px-2.5 text-xs bg-background cursor-pointer"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void submitCreditNote(rcv)}
                              disabled={isSaving}
                              className="h-8 px-3 text-xs font-semibold cursor-pointer"
                            >
                              Save Note
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="hidden md:block overflow-x-auto rounded-md border border-border bg-card">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                            <th className="py-2.5 px-3">PO Number</th>
                            <th className="py-2.5 px-3">Item</th>
                            <th className="py-2.5 px-3 w-32">Code</th>
                            <th className="py-2.5 px-3 w-28">Size / Unit</th>
                            <th className="py-2.5 px-3 w-24 text-center">Ordered</th>
                            <th
                              className={`py-2.5 px-3 font-semibold text-foreground ${
                                isEditing ? "w-52 text-center" : "w-28 text-right"
                              }`}
                            >
                              Received Qty
                            </th>
                            <th className="py-2.5 pl-3 pr-4 text-right w-32 font-semibold text-foreground">
                              Pending Balance
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {rcv.items.map((it, idx) => {
                            const isExtra = isExtraReceiptItem(it);
                            const balanceInfo = calculateHistoryItemPendingBalance(
                              it,
                              goodsReceipts,
                              purchaseOrders,
                            );
                            const editBounds = isEditing
                              ? calculateEditableBoundsForReceiptItem(
                                  rcv.id,
                                  it,
                                  goodsReceipts,
                                  purchaseOrders,
                                )
                              : null;
                            const draftRaw = isEditing
                              ? (editedQtyMap[it.id] ?? String(it.receivedQty))
                              : String(it.receivedQty);
                            const draftNum = Number(draftRaw);
                            const isInvalidDraft =
                              isEditing && (!Number.isFinite(draftNum) || draftNum < 0);
                            const livePendingBalance =
                              isEditing && editBounds !== null
                                ? isExtra
                                  ? 0
                                  : Number.isFinite(draftNum) && draftNum > 0
                                    ? 0
                                    : Math.max(
                                        0,
                                        editBounds.orderedQty - editBounds.otherReceiptsQty,
                                      )
                                : balanceInfo.pendingBalance;

                            return (
                              <tr key={it.id} className="text-xs">
                                <td className="py-2.5 pl-3 pr-2 font-mono text-muted-foreground tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-semibold text-foreground">
                                  {isExtra ? (
                                    <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">
                                      EXTRA
                                    </span>
                                  ) : (
                                    it.piNumber
                                  )}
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
                                  {isExtra ? "—" : balanceInfo.orderedQty}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-success">
                                  {isEditing && editBounds ? (
                                    <div className="flex flex-col items-center gap-1">
                                      <div className="flex items-center justify-center gap-1">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="icon"
                                          aria-label={`Decrease quantity for ${it.itemName}`}
                                          disabled={!Number.isFinite(draftNum) || draftNum <= 0}
                                          onClick={() =>
                                            setEditedQtyMap((prev) => ({
                                              ...prev,
                                              [it.id]: String(Math.max(0, (draftNum || 0) - 1)),
                                            }))
                                          }
                                          className="size-7 cursor-pointer"
                                        >
                                          <Minus className="size-3" aria-hidden="true" />
                                        </Button>
                                        <Input
                                          type="number"
                                          min="0"
                                          step="any"
                                          aria-label={`Adjusted quantity for ${it.itemName}`}
                                          value={draftRaw}
                                          onChange={(e) =>
                                            setEditedQtyMap((prev) => ({
                                              ...prev,
                                              [it.id]: e.target.value,
                                            }))
                                          }
                                          className={`h-7 w-20 text-center font-mono text-xs font-semibold bg-background ${
                                            isInvalidDraft
                                              ? "border-destructive text-destructive"
                                              : "text-foreground"
                                          }`}
                                        />
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="icon"
                                          aria-label={`Increase quantity for ${it.itemName}`}
                                          onClick={() =>
                                            setEditedQtyMap((prev) => ({
                                              ...prev,
                                              [it.id]: String((draftNum || 0) + 1),
                                            }))
                                          }
                                          className="size-7 cursor-pointer"
                                        >
                                          <Plus className="size-3" aria-hidden="true" />
                                        </Button>
                                      </div>
                                      <span
                                        className={`text-[10px] font-mono ${
                                          isInvalidDraft
                                            ? "text-destructive font-semibold"
                                            : "text-muted-foreground"
                                        }`}
                                      >
                                        {isInvalidDraft
                                          ? "Must be >= 0"
                                          : `Orig ${it.receivedQty} (Over-qty allowed)`}
                                      </span>
                                    </div>
                                  ) : (
                                    <span>
                                      {it.receivedQty}
                                      {!isExtra &&
                                        balanceInfo.orderedQty > 0 &&
                                        it.receivedQty > balanceInfo.orderedQty && (
                                          <span className="ml-1 text-[10px] font-medium text-emerald-700">
                                            (+{it.receivedQty - balanceInfo.orderedQty})
                                          </span>
                                        )}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums">
                                  <span
                                    className={
                                      livePendingBalance === 0 ? "text-success" : "text-amber-700"
                                    }
                                  >
                                    {livePendingBalance === 0 ? "0 · Closed" : livePendingBalance}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-border rounded-md border border-border bg-card">
                      {rcv.items.map((it, idx) => {
                        const isExtra = isExtraReceiptItem(it);
                        const balanceInfo = calculateHistoryItemPendingBalance(
                          it,
                          goodsReceipts,
                          purchaseOrders,
                        );
                        const editBounds = isEditing
                          ? calculateEditableBoundsForReceiptItem(
                              rcv.id,
                              it,
                              goodsReceipts,
                              purchaseOrders,
                            )
                          : null;
                        const draftRaw = isEditing
                          ? (editedQtyMap[it.id] ?? String(it.receivedQty))
                          : String(it.receivedQty);
                        const draftNum = Number(draftRaw);
                        const isInvalidDraft =
                          isEditing && (!Number.isFinite(draftNum) || draftNum < 0);
                        const livePendingBalance =
                          isEditing && editBounds !== null
                            ? isExtra
                              ? 0
                              : Number.isFinite(draftNum) && draftNum > 0
                                ? 0
                                : Math.max(0, editBounds.orderedQty - editBounds.otherReceiptsQty)
                            : balanceInfo.pendingBalance;

                        return (
                          <div key={it.id} className="p-3 space-y-2 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground break-words">
                                  #{idx + 1} · {it.itemName}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  {isExtra ? "EXTRA" : it.piNumber} · {it.code} ·{" "}
                                  {it.size || it.uom || "—"}
                                </p>
                              </div>
                              <span
                                className={`font-mono font-semibold shrink-0 ${
                                  livePendingBalance === 0 ? "text-success" : "text-amber-700"
                                }`}
                              >
                                {livePendingBalance === 0 ? "Closed" : `Bal: ${livePendingBalance}`}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-1.5">
                              <span className="font-mono text-muted-foreground">
                                Ordered: {isExtra ? "—" : balanceInfo.orderedQty}
                              </span>
                              {isEditing && editBounds ? (
                                <div className="flex flex-col items-end gap-1">
                                  <div className="flex items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Decrease quantity for ${it.itemName}`}
                                      disabled={!Number.isFinite(draftNum) || draftNum <= 0}
                                      onClick={() =>
                                        setEditedQtyMap((prev) => ({
                                          ...prev,
                                          [it.id]: String(Math.max(0, (draftNum || 0) - 1)),
                                        }))
                                      }
                                      className="size-8 cursor-pointer"
                                    >
                                      <Minus className="size-3" aria-hidden="true" />
                                    </Button>
                                    <Input
                                      type="number"
                                      min="0"
                                      step="any"
                                      aria-label={`Adjusted quantity for ${it.itemName}`}
                                      value={draftRaw}
                                      onChange={(e) =>
                                        setEditedQtyMap((prev) => ({
                                          ...prev,
                                          [it.id]: e.target.value,
                                        }))
                                      }
                                      className={`h-8 w-20 text-center font-mono text-xs font-semibold bg-background ${
                                        isInvalidDraft
                                          ? "border-destructive text-destructive"
                                          : "text-foreground"
                                      }`}
                                    />
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`Increase quantity for ${it.itemName}`}
                                      onClick={() =>
                                        setEditedQtyMap((prev) => ({
                                          ...prev,
                                          [it.id]: String((draftNum || 0) + 1),
                                        }))
                                      }
                                      className="size-8 cursor-pointer"
                                    >
                                      <Plus className="size-3" aria-hidden="true" />
                                    </Button>
                                  </div>
                                  <span
                                    className={`text-[10px] font-mono ${
                                      isInvalidDraft
                                        ? "text-destructive font-semibold"
                                        : "text-muted-foreground"
                                    }`}
                                  >
                                    {isInvalidDraft
                                      ? "Must be >= 0"
                                      : `Orig ${it.receivedQty} (Over-qty allowed)`}
                                  </span>
                                </div>
                              ) : (
                                <span className="font-mono font-bold text-success">
                                  Recv: {it.receivedQty}
                                  {!isExtra &&
                                    balanceInfo.orderedQty > 0 &&
                                    it.receivedQty > balanceInfo.orderedQty && (
                                      <span className="ml-1 text-[10px] font-medium text-emerald-700">
                                        (+{it.receivedQty - balanceInfo.orderedQty})
                                      </span>
                                    )}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {vendorBill && (
                      <div className="rounded-md border border-emerald-200/80 bg-emerald-50/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <CreditCard className="size-3.5 text-emerald-700" aria-hidden="true" />
                          <span className="font-semibold text-foreground">
                            Vendor Bill {vendorBill.billNumber}
                          </span>
                          <span className="text-muted-foreground">· {vendorBill.billDate}</span>
                          <span className="font-mono text-muted-foreground">
                            GST {vendorBill.taxPercent}% ({formatInr(vendorBill.taxAmount)})
                          </span>
                          <span className="font-mono font-semibold text-foreground">
                            Total {formatInr(vendorBill.totalAmount)}
                          </span>
                          <span className="font-mono text-emerald-700">
                            Paid {formatInr(vendorBill.paidAmount)}
                          </span>
                          {vendorBill.paymentReference && (
                            <span className="text-muted-foreground">
                              Ref: {vendorBill.paymentReference}
                            </span>
                          )}
                        </div>
                        {onOpenSentBill && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenSentBill(rcv.id)}
                            className="h-7 px-2.5 text-xs bg-background cursor-pointer"
                          >
                            Open in Vendor Bills &amp; Payments
                          </Button>
                        )}
                      </div>
                    )}

                    {creditNotes.length > 0 && (
                      <div className="rounded-md border border-blue-200/80 bg-blue-50/40 p-3 space-y-2">
                        <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <FileText className="size-3.5 text-blue-700" aria-hidden="true" />
                          Logged Shortage / Credit Notes ({creditNotes.length})
                        </p>
                        <div className="divide-y divide-blue-100 text-xs">
                          {creditNotes.map((cn) => (
                            <div
                              key={cn.id}
                              className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-semibold text-blue-800">
                                  {cn.creditNoteNumber}
                                </span>
                                <span className="text-muted-foreground">·</span>
                                <span className="font-medium text-foreground">{cn.itemName}</span>
                                <span className="font-mono text-muted-foreground">
                                  ({cn.piNumber})
                                </span>
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                                  Short: {cn.shortageQty}
                                </span>
                              </div>
                              <span className="text-muted-foreground">
                                {cn.reason} · {cn.date}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {displayedReceipts.length === 0 && (
            <div className="rounded-xl border border-border bg-card px-6 py-12 text-center space-y-3">
              <ClipboardCheck
                aria-hidden="true"
                className="mx-auto size-10 text-muted-foreground/60"
              />
              <div className="space-y-1">
                <p className="text-base font-semibold text-foreground">
                  {activeKpiFilter === "pending-approvals"
                    ? "No Goods Receipts awaiting approval"
                    : activeKpiFilter === "pending-send-bill"
                      ? "No Approved GRNs pending Send to Bill"
                      : goodsReceipts.length === 0
                        ? "No Goods Receipts created yet"
                        : "No matching Goods Receipts"}
                </p>
              </div>
              {activeKpiFilter !== "all" || overviewSearch.trim() !== "" ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearAllFilters}
                  className="h-9 px-4 text-xs font-medium cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  View All Goods Receipts
                </Button>
              ) : (
                goodsReceipts.length === 0 &&
                canCreateGrn && (
                  <Button
                    type="button"
                    onClick={() => openCreateReceiving()}
                    className="h-10 px-5 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Create Receiving
                  </Button>
                )
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

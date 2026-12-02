import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { SaleOrder } from "@/utils/sale-orders";

export type LedgerInventoryItem = {
  id: string;
  code: string;
  name: string;
  onHand: number;
  reorderAt: number;
  location: string;
};

export type LedgerMasterItem = {
  id: string;
  code: string;
  name: string;
  size?: string | undefined;
  rate?: number | undefined;
  uom?: string | undefined;
  itemCategory?: string | undefined;
};

export type LedgerStockMovement = {
  id: string;
  itemName: string;
  code: string;
  direction: "Receive" | "Issue";
  quantity: number;
  reference: string;
  date: string;
};

export type LedgerTransactionRow = {
  id: string;
  date: string;
  transaction: string;
  docRef: string;
  orderNo: string;
  partyOrUser: string;
  store: string;
  inQty: number;
  outQty: number;
  rate: number;
  value: number;
  balance: number;
  isIndentClearance: boolean;
  crossVerified: boolean;
  details: {
    sourceType: "GRN" | "SaleOrder" | "StockMovement";
    approvalStatus?: string | undefined;
    receivingMode?: string | undefined;
    notes?: string | undefined;
    piNumber?: string | undefined;
    grnNumber?: string | undefined;
    soNumber?: string | undefined;
  };
};

export type IncomingReceiptHistoryRow = {
  id: string;
  date: string;
  grnNumber: string;
  supplierName: string;
  piNumber: string;
  qty: number;
  rate: number;
  refType: string;
  approvalStatus: string;
};

export type OutgoingMovementHistoryRow = {
  id: string;
  date: string;
  reference: string;
  partyOrDestination: string;
  direction: "Receive" | "Issue";
  quantity: number;
  status?: string | undefined;
};

export type StoreBreakdownRow = {
  store: string;
  uom: string;
  itemLedgerQty: number;
  stockLedgerQty: number;
  diff: number;
};

export type ItemLedgerReport = {
  itemCode: string;
  itemName: string;
  specs: string;
  uom: string;
  location: string;
  reorderAt: number;
  currentOnHand: number;
  defaultRate: number;
  fromDate: string;
  toDate: string;
  openingQty: number;
  openingValue: number;
  totalInQty: number;
  totalInCount: number;
  totalInValue: number;
  totalOutQty: number;
  totalOutCount: number;
  totalOutValue: number;
  closingQty: number;
  closingValue: number;
  reconciliationDiff: number;
  isReconciled: boolean;
  storeBreakdown: StoreBreakdownRow[];
  transactions: LedgerTransactionRow[];
  incomingReceipts: IncomingReceiptHistoryRow[];
  outgoingMovements: OutgoingMovementHistoryRow[];
};

function norm(value: string | undefined | null): string {
  return (value ?? "").trim().toLowerCase();
}

export function normalizeLedgerDate(
  rawDate: string | undefined | null,
  fallbackIso: string,
): string {
  const trimmed = (rawDate ?? "").trim();
  if (!trimmed || trimmed.toLowerCase() === "today") {
    return fallbackIso;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackIso;
}

function findPurchaseOrderItemRate(
  purchaseOrders: PurchaseOrder[],
  piNumber: string,
  itemCode: string,
): number | undefined {
  const normPi = norm(piNumber);
  const normCode = norm(itemCode);
  if (!normPi || normPi === "extra") return undefined;
  const po = purchaseOrders.find((p) => norm(p.poNumber) === normPi);
  if (!po) return undefined;
  const line = po.items.find((it) => norm(it.code) === normCode);
  return line?.rate;
}

function isMovementCoveredByGrn(reference: string, warehouseGrnNumbers: Set<string>): boolean {
  const refTrimmed = reference.trim();
  for (const grnNo of warehouseGrnNumbers) {
    if (!grnNo) continue;
    const upperRef = refTrimmed.toUpperCase();
    const upperGrn = grnNo.toUpperCase();
    if (
      upperRef === upperGrn ||
      upperRef.startsWith(`${upperGrn} (`) ||
      upperRef.startsWith(`${upperGrn} QTY ADJ (`)
    ) {
      return true;
    }
  }
  return false;
}

function isMovementCoveredBySaleOrder(
  reference: string,
  dispatchedStockSoNumbers: Set<string>,
): boolean {
  const upperRef = reference.trim().toUpperCase();
  for (const soNo of dispatchedStockSoNumbers) {
    if (!soNo) continue;
    if (upperRef === `SALE ORDER ${soNo.toUpperCase()}` || upperRef === soNo.toUpperCase()) {
      return true;
    }
  }
  return false;
}

export function buildItemLedgerReport(params: {
  itemCode: string;
  fromDate?: string;
  toDate?: string;
  todayIso?: string;
  inventoryItems: LedgerInventoryItem[];
  masterItems: LedgerMasterItem[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  stockMovements: LedgerStockMovement[];
  saleOrders: SaleOrder[];
}): ItemLedgerReport {
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const fromDate = (params.fromDate ?? "").trim();
  const toDate = (params.toDate ?? "").trim();
  const targetNorm = norm(params.itemCode);

  const inventoryItem = params.inventoryItems.find((i) => norm(i.code) === targetNorm);
  const masterItem = params.masterItems.find((m) => norm(m.code) === targetNorm);

  const itemCode = inventoryItem?.code ?? masterItem?.code ?? params.itemCode;
  const itemName = inventoryItem?.name ?? masterItem?.name ?? "Selected Item";
  const specs = masterItem?.size ? masterItem.size : "";
  const uom = masterItem?.uom || "Units";
  const location = inventoryItem?.location || "Godown A";
  const reorderAt = inventoryItem?.reorderAt ?? 0;
  const currentOnHand = inventoryItem?.onHand ?? 0;
  const defaultRate = masterItem?.rate ?? 0;
  let effectiveUnitRate = defaultRate;

  const warehouseGrnNumbers = new Set<string>();
  const dispatchedStockSoNumbers = new Set<string>();
  const poNumberSet = new Set(params.purchaseOrders.map((p) => norm(p.poNumber)));

  type RawEvent = Omit<LedgerTransactionRow, "balance"> & { sortOrder: number };
  const rawEvents: RawEvent[] = [];

  const incomingReceipts: IncomingReceiptHistoryRow[] = [];
  const outgoingMovements: OutgoingMovementHistoryRow[] = [];

  // 1. Goods Receipts (Warehouse receipts affect stock; Direct Shipments shown in history table)
  for (const grn of params.goodsReceipts) {
    const grnDate = normalizeLedgerDate(grn.date, todayIso);
    const isDirectShipment = grn.receivingMode === "Direct Shipment";
    if (!isDirectShipment) {
      warehouseGrnNumbers.add(grn.grnNumber.trim());
    }

    for (const itm of grn.items) {
      if (norm(itm.code) !== targetNorm || itm.receivedQty <= 0) continue;

      const resolvedRate =
        itm.rate ??
        findPurchaseOrderItemRate(params.purchaseOrders, itm.piNumber, itm.code) ??
        defaultRate;
      const piClean = (itm.piNumber ?? "").trim();
      const hasValidPi = Boolean(piClean) && piClean.toUpperCase() !== "EXTRA" && !itm.isExtraItem;
      const isCrossVerified =
        hasValidPi && (grn.approvalStatus === "Approved" || poNumberSet.has(norm(piClean)));

      incomingReceipts.push({
        id: `${grn.id}-${itm.id}`,
        date: grnDate,
        grnNumber: grn.grnNumber,
        supplierName: itm.supplierName || grn.supplierNames.join(", ") || "Vendor",
        piNumber: piClean || "—",
        qty: itm.receivedQty,
        rate: resolvedRate,
        refType: isDirectShipment ? "Direct Shipment" : "Warehouse GRN",
        approvalStatus: grn.approvalStatus ?? "Pending Approval",
      });

      if (!isDirectShipment) {
        rawEvents.push({
          id: `grn-${grn.id}-${itm.id}`,
          date: grnDate,
          transaction: "↑ Goods Receipt",
          docRef: grn.grnNumber,
          orderNo: hasValidPi ? piClean : "Extra / Unlinked",
          partyOrUser: itm.supplierName || grn.supplierNames.join(", ") || "Vendor",
          store: location,
          inQty: itm.receivedQty,
          outQty: 0,
          rate: resolvedRate,
          value: itm.receivedQty * resolvedRate,
          isIndentClearance: isCrossVerified,
          crossVerified: isCrossVerified,
          sortOrder: 1,
          details: {
            sourceType: "GRN",
            approvalStatus: grn.approvalStatus ?? "Pending Approval",
            receivingMode: grn.receivingMode ?? "Warehouse",
            notes: grn.notes,
            piNumber: piClean || undefined,
            grnNumber: grn.grnNumber,
          },
        });
      }
    }
  }

  // 2. Sale Orders
  for (const so of params.saleOrders) {
    const soDate = normalizeLedgerDate(so.date, todayIso);
    const isStockBacked =
      so.backingSource === "Stock" ||
      (!so.backingSource &&
        !so.sourceGrnId &&
        !(so.sourcePiNumbers && so.sourcePiNumbers.length > 0));

    if (so.status === "Dispatched" && isStockBacked) {
      dispatchedStockSoNumbers.add(so.soNumber.trim());
    }

    for (const sItem of so.items) {
      if (norm(sItem.code) !== targetNorm || sItem.qty <= 0) continue;

      outgoingMovements.push({
        id: `so-hist-${so.id}-${sItem.id}`,
        date: soDate,
        reference: `Sale Order ${so.soNumber}`,
        partyOrDestination: so.partyName,
        direction: "Issue",
        quantity: sItem.qty,
        status: so.status,
      });

      if (so.status === "Dispatched" && isStockBacked) {
        const rate = sItem.rate ?? defaultRate;
        rawEvents.push({
          id: `so-${so.id}-${sItem.id}`,
          date: soDate,
          transaction: "↓ Sale Order Dispatch",
          docRef: so.soNumber,
          orderNo: so.soNumber,
          partyOrUser: so.partyName,
          store: location,
          inQty: 0,
          outQty: sItem.qty,
          rate,
          value: sItem.qty * rate,
          isIndentClearance: false,
          crossVerified: false,
          sortOrder: 3,
          details: {
            sourceType: "SaleOrder",
            notes: so.notes,
            soNumber: so.soNumber,
          },
        });
      }
    }
  }

  // 3. Stock Movements (manual or unlinked movements not already covered by GRN / Stock SO)
  for (const mov of params.stockMovements) {
    if (norm(mov.code) !== targetNorm || mov.quantity <= 0) continue;
    const movDate = normalizeLedgerDate(mov.date, todayIso);

    const coveredByGrn = isMovementCoveredByGrn(mov.reference, warehouseGrnNumbers);
    const coveredBySo = isMovementCoveredBySaleOrder(mov.reference, dispatchedStockSoNumbers);

    // Only show genuine outgoing issues (and non-GRN/non-SO issues) in Outgoing Movements & Sale Orders
    if (!coveredBySo && !coveredByGrn && mov.direction === "Issue") {
      outgoingMovements.push({
        id: `mov-hist-${mov.id}`,
        date: movDate,
        reference: mov.reference || "Manual Issue",
        partyOrDestination: mov.reference || "Warehouse",
        direction: mov.direction,
        quantity: mov.quantity,
      });
    }

    if (coveredByGrn || coveredBySo) {
      continue;
    }

    const isReceive = mov.direction === "Receive";
    const lowerRef = (mov.reference ?? "").toLowerCase();
    const txLabel = lowerRef.includes("deallocat")
      ? "Stock Deallocation"
      : isReceive
        ? "↑ Goods Receipt"
        : lowerRef.includes("prod")
          ? "↓ Production Material Issue"
          : "↓ Stock Issue";
    rawEvents.push({
      id: `mov-${mov.id}`,
      date: movDate,
      transaction: txLabel,
      docRef: mov.reference || "Manual Entry",
      orderNo: "—",
      partyOrUser: mov.reference || "Warehouse",
      store: location,
      inQty: isReceive ? mov.quantity : 0,
      outQty: isReceive ? 0 : mov.quantity,
      rate: defaultRate,
      value: mov.quantity * defaultRate,
      isIndentClearance: false,
      crossVerified: false,
      sortOrder: isReceive ? 2 : 4,
      details: {
        sourceType: "StockMovement",
        notes: mov.reference,
      },
    });
  }

  // Sort chronologically ascending to compute exact running balance
  rawEvents.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id.localeCompare(b.id);
  });

  let openingQty = 0;
  let runningQty = 0;
  let totalInQty = 0;
  let totalInCount = 0;
  let totalInValue = 0;
  let totalOutQty = 0;
  let totalOutCount = 0;
  let totalOutValue = 0;

  const transactions: LedgerTransactionRow[] = [];

  for (const ev of rawEvents) {
    if (fromDate && ev.date < fromDate) {
      openingQty += ev.inQty - ev.outQty;
      runningQty = openingQty;
      continue;
    }
    if (toDate && ev.date > toDate) {
      continue;
    }

    runningQty += ev.inQty - ev.outQty;
    if (ev.inQty > 0) {
      totalInQty += ev.inQty;
      totalInCount += 1;
      totalInValue += ev.value;
    }
    if (ev.outQty > 0) {
      totalOutQty += ev.outQty;
      totalOutCount += 1;
      totalOutValue += ev.value;
    }

    const { sortOrder: _sortOrder, ...rowWithoutSort } = ev;
    transactions.push({
      ...rowWithoutSort,
      balance: runningQty,
    });
  }

  const closingQty = openingQty + totalInQty - totalOutQty;
  if (effectiveUnitRate <= 0 && totalInQty > 0 && totalInValue > 0) {
    effectiveUnitRate = totalInValue / totalInQty;
  }
  const openingValue = openingQty * effectiveUnitRate;
  const closingValue =
    defaultRate > 0
      ? closingQty * defaultRate
      : totalInQty > 0
        ? closingQty * effectiveUnitRate
        : Math.max(0, openingValue + totalInValue - totalOutValue);
  const reconciliationDiff = closingQty - currentOnHand;

  const storeBreakdown: StoreBreakdownRow[] = [
    {
      store: location,
      uom,
      itemLedgerQty: closingQty,
      stockLedgerQty: currentOnHand,
      diff: reconciliationDiff,
    },
  ];

  // Sort incoming and outgoing history descending (latest first) and filter by date range if provided
  const filteredIncoming = incomingReceipts
    .filter((r) => (!fromDate || r.date >= fromDate) && (!toDate || r.date <= toDate))
    .sort((a, b) => b.date.localeCompare(a.date));

  const filteredOutgoing = outgoingMovements
    .filter((r) => (!fromDate || r.date >= fromDate) && (!toDate || r.date <= toDate))
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    itemCode,
    itemName,
    specs,
    uom,
    location,
    reorderAt,
    currentOnHand,
    defaultRate: effectiveUnitRate,
    fromDate,
    toDate,
    openingQty,
    openingValue,
    totalInQty,
    totalInCount,
    totalInValue,
    totalOutQty,
    totalOutCount,
    totalOutValue,
    closingQty,
    closingValue,
    reconciliationDiff,
    isReconciled: reconciliationDiff === 0,
    storeBreakdown,
    transactions,
    incomingReceipts: filteredIncoming,
    outgoingMovements: filteredOutgoing,
  };
}

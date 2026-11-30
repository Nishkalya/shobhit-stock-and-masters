export type ReceiptItemLike = {
  id: string;
  piNumber: string;
  piItemId: string;
  itemName: string;
  code: string;
  orderedQty: number;
  receivedQty: number;
};

export type ReceiptRecordLike = {
  id: string;
  items: ReceiptItemLike[];
};

export type PurchaseOrderItemLike = {
  id: string;
  itemName: string;
  code: string;
  expectedQty: number;
  indentQty?: number | undefined;
  indentSize?: string | undefined;
  uom?: string | undefined;
};

export type PurchaseOrderLike = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: string;
  items: PurchaseOrderItemLike[];
};

export type PendingPIItem = {
  piItemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  previouslyReceivedQty: number;
  pendingQty: number;
};

export function matchesPIItem(
  receiptItem: Pick<ReceiptItemLike, "piNumber" | "piItemId" | "code" | "itemName">,
  piNumber: string,
  piItem: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName">,
): boolean {
  if (receiptItem.piNumber.trim().toLowerCase() !== piNumber.trim().toLowerCase()) {
    return false;
  }
  if (receiptItem.piItemId && piItem.id) {
    return receiptItem.piItemId === piItem.id;
  }
  if (receiptItem.code && piItem.code) {
    return receiptItem.code.trim().toLowerCase() === piItem.code.trim().toLowerCase();
  }
  return receiptItem.itemName.trim().toLowerCase() === piItem.itemName.trim().toLowerCase();
}

export function calculatePreviouslyReceivedQty(
  piNumber: string,
  piItem: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName">,
  goodsReceipts: ReceiptRecordLike[],
): number {
  let total = 0;
  for (const grn of goodsReceipts) {
    for (const item of grn.items) {
      if (matchesPIItem(item, piNumber, piItem)) {
        const qty = Number(item.receivedQty);
        if (Number.isFinite(qty) && qty > 0) {
          total += qty;
        }
      }
    }
  }
  return total;
}

export function getPendingItemsForPI(
  po: PurchaseOrderLike,
  goodsReceipts: ReceiptRecordLike[],
): PendingPIItem[] {
  const pendingItems: PendingPIItem[] = [];

  for (const item of po.items) {
    const orderedQty = Math.max(0, Number(item.indentQty ?? item.expectedQty ?? 0));
    const previouslyReceivedQty = calculatePreviouslyReceivedQty(po.poNumber, item, goodsReceipts);
    const pendingQty = Math.max(0, orderedQty - previouslyReceivedQty);

    if (pendingQty > 0) {
      pendingItems.push({
        piItemId: item.id,
        itemName: item.itemName,
        code: item.code,
        size: item.indentSize,
        uom: item.uom,
        orderedQty,
        previouslyReceivedQty,
        pendingQty,
      });
    }
  }

  return pendingItems;
}

export function isPIPendingReceiving(
  po: PurchaseOrderLike,
  goodsReceipts: ReceiptRecordLike[],
): boolean {
  if (po.status === "Completed / Fully Received") {
    return false;
  }
  return getPendingItemsForPI(po, goodsReceipts).length > 0;
}

export function clampReceivedQty(value: number, maxPendingQty: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const safeMax = Math.max(0, Number.isFinite(maxPendingQty) ? maxPendingQty : 0);
  return Math.min(value, safeMax);
}

export function calculatePendingBalanceAfterCurrent(
  pendingBeforeCurrent: number,
  currentReceivedQty: number,
): number {
  const safePending = Math.max(0, Number.isFinite(pendingBeforeCurrent) ? pendingBeforeCurrent : 0);
  const clampedCurrent = clampReceivedQty(currentReceivedQty, safePending);
  return Math.max(0, safePending - clampedCurrent);
}

export function calculateHistoryItemPendingBalance(
  receiptItem: ReceiptItemLike,
  allReceipts: ReceiptRecordLike[],
  purchaseOrders: PurchaseOrderLike[],
): {
  orderedQty: number;
  totalReceivedQty: number;
  pendingBalance: number;
} {
  const matchingPO = purchaseOrders.find(
    (po) => po.poNumber.trim().toLowerCase() === receiptItem.piNumber.trim().toLowerCase(),
  );
  const matchingPOItem = matchingPO?.items.find((poItem) =>
    matchesPIItem(receiptItem, matchingPO.poNumber, poItem),
  );

  const orderedQty = matchingPOItem
    ? Math.max(0, Number(matchingPOItem.indentQty ?? matchingPOItem.expectedQty ?? 0))
    : Math.max(0, Number(receiptItem.orderedQty ?? 0));

  const targetItemRef: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName"> = matchingPOItem
    ? matchingPOItem
    : {
        id: receiptItem.piItemId,
        code: receiptItem.code,
        itemName: receiptItem.itemName,
      };

  const totalReceivedQty = calculatePreviouslyReceivedQty(
    receiptItem.piNumber,
    targetItemRef,
    allReceipts,
  );

  return {
    orderedQty,
    totalReceivedQty,
    pendingBalance: Math.max(0, orderedQty - totalReceivedQty),
  };
}

export function calculateEditableBoundsForReceiptItem(
  receiptId: string,
  receiptItem: ReceiptItemLike,
  allReceipts: ReceiptRecordLike[],
  purchaseOrders: PurchaseOrderLike[],
): {
  orderedQty: number;
  otherReceiptsQty: number;
  maxAllowedQty: number;
} {
  const otherReceipts = allReceipts.filter((r) => r.id !== receiptId);
  const matchingPO = purchaseOrders.find(
    (po) => po.poNumber.trim().toLowerCase() === receiptItem.piNumber.trim().toLowerCase(),
  );
  const matchingPOItem = matchingPO?.items.find((poItem) =>
    matchesPIItem(receiptItem, matchingPO.poNumber, poItem),
  );

  const orderedQty = matchingPOItem
    ? Math.max(0, Number(matchingPOItem.indentQty ?? matchingPOItem.expectedQty ?? 0))
    : Math.max(0, Number(receiptItem.orderedQty ?? 0));

  const targetItemRef: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName"> = matchingPOItem
    ? matchingPOItem
    : {
        id: receiptItem.piItemId,
        code: receiptItem.code,
        itemName: receiptItem.itemName,
      };

  const otherReceiptsQty = calculatePreviouslyReceivedQty(
    receiptItem.piNumber,
    targetItemRef,
    otherReceipts,
  );

  return {
    orderedQty,
    otherReceiptsQty,
    maxAllowedQty: Math.max(0, orderedQty - otherReceiptsQty),
  };
}

export type ReceivingDashboardKPIs = {
  totalReceiptsCount: number;
  availablePIsCount: number;
  totalReceivedUnits: number;
  pendingMaterialUnits: number;
  pendingMaterialLines: number;
  pendingPIsCount: number;
  pendingReceiptApprovalsCount: number;
  pendingPRApprovalsCount: number;
};

export function calculateReceivingDashboardKPIs(
  purchaseOrders: PurchaseOrderLike[],
  goodsReceipts: Array<ReceiptRecordLike & { approvalStatus?: string | undefined }>,
): ReceivingDashboardKPIs {
  let pendingPIsCount = 0;
  let pendingMaterialUnits = 0;
  let pendingMaterialLines = 0;
  let pendingPRApprovalsCount = 0;

  for (const po of purchaseOrders) {
    if (po.status === "Purchase Request Created") {
      pendingPRApprovalsCount += 1;
    }
    if (po.status === "Completed / Fully Received") {
      continue;
    }
    const pendingItems = getPendingItemsForPI(po, goodsReceipts);
    if (pendingItems.length > 0) {
      pendingPIsCount += 1;
      pendingMaterialLines += pendingItems.length;
      for (const item of pendingItems) {
        pendingMaterialUnits += item.pendingQty;
      }
    }
  }

  let totalReceivedUnits = 0;
  let pendingReceiptApprovalsCount = 0;

  for (const grn of goodsReceipts) {
    if (grn.approvalStatus !== "Approved") {
      pendingReceiptApprovalsCount += 1;
    }
    for (const item of grn.items) {
      const qty = Number(item.receivedQty);
      if (Number.isFinite(qty) && qty > 0) {
        totalReceivedUnits += qty;
      }
    }
  }

  return {
    totalReceiptsCount: goodsReceipts.length,
    availablePIsCount: pendingPIsCount,
    totalReceivedUnits,
    pendingMaterialUnits,
    pendingMaterialLines,
    pendingPIsCount,
    pendingReceiptApprovalsCount,
    pendingPRApprovalsCount,
  };
}

export type PendingMaterialRow = {
  piId: string;
  piNumber: string;
  supplierName: string;
  piDate: string;
  piStatus: string;
  piItemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  previouslyReceivedQty: number;
  pendingQty: number;
};

export type PendingPIRow = {
  piId: string;
  piNumber: string;
  supplierName: string;
  piDate: string;
  piStatus: string;
  orderedTotal: number;
  receivedTotal: number;
  pendingTotal: number;
  pendingItems: PendingPIItem[];
};

export type ReceivedItemBreakdownRow = {
  receiptId: string;
  grnNumber: string;
  date: string;
  approvalStatus: string;
  receivingMode: string;
  targetPartyName?: string | undefined;
  supplierName: string;
  piNumber: string;
  itemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  receivedQty: number;
  pendingBalance: number;
};

export function getPendingReceivingMaterialRows(
  purchaseOrders: PurchaseOrderLike[],
  goodsReceipts: ReceiptRecordLike[],
): PendingMaterialRow[] {
  const rows: PendingMaterialRow[] = [];
  for (const po of purchaseOrders) {
    if (po.status === "Completed / Fully Received") continue;
    const pendingItems = getPendingItemsForPI(po, goodsReceipts);
    for (const item of pendingItems) {
      rows.push({
        piId: po.id,
        piNumber: po.poNumber,
        supplierName: po.supplierName,
        piDate: po.date,
        piStatus: po.status,
        piItemId: item.piItemId,
        itemName: item.itemName,
        code: item.code,
        size: item.size,
        uom: item.uom,
        orderedQty: item.orderedQty,
        previouslyReceivedQty: item.previouslyReceivedQty,
        pendingQty: item.pendingQty,
      });
    }
  }
  return rows;
}

export function getPendingPIRows(
  purchaseOrders: PurchaseOrderLike[],
  goodsReceipts: ReceiptRecordLike[],
): PendingPIRow[] {
  const rows: PendingPIRow[] = [];
  for (const po of purchaseOrders) {
    if (po.status === "Completed / Fully Received") continue;
    const pendingItems = getPendingItemsForPI(po, goodsReceipts);
    if (pendingItems.length === 0) continue;

    let orderedTotal = 0;
    let receivedTotal = 0;
    for (const item of po.items) {
      const ordered = Math.max(0, Number(item.indentQty ?? item.expectedQty ?? 0));
      orderedTotal += ordered;
      receivedTotal += calculatePreviouslyReceivedQty(po.poNumber, item, goodsReceipts);
    }
    const pendingTotal = pendingItems.reduce((sum, item) => sum + item.pendingQty, 0);

    rows.push({
      piId: po.id,
      piNumber: po.poNumber,
      supplierName: po.supplierName,
      piDate: po.date,
      piStatus: po.status,
      orderedTotal,
      receivedTotal,
      pendingTotal,
      pendingItems,
    });
  }
  return rows;
}

export function getReceivedItemBreakdownRows(
  goodsReceipts: Array<
    ReceiptRecordLike & {
      grnNumber: string;
      date: string;
      approvalStatus?: string | undefined;
      receivingMode?: string | undefined;
      targetPartyName?: string | undefined;
      items: Array<
        ReceiptItemLike & {
          supplierName: string;
          size?: string | undefined;
          uom?: string | undefined;
        }
      >;
    }
  >,
  purchaseOrders: PurchaseOrderLike[],
): ReceivedItemBreakdownRow[] {
  const rows: ReceivedItemBreakdownRow[] = [];
  for (const grn of goodsReceipts) {
    for (const item of grn.items) {
      const balanceInfo = calculateHistoryItemPendingBalance(item, goodsReceipts, purchaseOrders);
      rows.push({
        receiptId: grn.id,
        grnNumber: grn.grnNumber,
        date: grn.date,
        approvalStatus: grn.approvalStatus === "Approved" ? "Approved / Locked" : "Draft / Pending",
        receivingMode: grn.receivingMode === "Direct Shipment" ? "Direct Shipment" : "Warehouse",
        targetPartyName: grn.targetPartyName,
        supplierName: item.supplierName,
        piNumber: item.piNumber,
        itemId: item.id,
        itemName: item.itemName,
        code: item.code,
        size: item.size,
        uom: item.uom,
        orderedQty: balanceInfo.orderedQty,
        receivedQty: item.receivedQty,
        pendingBalance: balanceInfo.pendingBalance,
      });
    }
  }
  return rows;
}

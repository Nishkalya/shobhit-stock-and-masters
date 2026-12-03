export type ReceiptItemLike = {
  id: string;
  piNumber: string;
  piItemId: string;
  itemName: string;
  code: string;
  orderedQty: number;
  receivedQty: number;
  rate?: number | undefined;
  isExtraItem?: boolean | undefined;
  closed?: boolean | undefined;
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
  rate?: number | undefined;
  gstPercent?: number | undefined;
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
  rate?: number | undefined;
  orderedQty: number;
  previouslyReceivedQty: number;
  pendingQty: number;
};

export function isExtraReceiptItem(
  receiptItem: Pick<ReceiptItemLike, "piNumber" | "isExtraItem">,
): boolean {
  return Boolean(receiptItem.isExtraItem) || receiptItem.piNumber.trim().toUpperCase() === "EXTRA";
}

export function matchesPIItem(
  receiptItem: Pick<ReceiptItemLike, "piNumber" | "piItemId" | "code" | "itemName" | "isExtraItem">,
  piNumber: string,
  piItem: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName">,
): boolean {
  if (isExtraReceiptItem(receiptItem)) {
    return false;
  }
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

export function hasClosedReceiptForPIItem(
  piNumber: string,
  piItem: Pick<PurchaseOrderItemLike, "id" | "code" | "itemName">,
  goodsReceipts: ReceiptRecordLike[],
): boolean {
  for (const grn of goodsReceipts) {
    for (const item of grn.items) {
      if (matchesPIItem(item, piNumber, piItem)) {
        const qty = Number(item.receivedQty);
        if ((Number.isFinite(qty) && qty > 0) || item.closed === true) {
          return true;
        }
      }
    }
  }
  return false;
}

export function getPendingItemsForPI(
  po: PurchaseOrderLike,
  goodsReceipts: ReceiptRecordLike[],
): PendingPIItem[] {
  const pendingItems: PendingPIItem[] = [];

  for (const item of po.items) {
    const orderedQty = Math.max(0, Number(item.indentQty ?? item.expectedQty ?? 0));
    const previouslyReceivedQty = calculatePreviouslyReceivedQty(po.poNumber, item, goodsReceipts);
    const isClosed = hasClosedReceiptForPIItem(po.poNumber, item, goodsReceipts);
    const pendingQty = isClosed ? 0 : Math.max(0, orderedQty - previouslyReceivedQty);

    if (pendingQty > 0) {
      pendingItems.push({
        piItemId: item.id,
        itemName: item.itemName,
        code: item.code,
        size: item.indentSize,
        uom: item.uom,
        rate: item.rate,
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

export function isPIReadyForReceiving(po: Pick<PurchaseOrderLike, "status">): boolean {
  return po.status.trim() === "Sent to Vendor";
}

export function isPIAvailableForReceiving(
  po: PurchaseOrderLike,
  goodsReceipts: ReceiptRecordLike[],
): boolean {
  return isPIReadyForReceiving(po) && isPIPendingReceiving(po, goodsReceipts);
}

export function getAvailablePIsForReceiving<T extends PurchaseOrderLike>(
  purchaseOrders: T[],
  goodsReceipts: ReceiptRecordLike[],
): T[] {
  return purchaseOrders.filter((po) => isPIAvailableForReceiving(po, goodsReceipts));
}

export function clampReceivedQty(value: number, maxPendingQty: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const safeMax = Math.max(0, Number.isFinite(maxPendingQty) ? maxPendingQty : 0);
  return Math.min(value, safeMax);
}

export function sanitizeReceivedQty(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

export function calculatePendingBalanceAfterCurrent(
  pendingBeforeCurrent: number,
  currentReceivedQty: number,
): number {
  const safePending = Math.max(0, Number.isFinite(pendingBeforeCurrent) ? pendingBeforeCurrent : 0);
  const acceptedQty = sanitizeReceivedQty(currentReceivedQty);
  // Any accepted quantity (partial, exact, or over-quantity) closes the line item with 0 pending balance.
  return acceptedQty > 0 ? 0 : safePending;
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
  if (isExtraReceiptItem(receiptItem)) {
    const qty = Math.max(0, Number(receiptItem.receivedQty ?? 0));
    return {
      orderedQty: 0,
      totalReceivedQty: qty,
      pendingBalance: 0,
    };
  }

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
  const isClosed =
    totalReceivedQty > 0 ||
    receiptItem.closed === true ||
    matchingPO?.status === "Completed / Fully Received";

  return {
    orderedQty,
    totalReceivedQty,
    pendingBalance: isClosed ? 0 : Math.max(0, orderedQty - totalReceivedQty),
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
  isExtra: boolean;
} {
  if (isExtraReceiptItem(receiptItem)) {
    return {
      orderedQty: 0,
      otherReceiptsQty: 0,
      maxAllowedQty: Number.POSITIVE_INFINITY,
      isExtra: true,
    };
  }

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
    // Over-quantity receiving is allowed on draft GRNs as well.
    maxAllowedQty: Number.POSITIVE_INFINITY,
    isExtra: false,
  };
}

export function canSendReceiptToBill(grn: { approvalStatus?: string | undefined }): boolean {
  return grn.approvalStatus === "Approved";
}

export function isReceiptReadyToSendBill(grn: {
  approvalStatus?: string | undefined;
  vendorBill?: unknown;
}): boolean {
  return canSendReceiptToBill(grn) && !grn.vendorBill;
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
  pendingSendBillCount: number;
};

export function calculateReceivingDashboardKPIs(
  purchaseOrders: PurchaseOrderLike[],
  goodsReceipts: Array<
    ReceiptRecordLike & { approvalStatus?: string | undefined; vendorBill?: unknown }
  >,
): ReceivingDashboardKPIs {
  let availablePIsCount = 0;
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
      if (isPIReadyForReceiving(po)) {
        availablePIsCount += 1;
      }
      pendingMaterialLines += pendingItems.length;
      for (const item of pendingItems) {
        pendingMaterialUnits += item.pendingQty;
      }
    }
  }

  let totalReceivedUnits = 0;
  let pendingReceiptApprovalsCount = 0;
  let pendingSendBillCount = 0;

  for (const grn of goodsReceipts) {
    if (grn.approvalStatus !== "Approved") {
      pendingReceiptApprovalsCount += 1;
    } else if (!grn.vendorBill) {
      pendingSendBillCount += 1;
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
    availablePIsCount,
    totalReceivedUnits,
    pendingMaterialUnits,
    pendingMaterialLines,
    pendingPIsCount,
    pendingReceiptApprovalsCount,
    pendingPRApprovalsCount,
    pendingSendBillCount,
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

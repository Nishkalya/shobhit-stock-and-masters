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

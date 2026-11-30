import {
  getPendingItemsForPI,
  matchesPIItem,
  type PurchaseOrderLike,
  type ReceiptRecordLike,
} from "./receiving-balance";

export type ReceivingMode = "Warehouse" | "Direct Shipment";

export type SaleOrderStatus = "Draft" | "Confirmed" | "Dispatched";

export type SaleOrderBackingSource = "PI" | "Stock" | "Direct Shipment";

export type SaleOrderItem = {
  id: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  qty: number;
  rate?: number | undefined;
  piNumber?: string | undefined;
  piItemId?: string | undefined;
  backingSource?: SaleOrderBackingSource | undefined;
};

export type SaleOrder = {
  id: string;
  soNumber: string;
  partyId?: string | undefined;
  partyName: string;
  date: string;
  status: SaleOrderStatus;
  backingSource?: SaleOrderBackingSource | undefined;
  notes?: string | undefined;
  sourceGrnId?: string | undefined;
  sourceGrnNumber?: string | undefined;
  sourcePiNumbers?: string[] | undefined;
  items: SaleOrderItem[];
};

export type InventoryStockLike = {
  code: string;
  name: string;
  onHand: number;
};

export type EligiblePIItemForSO = {
  piNumber: string;
  piItemId: string;
  itemName: string;
  code: string;
  size?: string | undefined;
  uom?: string | undefined;
  orderedQty: number;
  pendingReceivingQty: number;
  allocatedInManualSOs: number;
  availableForSOQty: number;
};

export type EligiblePIForSO = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: string;
  items: EligiblePIItemForSO[];
};

export type DirectShipmentReceiptInput = {
  grnId: string;
  grnNumber: string;
  poNumbers: string[];
  date: string;
  targetPartyId?: string | undefined;
  targetPartyName: string;
  partyConfirmationNote?: string | undefined;
  items: Array<{
    id: string;
    piNumber: string;
    piItemId?: string | undefined;
    itemName: string;
    code: string;
    size?: string | undefined;
    uom?: string | undefined;
    receivedQty: number;
  }>;
};

export function getNextSaleOrderNumber(existing: Array<{ soNumber: string }>): string {
  let maxNum = 100;
  for (const order of existing) {
    const match = order.soNumber.match(/SO-(\d+)/i);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `SO-${maxNum + 1}`;
}

export function buildLinkedSaleOrderFromDirectShipment(
  input: DirectShipmentReceiptInput,
  saleOrderId: string,
  soNumber: string,
  rateLookup?: Map<string, number>,
): SaleOrder {
  return {
    id: saleOrderId,
    soNumber,
    partyId: input.targetPartyId,
    partyName: input.targetPartyName.trim(),
    date: input.date,
    status: "Confirmed",
    backingSource: "Direct Shipment",
    notes: input.partyConfirmationNote?.trim()
      ? `Direct Shipment (${input.grnNumber}) · ${input.partyConfirmationNote.trim()}`
      : `Auto-generated from Direct Shipment ${input.grnNumber} (${input.poNumbers.join(", ")})`,
    sourceGrnId: input.grnId,
    sourceGrnNumber: input.grnNumber,
    sourcePiNumbers: [...input.poNumbers],
    items: input.items.map((it) => {
      const rate = rateLookup?.get(it.code.trim().toLowerCase());
      return {
        id: it.id,
        itemName: it.itemName,
        code: it.code,
        size: it.size,
        uom: it.uom,
        qty: it.receivedQty,
        rate,
        piNumber: it.piNumber,
        piItemId: it.piItemId,
        backingSource: "Direct Shipment",
      };
    }),
  };
}

export function mergeSaleOrdersWithReceipts(
  storedSaleOrders: SaleOrder[],
  directShipmentReceipts: Array<{
    id: string;
    grnNumber: string;
    poNumbers: string[];
    date: string;
    receivingMode?: ReceivingMode | undefined;
    targetPartyId?: string | undefined;
    targetPartyName?: string | undefined;
    partyConfirmationNote?: string | undefined;
    linkedSaleOrderId?: string | undefined;
    linkedSaleOrderNumber?: string | undefined;
    items: Array<{
      id: string;
      piNumber: string;
      piItemId?: string | undefined;
      itemName: string;
      code: string;
      size?: string | undefined;
      uom?: string | undefined;
      receivedQty: number;
    }>;
  }>,
  rateLookup?: Map<string, number>,
): SaleOrder[] {
  const byId = new Map<string, SaleOrder>();
  const bySoNumber = new Map<string, SaleOrder>();

  for (const so of storedSaleOrders) {
    byId.set(so.id, so);
    bySoNumber.set(so.soNumber.trim().toLowerCase(), so);
  }

  const merged = [...storedSaleOrders];

  for (const rcv of directShipmentReceipts) {
    if (rcv.receivingMode !== "Direct Shipment") continue;
    if (!rcv.targetPartyName || !rcv.linkedSaleOrderId || !rcv.linkedSaleOrderNumber) continue;

    const alreadyExists =
      byId.has(rcv.linkedSaleOrderId) ||
      bySoNumber.has(rcv.linkedSaleOrderNumber.trim().toLowerCase());

    if (!alreadyExists) {
      const reconstructed = buildLinkedSaleOrderFromDirectShipment(
        {
          grnId: rcv.id,
          grnNumber: rcv.grnNumber,
          poNumbers: rcv.poNumbers,
          date: rcv.date,
          targetPartyId: rcv.targetPartyId,
          targetPartyName: rcv.targetPartyName,
          partyConfirmationNote: rcv.partyConfirmationNote,
          items: rcv.items.filter((it) => it.receivedQty > 0),
        },
        rcv.linkedSaleOrderId,
        rcv.linkedSaleOrderNumber,
        rateLookup,
      );
      merged.unshift(reconstructed);
      byId.set(reconstructed.id, reconstructed);
      bySoNumber.set(reconstructed.soNumber.trim().toLowerCase(), reconstructed);
    } else {
      const existing =
        byId.get(rcv.linkedSaleOrderId) ??
        bySoNumber.get(rcv.linkedSaleOrderNumber.trim().toLowerCase());
      if (existing && existing.sourceGrnId === rcv.id) {
        const idx = merged.findIndex((o) => o.id === existing.id);
        if (idx >= 0) {
          merged[idx] = {
            ...existing,
            items: rcv.items
              .filter((it) => it.receivedQty > 0)
              .map((it) => ({
                id: it.id,
                itemName: it.itemName,
                code: it.code,
                size: it.size,
                uom: it.uom,
                qty: it.receivedQty,
                rate: rateLookup?.get(it.code.trim().toLowerCase()),
                piNumber: it.piNumber,
                piItemId: it.piItemId,
                backingSource: "Direct Shipment",
              })),
          };
        }
      }
    }
  }

  return merged;
}

export function syncLinkedSaleOrderWithAdjustedReceipt(
  existingSaleOrders: SaleOrder[],
  receipt: {
    id: string;
    grnNumber: string;
    linkedSaleOrderId?: string | undefined;
    linkedSaleOrderNumber?: string | undefined;
    items: Array<{
      id: string;
      piNumber: string;
      piItemId?: string | undefined;
      itemName: string;
      code: string;
      size?: string | undefined;
      uom?: string | undefined;
      receivedQty: number;
    }>;
  },
  rateLookup?: Map<string, number>,
): SaleOrder[] {
  if (!receipt.linkedSaleOrderId && !receipt.linkedSaleOrderNumber) {
    return existingSaleOrders;
  }

  return existingSaleOrders.map((so) => {
    const matches =
      (receipt.linkedSaleOrderId && so.id === receipt.linkedSaleOrderId) ||
      (receipt.linkedSaleOrderNumber &&
        so.soNumber.trim().toLowerCase() === receipt.linkedSaleOrderNumber.trim().toLowerCase()) ||
      so.sourceGrnId === receipt.id;

    if (!matches) return so;

    return {
      ...so,
      items: receipt.items
        .filter((it) => it.receivedQty > 0)
        .map((it) => ({
          id: it.id,
          itemName: it.itemName,
          code: it.code,
          size: it.size,
          uom: it.uom,
          qty: it.receivedQty,
          rate: rateLookup?.get(it.code.trim().toLowerCase()),
          piNumber: it.piNumber,
          piItemId: it.piItemId,
          backingSource: "Direct Shipment",
        })),
    };
  });
}

export function getAvailableStockMap(
  inventoryItems: InventoryStockLike[],
  existingSaleOrders: SaleOrder[],
): Map<string, number> {
  const stockMap = new Map<string, number>();

  for (const inv of inventoryItems) {
    const key = inv.code.trim().toLowerCase();
    if (!key) continue;
    const current = stockMap.get(key) ?? 0;
    stockMap.set(key, current + Math.max(0, Number(inv.onHand) || 0));
  }

  // Reserve open (non-Dispatched) Stock-backed Sale Orders so warehouse stock cannot be oversold.
  for (const so of existingSaleOrders) {
    if (so.status === "Dispatched") continue;
    if (so.sourceGrnId || so.backingSource === "Direct Shipment") continue;

    for (const item of so.items) {
      const isStockBacked =
        so.backingSource === "Stock" ||
        item.backingSource === "Stock" ||
        (!so.backingSource && !item.piNumber);
      if (!isStockBacked) continue;

      const key = item.code.trim().toLowerCase();
      if (!key) continue;
      const available = stockMap.get(key) ?? 0;
      stockMap.set(key, Math.max(0, available - Math.max(0, Number(item.qty) || 0)));
    }
  }

  return stockMap;
}

export function getAvailableStockForItem(
  code: string,
  inventoryItems: InventoryStockLike[],
  existingSaleOrders: SaleOrder[],
): number {
  const key = code.trim().toLowerCase();
  if (!key) return 0;
  return getAvailableStockMap(inventoryItems, existingSaleOrders).get(key) ?? 0;
}

export function getManualPIAllocatedQty(
  piNumber: string,
  piItem: { id: string; code: string; itemName: string },
  existingSaleOrders: SaleOrder[],
): number {
  let allocated = 0;

  for (const so of existingSaleOrders) {
    // Direct Shipment SOs are already accounted for inside goodsReceipts pending balance.
    if (so.sourceGrnId || so.backingSource === "Direct Shipment") continue;

    for (const item of so.items) {
      if (!item.piNumber) continue;
      const matches = matchesPIItem(
        {
          piNumber: item.piNumber,
          piItemId: item.piItemId ?? "",
          code: item.code,
          itemName: item.itemName,
        },
        piNumber,
        piItem,
      );
      if (matches) {
        const q = Number(item.qty);
        if (Number.isFinite(q) && q > 0) {
          allocated += q;
        }
      }
    }
  }

  return allocated;
}

export function getEligiblePIItemsForSaleOrder(
  po: PurchaseOrderLike,
  goodsReceipts: ReceiptRecordLike[],
  existingSaleOrders: SaleOrder[],
): EligiblePIItemForSO[] {
  if (po.status === "Completed / Fully Received") {
    return [];
  }

  const pendingItems = getPendingItemsForPI(po, goodsReceipts);
  const eligible: EligiblePIItemForSO[] = [];

  for (const item of pendingItems) {
    const allocatedInManualSOs = getManualPIAllocatedQty(
      po.poNumber,
      { id: item.piItemId, code: item.code, itemName: item.itemName },
      existingSaleOrders,
    );
    const availableForSOQty = Math.max(0, item.pendingQty - allocatedInManualSOs);
    if (availableForSOQty > 0) {
      eligible.push({
        piNumber: po.poNumber,
        piItemId: item.piItemId,
        itemName: item.itemName,
        code: item.code,
        size: item.size,
        uom: item.uom,
        orderedQty: item.orderedQty,
        pendingReceivingQty: item.pendingQty,
        allocatedInManualSOs,
        availableForSOQty,
      });
    }
  }

  return eligible;
}

export function getEligiblePIsForSaleOrder(
  purchaseOrders: PurchaseOrderLike[],
  goodsReceipts: ReceiptRecordLike[],
  existingSaleOrders: SaleOrder[],
): EligiblePIForSO[] {
  const result: EligiblePIForSO[] = [];
  for (const po of purchaseOrders) {
    const items = getEligiblePIItemsForSaleOrder(po, goodsReceipts, existingSaleOrders);
    if (items.length > 0) {
      result.push({
        id: po.id,
        poNumber: po.poNumber,
        supplierName: po.supplierName,
        date: po.date,
        status: po.status,
        items,
      });
    }
  }
  return result;
}

export function validateSaleOrderDraft(params: {
  backingSource: "PI" | "Stock";
  items: Array<{
    itemName: string;
    code: string;
    qty: number;
    piNumber?: string | undefined;
    piItemId?: string | undefined;
  }>;
  purchaseOrders: PurchaseOrderLike[];
  goodsReceipts: ReceiptRecordLike[];
  inventoryItems: InventoryStockLike[];
  existingSaleOrders: SaleOrder[];
}): { valid: true } | { valid: false; error: string } {
  const {
    backingSource,
    items,
    purchaseOrders,
    goodsReceipts,
    inventoryItems,
    existingSaleOrders,
  } = params;

  if (items.length === 0) {
    return { valid: false, error: "Please add at least one item to the Sale Order." };
  }

  for (const item of items) {
    if (!Number.isFinite(item.qty) || item.qty <= 0) {
      return {
        valid: false,
        error: `Enter a valid quantity (> 0) for ${item.itemName || "item"}.`,
      };
    }
  }

  if (backingSource === "Stock") {
    const stockMap = getAvailableStockMap(inventoryItems, existingSaleOrders);
    const requestedByCode = new Map<string, { qty: number; itemName: string }>();

    for (const item of items) {
      const key = item.code.trim().toLowerCase();
      const prev = requestedByCode.get(key);
      requestedByCode.set(key, {
        qty: (prev?.qty ?? 0) + item.qty,
        itemName: item.itemName,
      });
    }

    for (const [key, req] of requestedByCode.entries()) {
      const available = stockMap.get(key) ?? 0;
      if (available <= 0) {
        return {
          valid: false,
          error: `${req.itemName} has 0 available warehouse stock. Create a Purchase Request (PI) first or select a PI source.`,
        };
      }
      if (req.qty > available) {
        return {
          valid: false,
          error: `Requested quantity (${req.qty}) for ${req.itemName} exceeds available warehouse stock (${available}).`,
        };
      }
    }

    return { valid: true };
  }

  // backingSource === "PI"
  const eligiblePIs = getEligiblePIsForSaleOrder(purchaseOrders, goodsReceipts, existingSaleOrders);
  const requestedByPiItem = new Map<
    string,
    { qty: number; itemName: string; piNumber: string; available: number }
  >();

  for (const item of items) {
    const piNumber = item.piNumber?.trim();
    if (!piNumber) {
      return {
        valid: false,
        error: `${item.itemName} must be linked to an existing Purchase Indent (PI) with pending quantity.`,
      };
    }

    const matchingPI = eligiblePIs.find(
      (po) => po.poNumber.trim().toLowerCase() === piNumber.toLowerCase(),
    );
    if (!matchingPI) {
      return {
        valid: false,
        error: `${piNumber} does not have remaining available quantity for Sale Order creation.`,
      };
    }

    const matchingPIItem = matchingPI.items.find((piItem) =>
      matchesPIItem(
        {
          piNumber,
          piItemId: item.piItemId ?? "",
          code: item.code,
          itemName: item.itemName,
        },
        matchingPI.poNumber,
        { id: piItem.piItemId, code: piItem.code, itemName: piItem.itemName },
      ),
    );

    if (!matchingPIItem || matchingPIItem.availableForSOQty <= 0) {
      return {
        valid: false,
        error: `${item.itemName} has no remaining available quantity on ${piNumber}.`,
      };
    }

    const compositeKey = `${matchingPI.poNumber.toLowerCase()}::${matchingPIItem.piItemId || matchingPIItem.code.toLowerCase()}`;
    const prev = requestedByPiItem.get(compositeKey);
    const nextQty = (prev?.qty ?? 0) + item.qty;
    requestedByPiItem.set(compositeKey, {
      qty: nextQty,
      itemName: item.itemName,
      piNumber: matchingPI.poNumber,
      available: matchingPIItem.availableForSOQty,
    });
  }

  for (const req of requestedByPiItem.values()) {
    if (req.qty > req.available) {
      return {
        valid: false,
        error: `Requested quantity (${req.qty}) for ${req.itemName} exceeds available quantity (${req.available}) on ${req.piNumber}.`,
      };
    }
  }

  return { valid: true };
}

export function validateDirectShipmentReceipt(params: {
  targetPartyName?: string | undefined;
  items: Array<{
    piNumber: string;
    piItemId: string;
    itemName: string;
    code: string;
    receivedQty: number;
  }>;
  purchaseOrders: PurchaseOrderLike[];
  goodsReceipts: ReceiptRecordLike[];
}): { valid: true } | { valid: false; error: string } {
  const { targetPartyName, items, purchaseOrders, goodsReceipts } = params;

  if (!targetPartyName || !targetPartyName.trim()) {
    return {
      valid: false,
      error: "Please select or enter a Target Party / Customer for Direct Shipment.",
    };
  }

  if (items.length === 0) {
    return {
      valid: false,
      error: "Direct Shipment requires at least one item backed by an existing PI.",
    };
  }

  const totalsByPiItem = new Map<
    string,
    { qty: number; itemName: string; piNumber: string; pendingQty: number }
  >();

  for (const item of items) {
    if (!Number.isFinite(item.receivedQty) || item.receivedQty <= 0) {
      return {
        valid: false,
        error: `Enter a valid shipped quantity (> 0) for ${item.itemName}.`,
      };
    }

    const matchingPO = purchaseOrders.find(
      (po) => po.poNumber.trim().toLowerCase() === item.piNumber.trim().toLowerCase(),
    );
    if (!matchingPO || matchingPO.status === "Completed / Fully Received") {
      return {
        valid: false,
        error: `Purchase Request ${item.piNumber} is not active or does not have pending items.`,
      };
    }

    const pendingItems = getPendingItemsForPI(matchingPO, goodsReceipts);
    const matchingPending = pendingItems.find((p) =>
      matchesPIItem(
        {
          piNumber: item.piNumber,
          piItemId: item.piItemId,
          code: item.code,
          itemName: item.itemName,
        },
        matchingPO.poNumber,
        { id: p.piItemId, code: p.code, itemName: p.itemName },
      ),
    );

    if (!matchingPending || matchingPending.pendingQty <= 0) {
      return {
        valid: false,
        error: `${item.itemName} has 0 pending balance remaining on ${matchingPO.poNumber}.`,
      };
    }

    const key = `${matchingPO.poNumber.toLowerCase()}::${matchingPending.piItemId || matchingPending.code.toLowerCase()}`;
    const prev = totalsByPiItem.get(key);
    totalsByPiItem.set(key, {
      qty: (prev?.qty ?? 0) + item.receivedQty,
      itemName: item.itemName,
      piNumber: matchingPO.poNumber,
      pendingQty: matchingPending.pendingQty,
    });
  }

  for (const entry of totalsByPiItem.values()) {
    if (entry.qty > entry.pendingQty) {
      return {
        valid: false,
        error: `Direct Shipment quantity (${entry.qty}) for ${entry.itemName} exceeds pending balance (${entry.pendingQty}) on ${entry.piNumber}.`,
      };
    }
  }

  return { valid: true };
}

export type ReceiptApprovalStatus = "Pending Approval" | "Approved";

export type ShortageCreditNote = {
  id: string;
  creditNoteNumber: string;
  date: string;
  itemId: string;
  itemName: string;
  code: string;
  piNumber: string;
  shortageQty: number;
  reason: string;
};

export type ReceiptMetadata = {
  mode: ReceivingMode;
  approvalStatus?: ReceiptApprovalStatus | undefined;
  creditNotes?: ShortageCreditNote[] | undefined;
  targetPartyId?: string | undefined;
  targetPartyName?: string | undefined;
  partyConfirmationNote?: string | undefined;
  linkedSaleOrderId?: string | undefined;
  linkedSaleOrderNumber?: string | undefined;
};

export function canEditGoodsReceiptQuantities(
  approvalStatus?: ReceiptApprovalStatus | undefined,
): { allowed: true } | { allowed: false; error: string } {
  if (approvalStatus === "Approved") {
    return {
      allowed: false,
      error:
        "This Goods Receipt is Approved / Locked. Quantity edits are disabled; record a Shortage / Credit Note instead.",
    };
  }
  return { allowed: true };
}

export function getNextCreditNoteNumber(existingNotes: ShortageCreditNote[]): string {
  let maxNum = 0;
  for (const note of existingNotes) {
    const match = note.creditNoteNumber.match(/CN-(\d+)/i);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `CN-${String(maxNum + 1).padStart(3, "0")}`;
}

export function serializeReceiptNotes(
  grnNumber: string,
  userNotes: string,
  meta: ReceiptMetadata,
): string {
  const parts: string[] = [`GRN: ${grnNumber}`];
  const hasCreditNotes = Boolean(meta.creditNotes && meta.creditNotes.length > 0);
  const needsMetaBlock =
    meta.mode === "Direct Shipment" || meta.approvalStatus === "Approved" || hasCreditNotes;

  if (needsMetaBlock) {
    const compactMeta: Record<string, unknown> = {
      mode: meta.mode,
    };
    if (meta.approvalStatus === "Approved") {
      compactMeta["approvalStatus"] = "Approved";
    }
    if (hasCreditNotes && meta.creditNotes) {
      compactMeta["creditNotes"] = meta.creditNotes;
    }
    if (meta.mode === "Direct Shipment") {
      if (meta.targetPartyId) compactMeta["targetPartyId"] = meta.targetPartyId;
      if (meta.targetPartyName) compactMeta["targetPartyName"] = meta.targetPartyName;
      if (meta.partyConfirmationNote)
        compactMeta["partyConfirmationNote"] = meta.partyConfirmationNote;
      if (meta.linkedSaleOrderId) compactMeta["linkedSaleOrderId"] = meta.linkedSaleOrderId;
      if (meta.linkedSaleOrderNumber)
        compactMeta["linkedSaleOrderNumber"] = meta.linkedSaleOrderNumber;
    }
    parts.push(`[[META:${JSON.stringify(compactMeta)}]]`);
  }
  const cleanNotes = userNotes.trim();
  if (cleanNotes) {
    parts.push(cleanNotes);
  }
  return parts.join(" · ");
}

export function parseReceiptNotes(
  rawNotes: string | null | undefined,
  fallbackId: string,
): {
  grnNumber: string;
  displayNotes: string;
  receivingMode: ReceivingMode;
  approvalStatus: ReceiptApprovalStatus;
  creditNotes: ShortageCreditNote[];
  targetPartyId?: string | undefined;
  targetPartyName?: string | undefined;
  partyConfirmationNote?: string | undefined;
  linkedSaleOrderId?: string | undefined;
  linkedSaleOrderNumber?: string | undefined;
} {
  const raw = rawNotes || "";
  const grnMatch = raw.match(/GRN:\s*(RCV-\d+|GRN-\d+)/i);
  const grnNumber = grnMatch?.[1] ?? `RCV-${fallbackId.slice(0, 6).toUpperCase()}`;

  let receivingMode: ReceivingMode = "Warehouse";
  let approvalStatus: ReceiptApprovalStatus = "Pending Approval";
  let creditNotes: ShortageCreditNote[] = [];
  let targetPartyId: string | undefined;
  let targetPartyName: string | undefined;
  let partyConfirmationNote: string | undefined;
  let linkedSaleOrderId: string | undefined;
  let linkedSaleOrderNumber: string | undefined;

  const metaMatch = raw.match(/\[\[META:(.*?)\]\]/);
  if (metaMatch?.[1]) {
    try {
      const parsed = JSON.parse(metaMatch[1]) as Record<string, unknown>;
      if (parsed["approvalStatus"] === "Approved") {
        approvalStatus = "Approved";
      }
      if (Array.isArray(parsed["creditNotes"])) {
        creditNotes = (parsed["creditNotes"] as Array<Record<string, unknown>>)
          .filter((cn) => cn && typeof cn === "object")
          .map((cn) => ({
            id: String(cn["id"] ?? ""),
            creditNoteNumber: String(cn["creditNoteNumber"] ?? "CN-001"),
            date: String(cn["date"] ?? ""),
            itemId: String(cn["itemId"] ?? ""),
            itemName: String(cn["itemName"] ?? ""),
            code: String(cn["code"] ?? ""),
            piNumber: String(cn["piNumber"] ?? ""),
            shortageQty: Math.max(0, Number(cn["shortageQty"] ?? 0)),
            reason: String(cn["reason"] ?? ""),
          }));
      }
      if (parsed["mode"] === "Direct Shipment") {
        receivingMode = "Direct Shipment";
        targetPartyId = parsed["targetPartyId"] ? String(parsed["targetPartyId"]) : undefined;
        targetPartyName = parsed["targetPartyName"] ? String(parsed["targetPartyName"]) : undefined;
        partyConfirmationNote = parsed["partyConfirmationNote"]
          ? String(parsed["partyConfirmationNote"])
          : undefined;
        linkedSaleOrderId = parsed["linkedSaleOrderId"]
          ? String(parsed["linkedSaleOrderId"])
          : undefined;
        linkedSaleOrderNumber = parsed["linkedSaleOrderNumber"]
          ? String(parsed["linkedSaleOrderNumber"])
          : undefined;
      }
    } catch {
      // Ignore malformed metadata
    }
  }

  const displayNotes = raw
    .replace(/GRN:\s*(RCV-\d+|GRN-\d+)/i, "")
    .replace(/\[\[META:.*?\]\]/, "")
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" · ");

  return {
    grnNumber,
    displayNotes,
    receivingMode,
    approvalStatus,
    creditNotes,
    targetPartyId,
    targetPartyName,
    partyConfirmationNote,
    linkedSaleOrderId,
    linkedSaleOrderNumber,
  };
}

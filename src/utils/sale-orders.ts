import {
  getPendingItemsForPI,
  matchesPIItem,
  type PurchaseOrderLike,
  type ReceiptRecordLike,
} from "./receiving-balance";
import { resolveDefaultTaxPercentForGrn } from "./procurement-totals";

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
  invoicePayment?: SalesInvoicePaymentRecord | undefined;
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

export function buildSaleOrderDbRow(order: SaleOrder): {
  full: Record<string, unknown>;
  legacy: Record<string, unknown>;
} {
  const metaEnvelope = {
    partyId: order.partyId,
    partyName: order.partyName,
    backingSource: order.backingSource,
    notes: order.notes,
    sourceGrnId: order.sourceGrnId,
    sourceGrnNumber: order.sourceGrnNumber,
    sourcePiNumbers: order.sourcePiNumbers,
    invoicePayment: order.invoicePayment,
  };
  return {
    full: {
      id: order.id,
      so_number: order.soNumber,
      party_id: order.partyId ?? null,
      party_name: order.partyName,
      customer_name: order.partyName,
      customer_phone: order.backingSource ?? null,
      customer_address: order.notes ?? null,
      date: order.date,
      status: order.status,
      backing_source: order.backingSource ?? null,
      notes: order.notes ?? null,
      source_grn_id: order.sourceGrnId ?? null,
      source_grn_number: order.sourceGrnNumber ?? null,
      source_pi_numbers: order.sourcePiNumbers ?? [],
      items: order.items,
      invoice_payment: order.invoicePayment ?? null,
      payments: order.invoicePayment ? [order.invoicePayment] : [metaEnvelope],
    },
    legacy: {
      id: order.id,
      so_number: order.soNumber,
      customer_name: order.partyName,
      customer_phone: order.backingSource ?? null,
      customer_address: order.notes ?? null,
      date: order.date,
      status: order.status,
      items: order.items,
      payments: [metaEnvelope],
      credit_notes: [],
    },
  };
}

export function mapSaleOrderFromDbRow(row: Record<string, unknown>): SaleOrder {
  const id = String(row["id"] ?? globalThis.crypto.randomUUID());
  const soNumber = String(row["so_number"] ?? row["soNumber"] ?? "SO-101");

  const paymentsArr = Array.isArray(row["payments"])
    ? (row["payments"] as Array<Record<string, unknown>>)
    : [];
  const metaObj =
    paymentsArr[0] && typeof paymentsArr[0] === "object"
      ? paymentsArr[0]
      : ({} as Record<string, unknown>);

  const partyName = String(
    row["party_name"] ??
      row["partyName"] ??
      row["customer_name"] ??
      metaObj["partyName"] ??
      "Walk-in Customer",
  );
  const partyId =
    row["party_id"] || row["partyId"] || metaObj["partyId"]
      ? String(row["party_id"] ?? row["partyId"] ?? metaObj["partyId"])
      : undefined;

  const rawStatus = String(row["status"] ?? "Confirmed");
  const status: SaleOrderStatus =
    rawStatus === "Draft" || rawStatus === "Dispatched" || rawStatus === "Confirmed"
      ? rawStatus
      : "Confirmed";

  const rawBacking = String(
    row["backing_source"] ??
      row["backingSource"] ??
      metaObj["backingSource"] ??
      row["customer_phone"] ??
      "",
  );
  const backingSource: SaleOrderBackingSource | undefined =
    rawBacking === "PI" || rawBacking === "Stock" || rawBacking === "Direct Shipment"
      ? rawBacking
      : undefined;

  const notes =
    row["notes"] || metaObj["notes"] || row["customer_address"]
      ? String(row["notes"] ?? metaObj["notes"] ?? row["customer_address"])
      : undefined;

  const sourceGrnId =
    row["source_grn_id"] || row["sourceGrnId"] || metaObj["sourceGrnId"]
      ? String(row["source_grn_id"] ?? row["sourceGrnId"] ?? metaObj["sourceGrnId"])
      : undefined;

  const sourceGrnNumber =
    row["source_grn_number"] || row["sourceGrnNumber"] || metaObj["sourceGrnNumber"]
      ? String(row["source_grn_number"] ?? row["sourceGrnNumber"] ?? metaObj["sourceGrnNumber"])
      : undefined;

  const rawSourcePis =
    row["source_pi_numbers"] ?? row["sourcePiNumbers"] ?? metaObj["sourcePiNumbers"];
  const sourcePiNumbers = Array.isArray(rawSourcePis)
    ? rawSourcePis.map((p) => String(p)).filter(Boolean)
    : undefined;

  const rawItems = Array.isArray(row["items"])
    ? (row["items"] as Array<Record<string, unknown>>)
    : [];
  const items: SaleOrderItem[] = rawItems.map((it) => {
    const rawRate = it["rate"];
    const rate =
      rawRate !== undefined &&
      rawRate !== null &&
      rawRate !== "" &&
      Number.isFinite(Number(rawRate))
        ? Number(rawRate)
        : undefined;
    const itemBackingRaw = String(it["backingSource"] ?? "");
    const itemBacking: SaleOrderBackingSource | undefined =
      itemBackingRaw === "PI" || itemBackingRaw === "Stock" || itemBackingRaw === "Direct Shipment"
        ? itemBackingRaw
        : backingSource;
    return {
      id: String(it["id"] ?? globalThis.crypto.randomUUID()),
      itemName: String(it["itemName"] ?? it["item_name"] ?? ""),
      code: String(it["code"] ?? ""),
      size: it["size"] ? String(it["size"]) : undefined,
      uom: it["uom"] ? String(it["uom"]) : undefined,
      qty: Math.max(0, Number(it["qty"] ?? it["quantity"] ?? 0)),
      rate,
      piNumber: it["piNumber"] ? String(it["piNumber"]) : undefined,
      piItemId: it["piItemId"] ? String(it["piItemId"]) : undefined,
      backingSource: itemBacking,
    };
  });

  const rawInvoicePayment =
    row["invoice_payment"] ??
    row["invoicePayment"] ??
    metaObj["invoicePayment"] ??
    (metaObj["invoiceNumber"] ? metaObj : undefined);

  let invoicePayment: SalesInvoicePaymentRecord | undefined = undefined;
  if (rawInvoicePayment && typeof rawInvoicePayment === "object") {
    const p = rawInvoicePayment as Record<string, unknown>;
    if (p["invoiceNumber"]) {
      const rawLines = Array.isArray(p["lines"])
        ? (p["lines"] as Array<Record<string, unknown>>)
        : [];
      const payStatusRaw = String(p["paymentStatus"] ?? "Unpaid");
      const paymentStatus: VendorBillPaymentStatus =
        payStatusRaw === "Paid" || payStatusRaw === "Partial" ? payStatusRaw : "Unpaid";
      invoicePayment = {
        id: String(p["id"] ?? `inv-${id}`),
        invoiceNumber: String(p["invoiceNumber"]),
        invoiceDate: String(p["invoiceDate"] ?? row["date"] ?? ""),
        partyName: String(p["partyName"] ?? partyName),
        soId: String(p["soId"] ?? id),
        soNumber: String(p["soNumber"] ?? soNumber),
        lines: rawLines.map((ln) => ({
          itemId: String(ln["itemId"] ?? ""),
          itemName: String(ln["itemName"] ?? ""),
          code: String(ln["code"] ?? ""),
          uom: ln["uom"] ? String(ln["uom"]) : undefined,
          qty: Math.max(0, Number(ln["qty"] ?? 0)),
          rate: Math.max(0, Number(ln["rate"] ?? 0)),
          amount: Math.max(0, Number(ln["amount"] ?? 0)),
        })),
        subtotal: Math.max(0, Number(p["subtotal"] ?? 0)),
        taxPercent: Math.max(0, Number(p["taxPercent"] ?? 0)),
        taxAmount: Math.max(0, Number(p["taxAmount"] ?? 0)),
        totalAmount: Math.max(0, Number(p["totalAmount"] ?? 0)),
        receivedAmount: Math.max(0, Number(p["receivedAmount"] ?? 0)),
        paymentStatus,
        paymentDate: p["paymentDate"] ? String(p["paymentDate"]) : undefined,
        paymentMode: p["paymentMode"] ? String(p["paymentMode"]) : undefined,
        paymentReference: p["paymentReference"] ? String(p["paymentReference"]) : undefined,
        notes: p["notes"] ? String(p["notes"]) : undefined,
      };
    }
  }

  return {
    id,
    soNumber,
    partyId,
    partyName,
    date: String(row["date"] ?? "Today"),
    status,
    backingSource,
    notes,
    sourceGrnId,
    sourceGrnNumber,
    sourcePiNumbers,
    items,
    invoicePayment,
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
          error: `${req.itemName} has 0 available warehouse stock. Create a Purchase Order (PO) first or select a PO source.`,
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
        error: `${item.itemName} must be linked to an existing Purchase Order (PO) with pending quantity.`,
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
    isExtraItem?: boolean | undefined;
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
      error: "Direct Shipment requires at least one item.",
    };
  }

  for (const item of items) {
    if (!Number.isFinite(item.receivedQty) || item.receivedQty <= 0) {
      return {
        valid: false,
        error: `Enter a valid shipped quantity (> 0) for ${item.itemName}.`,
      };
    }

    if (item.isExtraItem || item.piNumber.trim().toUpperCase() === "EXTRA") {
      continue;
    }

    const matchingPO = purchaseOrders.find(
      (po) => po.poNumber.trim().toLowerCase() === item.piNumber.trim().toLowerCase(),
    );
    if (!matchingPO || matchingPO.status === "Completed / Fully Received") {
      return {
        valid: false,
        error: `Purchase Order ${item.piNumber} is not active or does not have pending items.`,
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

export type VendorBillPaymentStatus = "Unpaid" | "Partial" | "Paid";

export type VendorBillLine = {
  itemId: string;
  itemName: string;
  code: string;
  piNumber: string;
  uom?: string | undefined;
  receivedQty: number;
  rate: number;
  amount: number;
};

export type VendorBillRecord = {
  id: string;
  billNumber: string;
  billDate: string;
  vendorName: string;
  grnId: string;
  grnNumber: string;
  lines: VendorBillLine[];
  subtotal: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentDate?: string | undefined;
  paymentMode?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type SalesInvoicePaymentLine = {
  itemId: string;
  itemName: string;
  code: string;
  uom?: string | undefined;
  qty: number;
  rate: number;
  amount: number;
};

export type SalesInvoicePaymentRecord = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  partyName: string;
  soId: string;
  soNumber: string;
  lines: SalesInvoicePaymentLine[];
  subtotal: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  receivedAmount: number;
  paymentStatus: VendorBillPaymentStatus;
  paymentDate?: string | undefined;
  paymentMode?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
};

export type ReceiptMetadata = {
  mode: ReceivingMode;
  approvalStatus?: ReceiptApprovalStatus | undefined;
  creditNotes?: ShortageCreditNote[] | undefined;
  vendorBill?: VendorBillRecord | undefined;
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

export function getNextVendorBillNumber(existingBills: Array<{ billNumber: string }>): string {
  let maxNum = 0;
  for (const bill of existingBills) {
    const match = bill.billNumber.match(/BILL-(\d+)/i);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `BILL-${String(maxNum + 1).padStart(3, "0")}`;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function resolveItemRateForGrnLine(
  item: {
    piNumber: string;
    piItemId: string;
    code: string;
    itemName: string;
    rate?: number | undefined;
  },
  purchaseOrders: PurchaseOrderLike[],
  itemRateByCodeOrName: Map<string, number>,
): number {
  if (item.rate !== undefined && Number.isFinite(item.rate) && item.rate >= 0) {
    return roundCurrency(item.rate);
  }
  const matchingPO = purchaseOrders.find(
    (po) => po.poNumber.trim().toLowerCase() === item.piNumber.trim().toLowerCase(),
  );
  const matchingPOItem = matchingPO?.items.find((poItem) =>
    matchesPIItem(item, matchingPO.poNumber, poItem),
  );
  if (
    matchingPOItem?.rate !== undefined &&
    Number.isFinite(matchingPOItem.rate) &&
    matchingPOItem.rate >= 0
  ) {
    return roundCurrency(matchingPOItem.rate);
  }
  const byCode = item.code.trim().toLowerCase();
  if (byCode && itemRateByCodeOrName.has(byCode)) {
    return roundCurrency(itemRateByCodeOrName.get(byCode) ?? 0);
  }
  const byName = item.itemName.trim().toLowerCase();
  if (byName && itemRateByCodeOrName.has(byName)) {
    return roundCurrency(itemRateByCodeOrName.get(byName) ?? 0);
  }
  return 0;
}

export function calculateVendorBillTotals(
  lines: Array<{ receivedQty: number; rate: number }>,
  taxPercent: number,
  paidAmount: number,
): {
  lineAmounts: number[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  balanceDue: number;
  paymentStatus: VendorBillPaymentStatus;
} {
  const lineAmounts = lines.map((line) => {
    const qty = Math.max(0, Number.isFinite(line.receivedQty) ? line.receivedQty : 0);
    const rate = Math.max(0, Number.isFinite(line.rate) ? line.rate : 0);
    return roundCurrency(qty * rate);
  });
  const subtotal = roundCurrency(lineAmounts.reduce((sum, amt) => sum + amt, 0));
  const safeTaxPct = Math.max(0, Number.isFinite(taxPercent) ? taxPercent : 0);
  const taxAmount = roundCurrency((subtotal * safeTaxPct) / 100);
  const totalAmount = roundCurrency(subtotal + taxAmount);
  const safePaid = Math.max(0, Math.min(totalAmount, Number.isFinite(paidAmount) ? paidAmount : 0));
  const balanceDue = roundCurrency(Math.max(0, totalAmount - safePaid));

  let paymentStatus: VendorBillPaymentStatus = "Unpaid";
  if (totalAmount > 0 && safePaid >= totalAmount) {
    paymentStatus = "Paid";
  } else if (safePaid > 0) {
    paymentStatus = "Partial";
  }

  return {
    lineAmounts,
    subtotal,
    taxAmount,
    totalAmount,
    balanceDue,
    paymentStatus,
  };
}

export function getSentVendorBillsReceipts<T extends { vendorBill?: VendorBillRecord | undefined }>(
  receipts: T[],
): T[] {
  return receipts.filter((rcv) => Boolean(rcv.vendorBill));
}

export function buildVendorBillFromReceipt(params: {
  receipt: {
    id: string;
    grnNumber: string;
    supplierNames: string[];
    date?: string | undefined;
    vendorBill?: VendorBillRecord | undefined;
    items: Array<{
      id: string;
      piNumber: string;
      piItemId: string;
      itemName: string;
      code: string;
      uom?: string | undefined;
      rate?: number | undefined;
      receivedQty: number;
    }>;
  };
  purchaseOrders: PurchaseOrderLike[];
  itemRateByCodeOrName: Map<string, number>;
  existingBills: Array<{ billNumber: string }>;
  billDate?: string | undefined;
  billId?: string | undefined;
}): VendorBillRecord {
  const { receipt, purchaseOrders, itemRateByCodeOrName, existingBills } = params;
  const existingBill = receipt.vendorBill;

  const billItems = receipt.items.filter((it) => it.receivedQty > 0);
  const sourceItems = billItems.length > 0 ? billItems : receipt.items;

  const rateList = sourceItems.map((item) => {
    const existingLine = existingBill?.lines.find((ln) => ln.itemId === item.id);
    if (
      existingLine !== undefined &&
      Number.isFinite(existingLine.rate) &&
      existingLine.rate >= 0
    ) {
      return roundCurrency(existingLine.rate);
    }
    return resolveItemRateForGrnLine(item, purchaseOrders, itemRateByCodeOrName);
  });

  const taxPercent =
    existingBill?.taxPercent ?? resolveDefaultTaxPercentForGrn(sourceItems, purchaseOrders);
  const existingPaid = existingBill?.paidAmount ?? 0;

  const totals = calculateVendorBillTotals(
    sourceItems.map((it, idx) => ({
      receivedQty: it.receivedQty,
      rate: rateList[idx] ?? 0,
    })),
    taxPercent,
    existingPaid,
  );

  const lines: VendorBillLine[] = sourceItems.map((item, idx) => ({
    itemId: item.id,
    itemName: item.itemName,
    code: item.code,
    piNumber: item.piNumber,
    uom: item.uom,
    receivedQty: item.receivedQty,
    rate: rateList[idx] ?? 0,
    amount: totals.lineAmounts[idx] ?? 0,
  }));

  const fallbackDate =
    params.billDate ||
    existingBill?.billDate ||
    receipt.date ||
    new Date().toISOString().slice(0, 10);

  const vendorName =
    existingBill?.vendorName ||
    receipt.supplierNames.filter((s) => s.trim().length > 0).join(", ") ||
    "Direct / Unlinked";

  return {
    id: existingBill?.id ?? params.billId ?? `vb-${receipt.id}`,
    billNumber: existingBill?.billNumber ?? getNextVendorBillNumber(existingBills),
    billDate: fallbackDate,
    vendorName,
    grnId: receipt.id,
    grnNumber: receipt.grnNumber,
    lines,
    subtotal: totals.subtotal,
    taxPercent,
    taxAmount: totals.taxAmount,
    totalAmount: totals.totalAmount,
    paidAmount: Math.min(totals.totalAmount, roundCurrency(existingPaid)),
    paymentStatus: totals.paymentStatus,
    paymentDate: totals.paymentStatus !== "Unpaid" ? existingBill?.paymentDate : undefined,
    paymentMode: existingBill?.paymentMode,
    paymentReference: existingBill?.paymentReference,
    notes: existingBill?.notes,
  };
}

export function serializeReceiptNotes(
  grnNumber: string,
  userNotes: string,
  meta: ReceiptMetadata,
): string {
  const parts: string[] = [`GRN: ${grnNumber}`];
  const hasCreditNotes = Boolean(meta.creditNotes && meta.creditNotes.length > 0);
  const hasVendorBill = Boolean(meta.vendorBill);
  const needsMetaBlock =
    meta.mode === "Direct Shipment" ||
    meta.approvalStatus === "Approved" ||
    hasCreditNotes ||
    hasVendorBill;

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
    if (meta.vendorBill) {
      compactMeta["vendorBill"] = meta.vendorBill;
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
  vendorBill?: VendorBillRecord | undefined;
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
  let vendorBill: VendorBillRecord | undefined;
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
      const rawBill = parsed["vendorBill"];
      if (rawBill && typeof rawBill === "object") {
        const b = rawBill as Record<string, unknown>;
        const rawLines = Array.isArray(b["lines"])
          ? (b["lines"] as Array<Record<string, unknown>>)
          : [];
        const lines: VendorBillLine[] = rawLines.map((ln) => ({
          itemId: String(ln["itemId"] ?? ""),
          itemName: String(ln["itemName"] ?? ""),
          code: String(ln["code"] ?? ""),
          piNumber: String(ln["piNumber"] ?? ""),
          uom: ln["uom"] ? String(ln["uom"]) : undefined,
          receivedQty: Math.max(0, Number(ln["receivedQty"] ?? 0)),
          rate: Math.max(0, Number(ln["rate"] ?? 0)),
          amount: Math.max(0, Number(ln["amount"] ?? 0)),
        }));
        const rawStatus = String(b["paymentStatus"] ?? "Unpaid");
        const paymentStatus: VendorBillPaymentStatus =
          rawStatus === "Paid" || rawStatus === "Partial" ? rawStatus : "Unpaid";
        vendorBill = {
          id: String(b["id"] ?? ""),
          billNumber: String(b["billNumber"] ?? "BILL-001"),
          billDate: String(b["billDate"] ?? ""),
          vendorName: String(b["vendorName"] ?? ""),
          grnId: String(b["grnId"] ?? fallbackId),
          grnNumber: String(b["grnNumber"] ?? grnNumber),
          lines,
          subtotal: Math.max(0, Number(b["subtotal"] ?? 0)),
          taxPercent: Math.max(0, Number(b["taxPercent"] ?? 0)),
          taxAmount: Math.max(0, Number(b["taxAmount"] ?? 0)),
          totalAmount: Math.max(0, Number(b["totalAmount"] ?? 0)),
          paidAmount: Math.max(0, Number(b["paidAmount"] ?? 0)),
          paymentStatus,
          paymentDate: b["paymentDate"] ? String(b["paymentDate"]) : undefined,
          paymentMode: b["paymentMode"] ? String(b["paymentMode"]) : undefined,
          paymentReference: b["paymentReference"] ? String(b["paymentReference"]) : undefined,
          notes: b["notes"] ? String(b["notes"]) : undefined,
        };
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
    vendorBill,
    targetPartyId,
    targetPartyName,
    partyConfirmationNote,
    linkedSaleOrderId,
    linkedSaleOrderNumber,
  };
}

import type { PurchaseOrderLike } from "./receiving-balance";

export type ItemRateLookupOption = {
  code: string;
  name: string;
  rate?: number | undefined;
  uom?: string | undefined;
};

export type PurchaseRateHistoryEntry = {
  orderId: string;
  piNumber: string;
  supplierName: string;
  date: string;
  rate: number;
  uom?: string | undefined;
  source: "recorded" | "master-fallback";
};

function parseOrderDateTimestamp(dateText: string): number {
  const trimmed = dateText.trim();
  if (!trimmed || trimmed.toLowerCase() === "today") {
    return Date.now();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const isoTime = Date.parse(`${trimmed}T12:00:00`);
    return Number.isFinite(isoTime) ? isoTime : 0;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parsePiSequenceNumber(piNumber: string): number {
  const match = piNumber.match(/(\d+)/);
  if (!match?.[1]) return 0;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : 0;
}

function matchesItemTarget(
  target: { code?: string | undefined; itemName: string },
  candidate: { code?: string | undefined; itemName: string },
): boolean {
  const targetCode = (target.code ?? "").trim().toLowerCase();
  const candidateCode = (candidate.code ?? "").trim().toLowerCase();
  if (targetCode && candidateCode) {
    return targetCode === candidateCode;
  }
  const targetName = target.itemName.trim().toLowerCase();
  const candidateName = candidate.itemName.trim().toLowerCase();
  return Boolean(targetName && candidateName && targetName === candidateName);
}

export function getItemPurchaseRateHistory(
  targetItem: { code?: string | undefined; itemName: string },
  purchaseOrders: PurchaseOrderLike[],
  masterItems: ItemRateLookupOption[] = [],
  options?: { excludeOrderId?: string | null | undefined; limit?: number | undefined },
): {
  entries: PurchaseRateHistoryEntry[];
  masterRate?: number | undefined;
} {
  const limit = Math.max(1, options?.limit ?? 5);

  const matchedMaster = masterItems.find((m) =>
    matchesItemTarget(targetItem, { code: m.code, itemName: m.name }),
  );
  const masterRate =
    matchedMaster?.rate !== undefined &&
    Number.isFinite(matchedMaster.rate) &&
    matchedMaster.rate >= 0
      ? matchedMaster.rate
      : undefined;

  const matchedEntries: Array<PurchaseRateHistoryEntry & { _ts: number; _seq: number }> = [];

  for (const order of purchaseOrders) {
    if (options?.excludeOrderId && order.id === options.excludeOrderId) {
      continue;
    }

    const matchingPoItem = order.items.find((poItem) =>
      matchesItemTarget(targetItem, { code: poItem.code, itemName: poItem.itemName }),
    );
    if (!matchingPoItem) {
      continue;
    }

    const recordedRate =
      matchingPoItem.rate !== undefined &&
      Number.isFinite(matchingPoItem.rate) &&
      matchingPoItem.rate >= 0
        ? matchingPoItem.rate
        : undefined;

    if (recordedRate === undefined && masterRate === undefined) {
      continue;
    }

    const cleanPoUom =
      matchingPoItem.uom && matchingPoItem.uom.trim() !== "—" && matchingPoItem.uom.trim() !== "-"
        ? matchingPoItem.uom.trim()
        : undefined;
    const cleanMasterUom =
      matchedMaster?.uom && matchedMaster.uom.trim() !== "—" && matchedMaster.uom.trim() !== "-"
        ? matchedMaster.uom.trim()
        : undefined;

    matchedEntries.push({
      orderId: order.id,
      piNumber: order.poNumber,
      supplierName: order.supplierName,
      date: order.date,
      rate: recordedRate ?? (masterRate as number),
      uom: cleanPoUom || cleanMasterUom,
      source: recordedRate !== undefined ? "recorded" : "master-fallback",
      _ts: parseOrderDateTimestamp(order.date),
      _seq: parsePiSequenceNumber(order.poNumber),
    });
  }

  matchedEntries.sort((a, b) => {
    if (b._ts !== a._ts) return b._ts - a._ts;
    return b._seq - a._seq;
  });

  return {
    entries: matchedEntries
      .slice(0, limit)
      .map(({ _ts: _unusedTs, _seq: _unusedSeq, ...entry }) => entry),
    masterRate,
  };
}

import type { BindingPurchaseListItem, IngestionSource, VendorContract } from "@/types/procurement";

export type ParsedRawLine = {
  code: string;
  itemName: string;
  qty: number;
  rate?: number | undefined;
};

export type PoForecastLine = {
  code: string;
  itemName: string;
  expectedQty: number;
};

/**
 * Finds the active Vendor Contract & Rate Card entry for a given supplier + item.
 */
export function resolveContractRate(
  contracts: VendorContract[],
  supplierName: string,
  code: string,
  itemName: string,
): { unitRate: number; contractCode: string } | null {
  const normSupplier = supplierName.trim().toLowerCase();
  const normCode = code.trim().toLowerCase();
  const normName = itemName.trim().toLowerCase();

  const match = contracts.find((c) => {
    if (c.status !== "Active") return false;
    const sameSupplier = c.supplierName.trim().toLowerCase() === normSupplier;
    const sameCode = normCode.length > 0 && c.itemCode.trim().toLowerCase() === normCode;
    const sameName = normName.length > 0 && c.itemName.trim().toLowerCase() === normName;
    return sameSupplier && (sameCode || sameName);
  });

  if (!match) return null;
  return { unitRate: Number(match.unitRate), contractCode: match.contractCode };
}

/**
 * Parses EDI (X12 PO1 / EDIFACT LIN), CSV, or OCR line text into structured line items.
 */
export function parsePurchaseListPayload(raw: string, source: IngestionSource): ParsedRawLine[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const parsed: ParsedRawLine[] = [];

  if (source === "EDI") {
    for (const line of lines) {
      // Support X12 PO1*1*25*EA*120**VP*SKU-101*PD*Item Name~ or PO1|...
      if (/^PO1[*|]/i.test(line)) {
        const cleaned = line.replace(/~$/, "");
        const sep = line.includes("*") ? "*" : "|";
        const parts = cleaned.split(sep);
        const qty = Number(parts[2] ?? 0);
        const rateVal = Number(parts[4] ?? NaN);
        const vpIdx = parts.findIndex((p) => /^(VP|BP|SK|IN)$/i.test(p.trim()));
        const pdIdx = parts.findIndex((p) => /^(PD|DESC)$/i.test(p.trim()));
        const code =
          vpIdx >= 0 && parts[vpIdx + 1]
            ? parts[vpIdx + 1]!.trim()
            : (parts[6] ?? parts[1] ?? "EDI-ITEM").trim();
        const itemName =
          pdIdx >= 0 && parts[pdIdx + 1] ? parts[pdIdx + 1]!.trim() : (parts[8] ?? code).trim();
        if (Number.isFinite(qty) && qty > 0) {
          parsed.push({
            code,
            itemName,
            qty,
            rate: Number.isFinite(rateVal) && rateVal > 0 ? rateVal : undefined,
          });
        }
        continue;
      }

      // Fallback comma/pipe delimited line inside EDI
      const csvAttempt = parseDelimitedLine(line);
      if (csvAttempt) parsed.push(csvAttempt);
    }
    return parsed;
  }

  if (source === "OCR") {
    for (const line of lines) {
      // Skip common invoice/OCR header words
      if (/^(item|sku|code|description|qty|quantity|rate|total|#)/i.test(line)) continue;
      // Pattern 1: "SKU-101 | Steel Rod | Qty: 40 | Rate: 250" or "SKU-101 - Steel Rod x 40 @ 250"
      const ocrMatch = line.match(
        /^([A-Z0-9_-]{2,})\s*[-|:\t]\s*(.+?)\s*(?:qty[:\s]*|x\s*)(\d+(?:\.\d+)?)(?:\s*(?:@|rate[:\s]*|₹|\$)\s*(\d+(?:\.\d+)?))?$/i,
      );
      if (ocrMatch) {
        const code = ocrMatch[1]!.trim();
        const itemName = ocrMatch[2]!.trim();
        const qty = Number(ocrMatch[3]);
        const rate = ocrMatch[4] ? Number(ocrMatch[4]) : undefined;
        if (Number.isFinite(qty) && qty > 0) {
          parsed.push({ code, itemName, qty, rate });
          continue;
        }
      }
      // Fallback delimited
      const csvAttempt = parseDelimitedLine(line);
      if (csvAttempt) parsed.push(csvAttempt);
    }
    return parsed;
  }

  // CSV / Manual delimited
  for (const line of lines) {
    if (/^(sku|code|item_code|item)\s*[,;\t|]/i.test(line)) continue;
    const item = parseDelimitedLine(line);
    if (item) parsed.push(item);
  }
  return parsed;
}

function parseDelimitedLine(line: string): ParsedRawLine | null {
  const sep = line.includes(",")
    ? ","
    : line.includes("\t")
      ? "\t"
      : line.includes("|")
        ? "|"
        : ";";
  const cols = line.split(sep).map((c) => c.trim());
  if (cols.length < 3) return null;
  const code = cols[0] ?? "";
  const itemName = cols[1] ?? "";
  const qty = Number(cols[2]);
  const rate = cols[3] !== undefined && cols[3] !== "" ? Number(cols[3]) : undefined;
  if (!code || !itemName || !Number.isFinite(qty) || qty <= 0) return null;
  return {
    code,
    itemName,
    qty,
    rate: rate !== undefined && Number.isFinite(rate) && rate >= 0 ? rate : undefined,
  };
}

/**
 * Reconciles ingested binding lines against an optional Non-Binding Forecast PO:
 * - Matches & overrides PO quantities
 * - Appends unrequested items not present on the PO
 * - Applies Auto-Pricing Engine from active Vendor Contracts
 */
export function buildBindingPurchaseListItems(
  ingested: ParsedRawLine[],
  forecastPoItems: PoForecastLine[],
  contracts: VendorContract[],
  supplierName: string,
): BindingPurchaseListItem[] {
  return ingested.map((line) => {
    const poMatch = forecastPoItems.find(
      (poItem) =>
        poItem.code.trim().toLowerCase() === line.code.trim().toLowerCase() ||
        poItem.itemName.trim().toLowerCase() === line.itemName.trim().toLowerCase(),
    );

    const poForecastQty = poMatch ? Number(poMatch.expectedQty) : 0;
    let lineOrigin: BindingPurchaseListItem["lineOrigin"] = "Unrequested Appended";
    if (poMatch) {
      lineOrigin = line.qty === poForecastQty ? "PO Matched" : "PO Qty Overridden";
    }

    const contractPrice = resolveContractRate(contracts, supplierName, line.code, line.itemName);
    const unitRate = contractPrice ? contractPrice.unitRate : (line.rate ?? 0);

    return {
      id: globalThis.crypto.randomUUID(),
      code: line.code,
      itemName: line.itemName,
      poForecastQty,
      bindingQty: line.qty,
      unitRate,
      rateSource: contractPrice ? "Contract Auto-Price" : "Ingested / Manual",
      contractCode: contractPrice?.contractCode,
      lineOrigin,
    };
  });
}

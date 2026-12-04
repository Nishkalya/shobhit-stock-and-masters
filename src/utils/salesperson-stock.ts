import type {
  InventorySnapshotItem,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
  StockIssueFormInput,
  StockIssueFormLine,
  StockTransferType,
} from "./salesperson-types";

export function getNextTransferNumber(
  existing: ReadonlyArray<Pick<SalespersonStockIssue, "issueNumber" | "transferType">>,
  transferType: StockTransferType,
): string {
  const prefix = transferType === "Return" ? "RET" : "ISS";
  const regex = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const row of existing) {
    const match = row.issueNumber.trim().match(regex);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

export function roundMoney(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function validateStockIssueDraft(
  input: StockIssueFormInput,
  options: {
    salesperson: SalespersonRecord | undefined;
    inventoryItems: ReadonlyArray<InventorySnapshotItem>;
  },
):
  | {
      ok: true;
      normalizedItems: Array<StockIssueFormLine & { amount: number }>;
      totalQty: number;
      totalValue: number;
      issueDate: string;
      notes: string;
    }
  | { ok: false; error: string } {
  if (!options.salesperson) {
    return { ok: false, error: "Select a valid Salesperson." };
  }
  if (options.salesperson.status !== "Active") {
    return {
      ok: false,
      error: `Cannot issue stock to ${options.salesperson.name} (${options.salesperson.code}) because their account is Inactive.`,
    };
  }

  const issueDate = input.issueDate.trim();
  if (!issueDate) {
    return { ok: false, error: "Issue Date is required." };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: "Add at least one item to issue." };
  }

  const invByCode = new Map<string, InventorySnapshotItem>();
  for (const inv of options.inventoryItems) {
    invByCode.set(inv.code.trim().toLowerCase(), inv);
  }

  const seenCodes = new Set<string>();
  const normalizedItems: Array<StockIssueFormLine & { amount: number }> = [];
  let totalQty = 0;
  let totalValue = 0;

  for (let i = 0; i < input.items.length; i++) {
    const line = input.items[i]!;
    const codeKey = line.itemCode.trim().toLowerCase();
    if (!codeKey) {
      return { ok: false, error: `Row ${i + 1}: Select an item.` };
    }
    if (seenCodes.has(codeKey)) {
      return {
        ok: false,
        error: `Duplicate item "${line.itemCode}" in the same slip. Combine quantities onto one row.`,
      };
    }
    seenCodes.add(codeKey);

    const qty = Number(line.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        ok: false,
        error: `${line.itemName || line.itemCode}: Issue quantity must be greater than 0.`,
      };
    }

    const rate = Number(line.rate);
    if (!Number.isFinite(rate) || rate < 0) {
      return {
        ok: false,
        error: `${line.itemName || line.itemCode}: Rate cannot be negative.`,
      };
    }

    const liveInv = invByCode.get(codeKey);
    if (!liveInv) {
      return {
        ok: false,
        error: `Item "${line.itemCode}" was not found in Company Inventory.`,
      };
    }
    if (qty > liveInv.onHand) {
      return {
        ok: false,
        error: `Insufficient company stock for ${liveInv.name} (${liveInv.code}): Available ${liveInv.onHand}, requested ${qty}.`,
      };
    }

    const amount = roundMoney(qty * rate);
    normalizedItems.push({
      itemId: liveInv.id,
      itemCode: liveInv.code,
      itemName: liveInv.name,
      uom: line.uom.trim() || liveInv.uom?.trim() || "PCS",
      qty,
      rate: roundMoney(rate),
      amount,
    });
    totalQty += qty;
    totalValue = roundMoney(totalValue + amount);
  }

  return {
    ok: true,
    normalizedItems,
    totalQty,
    totalValue,
    issueDate,
    notes: (input.notes ?? "").trim(),
  };
}

export function validateStockReturnDraft(
  input: StockIssueFormInput,
  options: {
    salesperson: SalespersonRecord | undefined;
    balances: ReadonlyArray<SalespersonStockBalance>;
    requireActiveSalesperson?: boolean;
  },
):
  | {
      ok: true;
      normalizedItems: Array<StockIssueFormLine & { amount: number }>;
      totalQty: number;
      totalValue: number;
      issueDate: string;
      notes: string;
    }
  | { ok: false; error: string } {
  if (!options.salesperson) {
    return { ok: false, error: "Select a valid Salesperson." };
  }
  if (options.requireActiveSalesperson && options.salesperson.status !== "Active") {
    return {
      ok: false,
      error: "Your salesperson account is Inactive. Contact Admin.",
    };
  }

  const issueDate = input.issueDate.trim();
  if (!issueDate) {
    return { ok: false, error: "Return Date is required." };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: "Add at least one item to return." };
  }

  const balanceByCode = new Map<string, SalespersonStockBalance>();
  for (const bal of options.balances) {
    if (bal.salespersonId === options.salesperson.id) {
      balanceByCode.set(bal.itemCode.trim().toLowerCase(), bal);
    }
  }

  const seenCodes = new Set<string>();
  const normalizedItems: Array<StockIssueFormLine & { amount: number }> = [];
  let totalQty = 0;
  let totalValue = 0;

  for (let i = 0; i < input.items.length; i++) {
    const line = input.items[i]!;
    const codeKey = line.itemCode.trim().toLowerCase();
    if (!codeKey) {
      return { ok: false, error: `Row ${i + 1}: Select an item to return.` };
    }
    if (seenCodes.has(codeKey)) {
      return {
        ok: false,
        error: `Duplicate item "${line.itemCode}" in return slip. Combine quantities onto one row.`,
      };
    }
    seenCodes.add(codeKey);

    const qty = Number(line.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        ok: false,
        error: `${line.itemName || line.itemCode}: Return quantity must be greater than 0.`,
      };
    }

    const bal = balanceByCode.get(codeKey);
    const avail = bal ? bal.availableQty : 0;
    if (!bal || qty > avail) {
      return {
        ok: false,
        error: `Cannot return ${qty} of ${line.itemName || line.itemCode}: salesperson only holds ${avail} available.`,
      };
    }

    const rate =
      Number.isFinite(Number(line.rate)) && Number(line.rate) >= 0
        ? Number(line.rate)
        : bal.defaultRate;
    const amount = roundMoney(qty * rate);

    normalizedItems.push({
      itemId: line.itemId || "",
      itemCode: bal.itemCode,
      itemName: bal.itemName,
      uom: line.uom.trim() || bal.uom || "PCS",
      qty,
      rate: roundMoney(rate),
      amount,
    });
    totalQty += qty;
    totalValue = roundMoney(totalValue + amount);
  }

  return {
    ok: true,
    normalizedItems,
    totalQty,
    totalValue,
    issueDate,
    notes: (input.notes ?? "").trim(),
  };
}

export function summarizeSalespersonStockTotals(
  balances: ReadonlyArray<SalespersonStockBalance>,
): Map<
  string,
  { availableQty: number; issuedQty: number; returnedQty: number; stockValue: number }
> {
  const map = new Map<
    string,
    { availableQty: number; issuedQty: number; returnedQty: number; stockValue: number }
  >();
  for (const bal of balances) {
    const prev = map.get(bal.salespersonId) ?? {
      availableQty: 0,
      issuedQty: 0,
      returnedQty: 0,
      stockValue: 0,
    };
    prev.availableQty += bal.availableQty;
    prev.issuedQty += bal.issuedQty;
    prev.returnedQty += bal.returnedQty;
    prev.stockValue = roundMoney(prev.stockValue + bal.availableQty * bal.defaultRate);
    map.set(bal.salespersonId, prev);
  }
  return map;
}

export function filterStockIssues(
  issues: ReadonlyArray<SalespersonStockIssue>,
  filters: {
    salespersonId?: string | undefined;
    transferType?: "All" | StockTransferType | undefined;
    searchQuery?: string | undefined;
  },
): SalespersonStockIssue[] {
  const q = (filters.searchQuery ?? "").trim().toLowerCase();
  const transferType = filters.transferType ?? "All";
  const spFilter = filters.salespersonId ?? "All";

  return issues.filter((iss) => {
    if (spFilter !== "All" && iss.salespersonId !== spFilter) return false;
    if (transferType !== "All" && iss.transferType !== transferType) return false;
    if (!q) return true;
    return (
      iss.issueNumber.toLowerCase().includes(q) ||
      iss.salespersonName.toLowerCase().includes(q) ||
      iss.salespersonCode.toLowerCase().includes(q) ||
      iss.notes.toLowerCase().includes(q) ||
      iss.items.some(
        (it) => it.itemName.toLowerCase().includes(q) || it.itemCode.toLowerCase().includes(q),
      )
    );
  });
}

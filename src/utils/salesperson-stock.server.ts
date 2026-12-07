import { randomUUID } from "node:crypto";
import {
  authorizeAdmin,
  getSupabaseEnvInfo,
  isMissingTableErr,
  readAllSalespersonsInternal,
  untypedSupabase,
  verifySignedToken,
} from "./salesperson-auth.server";
import {
  getNextTransferNumber,
  roundMoney,
  validateStockIssueDraft,
  validateStockReturnDraft,
} from "./salesperson-stock";
import type {
  InventorySnapshotItem,
  SalespersonStockBalance,
  SalespersonStockIssue,
  SalespersonStockLedgerEntry,
  StockIssueFormInput,
} from "./salesperson-types";

type StockIssueMemoryStore = {
  issues: SalespersonStockIssue[];
  balances: SalespersonStockBalance[];
  ledger: SalespersonStockLedgerEntry[];
};

const STOCK_MEM_KEY = "__ssaSalespersonStockStore";

function getStockMemoryStore(): StockIssueMemoryStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[STOCK_MEM_KEY]) {
    g[STOCK_MEM_KEY] = {
      issues: [],
      balances: [],
      ledger: [],
    } satisfies StockIssueMemoryStore;
  }
  return g[STOCK_MEM_KEY] as StockIssueMemoryStore;
}

export function resetStockMemoryStoreForTests() {
  const g = globalThis as Record<string, unknown>;
  delete g[STOCK_MEM_KEY];
}

export async function checkCloudStockTablesAvailable(): Promise<boolean> {
  const { configured } = getSupabaseEnvInfo();
  if (!configured) return false;
  try {
    const checks = await Promise.all([
      untypedSupabase.from("salesperson_stock_issues").select("id").limit(1),
      untypedSupabase.from("salesperson_stock_issue_items").select("id").limit(1),
      untypedSupabase.from("salesperson_stock_balances").select("id").limit(1),
      untypedSupabase.from("salesperson_stock_ledger").select("id").limit(1),
    ]);
    for (const res of checks) {
      if (res.error) {
        if (isMissingTableErr(res.error)) return false;
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function formatErpMovementDate(dStr: string): string {
  const trimmed = dStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return new Date().toISOString().slice(0, 10);
}

function mapSupabaseStockIssueRow(
  row: Record<string, unknown>,
  itemsMap: Map<string, SalespersonStockIssue["items"]>,
): SalespersonStockIssue {
  const id = String(row["id"] ?? "");
  const transferType = String(row["transfer_type"] ?? "Issue") === "Return" ? "Return" : "Issue";
  const st = String(row["status"] ?? "Confirmed");
  return {
    id,
    issueNumber: String(row["issue_number"] ?? ""),
    transferType,
    issueDate: String(row["issue_date"] ?? ""),
    salespersonId: String(row["salesperson_id"] ?? ""),
    salespersonCode: String(row["salesperson_code"] ?? ""),
    salespersonName: String(row["salesperson_name"] ?? ""),
    notes: String(row["notes"] ?? ""),
    totalQty: Number(row["total_qty"] ?? 0),
    totalValue: Number(row["total_value"] ?? 0),
    status: st === "Confirmed" ? "Confirmed" : "Confirmed",
    createdBy: String(row["created_by"] ?? "Admin"),
    createdAt: String(row["created_at"] ?? ""),
    items: itemsMap.get(id) ?? [],
  };
}

function mapSupabaseBalanceRow(row: Record<string, unknown>): SalespersonStockBalance {
  return {
    id: String(row["id"] ?? ""),
    salespersonId: String(row["salesperson_id"] ?? ""),
    itemCode: String(row["item_code"] ?? ""),
    itemName: String(row["item_name"] ?? ""),
    uom: String(row["uom"] ?? "PCS"),
    issuedQty: Number(row["issued_qty"] ?? 0),
    soldQty: Number(row["sold_qty"] ?? 0),
    returnedQty: Number(row["returned_qty"] ?? 0),
    availableQty: Number(row["available_qty"] ?? 0),
    defaultRate: Number(row["default_rate"] ?? 0),
    updatedAt: String(row["updated_at"] ?? ""),
  };
}

function mapSupabaseLedgerRow(row: Record<string, unknown>): SalespersonStockLedgerEntry {
  const mt = String(row["movement_type"] ?? "Issued");
  const movementType = mt === "Sold" ? "Sold" : mt === "Returned" ? "Returned" : "Issued";
  return {
    id: String(row["id"] ?? ""),
    salespersonId: String(row["salesperson_id"] ?? ""),
    salespersonCode: String(row["salesperson_code"] ?? ""),
    salespersonName: String(row["salesperson_name"] ?? ""),
    itemCode: String(row["item_code"] ?? ""),
    itemName: String(row["item_name"] ?? ""),
    movementType,
    referenceNumber: String(row["reference_number"] ?? ""),
    movementDate: String(row["movement_date"] ?? ""),
    qtyChange: Number(row["qty_change"] ?? 0),
    balanceAfter: Number(row["balance_after"] ?? 0),
    rate: Number(row["rate"] ?? 0),
    notes: String(row["notes"] ?? ""),
    createdAt: String(row["created_at"] ?? ""),
  };
}

export async function getAdminStockDashboardServer(
  token: string | null,
  clientInventory?: InventorySnapshotItem[],
): Promise<{
  ok: boolean;
  error?: string;
  cloudStockTablesReady: boolean;
  issues: SalespersonStockIssue[];
  balances: SalespersonStockBalance[];
  ledger: SalespersonStockLedgerEntry[];
}> {
  await authorizeAdmin(token);

  const cloudReady = await checkCloudStockTablesAvailable();
  if (cloudReady) {
    try {
      const [issRes, itemsRes, balRes, ledRes] = await Promise.all([
        untypedSupabase
          .from("salesperson_stock_issues")
          .select("*")
          .order("created_at", { ascending: false }),
        untypedSupabase.from("salesperson_stock_issue_items").select("*"),
        untypedSupabase.from("salesperson_stock_balances").select("*"),
        untypedSupabase
          .from("salesperson_stock_ledger")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      if (issRes.error || itemsRes.error || balRes.error || ledRes.error) {
        throw new Error("Failed to query stock tables from Cloud.");
      }

      const itemsMap = new Map<string, SalespersonStockIssue["items"]>();
      for (const it of (itemsRes.data ?? []) as Record<string, unknown>[]) {
        const issId = String(it["issue_id"] ?? "");
        const list = itemsMap.get(issId) ?? [];
        list.push({
          id: String(it["id"] ?? ""),
          issueId: issId,
          itemId: String(it["item_id"] ?? ""),
          itemCode: String(it["item_code"] ?? ""),
          itemName: String(it["item_name"] ?? ""),
          uom: String(it["uom"] ?? "PCS"),
          qty: Number(it["qty"] ?? 0),
          rate: Number(it["rate"] ?? 0),
          amount: Number(it["amount"] ?? 0),
        });
        itemsMap.set(issId, list);
      }

      const issues = ((issRes.data ?? []) as Record<string, unknown>[]).map((r) =>
        mapSupabaseStockIssueRow(r, itemsMap),
      );
      const balances = ((balRes.data ?? []) as Record<string, unknown>[]).map(
        mapSupabaseBalanceRow,
      );
      const ledger = ((ledRes.data ?? []) as Record<string, unknown>[]).map(mapSupabaseLedgerRow);

      return { ok: true, cloudStockTablesReady: true, issues, balances, ledger };
    } catch {
      // fallback
    }
  }

  const mem = getStockMemoryStore();
  return {
    ok: true,
    cloudStockTablesReady: false,
    issues: mem.issues,
    balances: mem.balances,
    ledger: mem.ledger,
  };
}

export async function createStockIssueAdminServer(
  token: string | null,
  input: StockIssueFormInput,
  clientInventory?: InventorySnapshotItem[],
): Promise<{
  ok: boolean;
  error?: string;
  issue?: SalespersonStockIssue;
  cloudStockTablesReady?: boolean;
}> {
  const claims = await authorizeAdmin(token);
  const { rows: salespersons } = await readAllSalespersonsInternal();
  const salesperson = salespersons.find((s) => s.id === input.salespersonId);

  // Determine inventory list
  let inventoryItems: InventorySnapshotItem[] = clientInventory ?? [];
  const cloudReady = await checkCloudStockTablesAvailable();

  if (cloudReady && inventoryItems.length === 0) {
    try {
      const { data: invRows } = await untypedSupabase.from("inventory").select("*");
      if (invRows) {
        inventoryItems = invRows.map((r: Record<string, unknown>) => ({
          id: String(r["id"] ?? ""),
          code: String(r["code"] ?? ""),
          name: String(r["name"] ?? ""),
          onHand: Number(r["on_hand"] ?? r["onHand"] ?? 0),
          reorderAt: Number(r["reorder_at"] ?? 0),
          location: String(r["location"] ?? "Warehouse"),
          uom: String(r["uom"] ?? "PCS"),
          rate: Number(r["rate"] ?? r["purchase_rate"] ?? 0),
        }));
      }
    } catch {
      // fallback
    }
  }

  const validation = validateStockIssueDraft(input, { salesperson, inventoryItems });
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const existingIssues = (await getAdminStockDashboardServer(token, clientInventory)).issues;
  const issueNumber = getNextTransferNumber(existingIssues, "Issue");
  const issueId = randomUUID();
  const now = new Date().toISOString();
  const movementDate = formatErpMovementDate(validation.issueDate);

  const issueItems = validation.normalizedItems.map((n) => ({
    id: randomUUID(),
    issueId,
    itemId: n.itemId,
    itemCode: n.itemCode,
    itemName: n.itemName,
    uom: n.uom,
    qty: n.qty,
    rate: n.rate,
    amount: n.amount,
  }));

  const newIssue: SalespersonStockIssue = {
    id: issueId,
    issueNumber,
    transferType: "Issue",
    issueDate: validation.issueDate,
    salespersonId: salesperson!.id,
    salespersonCode: salesperson!.code,
    salespersonName: salesperson!.name,
    notes: validation.notes,
    totalQty: validation.totalQty,
    totalValue: validation.totalValue,
    status: "Confirmed",
    createdBy: claims.displayName || "Admin",
    createdAt: now,
    items: issueItems,
  };

  if (cloudReady) {
    try {
      // 1. Insert issue header and items
      const issRow = {
        id: newIssue.id,
        issue_number: newIssue.issueNumber,
        transfer_type: newIssue.transferType,
        issue_date: newIssue.issueDate,
        salesperson_id: newIssue.salespersonId,
        salesperson_code: newIssue.salespersonCode,
        salesperson_name: newIssue.salespersonName,
        notes: newIssue.notes,
        total_qty: newIssue.totalQty,
        total_value: newIssue.totalValue,
        status: newIssue.status,
        created_by: newIssue.createdBy,
        created_at: newIssue.createdAt,
      };

      const itemRows = issueItems.map((it) => ({
        id: it.id,
        issue_id: it.issueId,
        item_id: it.itemId,
        item_code: it.itemCode,
        item_name: it.itemName,
        uom: it.uom,
        qty: it.qty,
        rate: it.rate,
        amount: it.amount,
      }));

      const { error: issErr } = await untypedSupabase
        .from("salesperson_stock_issues")
        .insert(issRow);
      if (issErr) throw issErr;

      const { error: itErr } = await untypedSupabase
        .from("salesperson_stock_issue_items")
        .insert(itemRows);
      if (itErr) throw itErr;

      // 2. Update balances and insert ledger + deduct company inventory
      for (const it of issueItems) {
        // Deduct company inventory
        const liveInv = inventoryItems.find(
          (inv) => inv.code.toUpperCase() === it.itemCode.toUpperCase(),
        );
        if (liveInv) {
          const newOnHand = Math.max(0, liveInv.onHand - it.qty);
          await untypedSupabase
            .from("inventory")
            .update({ on_hand: newOnHand })
            .eq("id", liveInv.id);
          await untypedSupabase.from("stock_movements").insert({
            id: randomUUID(),
            item_id: liveInv.id,
            movement_type: "Issue to Salesperson",
            quantity: -it.qty,
            reference: issueNumber,
            date: movementDate,
            notes: `Issued to ${salesperson!.name} (${salesperson!.code})`,
          });
        }

        // Upsert salesperson balance
        const { data: existingBal } = await untypedSupabase
          .from("salesperson_stock_balances")
          .select("*")
          .eq("salesperson_id", salesperson!.id)
          .eq("item_code", it.itemCode)
          .maybeSingle();

        let newAvailable = it.qty;
        let newIssued = it.qty;
        let soldQty = 0;
        let returnedQty = 0;

        if (existingBal) {
          newIssued = Number(existingBal["issued_qty"] ?? 0) + it.qty;
          soldQty = Number(existingBal["sold_qty"] ?? 0);
          returnedQty = Number(existingBal["returned_qty"] ?? 0);
          newAvailable = roundMoney(newIssued - soldQty - returnedQty);

          await untypedSupabase
            .from("salesperson_stock_balances")
            .update({
              issued_qty: newIssued,
              available_qty: newAvailable,
              default_rate: it.rate,
              updated_at: now,
            })
            .eq("id", existingBal["id"]);
        } else {
          await untypedSupabase.from("salesperson_stock_balances").insert({
            id: randomUUID(),
            salesperson_id: salesperson!.id,
            item_code: it.itemCode,
            item_name: it.itemName,
            uom: it.uom,
            issued_qty: it.qty,
            sold_qty: 0,
            returned_qty: 0,
            available_qty: it.qty,
            default_rate: it.rate,
            updated_at: now,
          });
        }

        // Insert ledger entry
        await untypedSupabase.from("salesperson_stock_ledger").insert({
          id: randomUUID(),
          salesperson_id: salesperson!.id,
          salesperson_code: salesperson!.code,
          salesperson_name: salesperson!.name,
          item_code: it.itemCode,
          item_name: it.itemName,
          movement_type: "Issued",
          reference_number: issueNumber,
          movement_date: movementDate,
          qty_change: it.qty,
          balance_after: newAvailable,
          rate: it.rate,
          notes: `Issued via ${issueNumber}`,
          created_at: now,
        });
      }

      return { ok: true, issue: newIssue, cloudStockTablesReady: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to record stock issue in Cloud.",
      };
    }
  }

  // Memory fallback
  const mem = getStockMemoryStore();
  mem.issues.unshift(newIssue);

  for (const it of issueItems) {
    const existingBal = mem.balances.find(
      (b) =>
        b.salespersonId === salesperson!.id &&
        b.itemCode.toUpperCase() === it.itemCode.toUpperCase(),
    );
    if (existingBal) {
      existingBal.issuedQty = roundMoney(existingBal.issuedQty + it.qty);
      existingBal.availableQty = roundMoney(
        existingBal.issuedQty - existingBal.soldQty - existingBal.returnedQty,
      );
      existingBal.defaultRate = it.rate;
      existingBal.updatedAt = now;
    } else {
      mem.balances.push({
        id: randomUUID(),
        salespersonId: salesperson!.id,
        itemCode: it.itemCode,
        itemName: it.itemName,
        uom: it.uom,
        issuedQty: it.qty,
        soldQty: 0,
        returnedQty: 0,
        availableQty: it.qty,
        defaultRate: it.rate,
        updatedAt: now,
      });
    }

    const currentBal = mem.balances.find(
      (b) =>
        b.salespersonId === salesperson!.id &&
        b.itemCode.toUpperCase() === it.itemCode.toUpperCase(),
    )!;

    mem.ledger.unshift({
      id: randomUUID(),
      salespersonId: salesperson!.id,
      salespersonCode: salesperson!.code,
      salespersonName: salesperson!.name,
      itemCode: it.itemCode,
      itemName: it.itemName,
      movementType: "Issued",
      referenceNumber: issueNumber,
      movementDate: movementDate,
      qtyChange: it.qty,
      balanceAfter: currentBal.availableQty,
      rate: it.rate,
      notes: `Issued via ${issueNumber} (Session Mode)`,
      createdAt: now,
    });
  }

  return { ok: true, issue: newIssue, cloudStockTablesReady: false };
}

export async function createStockReturnServer(
  token: string | null,
  input: StockIssueFormInput,
  clientInventory?: InventorySnapshotItem[],
): Promise<{
  ok: boolean;
  error?: string;
  issue?: SalespersonStockIssue;
  cloudStockTablesReady?: boolean;
}> {
  const claims = verifySignedToken(token);
  if (!claims) {
    return { ok: false, error: "Unauthorized: Sign in required." };
  }

  const isSalesperson = claims.role === "salesperson";
  if (isSalesperson && claims.salespersonId !== input.salespersonId) {
    return { ok: false, error: "Unauthorized: You can only return stock from your own account." };
  }

  const { rows: salespersons } = await readAllSalespersonsInternal();
  const salesperson = salespersons.find((s) => s.id === input.salespersonId);
  const ownStock = await getSalespersonOwnStockServer(input.salespersonId);
  const balances = ownStock.balances;

  const validation = validateStockReturnDraft(input, {
    salesperson,
    balances,
    requireActiveSalesperson: isSalesperson,
  });
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const mem = getStockMemoryStore();
  const allIssues = mem.issues;
  const issueNumber = getNextTransferNumber(allIssues, "Return");
  const issueId = randomUUID();
  const now = new Date().toISOString();
  const movementDate = formatErpMovementDate(validation.issueDate);
  const actorName = claims.displayName || (isSalesperson ? salesperson?.name : "Admin") || "Admin";

  const returnItems = validation.normalizedItems.map((n) => ({
    id: randomUUID(),
    issueId,
    itemId: n.itemId,
    itemCode: n.itemCode,
    itemName: n.itemName,
    uom: n.uom,
    qty: n.qty,
    rate: n.rate,
    amount: n.amount,
  }));

  const newReturn: SalespersonStockIssue = {
    id: issueId,
    issueNumber,
    transferType: "Return",
    issueDate: validation.issueDate,
    salespersonId: salesperson!.id,
    salespersonCode: salesperson!.code,
    salespersonName: salesperson!.name,
    notes: validation.notes,
    totalQty: validation.totalQty,
    totalValue: validation.totalValue,
    status: "Confirmed",
    createdBy: actorName,
    createdAt: now,
    items: returnItems,
  };

  const cloudReady = await checkCloudStockTablesAvailable();
  if (cloudReady) {
    try {
      const issRow = {
        id: newReturn.id,
        issue_number: newReturn.issueNumber,
        transfer_type: newReturn.transferType,
        issue_date: newReturn.issueDate,
        salesperson_id: newReturn.salespersonId,
        salesperson_code: newReturn.salespersonCode,
        salesperson_name: newReturn.salespersonName,
        notes: newReturn.notes,
        total_qty: newReturn.totalQty,
        total_value: newReturn.totalValue,
        status: newReturn.status,
        created_by: newReturn.createdBy,
        created_at: newReturn.createdAt,
      };

      const itemRows = returnItems.map((it) => ({
        id: it.id,
        issue_id: it.issueId,
        item_code: it.itemCode,
        item_name: it.itemName,
        uom: it.uom,
        qty: it.qty,
        rate: it.rate,
        amount: it.amount,
      }));

      await untypedSupabase.from("salesperson_stock_issues").insert(issRow);
      await untypedSupabase.from("salesperson_stock_issue_items").insert(itemRows);

      for (const it of returnItems) {
        // Restore company inventory
        const { data: invRows } = await untypedSupabase
          .from("inventory")
          .select("*")
          .eq("code", it.itemCode)
          .maybeSingle();

        if (invRows) {
          const invId = String(invRows["id"]);
          const onHand = Number(invRows["on_hand"] ?? 0) + it.qty;
          await untypedSupabase.from("inventory").update({ on_hand: onHand }).eq("id", invId);
          await untypedSupabase.from("stock_movements").insert({
            id: randomUUID(),
            item_id: invId,
            movement_type: "Return from Salesperson",
            quantity: it.qty,
            reference: issueNumber,
            date: movementDate,
            notes: `Returned from ${salesperson!.name} (${salesperson!.code})`,
          });
        }

        // Update salesperson balance
        const { data: existingBal } = await untypedSupabase
          .from("salesperson_stock_balances")
          .select("*")
          .eq("salesperson_id", salesperson!.id)
          .eq("item_code", it.itemCode)
          .maybeSingle();

        if (existingBal) {
          const returnedQty = Number(existingBal["returned_qty"] ?? 0) + it.qty;
          const issuedQty = Number(existingBal["issued_qty"] ?? 0);
          const soldQty = Number(existingBal["sold_qty"] ?? 0);
          const availableQty = roundMoney(issuedQty - soldQty - returnedQty);

          await untypedSupabase
            .from("salesperson_stock_balances")
            .update({
              returned_qty: returnedQty,
              available_qty: availableQty,
              updated_at: now,
            })
            .eq("id", existingBal["id"]);

          await untypedSupabase.from("salesperson_stock_ledger").insert({
            id: randomUUID(),
            salesperson_id: salesperson!.id,
            salesperson_code: salesperson!.code,
            salesperson_name: salesperson!.name,
            item_code: it.itemCode,
            item_name: it.itemName,
            movement_type: "Returned",
            reference_number: issueNumber,
            movement_date: movementDate,
            qty_change: -it.qty,
            balance_after: availableQty,
            rate: it.rate,
            notes: `Returned via ${issueNumber}`,
            created_at: now,
          });
        }
      }

      return { ok: true, issue: newReturn, cloudStockTablesReady: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to record stock return in Cloud.",
      };
    }
  }

  // Memory fallback
  mem.issues.unshift(newReturn);

  for (const it of returnItems) {
    const bal = mem.balances.find(
      (b) =>
        b.salespersonId === salesperson!.id &&
        b.itemCode.toUpperCase() === it.itemCode.toUpperCase(),
    );
    if (bal) {
      bal.returnedQty = roundMoney(bal.returnedQty + it.qty);
      bal.availableQty = roundMoney(bal.issuedQty - bal.soldQty - bal.returnedQty);
      bal.updatedAt = now;

      mem.ledger.unshift({
        id: randomUUID(),
        salespersonId: salesperson!.id,
        salespersonCode: salesperson!.code,
        salespersonName: salesperson!.name,
        itemCode: it.itemCode,
        itemName: it.itemName,
        movementType: "Returned",
        referenceNumber: issueNumber,
        movementDate: movementDate,
        qtyChange: -it.qty,
        balanceAfter: bal.availableQty,
        rate: it.rate,
        notes: `Returned via ${issueNumber} (Session Mode)`,
        createdAt: now,
      });
    }
  }

  return { ok: true, issue: newReturn, cloudStockTablesReady: false };
}

export async function getSalespersonOwnStockServer(salespersonId: string): Promise<{
  ok: boolean;
  balances: SalespersonStockBalance[];
  issues: SalespersonStockIssue[];
  ledger: SalespersonStockLedgerEntry[];
  cloudStockTablesReady: boolean;
}> {
  const cloudReady = await checkCloudStockTablesAvailable();
  if (cloudReady) {
    try {
      const [balRes, issRes, itemsRes, ledRes] = await Promise.all([
        untypedSupabase
          .from("salesperson_stock_balances")
          .select("*")
          .eq("salesperson_id", salespersonId),
        untypedSupabase
          .from("salesperson_stock_issues")
          .select("*")
          .eq("salesperson_id", salespersonId)
          .order("created_at", { ascending: false }),
        untypedSupabase.from("salesperson_stock_issue_items").select("*"),
        untypedSupabase
          .from("salesperson_stock_ledger")
          .select("*")
          .eq("salesperson_id", salespersonId)
          .order("created_at", { ascending: false }),
      ]);

      if (!balRes.error && !issRes.error && !itemsRes.error && !ledRes.error) {
        const itemsMap = new Map<string, SalespersonStockIssue["items"]>();
        for (const it of (itemsRes.data ?? []) as Record<string, unknown>[]) {
          const issId = String(it["issue_id"] ?? "");
          const list = itemsMap.get(issId) ?? [];
          list.push({
            id: String(it["id"] ?? ""),
            issueId: issId,
            itemId: String(it["item_id"] ?? ""),
            itemCode: String(it["item_code"] ?? ""),
            itemName: String(it["item_name"] ?? ""),
            uom: String(it["uom"] ?? "PCS"),
            qty: Number(it["qty"] ?? 0),
            rate: Number(it["rate"] ?? 0),
            amount: Number(it["amount"] ?? 0),
          });
          itemsMap.set(issId, list);
        }

        const balances = ((balRes.data ?? []) as Record<string, unknown>[]).map(
          mapSupabaseBalanceRow,
        );
        const issues = ((issRes.data ?? []) as Record<string, unknown>[]).map((r) =>
          mapSupabaseStockIssueRow(r, itemsMap),
        );
        const ledger = ((ledRes.data ?? []) as Record<string, unknown>[]).map(mapSupabaseLedgerRow);

        return { ok: true, balances, issues, ledger, cloudStockTablesReady: true };
      }
    } catch {
      // fallback
    }
  }

  const mem = getStockMemoryStore();
  return {
    ok: true,
    balances: mem.balances.filter((b) => b.salespersonId === salespersonId),
    issues: mem.issues.filter((i) => i.salespersonId === salespersonId),
    ledger: mem.ledger.filter((l) => l.salespersonId === salespersonId),
    cloudStockTablesReady: false,
  };
}

export async function deductSalespersonStockForSaleServer(params: {
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  invoiceNumber: string;
  invoiceDate: string;
  items: Array<{ itemCode: string; itemName: string; qty: number; rate: number }>;
}): Promise<{ ok: boolean; error?: string }> {
  const cloudReady = await checkCloudStockTablesAvailable();
  const now = new Date().toISOString();
  const dateLabel = formatErpMovementDate(params.invoiceDate);

  if (cloudReady) {
    try {
      const { data: balanceRows, error: balErr } = await untypedSupabase
        .from("salesperson_stock_balances")
        .select("*")
        .eq("salesperson_id", params.salespersonId);
      if (balErr) throw balErr;

      const balanceMap = new Map<string, Record<string, unknown>>();
      for (const r of (balanceRows ?? []) as Record<string, unknown>[]) {
        balanceMap.set(String(r["item_code"] ?? "").toUpperCase(), r);
      }

      for (const line of params.items) {
        const codeKey = line.itemCode.toUpperCase();
        const balRow = balanceMap.get(codeKey);
        if (!balRow) {
          return {
            ok: false,
            error: `Stock balance record not found for item code ${line.itemCode}.`,
          };
        }
        const avail = Number(balRow["available_qty"] ?? 0);
        if (line.qty > avail) {
          return {
            ok: false,
            error: `Insufficient stock balance for item ${line.itemName}. Available: ${avail}, Requested: ${line.qty}.`,
          };
        }
      }

      for (const line of params.items) {
        const codeKey = line.itemCode.toUpperCase();
        const balRow = balanceMap.get(codeKey)!;
        const balId = String(balRow["id"] ?? "");
        const soldQty = Number(balRow["sold_qty"] ?? 0) + line.qty;
        const issuedQty = Number(balRow["issued_qty"] ?? 0);
        const returnedQty = Number(balRow["returned_qty"] ?? 0);
        const availableQty = roundMoney(issuedQty - soldQty - returnedQty);

        const { error: updErr } = await untypedSupabase
          .from("salesperson_stock_balances")
          .update({
            sold_qty: soldQty,
            available_qty: availableQty,
            updated_at: now,
          })
          .eq("id", balId);
        if (updErr) throw updErr;

        const ledgerId = randomUUID();
        const { error: ledErr } = await untypedSupabase.from("salesperson_stock_ledger").insert({
          id: ledgerId,
          salesperson_id: params.salespersonId,
          salesperson_code: params.salespersonCode,
          salesperson_name: params.salespersonName,
          item_code: line.itemCode,
          item_name: line.itemName,
          movement_type: "Sold",
          reference_number: params.invoiceNumber,
          movement_date: dateLabel,
          qty_change: -line.qty,
          balance_after: availableQty,
          rate: line.rate,
          notes: `Sold via Invoice ${params.invoiceNumber}`,
          created_at: now,
        });
        if (ledErr) throw ledErr;
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to deduct salesperson stock for sale.",
      };
    }
  }

  // Memory fallback
  const mem = getStockMemoryStore();
  for (const line of params.items) {
    const codeKey = line.itemCode.toUpperCase();
    const bal = mem.balances.find(
      (b) => b.salespersonId === params.salespersonId && b.itemCode.toUpperCase() === codeKey,
    );
    if (!bal || bal.availableQty < line.qty) {
      return { ok: false, error: `Insufficient stock balance for item ${line.itemName}.` };
    }
    bal.soldQty = roundMoney(bal.soldQty + line.qty);
    bal.availableQty = roundMoney(bal.issuedQty - bal.soldQty - bal.returnedQty);
    bal.updatedAt = now;

    mem.ledger.unshift({
      id: randomUUID(),
      salespersonId: params.salespersonId,
      salespersonCode: params.salespersonCode,
      salespersonName: params.salespersonName,
      itemCode: line.itemCode,
      itemName: line.itemName,
      movementType: "Sold",
      referenceNumber: params.invoiceNumber,
      movementDate: dateLabel,
      qtyChange: -line.qty,
      balanceAfter: bal.availableQty,
      rate: line.rate,
      notes: `Sold via Invoice ${params.invoiceNumber} (Session Mode)`,
      createdAt: now,
    });
  }

  return { ok: true };
}

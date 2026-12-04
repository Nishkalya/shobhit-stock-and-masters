import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getAvailableStockMap, type SaleOrder } from "@/utils/sale-orders";
import { createStockIssueAdminFn, createStockReturnFn } from "@/utils/salesperson-server-fns";
import {
  roundMoney,
  validateStockIssueDraft,
  validateStockReturnDraft,
} from "@/utils/salesperson-stock";
import type {
  InventorySnapshotItem,
  SalespersonAuthSession,
  SalespersonRecord,
  SalespersonStockBalance,
  StockIssueFormLine,
} from "@/utils/salesperson-types";

type DraftRow = {
  key: string;
  itemCode: string;
  qty: string;
  rate: string;
};

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SalespersonStockTransferDialog({
  open,
  onOpenChange,
  mode,
  session,
  salespersons,
  initialSalespersonId,
  lockedSalesperson,
  inventoryItems,
  saleOrders = [],
  balances,
  clientInventoryForFallback,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "issue" | "return";
  session: SalespersonAuthSession;
  salespersons: SalespersonRecord[];
  initialSalespersonId?: string | undefined;
  lockedSalesperson?: { id: string; code: string; name: string } | undefined;
  inventoryItems: InventorySnapshotItem[];
  saleOrders?: SaleOrder[] | undefined;
  balances: SalespersonStockBalance[];
  clientInventoryForFallback: InventorySnapshotItem[];
  onSuccess: (info: { issueNumber: string; updatedLiveInventory: boolean }) => Promise<void> | void;
}) {
  const [salespersonId, setSalespersonId] = useState("");
  const [transferDate, setTransferDate] = useState(getTodayIso());
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const activeSalespersons = useMemo(
    () => salespersons.filter((sp) => sp.status === "Active"),
    [salespersons],
  );

  // Salespersons who currently hold > 0 available stock (for Admin return mode)
  const salespersonsWithStock = useMemo(() => {
    const qtyBySp = new Map<string, number>();
    for (const b of balances) {
      if (b.availableQty > 0) {
        qtyBySp.set(b.salespersonId, (qtyBySp.get(b.salespersonId) ?? 0) + b.availableQty);
      }
    }
    return salespersons.filter((sp) => (qtyBySp.get(sp.id) ?? 0) > 0);
  }, [balances, salespersons]);

  const unreservedMap = useMemo(
    () =>
      getAvailableStockMap(
        inventoryItems.map((i) => ({ code: i.code, name: i.name, onHand: i.onHand })),
        saleOrders,
      ),
    [inventoryItems, saleOrders],
  );

  const invByCode = useMemo(() => {
    const map = new Map<string, InventorySnapshotItem>();
    for (const item of inventoryItems) {
      map.set(item.code.trim().toLowerCase(), item);
    }
    return map;
  }, [inventoryItems]);

  const selectedSpBalances = useMemo(() => {
    const targetId = lockedSalesperson?.id || salespersonId;
    return balances.filter((b) => b.salespersonId === targetId && b.availableQty > 0);
  }, [balances, lockedSalesperson?.id, salespersonId]);

  const selectableItems = useMemo(() => {
    if (mode === "issue") {
      return inventoryItems.filter((item) => item.onHand > 0);
    }
    return selectedSpBalances;
  }, [inventoryItems, mode, selectedSpBalances]);

  // Reset form state whenever dialog opens
  useEffect(() => {
    if (!open) return;

    let defaultSp = lockedSalesperson?.id ?? "";
    if (!defaultSp) {
      if (mode === "issue") {
        const preferred = activeSalespersons.find((s) => s.id === initialSalespersonId);
        defaultSp = preferred?.id ?? activeSalespersons[0]?.id ?? "";
      } else {
        const preferred = salespersonsWithStock.find((s) => s.id === initialSalespersonId);
        defaultSp = preferred?.id ?? salespersonsWithStock[0]?.id ?? "";
      }
    }

    setSalespersonId(defaultSp);
    setTransferDate(getTodayIso());
    setNotes("");

    if (mode === "issue") {
      const firstInv = inventoryItems.find((i) => i.onHand > 0);
      setRows([
        {
          key: `row-${Date.now()}`,
          itemCode: firstInv?.code ?? "",
          qty: "1",
          rate: firstInv?.rate !== undefined ? String(firstInv.rate) : "0",
        },
      ]);
    } else {
      const spBals = balances.filter((b) => b.salespersonId === defaultSp && b.availableQty > 0);
      const firstBal = spBals[0];
      setRows([
        {
          key: `row-${Date.now()}`,
          itemCode: firstBal?.itemCode ?? "",
          qty: firstBal ? "1" : "",
          rate: firstBal ? String(firstBal.defaultRate) : "0",
        },
      ]);
    }
  }, [
    open,
    mode,
    lockedSalesperson?.id,
    initialSalespersonId,
    activeSalespersons,
    salespersonsWithStock,
    inventoryItems,
    balances,
  ]);

  function handleSelectSalesperson(nextId: string) {
    setSalespersonId(nextId);
    if (mode === "return") {
      const spBals = balances.filter((b) => b.salespersonId === nextId && b.availableQty > 0);
      const firstBal = spBals[0];
      setRows([
        {
          key: `row-${Date.now()}`,
          itemCode: firstBal?.itemCode ?? "",
          qty: firstBal ? "1" : "",
          rate: firstBal ? String(firstBal.defaultRate) : "0",
        },
      ]);
    }
  }

  function handleItemChange(rowKey: string, nextCode: string) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (mode === "issue") {
          const inv = invByCode.get(nextCode.trim().toLowerCase());
          return {
            ...row,
            itemCode: nextCode,
            rate: inv?.rate !== undefined ? String(inv.rate) : row.rate || "0",
          };
        }
        const bal = selectedSpBalances.find(
          (b) => b.itemCode.trim().toLowerCase() === nextCode.trim().toLowerCase(),
        );
        return {
          ...row,
          itemCode: nextCode,
          rate: bal ? String(bal.defaultRate) : "0",
          qty: bal ? String(Math.min(Math.max(1, Number(row.qty) || 1), bal.availableQty)) : "1",
        };
      }),
    );
  }

  function addRow() {
    const usedCodes = new Set(rows.map((r) => r.itemCode.trim().toLowerCase()));
    if (mode === "issue") {
      const nextItem =
        inventoryItems.find((i) => i.onHand > 0 && !usedCodes.has(i.code.trim().toLowerCase())) ??
        inventoryItems.find((i) => i.onHand > 0);
      setRows((prev) => [
        ...prev,
        {
          key: `row-${Date.now()}-${prev.length}`,
          itemCode: nextItem?.code ?? "",
          qty: "1",
          rate: nextItem?.rate !== undefined ? String(nextItem.rate) : "0",
        },
      ]);
    } else {
      const nextBal =
        selectedSpBalances.find((b) => !usedCodes.has(b.itemCode.trim().toLowerCase())) ??
        selectedSpBalances[0];
      setRows((prev) => [
        ...prev,
        {
          key: `row-${Date.now()}-${prev.length}`,
          itemCode: nextBal?.itemCode ?? "",
          qty: "1",
          rate: nextBal ? String(nextBal.defaultRate) : "0",
        },
      ]);
    }
  }

  function removeRow(rowKey: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== rowKey) : prev));
  }

  const computedSummary = useMemo(() => {
    let totalQty = 0;
    let totalValue = 0;
    for (const row of rows) {
      const qty = Math.max(0, Number(row.qty) || 0);
      const rate = Math.max(0, Number(row.rate) || 0);
      totalQty += qty;
      totalValue = roundMoney(totalValue + qty * rate);
    }
    return { totalQty, totalValue };
  }, [rows]);

  const effectiveSpId = lockedSalesperson?.id || salespersonId;
  const targetSalespersonRecord: SalespersonRecord | undefined = useMemo(() => {
    if (lockedSalesperson) {
      const match = salespersons.find((s) => s.id === lockedSalesperson.id);
      if (match) return match;
      return {
        id: lockedSalesperson.id,
        code: lockedSalesperson.code,
        name: lockedSalesperson.name,
        mobile: "",
        loginId: "",
        address: "",
        status: "Active",
        createdAt: "",
        updatedAt: "",
        createdBy: "Admin",
      };
    }
    return salespersons.find((s) => s.id === effectiveSpId);
  }, [effectiveSpId, lockedSalesperson, salespersons]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const lines: StockIssueFormLine[] = rows.map((row) => {
      const inv = invByCode.get(row.itemCode.trim().toLowerCase());
      const bal = selectedSpBalances.find(
        (b) => b.itemCode.trim().toLowerCase() === row.itemCode.trim().toLowerCase(),
      );
      return {
        itemId: inv?.id ?? "",
        itemCode: inv?.code ?? bal?.itemCode ?? row.itemCode,
        itemName: inv?.name ?? bal?.itemName ?? row.itemCode,
        uom: inv?.uom ?? bal?.uom ?? "PCS",
        qty: Number(row.qty),
        rate: Number(row.rate),
      };
    });

    const inputPayload = {
      salespersonId: effectiveSpId,
      issueDate: transferDate,
      notes,
      items: lines,
    };

    // Immediate client pre-validation before hitting server
    if (mode === "issue") {
      const check = validateStockIssueDraft(inputPayload, {
        salesperson: targetSalespersonRecord,
        inventoryItems,
      });
      if (!check.ok) {
        toast.error(check.error);
        return;
      }
    } else {
      const check = validateStockReturnDraft(inputPayload, {
        salesperson: targetSalespersonRecord,
        balances,
        requireActiveSalesperson: session.role === "salesperson",
      });
      if (!check.ok) {
        toast.error(check.error);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "issue") {
        const res = await createStockIssueAdminFn({
          data: {
            token: session.token,
            issue: inputPayload,
            clientInventory: clientInventoryForFallback,
          },
          headers: { "x-sales-auth": `Bearer ${session.token}` },
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(
          `Issued ${res.issue.totalQty} unit(s) via ${res.issue.issueNumber} to ${res.issue.salespersonName}.`,
        );
        onOpenChange(false);
        await onSuccess({
          issueNumber: res.issue.issueNumber,
          updatedLiveInventory: res.deductedLiveInventory,
        });
      } else {
        const res = await createStockReturnFn({
          data: {
            token: session.token,
            issue: inputPayload,
            clientInventory: clientInventoryForFallback,
          },
          headers: { "x-sales-auth": `Bearer ${session.token}` },
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(
          `Returned ${res.issue.totalQty} unit(s) via ${res.issue.issueNumber} to Company Inventory.`,
        );
        onOpenChange(false);
        await onSuccess({
          issueNumber: res.issue.issueNumber,
          updatedLiveInventory: res.updatedLiveInventory,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stock transfer failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const isIssue = mode === "issue";
  const spList = isIssue ? activeSalespersons : salespersonsWithStock;
  const hasValidSalesperson = Boolean(lockedSalesperson?.id) || spList.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[740px] max-h-[calc(100vh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isIssue ? (
              <ArrowUpRight className="size-5 text-primary" aria-hidden="true" />
            ) : (
              <ArrowDownLeft className="size-5 text-amber-600" aria-hidden="true" />
            )}
            {isIssue ? "Issue Stock to Salesperson" : "Return Stock to Company Inventory"}
          </DialogTitle>
          <DialogDescription>
            {isIssue
              ? "Transfer items from Company Inventory to an Active salesperson. Slip number (ISS-XXXX) generates automatically."
              : "Return unsold stock back to Company Inventory. Slip number (RET-XXXX) generates automatically."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Header fields */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sp-transfer-person" className="text-xs font-medium text-foreground">
                Salesperson *
              </label>
              {lockedSalesperson ? (
                <Input
                  id="sp-transfer-person"
                  value={`${lockedSalesperson.code} · ${lockedSalesperson.name}`}
                  readOnly
                  className="bg-muted/40 font-medium"
                />
              ) : (
                <Select value={salespersonId} onValueChange={handleSelectSalesperson}>
                  <SelectTrigger id="sp-transfer-person" aria-label="Select Salesperson">
                    <SelectValue
                      placeholder={
                        isIssue ? "Select Active Salesperson" : "Select Salesperson holding stock"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {spList.map((sp) => (
                      <SelectItem key={sp.id} value={sp.id}>
                        {sp.code} · {sp.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {!lockedSalesperson &&
                isIssue &&
                salespersons.some((s) => s.status === "Inactive") && (
                  <p className="text-[11px] text-muted-foreground">
                    Inactive salespersons cannot receive stock and are excluded.
                  </p>
                )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sp-transfer-date" className="text-xs font-medium text-foreground">
                {isIssue ? "Issue Date *" : "Return Date *"}
              </label>
              <Input
                id="sp-transfer-date"
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Item Rows */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">
                {isIssue ? "Items to Issue" : "Items to Return"}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRow}
                disabled={selectableItems.length === 0}
                className="h-8 text-xs cursor-pointer"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add Item
              </Button>
            </div>

            {selectableItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                {isIssue
                  ? "No items in Company Inventory currently have positive stock on hand."
                  : "No available stock balance found on this salesperson's account to return."}
              </div>
            ) : (
              <div className="space-y-2.5">
                {rows.map((row, idx) => {
                  const inv = invByCode.get(row.itemCode.trim().toLowerCase());
                  const bal = selectedSpBalances.find(
                    (b) => b.itemCode.trim().toLowerCase() === row.itemCode.trim().toLowerCase(),
                  );
                  const maxQty = isIssue ? (inv?.onHand ?? 0) : (bal?.availableQty ?? 0);
                  const unreserved = inv
                    ? (unreservedMap.get(inv.code.trim().toLowerCase()) ?? inv.onHand)
                    : 0;
                  const reservedBySo = inv ? Math.max(0, inv.onHand - unreserved) : 0;
                  const uomLabel = inv?.uom ?? bal?.uom ?? "PCS";
                  const qtyNum = Math.max(0, Number(row.qty) || 0);
                  const rateNum = Math.max(0, Number(row.rate) || 0);
                  const lineAmount = roundMoney(qtyNum * rateNum);

                  return (
                    <div
                      key={row.key}
                      className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5"
                    >
                      <div className="grid gap-2.5 sm:grid-cols-12 sm:items-end">
                        <div className="space-y-1 sm:col-span-5">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            Item #{idx + 1}
                          </label>
                          <Select
                            value={row.itemCode}
                            onValueChange={(val) => handleItemChange(row.key, val)}
                          >
                            <SelectTrigger
                              aria-label={`Select item row ${idx + 1}`}
                              className="bg-background"
                            >
                              <SelectValue placeholder="Choose item" />
                            </SelectTrigger>
                            <SelectContent>
                              {isIssue
                                ? inventoryItems
                                    .filter((i) => i.onHand > 0)
                                    .map((i) => (
                                      <SelectItem key={i.code} value={i.code}>
                                        {i.code} · {i.name} ({i.onHand} {i.uom || "PCS"})
                                      </SelectItem>
                                    ))
                                : selectedSpBalances.map((b) => (
                                    <SelectItem key={b.itemCode} value={b.itemCode}>
                                      {b.itemCode} · {b.itemName} (Avail: {b.availableQty} {b.uom})
                                    </SelectItem>
                                  ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            Qty ({uomLabel})
                          </label>
                          <Input
                            type="number"
                            min={0.01}
                            max={maxQty > 0 ? maxQty : undefined}
                            step="any"
                            value={row.qty}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, qty: e.target.value } : r,
                                ),
                              )
                            }
                            className="bg-background font-mono"
                            aria-label={`Quantity row ${idx + 1}`}
                            required
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            Rate (₹)
                          </label>
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={row.rate}
                            readOnly={!isIssue}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, rate: e.target.value } : r,
                                ),
                              )
                            }
                            className={`font-mono ${!isIssue ? "bg-muted/40" : "bg-background"}`}
                            aria-label={`Rate row ${idx + 1}`}
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <p className="text-[11px] font-medium text-muted-foreground">Amount</p>
                          <p className="h-9 flex items-center font-mono text-xs font-semibold text-foreground">
                            ₹{lineAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </p>
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={rows.length <= 1}
                            onClick={() => removeRow(row.key)}
                            aria-label={`Remove item row ${idx + 1}`}
                            className="h-9 w-9 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {row.itemCode && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                          {isIssue ? (
                            <>
                              <span>
                                Company On-Hand:{" "}
                                <strong className="font-mono text-foreground">{maxQty}</strong>{" "}
                                {uomLabel}
                              </span>
                              {reservedBySo > 0 && (
                                <span className="text-amber-700">
                                  ({reservedBySo} reserved in open Sale Orders · {unreserved}{" "}
                                  unreserved)
                                </span>
                              )}
                            </>
                          ) : (
                            <span>
                              Held by Salesperson:{" "}
                              <strong className="font-mono text-foreground">{maxQty}</strong>{" "}
                              {uomLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label htmlFor="sp-transfer-notes" className="text-xs font-medium text-foreground">
              Notes / Beat Reference (Optional)
            </label>
            <Input
              id="sp-transfer-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isIssue
                  ? "e.g. Morning market dispatch - Van 2"
                  : "e.g. Unsold balance returned at end of day"
              }
            />
          </div>

          <DialogFooter className="flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-muted-foreground">Total Qty: </span>
                <strong className="font-mono text-foreground">{computedSummary.totalQty}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Total Value: </span>
                <strong className="font-mono text-foreground">
                  ₹
                  {computedSummary.totalValue.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting || !hasValidSalesperson || selectableItems.length === 0}
                className="cursor-pointer"
              >
                {submitting
                  ? "Processing..."
                  : isIssue
                    ? "Confirm Stock Issue"
                    : "Confirm Stock Return"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

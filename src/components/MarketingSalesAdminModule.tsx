import { useState, useMemo, useEffect, type FormEvent } from "react";
import {
  Users,
  Boxes,
  Receipt,
  Wallet,
  AlertCircle,
  Plus,
  Search,
  Eye,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { erpUsersFetch } from "@/integrations/supabase/erp-users-api";
import { useUserAuth } from "@/components/LoginAuthGate";
import {
  loadStoredStockAllocations,
  persistStockAllocations,
  loadStoredMarketingInvoices,
  loadStoredMarketingPayments,
  wipeAllErpData,
  type StockAllocationRecord,
  type MarketingInvoiceRecord,
  type MarketingPaymentRecord,
} from "@/utils/marketing-sales";

export type InventoryItemLike = {
  id: string;
  code: string;
  name: string;
  onHand: number;
};

export function MarketingSalesAdminModule({
  inventoryRecords,
  onUpdateInventory,
}: {
  inventoryRecords: InventoryItemLike[];
  onUpdateInventory: (updated: InventoryItemLike[]) => void;
}) {
  const { token } = useUserAuth();
  const [allocations, setAllocations] = useState<StockAllocationRecord[]>(() =>
    loadStoredStockAllocations(),
  );
  const [invoices] = useState<MarketingInvoiceRecord[]>(() => loadStoredMarketingInvoices());
  const [payments] = useState<MarketingPaymentRecord[]>(() => loadStoredMarketingPayments());

  const [searchQuery, setSearchQuery] = useState("");
  const [issueStockOpen, setIssueStockOpen] = useState(false);
  const [selectedEmployeeDetail, setSelectedEmployeeDetail] = useState<{
    employeeId: string;
    employeeName: string;
    employeeUserId: string;
  } | null>(null);

  // Issue Stock Form state
  const [targetEmployeeId, setTargetEmployeeId] = useState("");
  const [targetItemCode, setTargetItemCode] = useState("");
  const [issueQty, setIssueQty] = useState("10");

  // Fetch active users from User Management API (/api/users)
  const [apiUsers, setApiUsers] = useState<
    Array<{ id: string; fullName: string; userId: string; role: string; status: string }>
  >([]);

  useEffect(() => {
    async function fetchUsers() {
      if (!token) return;
      try {
        const res = await erpUsersFetch("/users", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            users?: Array<{
              id: string;
              fullName: string;
              userId: string;
              role: string;
              status: string;
            }>;
          };
          if (data.users) {
            setApiUsers(data.users);
          }
        }
      } catch {
        // Fallback to local storage
      }
    }
    void fetchUsers();
  }, [token]);

  // Fallback to localStorage users if apiUsers is empty
  const allUsers = useMemo(() => {
    if (apiUsers.length > 0) return apiUsers;
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("ssa_erp_users_v1");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [apiUsers]);

  // Filter active employees for stock issuance dropdown
  const activeEmployees = useMemo(() => {
    const list = allUsers.filter((u) => u.status !== "Locked");
    if (list.length === 0) {
      return [
        {
          id: "usr-salesperson-direct",
          fullName: "Salesperson Representative",
          userId: "salesperson",
          role: "Salesperson",
        },
      ];
    }
    return list;
  }, [allUsers]);

  // Employee Directory mapping ID -> { name, userId }
  const employeeDirectory = useMemo(() => {
    const map = new Map<string, { employeeName: string; employeeUserId: string }>();
    for (const u of allUsers) {
      map.set(u.id, { employeeName: u.fullName, employeeUserId: u.userId });
    }
    // Also include any from allocations or invoices in case user was removed
    for (const a of allocations) {
      if (!map.has(a.employeeId)) {
        map.set(a.employeeId, { employeeName: a.employeeName, employeeUserId: a.employeeId });
      }
    }
    for (const i of invoices) {
      if (!map.has(i.employeeId)) {
        map.set(i.employeeId, { employeeName: i.employeeName, employeeUserId: i.employeeId });
      }
    }
    return map;
  }, [allUsers, allocations, invoices]);

  // Compute breakdown per employee
  const employeeBreakdown = useMemo(() => {
    const uniqueEmpIds = Array.from(
      new Set([...allocations.map((a) => a.employeeId), ...invoices.map((i) => i.employeeId)]),
    );

    // If no allocations/invoices yet, show active users from User Management
    for (const u of activeEmployees) {
      if (!uniqueEmpIds.includes(u.id)) {
        uniqueEmpIds.push(u.id);
      }
    }

    return uniqueEmpIds.map((empId) => {
      const empMeta = employeeDirectory.get(empId) || {
        employeeName: "Unknown Employee",
        employeeUserId: empId,
      };
      const empAllocations = allocations.filter((a) => a.employeeId === empId);
      const empInvoices = invoices.filter((i) => i.employeeId === empId);

      const totalIssued = empAllocations.reduce((sum, a) => sum + a.issuedQty, 0);
      const remainingStock = empAllocations.reduce((sum, a) => sum + a.remainingQty, 0);
      const totalSales = empInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
      const totalCollected = empInvoices.reduce((sum, i) => {
        const invPay = payments.filter((p) => p.invoiceId === i.id);
        return sum + invPay.reduce((s, p) => s + p.amount, 0);
      }, 0);
      const pendingDues = Math.max(0, totalSales - totalCollected);

      return {
        employeeId: empId,
        employeeName: empMeta.employeeName,
        employeeUserId: empMeta.employeeUserId,
        totalIssued,
        remainingStock,
        invoiceCount: empInvoices.length,
        totalSales,
        totalCollected,
        pendingDues,
        allocations: empAllocations,
        invoices: empInvoices,
      };
    });
  }, [allocations, invoices, payments, employeeDirectory, activeEmployees]);

  const filteredEmployees = useMemo(() => {
    if (!searchQuery.trim()) return employeeBreakdown;
    const q = searchQuery.toLowerCase();
    return employeeBreakdown.filter(
      (e) => e.employeeName.toLowerCase().includes(q) || e.employeeUserId.toLowerCase().includes(q),
    );
  }, [employeeBreakdown, searchQuery]);

  // Overall totals across all employees
  const grandTotalIssued = useMemo(
    () => employeeBreakdown.reduce((s, e) => s + e.totalIssued, 0),
    [employeeBreakdown],
  );
  const grandRemainingStock = useMemo(
    () => employeeBreakdown.reduce((s, e) => s + e.remainingStock, 0),
    [employeeBreakdown],
  );
  const grandTotalSales = useMemo(
    () => employeeBreakdown.reduce((s, e) => s + e.totalSales, 0),
    [employeeBreakdown],
  );
  const grandTotalCollected = useMemo(
    () => employeeBreakdown.reduce((s, e) => s + e.totalCollected, 0),
    [employeeBreakdown],
  );
  const grandPendingDues = useMemo(
    () => employeeBreakdown.reduce((s, e) => s + e.pendingDues, 0),
    [employeeBreakdown],
  );

  function formatInr(amount: number): string {
    const safe = Number.isFinite(amount) ? amount : 0;
    return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // Selected item availability in main inventory
  const selectedMainItem = useMemo(() => {
    return inventoryRecords.find((it) => it.code === targetItemCode);
  }, [inventoryRecords, targetItemCode]);

  const availableMainStock = selectedMainItem?.onHand ?? 0;
  const parsedIssueQty = parseInt(issueQty, 10) || 0;
  const isIssueQtyValid = parsedIssueQty > 0 && parsedIssueQty <= availableMainStock;

  function handleIssueStock(e: FormEvent) {
    e.preventDefault();
    if (!targetEmployeeId || !targetItemCode) {
      toast.error("Select an Employee and an Item.");
      return;
    }
    if (parsedIssueQty <= 0) {
      toast.error("Enter a valid quantity greater than 0.");
      return;
    }
    if (parsedIssueQty > availableMainStock) {
      toast.error("Insufficient stock available in main inventory.");
      return;
    }

    const selectedEmp = allUsers.find((u) => u.id === targetEmployeeId);
    const empName = selectedEmp?.fullName || "Salesperson";
    const itemName = selectedMainItem?.name || targetItemCode;

    // 1. Deduct from main ERP Inventory
    const updatedInventory = inventoryRecords.map((it) => {
      if (it.code === targetItemCode) {
        return {
          ...it,
          onHand: Math.max(0, it.onHand - parsedIssueQty),
        };
      }
      return it;
    });
    onUpdateInventory(updatedInventory);

    // 2. Add to employee stock allocation
    const existingIndex = allocations.findIndex(
      (a) => a.employeeId === targetEmployeeId && a.itemCode === targetItemCode,
    );

    let nextAllocations = [...allocations];
    if (existingIndex >= 0) {
      const cur = nextAllocations[existingIndex]!;
      nextAllocations[existingIndex] = {
        ...cur,
        issuedQty: cur.issuedQty + parsedIssueQty,
        remainingQty: cur.remainingQty + parsedIssueQty,
      };
    } else {
      const newAlloc: StockAllocationRecord = {
        id: `alloc-${Date.now()}`,
        employeeId: targetEmployeeId,
        employeeName: empName,
        itemCode: targetItemCode,
        itemName,
        issuedQty: parsedIssueQty,
        remainingQty: parsedIssueQty,
        date: new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
      };
      nextAllocations = [newAlloc, ...nextAllocations];
    }

    setAllocations(nextAllocations);
    persistStockAllocations(nextAllocations);

    setIssueStockOpen(false);
    setTargetItemCode("");
    setIssueQty("10");
    toast.success(
      `Successfully issued ${parsedIssueQty} units of ${itemName} to ${empName} (${selectedEmp?.userId || targetEmployeeId}) and deducted from main inventory.`,
    );
  }

  function handleEraseAllData() {
    if (
      window.confirm(
        "Are you sure you want to permanently erase ALL data, history, transactions, and payments? Factorizing this application cannot be undone.",
      )
    ) {
      wipeAllErpData();
      toast.success("All data permanently erased. Reloading application...");
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border bg-card p-5 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800 ring-1 ring-inset ring-slate-600/20">
              Admin Workspace
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground mt-1">
            Marketing Sales Admin Dashboard
          </h1>
          <p className="text-xs text-muted-foreground">
            Centralized real-time oversight of all field sales employees, main inventory stock
            validation, and collection performance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="destructive"
            onClick={handleEraseAllData}
            className="h-9 text-xs font-semibold cursor-pointer"
          >
            Erase All Data (Factorize)
          </Button>
          <Button
            onClick={() => setIssueStockOpen(true)}
            className="h-9 gap-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer text-xs"
          >
            <Plus className="size-4" aria-hidden="true" />
            Stock Issue to Employee
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-indigo-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Issued</span>
            <Boxes className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{grandTotalIssued}</div>
          <p className="mt-1 text-[11px] text-muted-foreground">Units assigned across team</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Remaining Stock</span>
            <Boxes className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{grandRemainingStock}</div>
          <p className="mt-1 text-[11px] text-muted-foreground">In field hands</p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-blue-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Sales</span>
            <Receipt className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(grandTotalSales)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">All salesperson invoices</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/50 via-card to-card p-4 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Collected</span>
            <Wallet className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(grandTotalCollected)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Realized payments</p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/50 via-card to-card p-4 shadow-2xs sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-rose-700">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Total Pending Dues
            </span>
            <AlertCircle className="size-4 opacity-80" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {formatInr(grandPendingDues)}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Outstanding balances</p>
        </div>
      </div>

      {/* Employees Summary Table */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Marketing Sales Team Performance
            </h2>
            <p className="text-xs text-muted-foreground">
              Click any employee row to inspect their detailed workflow, issued stock, and invoice
              history.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              type="search"
              placeholder="Search employee by name or user ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-9 text-xs bg-background"
            />
          </div>
        </div>

        {filteredEmployees.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
            No sales employees found or no stock issued yet. Click "Stock Issue to Employee" to
            assign stock.
          </div>
        ) : (
          <div className="rounded-xl border border-border overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-muted/60 border-b font-bold text-muted-foreground">
                  <th className="p-3">Employee Name & User ID</th>
                  <th className="p-3 text-center">Stock Issued</th>
                  <th className="p-3 text-center">Remaining Stock</th>
                  <th className="p-3 text-right">Total Sales</th>
                  <th className="p-3 text-right">Collected</th>
                  <th className="p-3 text-right">Pending Dues</th>
                  <th className="p-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => (
                  <tr
                    key={emp.employeeId}
                    onClick={() =>
                      setSelectedEmployeeDetail({
                        employeeId: emp.employeeId,
                        employeeName: emp.employeeName,
                        employeeUserId: emp.employeeUserId,
                      })
                    }
                    className="border-b hover:bg-muted/30 cursor-pointer transition-colors"
                  >
                    <td className="p-3">
                      <div className="font-semibold text-foreground">{emp.employeeName}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">
                        ID: {emp.employeeUserId}
                      </div>
                    </td>
                    <td className="p-3 text-center font-medium">{emp.totalIssued}</td>
                    <td className="p-3 text-center font-bold text-emerald-700">
                      {emp.remainingStock}
                    </td>
                    <td className="p-3 text-right font-mono font-medium">
                      {formatInr(emp.totalSales)}
                    </td>
                    <td className="p-3 text-right font-mono text-emerald-600 font-medium">
                      {formatInr(emp.totalCollected)}
                    </td>
                    <td className="p-3 text-right font-mono text-rose-600 font-bold">
                      {formatInr(emp.pendingDues)}
                    </td>
                    <td className="p-3 text-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEmployeeDetail({
                            employeeId: emp.employeeId,
                            employeeName: emp.employeeName,
                            employeeUserId: emp.employeeUserId,
                          });
                        }}
                        className="h-7 text-xs gap-1 text-primary hover:text-primary"
                      >
                        <Eye className="size-3.5" /> Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Issue Modal with Main Inventory Validation */}
      <Dialog open={issueStockOpen} onOpenChange={setIssueStockOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Stock to Sales Employee</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleIssueStock} className="space-y-4 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Select Sales Employee *</label>
              <Select value={targetEmployeeId} onValueChange={(val) => setTargetEmployeeId(val)}>
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder="Choose active employee" />
                </SelectTrigger>
                <SelectContent>
                  {activeEmployees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.userId} — {emp.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Select Item (Main ERP Inventory) *</label>
              <Select value={targetItemCode} onValueChange={(val) => setTargetItemCode(val)}>
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder="Choose inventory item" />
                </SelectTrigger>
                <SelectContent>
                  {inventoryRecords.map((it) => (
                    <SelectItem key={it.id} value={it.code}>
                      {it.name} ({it.code}) — Available: {it.onHand}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold">Quantity to Issue *</span>
                {targetItemCode && (
                  <span className="text-muted-foreground font-mono">
                    Main Stock Available:{" "}
                    <strong className="text-foreground">{availableMainStock}</strong>
                  </span>
                )}
              </div>
              <Input
                type="number"
                min="1"
                max={availableMainStock > 0 ? availableMainStock : 1}
                value={issueQty}
                onChange={(e) => setIssueQty(e.target.value)}
                className="h-9 text-xs"
                required
              />
              {targetItemCode && !isIssueQtyValid && (
                <div
                  role="alert"
                  className="flex items-center gap-1.5 mt-1 text-[11px] font-semibold text-rose-600"
                >
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span>
                    {availableMainStock <= 0
                      ? "Insufficient stock available in main inventory (0 on hand)."
                      : `Quantity exceeds available stock (${availableMainStock}).`}
                  </span>
                </div>
              )}
            </div>

            <DialogFooter className="pt-3">
              <Button type="button" variant="outline" onClick={() => setIssueStockOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!isIssueQtyValid || !targetEmployeeId || !targetItemCode}
                className="bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
              >
                Issue Stock & Deduct from Main Inventory
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Employee Drill-Down Detail Modal */}
      {selectedEmployeeDetail && (
        <Dialog
          open={Boolean(selectedEmployeeDetail)}
          onOpenChange={() => setSelectedEmployeeDetail(null)}
        >
          <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Users className="size-5 text-slate-700" />
                Employee Workflow & Invoices: {selectedEmployeeDetail.employeeName} (
                {selectedEmployeeDetail.employeeUserId})
              </DialogTitle>
            </DialogHeader>

            {(() => {
              const empData = employeeBreakdown.find(
                (e) => e.employeeId === selectedEmployeeDetail.employeeId,
              );
              if (!empData)
                return (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    No data found for this employee.
                  </div>
                );

              return (
                <div className="space-y-6 pt-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl border bg-muted/30">
                      <div className="text-[10px] text-muted-foreground font-semibold">
                        Stock Issued
                      </div>
                      <div className="text-lg font-bold">{empData.totalIssued}</div>
                    </div>
                    <div className="p-3 rounded-xl border bg-muted/30">
                      <div className="text-[10px] text-muted-foreground font-semibold">
                        Remaining Stock
                      </div>
                      <div className="text-lg font-bold text-emerald-700">
                        {empData.remainingStock}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border bg-muted/30">
                      <div className="text-[10px] text-muted-foreground font-semibold">
                        Total Sales
                      </div>
                      <div className="text-lg font-bold">{formatInr(empData.totalSales)}</div>
                    </div>
                    <div className="p-3 rounded-xl border bg-muted/30">
                      <div className="text-[10px] text-muted-foreground font-semibold">
                        Pending Dues
                      </div>
                      <div className="text-lg font-bold text-rose-600">
                        {formatInr(empData.pendingDues)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Assigned Stock Allocations (Issued To: {empData.employeeName} [
                      {empData.employeeUserId}])
                    </h3>
                    {empData.allocations.length === 0 ? (
                      <div className="text-xs text-muted-foreground">
                        No stock allocations assigned to {empData.employeeName} yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {empData.allocations.map((alloc) => (
                          <div
                            key={alloc.id}
                            className="flex items-center justify-between p-2.5 rounded-lg border bg-background text-xs"
                          >
                            <div>
                              <span className="font-semibold">{alloc.itemName}</span> (
                              {alloc.itemCode})
                            </div>
                            <div className="text-right">
                              Remaining:{" "}
                              <span className="font-bold text-emerald-700">
                                {alloc.remainingQty}
                              </span>{" "}
                              / Issued: {alloc.issuedQty} (Date: {alloc.date})
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Customer Invoices Generated
                    </h3>
                    {empData.invoices.length === 0 ? (
                      <div className="text-xs text-muted-foreground">
                        No invoices generated by {empData.employeeName} yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {empData.invoices.map((inv) => {
                          const invPayments = payments.filter((p) => p.invoiceId === inv.id);
                          const paidTotal = invPayments.reduce((s, p) => s + p.amount, 0);
                          const isFullyPaid = paidTotal >= inv.grandTotal;
                          return (
                            <div
                              key={inv.id}
                              className="p-3 rounded-xl border bg-background text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold">{inv.invoiceNumber}</span>
                                <span className="font-semibold text-foreground">
                                  {formatInr(inv.grandTotal)}
                                </span>
                              </div>
                              <div className="text-muted-foreground">
                                Party: {inv.partyName} | Date: {inv.createdAt} | Employee:{" "}
                                {empData.employeeName} ({empData.employeeUserId})
                              </div>
                              <div className="flex items-center justify-between pt-1 border-t text-[11px]">
                                <span
                                  className={
                                    isFullyPaid
                                      ? "text-emerald-700 font-semibold flex items-center gap-1"
                                      : "text-amber-700 font-semibold flex items-center gap-1"
                                  }
                                >
                                  <CheckCircle2 className="size-3" />
                                  Paid: {formatInr(paidTotal)}{" "}
                                  {isFullyPaid ? "(Fully Paid)" : "(Pending)"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

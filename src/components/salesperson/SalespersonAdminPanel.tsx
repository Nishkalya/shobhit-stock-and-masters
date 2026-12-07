import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  History,
  IndianRupee,
  LogOut,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Power,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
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
import type { SaleOrder } from "@/utils/sale-orders";
import {
  filterStockIssues,
  roundMoney,
  summarizeSalespersonStockTotals,
} from "@/utils/salesperson-stock";
import {
  downloadSalespersonInvoicePdf,
  printSalespersonInvoice,
} from "@/utils/salesperson-invoice-pdf";
import {
  filterSalespersons,
  SALESPERSON_MODULE_SQL,
  summarizeSalespersonMasterStats,
  type InventorySnapshotItem,
  type SalespersonAuditLogEntry,
  type SalespersonAuthSession,
  type SalespersonInvoice,
  type SalespersonPayment,
  type SalespersonRecord,
  type SalespersonStatus,
  type SalespersonStockBalance,
  type SalespersonStockIssue,
  type SalespersonStockLedgerEntry,
  type StockTransferType,
} from "@/utils/salesperson-types";
import {
  createSalespersonAdminFn,
  recheckSalespersonCloudTablesFn,
  toggleSalespersonStatusAdminFn,
  updateSalespersonAdminFn,
} from "@/utils/salesperson-server-fns";
import { SalespersonStockTransferDialog } from "./SalespersonStockTransferDialog";

export function SalespersonAdminPanel({
  session,
  salespersons,
  auditLogs,
  cloudTablesReady,
  cloudStockTablesReady,
  inventoryItems,
  saleOrders,
  stockIssues,
  stockBalances,
  stockLedger,
  invoices = [],
  payments = [],
  clientInventoryForFallback,
  projectRef,
  loading,
  activeTab,
  onTabChange,
  onReload,
  onStockMutated,
  onSignOut,
}: {
  session: SalespersonAuthSession;
  salespersons: SalespersonRecord[];
  auditLogs: SalespersonAuditLogEntry[];
  cloudTablesReady: boolean;
  cloudStockTablesReady: boolean;
  inventoryItems: InventorySnapshotItem[];
  saleOrders: SaleOrder[];
  stockIssues: SalespersonStockIssue[];
  stockBalances: SalespersonStockBalance[];
  stockLedger: SalespersonStockLedgerEntry[];
  invoices?: SalespersonInvoice[];
  payments?: SalespersonPayment[];
  clientInventoryForFallback: InventorySnapshotItem[];
  projectRef: string;
  loading: boolean;
  activeTab?: "dashboard" | "stock" | "invoices" | "payments" | undefined;
  onTabChange?: ((tab: "dashboard" | "stock" | "invoices" | "payments") => void) | undefined;
  onReload: () => Promise<void>;
  onStockMutated: (info: { updatedLiveInventory: boolean }) => Promise<void>;
  onSignOut: () => void;
}) {
  const [localAdminTab, setLocalAdminTab] = useState<
    "dashboard" | "stock" | "invoices" | "payments"
  >("dashboard");
  const currentTab = activeTab ?? localAdminTab;
  const setCurrentTab = (next: "dashboard" | "stock" | "invoices" | "payments") => {
    setLocalAdminTab(next);
    onTabChange?.(next);
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | SalespersonStatus>("All");
  const [copiedSql, setCopiedSql] = useState(false);
  const [recheckingCloud, setRecheckingCloud] = useState(false);

  // Sales & Invoices Tab state
  const [salesSearch, setSalesSearch] = useState("");
  const [salesSpFilter, setSalesSpFilter] = useState<string>("All");
  const [salesStatusFilter, setSalesStatusFilter] = useState<"All" | "Paid" | "Partial" | "Unpaid">(
    "All",
  );

  // Stock Issue & Ledger Tab state
  const [stockSearch, setStockSearch] = useState("");
  const [stockTypeFilter, setStockTypeFilter] = useState<"All" | StockTransferType>("All");
  const [stockSpFilter, setStockSpFilter] = useState<string>("All");
  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(null);

  // Stock Transfer Dialog
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferMode, setTransferMode] = useState<"issue" | "return">("issue");
  const [transferInitialSpId, setTransferInitialSpId] = useState<string | undefined>(undefined);

  // Add/Edit Salesperson Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SalespersonRecord | null>(null);
  const [formName, setFormName] = useState("");
  const [formMobile, setFormMobile] = useState("");
  const [formLoginId, setFormLoginId] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formAddress, setFormAddress] = useState("");
  const [formStatus, setFormStatus] = useState<SalespersonStatus>("Active");
  const [savingForm, setSavingForm] = useState(false);

  // View Details Modal
  const [viewingRecord, setViewingRecord] = useState<SalespersonRecord | null>(null);
  const [detailTab, setDetailTab] = useState<"profile" | "stock" | "sales" | "payments">("profile");

  // Audit Log Modal
  const [auditOpen, setAuditOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const stats = useMemo(() => summarizeSalespersonMasterStats(salespersons), [salespersons]);
  const filtered = useMemo(
    () => filterSalespersons(salespersons, { searchQuery, statusFilter }),
    [salespersons, searchQuery, statusFilter],
  );

  const stockTotalsBySp = useMemo(
    () => summarizeSalespersonStockTotals(stockBalances),
    [stockBalances],
  );

  const overallStockStats = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    for (const row of stockTotalsBySp.values()) {
      totalUnits += row.availableQty;
      totalValue = roundMoney(totalValue + row.stockValue);
    }
    return { totalUnits, totalValue };
  }, [stockTotalsBySp]);

  const filteredIssues = useMemo(
    () =>
      filterStockIssues(stockIssues, {
        salespersonId: stockSpFilter,
        transferType: stockTypeFilter,
        searchQuery: stockSearch,
      }),
    [stockIssues, stockSpFilter, stockTypeFilter, stockSearch],
  );

  const filteredLedger = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return stockLedger.filter((entry) => {
      if (stockSpFilter !== "All" && entry.salespersonId !== stockSpFilter) return false;
      if (!q) return true;
      return (
        entry.referenceNumber.toLowerCase().includes(q) ||
        entry.salespersonName.toLowerCase().includes(q) ||
        entry.salespersonCode.toLowerCase().includes(q) ||
        entry.itemCode.toLowerCase().includes(q) ||
        entry.itemName.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q)
      );
    });
  }, [stockLedger, stockSpFilter, stockSearch]);

  const salespersonMetrics = useMemo(() => {
    const map = new Map<
      string,
      { totalSales: number; totalReceived: number; balanceDue: number; invoiceCount: number }
    >();
    for (const inv of invoices) {
      const prev = map.get(inv.salespersonId) ?? {
        totalSales: 0,
        totalReceived: 0,
        balanceDue: 0,
        invoiceCount: 0,
      };
      map.set(inv.salespersonId, {
        totalSales: roundMoney(prev.totalSales + inv.grandTotal),
        totalReceived: roundMoney(prev.totalReceived + inv.receivedAmount),
        balanceDue: roundMoney(prev.balanceDue + inv.balanceDue),
        invoiceCount: prev.invoiceCount + 1,
      });
    }
    return map;
  }, [invoices]);

  const overallSalesStats = useMemo(() => {
    let totalSales = 0;
    let totalReceived = 0;
    let totalDue = 0;
    for (const inv of invoices) {
      totalSales = roundMoney(totalSales + inv.grandTotal);
      totalReceived = roundMoney(totalReceived + inv.receivedAmount);
      totalDue = roundMoney(totalDue + inv.balanceDue);
    }
    return {
      totalSales,
      totalReceived,
      totalDue,
      count: invoices.length,
      paymentCount: payments.length,
    };
  }, [invoices, payments]);

  const filteredInvoices = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (salesSpFilter !== "All" && inv.salespersonId !== salesSpFilter) return false;
      if (salesStatusFilter !== "All" && inv.status !== salesStatusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.salespersonName.toLowerCase().includes(q) ||
        inv.salespersonCode.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.includes(q)
      );
    });
  }, [invoices, salesSearch, salesSpFilter, salesStatusFilter]);

  const filteredPayments = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return payments.filter((pay) => {
      if (salesSpFilter !== "All" && pay.salespersonId !== salesSpFilter) return false;
      if (!q) return true;
      return (
        pay.paymentNumber.toLowerCase().includes(q) ||
        pay.invoiceNumber.toLowerCase().includes(q) ||
        pay.salespersonName.toLowerCase().includes(q) ||
        pay.salespersonCode.toLowerCase().includes(q) ||
        pay.customerName.toLowerCase().includes(q) ||
        pay.referenceNumber.toLowerCase().includes(q)
      );
    });
  }, [payments, salesSearch, salesSpFilter]);

  const sqlEditorUrl = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}/sql/new`
    : null;

  function openCreateDialog() {
    setEditingRecord(null);
    setFormName("");
    setFormMobile("");
    setFormLoginId("");
    setFormPassword("");
    setShowFormPassword(false);
    setFormAddress("");
    setFormStatus("Active");
    setFormOpen(true);
  }

  function openEditDialog(record: SalespersonRecord) {
    setEditingRecord(record);
    setFormName(record.name);
    setFormMobile(record.mobile);
    setFormLoginId(record.loginId);
    setFormPassword("");
    setShowFormPassword(false);
    setFormAddress(record.address);
    setFormStatus(record.status);
    setFormOpen(true);
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingForm(true);
    try {
      const payload = {
        name: formName,
        mobile: formMobile,
        loginId: formLoginId,
        password: formPassword,
        address: formAddress,
        status: formStatus,
      };

      const res = editingRecord
        ? await updateSalespersonAdminFn({
            data: { token: session.token, id: editingRecord.id, record: payload },
            headers: { "x-sales-auth": `Bearer ${session.token}` },
          })
        : await createSalespersonAdminFn({
            data: { token: session.token, record: payload },
            headers: { "x-sales-auth": `Bearer ${session.token}` },
          });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        editingRecord
          ? `Updated ${res.record.code} · ${res.record.name}.`
          : `Created salesperson ${res.record.code} · ${res.record.name} (Login ID: ${res.record.loginId}).`,
      );
      setFormOpen(false);
      await onReload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save salesperson.");
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleStatus(record: SalespersonRecord) {
    const nextStatus: SalespersonStatus = record.status === "Active" ? "Inactive" : "Active";
    setTogglingId(record.id);
    try {
      const res = await toggleSalespersonStatusAdminFn({
        data: { token: session.token, id: record.id, status: nextStatus },
        headers: { "x-sales-auth": `Bearer ${session.token}` },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.record.code} · ${res.record.name} is now ${nextStatus}.`);
      if (viewingRecord?.id === record.id) {
        setViewingRecord(res.record);
      }
      await onReload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setTogglingId(null);
    }
  }

  function openIssueDialog(preselectedSpId?: string) {
    setTransferMode("issue");
    setTransferInitialSpId(preselectedSpId);
    setTransferDialogOpen(true);
  }

  function openReturnDialog(preselectedSpId?: string) {
    setTransferMode("return");
    setTransferInitialSpId(preselectedSpId);
    setTransferDialogOpen(true);
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(SALESPERSON_MODULE_SQL);
      setCopiedSql(true);
      toast.success("Salesperson setup SQL copied to clipboard.");
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      toast.error("Could not copy automatically. Expand the SQL preview to copy.");
    }
  }

  async function handleRecheckCloud() {
    setRecheckingCloud(true);
    try {
      const res = await recheckSalespersonCloudTablesFn({
        data: { token: session.token },
        headers: { "x-sales-auth": `Bearer ${session.token}` },
      });
      if (res.cloudTablesReady && res.cloudStockTablesReady) {
        toast.success("All Salesperson & Stock Issue cloud tables verified in Supabase.");
      } else if (res.cloudTablesReady) {
        toast.info(
          "Master tables ready, but Phase 2 Stock Issue tables are still missing in Supabase.",
        );
      } else {
        toast.info("Salesperson tables are not yet created in Supabase. Run the Setup SQL first.");
      }
      await onReload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cloud table check failed.");
    } finally {
      setRecheckingCloud(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <ShieldCheck className="size-3" aria-hidden="true" />
              Admin Mode
            </span>
          </div>
          <h1 className="mt-1.5 text-3xl font-semibold leading-tight text-foreground">
            Salesperson Master &amp; Access Control
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setAuditOpen(true)}
            className="h-11 min-h-[44px] px-3.5 text-sm font-medium cursor-pointer"
          >
            <History className="size-4" aria-hidden="true" />
            Audit Log ({auditLogs.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void onReload()}
            disabled={loading}
            className="h-11 min-h-[44px] px-3.5 text-sm font-medium cursor-pointer"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openIssueDialog()}
            disabled={stats.active === 0}
            className="h-11 min-h-[44px] px-3.5 text-sm font-semibold cursor-pointer"
          >
            <ArrowUpRight className="size-4 text-primary" aria-hidden="true" />
            Issue Stock
          </Button>
          <Button
            type="button"
            onClick={openCreateDialog}
            className="h-11 min-h-[44px] px-4 text-sm font-semibold cursor-pointer"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add Salesperson
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onSignOut}
            className="h-11 min-h-[44px] px-3.5 text-sm font-medium cursor-pointer"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </header>

      {/* Supabase Setup Notice if Salesperson or Stock Tables are not yet created */}
      {(!cloudTablesReady || !cloudStockTablesReady) && (
        <section
          aria-label="Salesperson cloud database setup"
          className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 space-y-2.5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-amber-950 flex items-center gap-1.5">
                <Database className="size-4 text-amber-700 shrink-0" aria-hidden="true" />
                {!cloudTablesReady
                  ? "Salesperson Cloud Tables Ready to Initialize (7 tables)"
                  : "Salesperson Stock Issue Cloud Tables Pending (4 additive tables)"}
              </p>
              <p className="text-amber-900/90">
                Stock issues &amp; returns work safely in session memory right now (live company
                inventory in Supabase is only deducted once the 4 stock tables are created
                {projectRef ? ` in ${projectRef}` : ""}).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopySql}
                className="h-8 bg-background text-xs cursor-pointer"
              >
                {copiedSql ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedSql ? "Copied SQL" : "Copy Salesperson Setup SQL"}
              </Button>
              {sqlEditorUrl && (
                <a
                  href={sqlEditorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Open SQL Editor
                </a>
              )}
              <Button
                type="button"
                size="sm"
                disabled={recheckingCloud}
                onClick={() => void handleRecheckCloud()}
                className="h-8 text-xs cursor-pointer"
              >
                {recheckingCloud ? "Checking..." : "Re-check"}
              </Button>
            </div>
          </div>

          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-amber-950 hover:underline">
              View Salesperson Setup SQL Script
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-amber-200 bg-background p-3 font-mono text-[11px] text-foreground">
              {SALESPERSON_MODULE_SQL}
            </pre>
          </details>
        </section>
      )}

      {/* KPI Summary Cards */}
      <section
        aria-label="Salesperson Master Summary"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Salespersons</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Supports 10, 20+ field reps</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Active Logins</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {stats.active}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Authorized to sign in &amp; hold stock
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Inactive Accounts</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-muted-foreground">
            {stats.inactive}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Blocked from login &amp; stock issue</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Stock Held by Reps</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {overallStockStats.totalUnits} Units
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-mono">
            Value: ₹
            {overallStockStats.totalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </div>
      </section>

      {/* Primary Workspace Sub-Tabs */}
      <nav
        aria-label="Admin workspace sections"
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        <button
          type="button"
          onClick={() => setCurrentTab("dashboard")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            currentTab === "dashboard"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground hover:bg-muted/50"
          }`}
        >
          <Users className="size-3.5" aria-hidden="true" />
          Dashboard &amp; Master ({salespersons.length})
        </button>
        <button
          type="button"
          onClick={() => setCurrentTab("stock")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            currentTab === "stock"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground hover:bg-muted/50"
          }`}
        >
          <Boxes className="size-3.5" aria-hidden="true" />
          Stock ({stockIssues.length})
        </button>
        <button
          type="button"
          onClick={() => setCurrentTab("invoices")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            currentTab === "invoices"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground hover:bg-muted/50"
          }`}
        >
          <Receipt className="size-3.5" aria-hidden="true" />
          Invoices ({invoices.length})
        </button>
        <button
          type="button"
          onClick={() => setCurrentTab("payments")}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            currentTab === "payments"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground hover:bg-muted/50"
          }`}
        >
          <Wallet className="size-3.5" aria-hidden="true" />
          Payments ({payments.length})
        </button>
      </nav>

      {currentTab === "dashboard" ? (
        <>
          {/* Filter & Search Bar */}
          <section className="rounded-xl border border-border bg-card p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search salespersons"
                placeholder="Search by name, code, login ID, mobile, or address..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 bg-background text-sm"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(["All", "Active", "Inactive"] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Salesperson Master List */}
          <section
            aria-label="Salespersons directory"
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            {filtered.length > 0 ? (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2.5 pl-4 pr-2">Code</th>
                        <th className="py-2.5 px-2">Salesperson</th>
                        <th className="py-2.5 px-2">Mobile</th>
                        <th className="py-2.5 px-2">Login ID</th>
                        <th className="py-2.5 px-2">Address</th>
                        <th className="py-2.5 px-2 text-right">Stock</th>
                        <th className="py-2.5 px-2 text-right">Sales</th>
                        <th className="py-2.5 px-2 text-right">Outstanding</th>
                        <th className="py-2.5 px-2 text-center">Status</th>
                        <th className="py-2.5 pl-2 pr-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filtered.map((sp) => {
                        const spStock = stockTotalsBySp.get(sp.id);
                        const heldUnits = spStock?.availableQty ?? 0;
                        const spMetrics = salespersonMetrics.get(sp.id);
                        return (
                          <tr key={sp.id} className="hover:bg-muted/20">
                            <td className="py-3 pl-4 pr-2 font-mono font-semibold text-foreground whitespace-nowrap">
                              {sp.code}
                            </td>
                            <td className="py-3 px-2 font-semibold text-foreground">{sp.name}</td>
                            <td className="py-3 px-2 font-mono text-muted-foreground whitespace-nowrap">
                              {sp.mobile}
                            </td>
                            <td className="py-3 px-2 font-mono text-foreground">{sp.loginId}</td>
                            <td className="py-3 px-2 text-muted-foreground max-w-[180px] truncate">
                              {sp.address || "—"}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-foreground">
                              {heldUnits}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-muted-foreground">
                              ₹{(spMetrics?.totalSales ?? 0).toFixed(2)}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-muted-foreground">
                              ₹{(spMetrics?.balanceDue ?? 0).toFixed(2)}
                            </td>
                            <td className="py-3 px-2 text-center">
                              <span
                                className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                  sp.status === "Active"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-border bg-muted text-muted-foreground"
                                }`}
                              >
                                {sp.status}
                              </span>
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {sp.status === "Active" && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    aria-label={`Issue stock to ${sp.name}`}
                                    onClick={() => openIssueDialog(sp.id)}
                                    className="h-7 px-2.5 text-xs cursor-pointer"
                                  >
                                    <ArrowUpRight
                                      className="size-3 text-primary"
                                      aria-hidden="true"
                                    />
                                    Issue
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`View ${sp.name}`}
                                  onClick={() => {
                                    setViewingRecord(sp);
                                    setDetailTab("profile");
                                  }}
                                  className="h-7 px-2.5 text-xs cursor-pointer"
                                >
                                  View
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Edit ${sp.name}`}
                                  onClick={() => openEditDialog(sp)}
                                  className="h-7 px-2.5 text-xs cursor-pointer"
                                >
                                  <Pencil className="size-3" aria-hidden="true" />
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  variant={sp.status === "Active" ? "outline" : "default"}
                                  size="sm"
                                  disabled={togglingId === sp.id}
                                  aria-label={`${sp.status === "Active" ? "Deactivate" : "Activate"} ${sp.name}`}
                                  onClick={() => void handleToggleStatus(sp)}
                                  className="h-7 px-2.5 text-xs cursor-pointer"
                                >
                                  <Power className="size-3" aria-hidden="true" />
                                  {sp.status === "Active" ? "Deactivate" : "Activate"}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-border">
                  {filtered.map((sp) => {
                    const heldUnits = stockTotalsBySp.get(sp.id)?.availableQty ?? 0;
                    return (
                      <div key={sp.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-xs text-muted-foreground">
                              {sp.code} · @{sp.loginId}
                            </p>
                            <p className="font-semibold text-foreground">{sp.name}</p>
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">
                              {sp.mobile} · Stock Held: {heldUnits} units
                            </p>
                            {sp.address && (
                              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                                {sp.address}
                              </p>
                            )}
                          </div>
                          <span
                            className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              sp.status === "Active"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-border bg-muted text-muted-foreground"
                            }`}
                          >
                            {sp.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {sp.status === "Active" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openIssueDialog(sp.id)}
                              className="h-8 text-xs cursor-pointer"
                            >
                              Issue Stock
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setViewingRecord(sp);
                              setDetailTab("profile");
                            }}
                            className="h-8 text-xs cursor-pointer"
                          >
                            View
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(sp)}
                            className="h-8 text-xs cursor-pointer"
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant={sp.status === "Active" ? "outline" : "default"}
                            size="sm"
                            disabled={togglingId === sp.id}
                            onClick={() => void handleToggleStatus(sp)}
                            className="h-8 text-xs cursor-pointer"
                          >
                            {sp.status === "Active" ? "Deactivate" : "Activate"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="px-6 py-12 text-center space-y-3">
                <Users className="size-9 mx-auto text-muted-foreground/60" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {salespersons.length === 0
                      ? "No salespersons created yet"
                      : "No salespersons match your search"}
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    {salespersons.length === 0
                      ? "Create your first salesperson account with a Login ID and Password so they can sign in and access their selling workspace."
                      : "Clear your search or status filter to view all registered salespersons."}
                  </p>
                </div>
                {salespersons.length === 0 && (
                  <Button
                    type="button"
                    onClick={openCreateDialog}
                    className="h-9 px-4 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Create First Salesperson
                  </Button>
                )}
              </div>
            )}
          </section>
        </>
      ) : currentTab === "stock" ? (
        <div className="space-y-4">
          {/* Stock Issue & Return Toolbar */}
          <section className="rounded-xl border border-border bg-card p-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center flex-1">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search stock slips or ledger"
                  placeholder="Search ISS/RET #, salesperson, item..."
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  className="h-9 pl-9 bg-background text-sm"
                />
              </div>

              <Select value={stockSpFilter} onValueChange={setStockSpFilter}>
                <SelectTrigger
                  aria-label="Filter by Salesperson"
                  className="h-9 w-full sm:w-52 bg-background text-xs"
                >
                  <SelectValue placeholder="All Salespersons" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Salespersons</SelectItem>
                  {salespersons.map((sp) => (
                    <SelectItem key={sp.id} value={sp.id}>
                      {sp.code} · {sp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex items-center gap-1.5">
                {(["All", "Issue", "Return"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setStockTypeFilter(kind)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      stockTypeFilter === kind
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {kind}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={overallStockStats.totalUnits <= 0}
                onClick={() => openReturnDialog()}
                className="h-9 px-3 text-xs font-semibold cursor-pointer"
              >
                <ArrowDownLeft className="size-3.5 text-amber-600" aria-hidden="true" />
                Return Stock
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={stats.active === 0}
                onClick={() => openIssueDialog()}
                className="h-9 px-3.5 text-xs font-semibold cursor-pointer"
              >
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
                New Stock Issue
              </Button>
            </div>
          </section>

          {/* Stock Issue & Return Slips */}
          <section
            aria-label="Stock Issue and Return Slips"
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border px-4 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Stock Issue &amp; Return Slips ({filteredIssues.length})
              </h2>
            </div>

            {filteredIssues.length > 0 ? (
              <>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2.5 pl-4 pr-2">Slip #</th>
                        <th className="py-2.5 px-2">Type</th>
                        <th className="py-2.5 px-2">Date</th>
                        <th className="py-2.5 px-2">Salesperson</th>
                        <th className="py-2.5 px-2">Items</th>
                        <th className="py-2.5 px-2 text-right">Total Qty</th>
                        <th className="py-2.5 pl-2 pr-4 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredIssues.map((iss) => {
                        const expanded = expandedIssueId === iss.id;
                        return (
                          <tr
                            key={iss.id}
                            onClick={() => setExpandedIssueId(expanded ? null : iss.id)}
                            className="hover:bg-muted/20 cursor-pointer align-top"
                          >
                            <td className="py-3 pl-4 pr-2 font-mono font-semibold text-foreground whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                {expanded ? (
                                  <ChevronDown className="size-3.5 text-muted-foreground" />
                                ) : (
                                  <ChevronRight className="size-3.5 text-muted-foreground" />
                                )}
                                {iss.issueNumber}
                              </span>
                            </td>
                            <td className="py-3 px-2">
                              <span
                                className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                  iss.transferType === "Issue"
                                    ? "border-primary/30 bg-primary/10 text-primary"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                {iss.transferType}
                              </span>
                            </td>
                            <td className="py-3 px-2 font-mono text-muted-foreground whitespace-nowrap">
                              {iss.issueDate}
                            </td>
                            <td className="py-3 px-2 font-medium text-foreground">
                              {iss.salespersonCode} · {iss.salespersonName}
                            </td>
                            <td className="py-3 px-2 text-muted-foreground">
                              <div>
                                {iss.items.length} item(s):{" "}
                                {iss.items.map((it) => `${it.itemName} (${it.qty})`).join(", ")}
                              </div>
                              {expanded && iss.items.length > 0 && (
                                <div className="mt-2 rounded-lg border border-border bg-background p-2 space-y-1 text-[11px]">
                                  {iss.items.map((it) => (
                                    <div
                                      key={it.id}
                                      className="flex items-center justify-between gap-2 font-mono"
                                    >
                                      <span>
                                        {it.itemCode} · {it.itemName}
                                      </span>
                                      <span>
                                        {it.qty} {it.uom} × ₹{it.rate.toFixed(2)} = ₹
                                        {it.amount.toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                                  {iss.notes && (
                                    <p className="pt-1 text-muted-foreground font-sans">
                                      Note: {iss.notes}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono font-semibold text-foreground">
                              {iss.totalQty}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right font-mono font-semibold text-foreground">
                              ₹
                              {iss.totalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Slips Cards */}
                <div className="divide-y divide-border sm:hidden">
                  {filteredIssues.map((iss) => {
                    const expanded = expandedIssueId === iss.id;
                    return (
                      <div
                        key={iss.id}
                        onClick={() => setExpandedIssueId(expanded ? null : iss.id)}
                        className="p-3.5 space-y-2 cursor-pointer hover:bg-muted/10 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono font-bold text-xs text-foreground flex items-center gap-1">
                              {iss.issueNumber}
                              {expanded ? (
                                <ChevronDown className="size-3 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="size-3 text-muted-foreground" />
                              )}
                            </p>
                            <p className="text-xs font-medium text-foreground">
                              {iss.salespersonName}
                            </p>
                            <p className="text-[11px] text-muted-foreground font-mono">
                              {iss.issueDate}
                            </p>
                          </div>
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                              iss.transferType === "Issue"
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {iss.transferType}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1 border-t border-border/50 font-mono">
                          <span className="text-muted-foreground">
                            {iss.items.length} item(s) · {iss.totalQty} units
                          </span>
                          <span className="font-bold text-foreground">
                            ₹{iss.totalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        {expanded && iss.items.length > 0 && (
                          <div className="mt-2 rounded-lg border border-border bg-muted/20 p-2.5 space-y-1.5 text-xs">
                            {iss.items.map((it) => (
                              <div
                                key={it.id}
                                className="flex items-center justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="truncate">{it.itemName}</span>
                                <span className="shrink-0 font-medium">
                                  {it.qty} {it.uom} × ₹{it.rate.toFixed(2)}
                                </span>
                              </div>
                            ))}
                            {iss.notes && (
                              <p className="pt-1 text-[11px] text-muted-foreground italic">
                                Note: {iss.notes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="px-6 py-10 text-center text-xs text-muted-foreground">
                No stock issue or return slips recorded yet. Click &ldquo;New Stock Issue&rdquo; to
                transfer company stock to an Active salesperson.
              </div>
            )}
          </section>

          {/* Salesperson Stock Ledger */}
          <section
            aria-label="Salesperson Stock Ledger"
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                Salesperson Stock Ledger ({filteredLedger.length})
              </h2>
            </div>

            {filteredLedger.length > 0 ? (
              <>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="py-2.5 pl-4 pr-2">Date</th>
                        <th className="py-2.5 px-2">Movement</th>
                        <th className="py-2.5 px-2">Ref #</th>
                        <th className="py-2.5 px-2">Salesperson</th>
                        <th className="py-2.5 px-2">Item</th>
                        <th className="py-2.5 px-2 text-right">Qty Change</th>
                        <th className="py-2.5 pl-2 pr-4 text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredLedger.map((entry) => (
                        <tr key={entry.id} className="hover:bg-muted/20">
                          <td className="py-2.5 pl-4 pr-2 font-mono text-muted-foreground whitespace-nowrap">
                            {entry.movementDate}
                          </td>
                          <td className="py-2.5 px-2">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                entry.movementType === "Issued"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : entry.movementType === "Returned"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-border bg-muted text-foreground"
                              }`}
                            >
                              {entry.movementType}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 font-mono font-semibold text-foreground">
                            {entry.referenceNumber}
                          </td>
                          <td className="py-2.5 px-2 text-foreground">
                            {entry.salespersonCode} · {entry.salespersonName}
                          </td>
                          <td className="py-2.5 px-2 text-foreground">
                            <span className="font-mono text-muted-foreground">
                              {entry.itemCode}
                            </span>{" "}
                            · {entry.itemName}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono font-semibold ${
                              entry.qtyChange >= 0 ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {entry.qtyChange >= 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                          </td>
                          <td className="py-2.5 pl-2 pr-4 text-right font-mono font-semibold text-foreground">
                            {entry.balanceAfter}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Stock Ledger Movement Cards */}
                <div className="divide-y divide-border sm:hidden">
                  {filteredLedger.map((entry) => (
                    <div key={entry.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-xs text-foreground truncate">
                            {entry.itemName}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {entry.itemCode} · {entry.salespersonName}
                          </p>
                        </div>
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                            entry.movementType === "Issued"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : entry.movementType === "Returned"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-border bg-muted text-foreground"
                          }`}
                        >
                          {entry.movementType}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-border/50 font-mono">
                        <span className="text-muted-foreground">
                          {entry.movementDate} · {entry.referenceNumber}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-semibold ${entry.qtyChange >= 0 ? "text-emerald-700" : "text-amber-700"}`}
                          >
                            {entry.qtyChange >= 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                          </span>
                          <span className="text-muted-foreground font-normal">
                            (Bal: {entry.balanceAfter})
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="px-6 py-8 text-center text-xs text-muted-foreground">
                Stock ledger movements will appear here as stock is issued or returned.
              </div>
            )}
          </section>
        </div>
      ) : currentTab === "invoices" ? (
        <div className="space-y-4">
          {/* Invoices Filter Toolbar */}
          <section className="rounded-xl border border-border bg-card p-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center flex-1">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search invoices"
                  placeholder="Search invoice #, salesperson, customer..."
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  className="h-10 pl-9 bg-background text-sm"
                />
              </div>

              <Select value={salesSpFilter} onValueChange={setSalesSpFilter}>
                <SelectTrigger
                  aria-label="Filter invoices by Salesperson"
                  className="h-10 w-full sm:w-52 bg-background text-xs"
                >
                  <SelectValue placeholder="All Salespersons" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Salespersons</SelectItem>
                  {salespersons.map((sp) => (
                    <SelectItem key={sp.id} value={sp.id}>
                      {sp.code} · {sp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["All", "Paid", "Partial", "Unpaid"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSalesStatusFilter(st)}
                    className={`min-h-[44px] sm:min-h-0 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      salesStatusFilter === st
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span>
                Sales:{" "}
                <strong className="text-foreground">
                  ₹
                  {overallSalesStats.totalSales.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </span>
              <span>
                Due:{" "}
                <strong className="text-amber-700">
                  ₹
                  {overallSalesStats.totalDue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </strong>
              </span>
            </div>
          </section>

          <section
            aria-label="Salesperson Invoices"
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                Selling Invoices ({filteredInvoices.length})
              </h2>
            </div>

            {filteredInvoices.length > 0 ? (
              <div className="divide-y divide-border">
                {filteredInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-foreground">
                          {inv.invoiceNumber}
                        </span>
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${
                            inv.status === "Paid"
                              ? "bg-emerald-100 text-emerald-800"
                              : inv.status === "Partial"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {inv.status}
                        </span>
                        <span className="font-mono text-muted-foreground">{inv.invoiceDate}</span>
                      </div>
                      <p className="text-muted-foreground">
                        Salesperson:{" "}
                        <strong className="text-foreground">
                          {inv.salespersonCode} · {inv.salespersonName}
                        </strong>{" "}
                        · Customer: <strong className="text-foreground">{inv.customerName}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
                      <div className="font-mono text-right">
                        <p className="font-bold text-foreground">₹{inv.grandTotal.toFixed(2)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Due: ₹{inv.balanceDue.toFixed(2)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void downloadSalespersonInvoicePdf(inv)}
                          className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 rounded border border-border px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Download className="size-3.5" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => printSalespersonInvoice(inv)}
                          className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 rounded border border-border px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Printer className="size-3.5" /> Print
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-6 py-10 text-center text-xs text-muted-foreground">
                No selling invoices recorded yet.
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Payments Filter Toolbar */}
          <section className="rounded-xl border border-border bg-card p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center flex-1">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search payments"
                  placeholder="Search receipt #, invoice #, customer..."
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  className="h-10 pl-9 bg-background text-sm"
                />
              </div>

              <Select value={salesSpFilter} onValueChange={setSalesSpFilter}>
                <SelectTrigger
                  aria-label="Filter payments by Salesperson"
                  className="h-10 w-full sm:w-52 bg-background text-xs"
                >
                  <SelectValue placeholder="All Salespersons" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Salespersons</SelectItem>
                  {salespersons.map((sp) => (
                    <SelectItem key={sp.id} value={sp.id}>
                      {sp.code} · {sp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span>
                Collected:{" "}
                <strong className="text-emerald-700">
                  ₹
                  {overallSalesStats.totalReceived.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </span>
              <span>
                Outstanding:{" "}
                <strong className="text-amber-700">
                  ₹
                  {overallSalesStats.totalDue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </strong>
              </span>
            </div>
          </section>

          <section
            aria-label="Salesperson Payment Collections"
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                Payment Collections ({filteredPayments.length})
              </h2>
            </div>

            {filteredPayments.length > 0 ? (
              <div className="divide-y divide-border">
                {filteredPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="p-4 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-foreground">
                          {pay.paymentNumber}
                        </span>
                        <span className="font-mono text-muted-foreground">{pay.paymentDate}</span>
                        <span className="inline-flex rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] font-semibold">
                          {pay.paymentMode}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        Salesperson:{" "}
                        <strong className="text-foreground">
                          {pay.salespersonCode} · {pay.salespersonName}
                        </strong>{" "}
                        · Invoice <strong className="text-foreground">{pay.invoiceNumber}</strong> ·{" "}
                        {pay.customerName}
                      </p>
                    </div>
                    <div className="font-mono font-bold text-emerald-700 text-sm">
                      +₹{pay.amount.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-6 py-10 text-center text-xs text-muted-foreground">
                No payment collections recorded yet.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add / Edit Salesperson Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[calc(100vh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingRecord
                ? `Edit Salesperson · ${editingRecord.code}`
                : "Create New Salesperson"}
            </DialogTitle>
            <DialogDescription>
              {editingRecord
                ? "Update salesperson details or enter a new password to reset login credentials."
                : "Assign a unique Login ID and password so this salesperson can sign in independently."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="sp-form-name" className="text-xs font-medium text-foreground">
                  Salesperson Name *
                </label>
                <Input
                  id="sp-form-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sp-form-mobile" className="text-xs font-medium text-foreground">
                  Mobile Number *
                </label>
                <Input
                  id="sp-form-mobile"
                  value={formMobile}
                  onChange={(e) => setFormMobile(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sp-form-login" className="text-xs font-medium text-foreground">
                  Login ID *
                </label>
                <Input
                  id="sp-form-login"
                  value={formLoginId}
                  onChange={(e) => setFormLoginId(e.target.value)}
                  placeholder="e.g. rahul01"
                  className="font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sp-form-password" className="text-xs font-medium text-foreground">
                  {editingRecord ? "New Password (Optional)" : "Password *"}
                </label>
                <div className="relative">
                  <Input
                    id="sp-form-password"
                    type={showFormPassword ? "text" : "password"}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={
                      editingRecord ? "Leave blank to keep current" : "Minimum 6 characters"
                    }
                    className="pr-9"
                    required={!editingRecord}
                  />
                  <button
                    type="button"
                    aria-label={showFormPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowFormPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showFormPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sp-form-status" className="text-xs font-medium text-foreground">
                  Status *
                </label>
                <Select
                  value={formStatus}
                  onValueChange={(val) => setFormStatus(val as SalespersonStatus)}
                >
                  <SelectTrigger id="sp-form-status" aria-label="Salesperson Status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="sp-form-address" className="text-xs font-medium text-foreground">
                  Address
                </label>
                <Input
                  id="sp-form-address"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Territory / residential address (optional)"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingForm} className="cursor-pointer">
                {savingForm ? "Saving..." : editingRecord ? "Save Changes" : "Create Salesperson"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Salesperson Details Modal */}
      <Dialog
        open={Boolean(viewingRecord)}
        onOpenChange={(open) => {
          if (!open) setViewingRecord(null);
        }}
      >
        <DialogContent className="sm:max-w-[620px] max-h-[calc(100vh-2rem)] overflow-y-auto">
          {viewingRecord && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <UserCheck className="size-5 text-primary" aria-hidden="true" />
                  {viewingRecord.code} · {viewingRecord.name}
                </DialogTitle>
                <DialogDescription>
                  Salesperson account summary and operational ledgers
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Summary strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[11px] text-muted-foreground">Stock Held</p>
                    <p className="mt-1 font-mono text-base font-bold text-foreground">
                      {stockTotalsBySp.get(viewingRecord.id)?.availableQty ?? 0} units
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[11px] text-muted-foreground">Total Sales</p>
                    <p className="mt-1 font-mono text-base font-bold text-foreground">₹0.00</p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[11px] text-muted-foreground">Payments</p>
                    <p className="mt-1 font-mono text-base font-bold text-emerald-700">₹0.00</p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-[11px] text-muted-foreground">Outstanding</p>
                    <p className="mt-1 font-mono text-base font-bold text-amber-700">₹0.00</p>
                  </div>
                </div>

                {/* Section Tabs */}
                <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
                  {(
                    [
                      { id: "profile", label: "Profile" },
                      { id: "stock", label: "Stock Balance" },
                      { id: "sales", label: "Sales Invoices" },
                      { id: "payments", label: "Payments & Due" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        detailTab === t.id
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/50 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {detailTab === "profile" ? (
                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <p className="text-muted-foreground">Login ID</p>
                      <p className="font-mono text-sm font-semibold text-foreground">
                        {viewingRecord.loginId}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <p className="text-muted-foreground">Account Status</p>
                      <p className="font-semibold text-foreground">{viewingRecord.status}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <p className="text-muted-foreground flex items-center gap-1">
                        <Phone className="size-3" aria-hidden="true" />
                        Mobile Number
                      </p>
                      <p className="font-mono text-sm font-semibold text-foreground">
                        {viewingRecord.mobile}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <p className="text-muted-foreground flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden="true" />
                        Address
                      </p>
                      <p className="text-foreground">{viewingRecord.address || "Not specified"}</p>
                    </div>
                  </div>
                ) : detailTab === "stock" ? (
                  <div className="space-y-3">
                    {(() => {
                      const spBalances = stockBalances.filter(
                        (b) => b.salespersonId === viewingRecord.id,
                      );
                      const spLedger = stockLedger
                        .filter((l) => l.salespersonId === viewingRecord.id)
                        .slice(0, 8);
                      const hasAvailable = spBalances.some((b) => b.availableQty > 0);
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-foreground">
                              Assigned Item Stock Balances
                            </p>
                            <div className="flex items-center gap-2">
                              {hasAvailable && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    const id = viewingRecord.id;
                                    setViewingRecord(null);
                                    openReturnDialog(id);
                                  }}
                                  className="h-7 px-2.5 text-xs cursor-pointer"
                                >
                                  Return Stock
                                </Button>
                              )}
                              {viewingRecord.status === "Active" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    const id = viewingRecord.id;
                                    setViewingRecord(null);
                                    openIssueDialog(id);
                                  }}
                                  className="h-7 px-2.5 text-xs cursor-pointer"
                                >
                                  Issue Stock
                                </Button>
                              )}
                            </div>
                          </div>

                          {spBalances.length > 0 ? (
                            <>
                              <div className="hidden sm:block overflow-x-auto rounded-lg border border-border">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-muted/40 border-b border-border text-[11px] text-muted-foreground">
                                    <tr>
                                      <th className="py-2 px-3">Item</th>
                                      <th className="py-2 px-2 text-right">Issued</th>
                                      <th className="py-2 px-2 text-right">Sold</th>
                                      <th className="py-2 px-2 text-right">Returned</th>
                                      <th className="py-2 px-3 text-right">Available</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border">
                                    {spBalances.map((b) => (
                                      <tr key={b.id}>
                                        <td className="py-2 px-3">
                                          <span className="font-mono text-muted-foreground">
                                            {b.itemCode}
                                          </span>{" "}
                                          · {b.itemName}
                                        </td>
                                        <td className="py-2 px-2 text-right font-mono">
                                          {b.issuedQty}
                                        </td>
                                        <td className="py-2 px-2 text-right font-mono">
                                          {b.soldQty}
                                        </td>
                                        <td className="py-2 px-2 text-right font-mono">
                                          {b.returnedQty}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono font-semibold text-foreground">
                                          {b.availableQty} {b.uom}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <div className="sm:hidden divide-y divide-border rounded-lg border border-border">
                                {spBalances.map((b) => (
                                  <div key={b.id} className="p-3 space-y-1.5 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="font-semibold text-foreground break-words">
                                          {b.itemName}
                                        </p>
                                        <p className="font-mono text-[11px] text-muted-foreground">
                                          {b.itemCode}
                                        </p>
                                      </div>
                                      <span className="font-mono font-bold text-foreground shrink-0">
                                        {b.availableQty} {b.uom}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                                      <span>Issued: {b.issuedQty}</span>
                                      <span>Sold: {b.soldQty}</span>
                                      <span className="text-right">Ret: {b.returnedQty}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                              No stock issued to {viewingRecord.name} yet.
                            </p>
                          )}

                          {spLedger.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold text-muted-foreground">
                                Recent Stock Movements
                              </p>
                              <div className="divide-y divide-border rounded-lg border border-border">
                                {spLedger.map((l) => (
                                  <div
                                    key={l.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div>
                                      <span className="font-mono font-semibold">
                                        {l.referenceNumber}
                                      </span>{" "}
                                      · {l.movementType} · {l.itemName}
                                    </div>
                                    <span
                                      className={`font-mono font-semibold ${
                                        l.qtyChange >= 0 ? "text-emerald-700" : "text-amber-700"
                                      }`}
                                    >
                                      {l.qtyChange >= 0 ? `+${l.qtyChange}` : l.qtyChange} (Bal:{" "}
                                      {l.balanceAfter})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    {detailTab === "sales" &&
                      "Salesperson-wise Invoices will appear here once Phase 4 (Create Selling Invoice) is enabled."}
                    {detailTab === "payments" &&
                      "Salesperson-wise Collections and Outstanding balances will appear here once Phase 5 (Payment Collection) is enabled."}
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = viewingRecord;
                    setViewingRecord(null);
                    openEditDialog(target);
                  }}
                  className="cursor-pointer"
                >
                  Edit Profile
                </Button>
                <Button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="cursor-pointer"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Audit Log Modal */}
      <Dialog open={auditOpen} onOpenChange={setAuditOpen}>
        <DialogContent className="sm:max-w-[640px] max-h-[calc(100vh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Salesperson Security &amp; Audit Log</DialogTitle>
            <DialogDescription>
              Immutable history of account creation, updates, activations, and sign-ins.
            </DialogDescription>
          </DialogHeader>

          {auditLogs.length > 0 ? (
            <div className="divide-y divide-border rounded-lg border border-border max-h-96 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-foreground">{log.action}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {log.createdAt.replace("T", " ").slice(0, 19)}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{log.summary}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-muted-foreground">No audit events yet.</p>
          )}

          <DialogFooter>
            <Button type="button" onClick={() => setAuditOpen(false)} className="cursor-pointer">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Stock Issue / Return Modal */}
      <SalespersonStockTransferDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        mode={transferMode}
        session={session}
        salespersons={salespersons}
        initialSalespersonId={transferInitialSpId}
        inventoryItems={inventoryItems}
        saleOrders={saleOrders}
        balances={stockBalances}
        clientInventoryForFallback={clientInventoryForFallback}
        onSuccess={async ({ updatedLiveInventory }) => {
          await onStockMutated({ updatedLiveInventory });
        }}
      />
    </div>
  );
}

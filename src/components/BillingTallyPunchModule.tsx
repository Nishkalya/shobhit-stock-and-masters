import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  History,
  Lock,
  Search,
  Send,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import { useUserAuth } from "./LoginAuthGate";
import type { ReportMasterLike } from "@/utils/reports";
import { roundCurrency, type SaleOrder } from "@/utils/sale-orders";
import {
  buildTallyBillingQueue,
  buildTallyVoucherXml,
  canPunchBill,
  filterTallyBillingQueue,
  type TallyAuditLogEntry,
  type TallyBillQueueItem,
  type TallyPersistedState,
  type TallySyncRecord,
  type TallySyncStatus,
  type TallyVoucherKind,
} from "@/utils/tally-punch";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortTimestamp(iso?: string): string {
  if (!iso) return "";
  return iso.replace("T", " ").slice(0, 16);
}

function downloadXmlFile(filename: string, xmlContent: string) {
  const blob = new Blob([xmlContent], { type: "application/xml;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getSyncBadgeClass(status: TallySyncStatus): string {
  if (status === "Synced") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  }
  if (status === "Failed") {
    return "border-red-300 bg-red-50 text-red-700";
  }
  return "border-amber-300 bg-amber-50 text-amber-800";
}

function getVoucherKindBadgeClass(kind: TallyVoucherKind): string {
  return kind === "Purchase"
    ? "border-blue-300 bg-blue-50 text-blue-800"
    : "border-purple-300 bg-purple-50 text-purple-800";
}

type PunchApiResponse = {
  ok: boolean;
  error?: string;
  syncedAt?: string;
  tallyXml?: string;
  results?: Array<{
    billId: string;
    billNumber: string;
    syncStatus: TallySyncStatus;
    syncedAt?: string;
    tallyVoucherRef?: string;
    lastError?: string;
  }>;
};

export function BillingTallyPunchModule({
  goodsReceipts,
  saleOrders,
  masterRecords,
  tallyState,
  onTallyStateChange,
}: {
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  masterRecords: ReportMasterLike[];
  tallyState: TallyPersistedState;
  onTallyStateChange: (nextState: TallyPersistedState) => void;
}) {
  const { canApprove } = useUserAuth();
  const canApproveTallyPunch = canApprove("billingTallyPunchApproval");
  // Queue filters
  const [statusFilter, setStatusFilter] = useState<"ALL" | TallySyncStatus>("ALL");
  const [kindFilter, setKindFilter] = useState<"ALL" | TallyVoucherKind>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Selection & Punching state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isPunching, setIsPunching] = useState(false);
  const [punchingRowId, setPunchingRowId] = useState<string | null>(null);
  const [adminOverride, setAdminOverride] = useState(false);
  const [syncMode, setSyncMode] = useState<"bridge" | "live_local">("bridge");

  // Modals
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [xmlPreviewBill, setXmlPreviewBill] = useState<TallyBillQueueItem | null>(null);

  const allQueueBills = useMemo(
    () =>
      buildTallyBillingQueue({
        goodsReceipts,
        saleOrders,
        masterRecords,
        syncByBillId: tallyState.syncByBillId,
      }),
    [goodsReceipts, saleOrders, masterRecords, tallyState.syncByBillId],
  );

  const filteredBills = useMemo(
    () =>
      filterTallyBillingQueue(allQueueBills, {
        searchQuery,
        statusFilter,
        voucherKindFilter: kindFilter,
        fromDate,
        toDate,
      }),
    [allQueueBills, searchQuery, statusFilter, kindFilter, fromDate, toDate],
  );

  const metrics = useMemo(() => {
    const pendingBills = allQueueBills.filter((b) => b.syncStatus === "Pending");
    const syncedBills = allQueueBills.filter((b) => b.syncStatus === "Synced");
    const failedBills = allQueueBills.filter((b) => b.syncStatus === "Failed");
    const pendingValue = roundCurrency(pendingBills.reduce((s, b) => s + b.totalAmount, 0));
    const syncedValue = roundCurrency(syncedBills.reduce((s, b) => s + b.totalAmount, 0));
    return {
      pendingCount: pendingBills.length,
      syncedCount: syncedBills.length,
      failedCount: failedBills.length,
      pendingValue,
      syncedValue,
    };
  }, [allQueueBills]);

  const selectableBills = useMemo(
    () => filteredBills.filter((b) => canPunchBill(b, adminOverride)),
    [filteredBills, adminOverride],
  );

  const validSelectedIds = useMemo(() => {
    const allowedSet = new Set(selectableBills.map((b) => b.id));
    return selectedIds.filter((id) => allowedSet.has(id));
  }, [selectedIds, selectableBills]);

  const allSelectableChecked =
    selectableBills.length > 0 && validSelectedIds.length === selectableBills.length;

  function toggleSelectAll() {
    if (allSelectableChecked) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableBills.map((b) => b.id));
    }
  }

  function toggleSelectBill(billId: string) {
    setSelectedIds((prev) =>
      prev.includes(billId) ? prev.filter((id) => id !== billId) : [...prev, billId],
    );
  }

  function appendAuditAndSync(
    updates: Record<string, TallySyncRecord>,
    auditEntry: TallyAuditLogEntry,
  ) {
    const nextState: TallyPersistedState = {
      syncByBillId: {
        ...tallyState.syncByBillId,
        ...updates,
      },
      auditLogs: [auditEntry, ...tallyState.auditLogs].slice(0, 100),
    };
    onTallyStateChange(nextState);
  }

  async function executePunchToTally(targetBills: TallyBillQueueItem[]) {
    if (targetBills.length === 0) {
      toast.error("Select at least one pending bill to punch to Tally.");
      return;
    }

    // Strict duplicate-punch prevention guard
    const blocked = targetBills.filter((b) => !canPunchBill(b, adminOverride));
    if (blocked.length > 0) {
      toast.error("Synced bills cannot be re-punched without Admin Override.");
      return;
    }

    setIsPunching(true);
    if (targetBills.length === 1) {
      setPunchingRowId(targetBills[0]!.id);
    }

    try {
      const response = await fetch("/api/tally/punch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: "SHOBHIT SALES AGENCIES",
          mode: syncMode,
          localTallyUrl: "http://localhost:9000",
          bills: targetBills,
        }),
      });

      const payload = (await response.json()) as PunchApiResponse;
      const nowIso = new Date().toISOString();
      const nextSyncRecords: Record<string, TallySyncRecord> = {};
      const voucherRefs: string[] = [];

      if (payload.ok && Array.isArray(payload.results)) {
        for (const r of payload.results) {
          nextSyncRecords[r.billId] = {
            billId: r.billId,
            billNumber: r.billNumber,
            syncStatus: "Synced",
            syncedAt: r.syncedAt ?? nowIso,
            tallyVoucherRef: r.tallyVoucherRef,
            lastError: undefined,
            adminOverridden: adminOverride || undefined,
          };
          if (r.tallyVoucherRef) voucherRefs.push(r.tallyVoucherRef);
        }

        appendAuditAndSync(nextSyncRecords, {
          id: `tly-aud-${Date.now()}`,
          timestamp: formatShortTimestamp(nowIso),
          action: adminOverride ? "ADMIN_OVERRIDE" : "PUNCH_API",
          billNumbers: targetBills.map((b) => b.billNumber),
          voucherRefs,
          status: "Success",
          message: adminOverride
            ? `Admin override re-punched ${targetBills.length} bill(s) to Tally`
            : `Punched ${targetBills.length} bill(s) to Tally successfully`,
        });

        setSelectedIds((prev) => prev.filter((id) => !nextSyncRecords[id]));
        toast.success(
          targetBills.length === 1
            ? `${targetBills[0]!.billNumber} punched to Tally (${voucherRefs[0] ?? "Synced"}).`
            : `${targetBills.length} bills punched to Tally successfully.`,
        );
      } else {
        const errMessage =
          payload.error || "Failed to connect to Tally server. Use Download Tally XML.";
        for (const b of targetBills) {
          nextSyncRecords[b.id] = {
            billId: b.id,
            billNumber: b.billNumber,
            syncStatus: "Failed",
            lastError: errMessage,
          };
        }

        appendAuditAndSync(nextSyncRecords, {
          id: `tly-aud-${Date.now()}`,
          timestamp: formatShortTimestamp(nowIso),
          action: "PUNCH_FAILED",
          billNumbers: targetBills.map((b) => b.billNumber),
          voucherRefs: [],
          status: "Failed",
          message: errMessage,
        });

        toast.error(errMessage);
      }
    } catch {
      const errMessage = "Network error contacting Tally API. Use Download Tally XML fallback.";
      const nowIso = new Date().toISOString();
      const nextSyncRecords: Record<string, TallySyncRecord> = {};
      for (const b of targetBills) {
        nextSyncRecords[b.id] = {
          billId: b.id,
          billNumber: b.billNumber,
          syncStatus: "Failed",
          lastError: errMessage,
        };
      }
      appendAuditAndSync(nextSyncRecords, {
        id: `tly-aud-${Date.now()}`,
        timestamp: formatShortTimestamp(nowIso),
        action: "PUNCH_FAILED",
        billNumbers: targetBills.map((b) => b.billNumber),
        voucherRefs: [],
        status: "Failed",
        message: errMessage,
      });
      toast.error(errMessage);
    } finally {
      setIsPunching(false);
      setPunchingRowId(null);
    }
  }

  function handleDownloadTallyXml(targetBills?: TallyBillQueueItem[], markAsSynced = false) {
    const billsToExport =
      targetBills && targetBills.length > 0
        ? targetBills
        : validSelectedIds.length > 0
          ? filteredBills.filter((b) => validSelectedIds.includes(b.id))
          : filteredBills.filter((b) => b.syncStatus !== "Synced").length > 0
            ? filteredBills.filter((b) => b.syncStatus !== "Synced")
            : filteredBills;

    if (billsToExport.length === 0) {
      toast.error("No bills available to export as Tally XML.");
      return;
    }

    const xml = buildTallyVoucherXml(billsToExport, "SHOBHIT SALES AGENCIES");
    const filename =
      billsToExport.length === 1
        ? `Tally-${billsToExport[0]!.billNumber.replace(/[^A-Za-z0-9-_]/g, "_")}.xml`
        : `TallyPrime-Vouchers-${todayIso()}.xml`;
    downloadXmlFile(filename, xml);

    const nowIso = new Date().toISOString();
    const updates: Record<string, TallySyncRecord> = {};
    const refs: string[] = [];

    if (markAsSynced) {
      for (const b of billsToExport) {
        const ref = b.tallyVoucherRef || `XML-${b.billNumber.replace(/[^A-Za-z0-9]/g, "")}`;
        refs.push(ref);
        updates[b.id] = {
          billId: b.id,
          billNumber: b.billNumber,
          syncStatus: "Synced",
          syncedAt: nowIso,
          tallyVoucherRef: ref,
        };
      }
    }

    appendAuditAndSync(updates, {
      id: `tly-xml-${Date.now()}`,
      timestamp: formatShortTimestamp(nowIso),
      action: "XML_DOWNLOAD",
      billNumbers: billsToExport.map((b) => b.billNumber),
      voucherRefs: refs,
      status: "Success",
      message: `Downloaded TallyPrime XML for ${billsToExport.length} bill(s) (${filename})`,
    });

    toast.success(`Downloaded ${filename} (${billsToExport.length} voucher(s)).`);
  }

  const hasFilters =
    statusFilter !== "ALL" ||
    kindFilter !== "ALL" ||
    searchQuery.trim() !== "" ||
    fromDate !== "" ||
    toDate !== "";

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-foreground">
            Billing &amp; Punch to Tally
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
            Queue finalized Purchase Bills &amp; Sales Invoices and punch directly into TallyPrime
            or export Tally XML.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={adminOverride ? "destructive" : "outline"}
            size="sm"
            onClick={() => {
              setAdminOverride((prev) => !prev);
              setSelectedIds([]);
            }}
            className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
          >
            {adminOverride ? (
              <Unlock className="size-3.5" aria-hidden="true" />
            ) : (
              <Lock className="size-3.5" aria-hidden="true" />
            )}
            {adminOverride ? "Admin Override ON" : "Admin Override"}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAuditModalOpen(true)}
            className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
          >
            <History className="size-3.5" aria-hidden="true" />
            Audit Log ({tallyState.auditLogs.length})
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleDownloadTallyXml()}
            className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download Tally XML
          </Button>

          {canApproveTallyPunch && (
            <Button
              type="button"
              disabled={isPunching || validSelectedIds.length === 0}
              onClick={() => {
                const targetBills = filteredBills.filter((b) => validSelectedIds.includes(b.id));
                void executePunchToTally(targetBills);
              }}
              className="h-9 gap-1.5 px-4 text-xs font-semibold cursor-pointer"
            >
              <Send className="size-3.5" aria-hidden="true" />
              {isPunching
                ? "Punching..."
                : `Punch Selected${validSelectedIds.length > 0 ? ` (${validSelectedIds.length})` : ""}`}
            </Button>
          )}
        </div>
      </header>

      {/* High-Contrast KPI Strip */}
      <section
        aria-label="Tally sync summary metrics"
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        <div className="rounded-xl border border-amber-300/70 bg-amber-50/40 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-amber-900">Pending for Tally</p>
            <Clock className="size-4 text-amber-700" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
            {metrics.pendingCount}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
            {formatInr(metrics.pendingValue)} queued
          </p>
        </div>

        <div className="rounded-xl border border-emerald-300/70 bg-emerald-50/40 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-900">Synced to Tally</p>
            <CheckCircle2 className="size-4 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-800">
            {metrics.syncedCount}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
            {formatInr(metrics.syncedValue)} posted
          </p>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/30 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-red-900">Failed / Retry</p>
            <AlertTriangle className="size-4 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700">
            {metrics.failedCount}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Use XML fallback if offline</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs font-semibold text-foreground">Tally Connection Mode</p>
          <div className="mt-1.5">
            <Select
              value={syncMode}
              onValueChange={(v) => setSyncMode(v as "bridge" | "live_local")}
            >
              <SelectTrigger
                aria-label="Tally connection mode"
                className="h-8 bg-background text-xs font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bridge">One-Click Tally Bridge API</SelectItem>
                <SelectItem value="live_local">Local TallyPrime (localhost:9000)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      {adminOverride && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-800"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Admin Override Active — Already Synced bills are unlocked for re-punching. All
              overrides are logged in the Audit Log.
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAdminOverride(false)}
            className="h-7 px-2.5 text-xs border-red-300 bg-background text-red-700 cursor-pointer"
          >
            Lock Synced Bills
          </Button>
        </div>
      )}

      {/* Queue Filters & Table */}
      <section
        aria-label="Pending for Tally queue"
        className="rounded-xl border border-border bg-card overflow-hidden"
      >
        <div className="border-b border-border bg-muted/20 px-4 py-3 flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Filter queue by sync status"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            {(["ALL", "Pending", "Synced", "Failed"] as const).map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {st === "ALL" ? "All Bills" : st}
                </button>
              );
            })}
          </div>

          {/* Search & Type/Date Filters */}
          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative flex-1 min-w-[200px] xl:w-56 xl:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search bills in Tally queue"
                placeholder="Search bill no, party, ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 bg-background text-xs"
              />
            </div>

            <Select
              value={kindFilter}
              onValueChange={(v) => setKindFilter(v as "ALL" | TallyVoucherKind)}
            >
              <SelectTrigger
                aria-label="Filter by bill type"
                className="h-8 w-36 bg-background text-xs"
              >
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Purchase &amp; Sales</SelectItem>
                <SelectItem value="Purchase">Purchase Bills</SelectItem>
                <SelectItem value="Sales">Sales Invoices</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="date"
              aria-label="Queue from date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 w-[152px] bg-background text-xs font-mono"
            />
            <Input
              type="date"
              aria-label="Queue to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 w-[152px] bg-background text-xs font-mono"
            />

            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter("ALL");
                  setKindFilter("ALL");
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Desktop Queue Table — Fixed Non-Overlapping Column Proportions */}
        <div className="hidden lg:block w-full">
          <table className="w-full table-fixed border-collapse text-left text-xs">
            <colgroup>
              <col className="w-[36px]" />
              <col className="w-[19%]" />
              <col />
              <col className="w-[17%]" />
              <col className="w-[17%]" />
              <col className="w-[156px] xl:w-[198px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pl-3 pr-1">
                  <input
                    type="checkbox"
                    aria-label="Select all eligible bills for Tally punch"
                    checked={allSelectableChecked}
                    disabled={selectableBills.length === 0}
                    onChange={toggleSelectAll}
                    className="size-4 rounded border-border accent-primary cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2">Bill / Date</th>
                <th className="py-2.5 px-2">Party Name</th>
                <th className="py-2.5 px-2 text-right">GST Breakdown</th>
                <th className="py-2.5 px-2 text-right">Total &amp; Status</th>
                <th className="py-2.5 pl-2 pr-3 text-right">Punch Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredBills.map((bill) => {
                const punchable = canPunchBill(bill, adminOverride);
                const checked = validSelectedIds.includes(bill.id);
                const isRowBusy = isPunching && punchingRowId === bill.id;
                return (
                  <tr
                    key={bill.id}
                    className={`hover:bg-muted/20 ${checked ? "bg-primary/5" : ""}`}
                  >
                    <td className="py-3 pl-3 pr-1 align-middle">
                      <input
                        type="checkbox"
                        aria-label={`Select ${bill.billNumber}`}
                        checked={checked}
                        disabled={!punchable}
                        onChange={() => toggleSelectBill(bill.id)}
                        className="size-4 rounded border-border accent-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-3 px-2 align-middle overflow-hidden">
                      <p className="font-mono font-bold text-foreground break-all leading-tight">
                        {bill.billNumber}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${getVoucherKindBadgeClass(
                            bill.voucherKind,
                          )}`}
                        >
                          {bill.voucherKind}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {bill.dateIso}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                        {bill.sourceRef}
                      </p>
                    </td>
                    <td className="py-3 px-2 align-middle overflow-hidden">
                      <p className="font-semibold text-foreground leading-snug break-words">
                        {bill.partyName}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-muted-foreground break-words">
                        {bill.lineItems.length} item(s) · Taxable {formatInr(bill.subtotalAmount)}
                      </p>
                    </td>
                    <td className="py-3 px-2 align-middle text-right font-mono text-[11px] overflow-hidden">
                      {bill.gstMode === "INTER_STATE" ? (
                        <div className="space-y-0.5">
                          <span className="font-semibold text-foreground block">
                            IGST {bill.taxPercent}%
                          </span>
                          <span className="block text-[10px] text-muted-foreground tabular-nums">
                            {formatInr(bill.igstAmount)}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-0.5 text-[10px] tabular-nums">
                          <span className="block text-foreground">
                            <strong className="font-semibold">CGST {bill.taxPercent / 2}%</strong> ·{" "}
                            {formatInr(bill.cgstAmount)}
                          </span>
                          <span className="block text-muted-foreground">
                            <strong className="font-semibold text-foreground">
                              SGST {bill.taxPercent / 2}%
                            </strong>{" "}
                            · {formatInr(bill.sgstAmount)}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2 align-middle text-right overflow-hidden">
                      <p className="font-mono font-bold tabular-nums text-foreground">
                        {formatInr(bill.totalAmount)}
                      </p>
                      <div className="mt-1 flex justify-end">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${getSyncBadgeClass(
                            bill.syncStatus,
                          )}`}
                        >
                          {bill.syncStatus === "Synced" && (
                            <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                          )}
                          {bill.syncStatus}
                        </span>
                      </div>
                      {bill.tallyVoucherRef && (
                        <p
                          className="mt-0.5 truncate font-mono text-[10px] font-semibold text-emerald-700"
                          title={bill.tallyVoucherRef}
                        >
                          {bill.tallyVoucherRef}
                        </p>
                      )}
                      {bill.syncedAt && (
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {formatShortTimestamp(bill.syncedAt)}
                        </p>
                      )}
                      {bill.syncStatus === "Failed" && bill.lastError && (
                        <p
                          className="mt-0.5 truncate text-[10px] text-red-600"
                          title={bill.lastError}
                        >
                          {bill.lastError}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pl-2 pr-3 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {canApproveTallyPunch && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!punchable || isPunching}
                            onClick={() => void executePunchToTally([bill])}
                            className="h-8 gap-1 px-2 xl:px-2.5 text-[11px] xl:text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <Send className="size-3 shrink-0" aria-hidden="true" />
                            {isRowBusy ? (
                              "Punching..."
                            ) : bill.syncStatus === "Synced" ? (
                              adminOverride ? (
                                "Re-Punch"
                              ) : (
                                "Synced"
                              )
                            ) : (
                              <>
                                <span className="xl:hidden">Punch</span>
                                <span className="hidden xl:inline">Punch to Tally</span>
                              </>
                            )}
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          title={`Download Tally XML for ${bill.billNumber}`}
                          aria-label={`Download Tally XML for ${bill.billNumber}`}
                          onClick={() => handleDownloadTallyXml([bill])}
                          className="h-8 w-8 p-0 text-xs cursor-pointer shrink-0"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title={`Preview Tally XML for ${bill.billNumber}`}
                          aria-label={`Preview Tally XML for ${bill.billNumber}`}
                          onClick={() => setXmlPreviewBill(bill)}
                          className="h-8 w-7 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                        >
                          <Code2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredBills.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                    No finalized Purchase Bills or Sales Invoices match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Tablet & Mobile Queue Cards (< 1024px) */}
        <div className="lg:hidden divide-y divide-border">
          {filteredBills.map((bill) => {
            const punchable = canPunchBill(bill, adminOverride);
            const checked = validSelectedIds.includes(bill.id);
            return (
              <div key={bill.id} className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Select ${bill.billNumber}`}
                      checked={checked}
                      disabled={!punchable}
                      onChange={() => toggleSelectBill(bill.id)}
                      className="mt-0.5 size-4 rounded border-border accent-primary cursor-pointer"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-foreground">
                          {bill.billNumber}
                        </span>
                        <span
                          className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getVoucherKindBadgeClass(
                            bill.voucherKind,
                          )}`}
                        >
                          {bill.voucherKind}
                        </span>
                      </div>
                      <p className="mt-0.5 font-semibold text-sm text-foreground break-words">
                        {bill.partyName}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {bill.dateIso} · {bill.sourceRef}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getSyncBadgeClass(
                      bill.syncStatus,
                    )}`}
                  >
                    {bill.syncStatus}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-border/60 font-mono">
                  <span className="text-[11px] text-muted-foreground">
                    {bill.gstMode === "INTER_STATE"
                      ? `IGST ${bill.taxPercent}% (${formatInr(bill.igstAmount)})`
                      : `CGST+SGST ${bill.taxPercent}% (${formatInr(bill.totalTaxAmount)})`}
                  </span>
                  <span className="font-bold text-sm text-foreground">
                    {formatInr(bill.totalAmount)}
                  </span>
                </div>

                {bill.tallyVoucherRef && (
                  <p className="font-mono text-[11px] text-emerald-700">
                    Tally Ref: {bill.tallyVoucherRef} · {formatShortTimestamp(bill.syncedAt)}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  {canApproveTallyPunch && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={!punchable || isPunching}
                      onClick={() => void executePunchToTally([bill])}
                      className="h-9 flex-1 gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      {bill.syncStatus === "Synced" && !adminOverride ? "Synced" : "Punch to Tally"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownloadTallyXml([bill])}
                    className="h-9 px-3 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    XML
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* TALLY XML PREVIEW MODAL */}
      <Dialog
        open={Boolean(xmlPreviewBill)}
        onOpenChange={(open) => {
          if (!open) setXmlPreviewBill(null);
        }}
      >
        {xmlPreviewBill && (
          <DialogContent className="max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col sm:max-w-[760px]">
            <DialogHeader>
              <DialogTitle className="font-mono text-base">
                TallyPrime XML — {xmlPreviewBill.billNumber} ({xmlPreviewBill.voucherKind})
              </DialogTitle>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3">
              <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-foreground">
                {buildTallyVoucherXml([xmlPreviewBill], "SHOBHIT SALES AGENCIES")}
              </pre>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setXmlPreviewBill(null)}
                className="h-9 text-xs cursor-pointer"
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handleDownloadTallyXml([xmlPreviewBill])}
                className="h-9 gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Download className="size-3.5" aria-hidden="true" />
                Download Tally XML
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* SYNC AUDIT LOG MODAL */}
      <Dialog open={auditModalOpen} onOpenChange={setAuditModalOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col sm:max-w-[680px]">
          <DialogHeader>
            <DialogTitle>Tally Sync Audit Log ({tallyState.auditLogs.length})</DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-card">
            {tallyState.auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No Tally punch or XML export events recorded yet.
              </div>
            ) : (
              tallyState.auditLogs.map((log) => (
                <div key={log.id} className="p-3 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{log.message}</span>
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                        log.status === "Success"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-red-300 bg-red-50 text-red-700"
                      }`}
                    >
                      {log.action} · {log.status}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {log.timestamp} · Bills: {log.billNumbers.join(", ")}
                    {log.voucherRefs.length > 0 ? ` · Refs: ${log.voucherRefs.join(", ")}` : ""}
                  </p>
                </div>
              ))
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAuditModalOpen(false)}
              className="h-9 text-xs cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

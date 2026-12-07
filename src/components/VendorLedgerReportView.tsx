import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Scale,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toCsvContent } from "@/utils/reports";
import { roundCurrency } from "@/utils/sale-orders";
import {
  filterVendorLedgerAccounts,
  filterVendorMonthRows,
  filterVendorVouchers,
  formatTallyBalance,
  formatTallyInr,
  type VendorBalanceType,
  type VendorLedgerAccountRow,
  type VendorVoucherStatus,
  type VendorVoucherType,
} from "@/utils/vendor-ledger";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getBalanceBadgeClass(balanceType: VendorBalanceType): string {
  if (balanceType === "Payable (Cr)") {
    return "border-amber-300 bg-amber-50 text-amber-800";
  }
  if (balanceType === "Advance (Dr)") {
    return "border-blue-300 bg-blue-50 text-blue-800";
  }
  return "border-emerald-300 bg-emerald-50 text-emerald-800";
}

function getVoucherStatusBadgeClass(status: VendorVoucherStatus): string {
  if (status === "Paid" || status === "Settled") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  }
  if (status === "Partial") {
    return "border-amber-300 bg-amber-50 text-amber-800";
  }
  return "border-red-200 bg-red-50 text-red-700";
}

function getVoucherTypeBadgeClass(vType: VendorVoucherType): string {
  if (vType === "Purchase Bill") {
    return "border-primary/30 bg-primary/10 text-primary";
  }
  if (vType === "Vendor Payment") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  }
  return "border-purple-300 bg-purple-50 text-purple-800";
}

export function VendorLedgerReportView({
  accounts,
  globalSearchQuery,
}: {
  accounts: VendorLedgerAccountRow[];
  globalSearchQuery?: string | undefined;
}) {
  // Drill-down Layer 2 (Vendor Month-Wise Modal) & Layer 3 (Month Invoice/Voucher Modal)
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedVendorId && !selectedMonthKey) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (selectedMonthKey) {
          setSelectedMonthKey(null);
        } else if (selectedVendorId) {
          setSelectedVendorId(null);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedVendorId, selectedMonthKey]);

  // Layer 1: Vendor Ledger Search & Column Header Filters
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [codeColFilter, setCodeColFilter] = useState("");
  const [vendorColFilter, setVendorColFilter] = useState("");
  const [openingColFilter, setOpeningColFilter] = useState("");
  const [debitColFilter, setDebitColFilter] = useState("");
  const [creditColFilter, setCreditColFilter] = useState("");
  const [closingColFilter, setClosingColFilter] = useState("");
  const [vouchersColFilter, setVouchersColFilter] = useState("");
  const [balanceTypeColFilter, setBalanceTypeColFilter] = useState("ALL");

  // Layer 2: Month-Wise Summary Search & Column Header Filters
  const [monthSearch, setMonthSearch] = useState("");
  const [monthLabelColFilter, setMonthLabelColFilter] = useState("");
  const [monthVouchersColFilter, setMonthVouchersColFilter] = useState("");
  const [monthOpeningColFilter, setMonthOpeningColFilter] = useState("");
  const [monthDebitColFilter, setMonthDebitColFilter] = useState("");
  const [monthCreditColFilter, setMonthCreditColFilter] = useState("");
  const [monthClosingColFilter, setMonthClosingColFilter] = useState("");
  const [monthBalanceTypeColFilter, setMonthBalanceTypeColFilter] = useState("ALL");

  // Layer 3: Month-to-Invoice Voucher Search & Column Header Filters
  const [voucherSearch, setVoucherSearch] = useState("");
  const [vDateColFilter, setVDateColFilter] = useState("");
  const [vNumberColFilter, setVNumberColFilter] = useState("");
  const [vTypeColFilter, setVTypeColFilter] = useState("ALL");
  const [vParticularsColFilter, setVParticularsColFilter] = useState("");
  const [vRefColFilter, setVRefColFilter] = useState("");
  const [vDebitColFilter, setVDebitColFilter] = useState("");
  const [vCreditColFilter, setVCreditColFilter] = useState("");
  const [vBalanceColFilter, setVBalanceColFilter] = useState("");
  const [vStatusColFilter, setVStatusColFilter] = useState("ALL");

  const combinedLayer1Search = useMemo(() => {
    return [globalSearchQuery?.trim() ?? "", ledgerSearch.trim()].filter(Boolean).join(" ");
  }, [globalSearchQuery, ledgerSearch]);

  const filteredAccounts = useMemo(
    () =>
      filterVendorLedgerAccounts(accounts, {
        searchQuery: combinedLayer1Search,
        codeFilter: codeColFilter,
        vendorFilter: vendorColFilter,
        openingFilter: openingColFilter,
        debitFilter: debitColFilter,
        creditFilter: creditColFilter,
        closingFilter: closingColFilter,
        vouchersFilter: vouchersColFilter,
        balanceTypeFilter: balanceTypeColFilter,
      }),
    [
      accounts,
      combinedLayer1Search,
      codeColFilter,
      vendorColFilter,
      openingColFilter,
      debitColFilter,
      creditColFilter,
      closingColFilter,
      vouchersColFilter,
      balanceTypeColFilter,
    ],
  );

  const ledgerTotals = useMemo(() => {
    const openingCr = roundCurrency(filteredAccounts.reduce((s, a) => s + a.openingBalanceCr, 0));
    const debit = roundCurrency(filteredAccounts.reduce((s, a) => s + a.totalDebit, 0));
    const credit = roundCurrency(filteredAccounts.reduce((s, a) => s + a.totalCredit, 0));
    const closingCr = roundCurrency(filteredAccounts.reduce((s, a) => s + a.closingBalanceCr, 0));
    const vouchers = filteredAccounts.reduce((s, a) => s + a.voucherCount, 0);
    return { openingCr, debit, credit, closingCr, vouchers };
  }, [filteredAccounts]);

  const selectedVendor = useMemo(
    () => accounts.find((a) => a.vendorId === selectedVendorId) ?? null,
    [accounts, selectedVendorId],
  );

  const filteredMonths = useMemo(() => {
    if (!selectedVendor) return [];
    return filterVendorMonthRows(selectedVendor.months, {
      searchQuery: monthSearch,
      monthFilter: monthLabelColFilter,
      vouchersFilter: monthVouchersColFilter,
      openingFilter: monthOpeningColFilter,
      debitFilter: monthDebitColFilter,
      creditFilter: monthCreditColFilter,
      closingFilter: monthClosingColFilter,
      balanceTypeFilter: monthBalanceTypeColFilter,
    });
  }, [
    selectedVendor,
    monthSearch,
    monthLabelColFilter,
    monthVouchersColFilter,
    monthOpeningColFilter,
    monthDebitColFilter,
    monthCreditColFilter,
    monthClosingColFilter,
    monthBalanceTypeColFilter,
  ]);

  const selectedMonthRow = useMemo(() => {
    if (!selectedVendor || !selectedMonthKey) return null;
    return selectedVendor.months.find((m) => m.monthKey === selectedMonthKey) ?? null;
  }, [selectedVendor, selectedMonthKey]);

  const filteredVouchers = useMemo(() => {
    if (!selectedMonthRow) return [];
    return filterVendorVouchers(selectedMonthRow.vouchers, {
      searchQuery: voucherSearch,
      dateFilter: vDateColFilter,
      voucherNoFilter: vNumberColFilter,
      voucherTypeFilter: vTypeColFilter,
      particularsFilter: vParticularsColFilter,
      refFilter: vRefColFilter,
      debitFilter: vDebitColFilter,
      creditFilter: vCreditColFilter,
      balanceFilter: vBalanceColFilter,
      statusFilter: vStatusColFilter,
    });
  }, [
    selectedMonthRow,
    voucherSearch,
    vDateColFilter,
    vNumberColFilter,
    vTypeColFilter,
    vParticularsColFilter,
    vRefColFilter,
    vDebitColFilter,
    vCreditColFilter,
    vBalanceColFilter,
    vStatusColFilter,
  ]);

  const hasLayer1ColumnFilters =
    ledgerSearch.trim() !== "" ||
    codeColFilter.trim() !== "" ||
    vendorColFilter.trim() !== "" ||
    openingColFilter.trim() !== "" ||
    debitColFilter.trim() !== "" ||
    creditColFilter.trim() !== "" ||
    closingColFilter.trim() !== "" ||
    vouchersColFilter.trim() !== "" ||
    balanceTypeColFilter !== "ALL";

  const hasLayer2ColumnFilters =
    monthSearch.trim() !== "" ||
    monthLabelColFilter.trim() !== "" ||
    monthVouchersColFilter.trim() !== "" ||
    monthOpeningColFilter.trim() !== "" ||
    monthDebitColFilter.trim() !== "" ||
    monthCreditColFilter.trim() !== "" ||
    monthClosingColFilter.trim() !== "" ||
    monthBalanceTypeColFilter !== "ALL";

  const hasLayer3ColumnFilters =
    voucherSearch.trim() !== "" ||
    vDateColFilter.trim() !== "" ||
    vNumberColFilter.trim() !== "" ||
    vTypeColFilter !== "ALL" ||
    vParticularsColFilter.trim() !== "" ||
    vRefColFilter.trim() !== "" ||
    vDebitColFilter.trim() !== "" ||
    vCreditColFilter.trim() !== "" ||
    vBalanceColFilter.trim() !== "" ||
    vStatusColFilter !== "ALL";

  function clearLayer1Filters() {
    setLedgerSearch("");
    setCodeColFilter("");
    setVendorColFilter("");
    setOpeningColFilter("");
    setDebitColFilter("");
    setCreditColFilter("");
    setClosingColFilter("");
    setVouchersColFilter("");
    setBalanceTypeColFilter("ALL");
  }

  function clearLayer2Filters() {
    setMonthSearch("");
    setMonthLabelColFilter("");
    setMonthVouchersColFilter("");
    setMonthOpeningColFilter("");
    setMonthDebitColFilter("");
    setMonthCreditColFilter("");
    setMonthClosingColFilter("");
    setMonthBalanceTypeColFilter("ALL");
  }

  function clearLayer3Filters() {
    setVoucherSearch("");
    setVDateColFilter("");
    setVNumberColFilter("");
    setVTypeColFilter("ALL");
    setVParticularsColFilter("");
    setVRefColFilter("");
    setVDebitColFilter("");
    setVCreditColFilter("");
    setVBalanceColFilter("");
    setVStatusColFilter("ALL");
  }

  function handleOpenVendorMonths(vendorId: string) {
    clearLayer2Filters();
    setSelectedMonthKey(null);
    setSelectedVendorId(vendorId);
  }

  function handleOpenMonthVouchers(monthKey: string) {
    clearLayer3Filters();
    setSelectedMonthKey(monthKey);
  }

  function handleExportVendorLedgerCsv() {
    const csv = toCsvContent(
      [
        "Vendor Code",
        "Vendor / Ledger Account",
        "Opening Balance (Cr/Dr)",
        "Total Debit / Paid (INR)",
        "Total Credit / Billed (INR)",
        "Closing Balance (Cr/Dr)",
        "Vouchers Count",
        "Balance Status",
      ],
      filteredAccounts.map((acc) => [
        acc.vendorCode,
        acc.vendorName,
        formatTallyBalance(acc.openingBalanceCr),
        acc.totalDebit,
        acc.totalCredit,
        formatTallyBalance(acc.closingBalanceCr),
        acc.voucherCount,
        acc.balanceType,
      ]),
    );
    downloadCsvFile(`tally-vendor-ledger-${todayIso()}.csv`, csv);
    toast.success("Downloaded Tally Vendor Ledger CSV.");
  }

  function handleExportVendorMonthsCsv() {
    if (!selectedVendor) return;
    const csv = toCsvContent(
      [
        "Vendor Code",
        "Vendor Name",
        "Month / Period",
        "Vouchers",
        "Purchase Bills",
        "Payment Vouchers",
        "Opening Balance",
        "Debit / Paid (INR)",
        "Credit / Billed (INR)",
        "Closing Balance",
        "Status",
      ],
      filteredMonths.map((m) => [
        m.vendorCode,
        m.vendorName,
        m.monthLabel,
        m.voucherCount,
        m.purchaseBillCount,
        m.paymentVoucherCount,
        formatTallyBalance(m.openingBalanceCr),
        m.totalDebit,
        m.totalCredit,
        formatTallyBalance(m.closingBalanceCr),
        m.balanceType,
      ]),
    );
    downloadCsvFile(
      `vendor-ledger-${selectedVendor.vendorCode.toLowerCase()}-months-${todayIso()}.csv`,
      csv,
    );
    toast.success(`Downloaded Month-Wise Summary CSV for ${selectedVendor.vendorName}.`);
  }

  function handleExportMonthVouchersCsv() {
    if (!selectedVendor || !selectedMonthRow) return;
    const csv = toCsvContent(
      [
        "Date",
        "Voucher / Invoice No",
        "Voucher Type",
        "Particulars",
        "Narration",
        "Reference (PO / GRN / UTR)",
        "Tax %",
        "Tax Amount (INR)",
        "Debit / Dr (INR)",
        "Credit / Cr (INR)",
        "Running Balance",
        "Status",
      ],
      filteredVouchers.map((v) => [
        v.dateIso,
        v.voucherNumber,
        v.voucherType,
        v.particulars,
        v.narration,
        v.referenceDoc,
        v.taxPercent,
        v.taxAmount,
        v.debitAmount,
        v.creditAmount,
        formatTallyBalance(v.runningBalanceCr),
        v.status,
      ]),
    );
    downloadCsvFile(
      `vendor-ledger-${selectedVendor.vendorCode.toLowerCase()}-${selectedMonthRow.monthKey}-vouchers.csv`,
      csv,
    );
    toast.success(
      `Downloaded ${selectedMonthRow.monthLabel} Invoices & Vouchers CSV for ${selectedVendor.vendorName}.`,
    );
  }

  return (
    <div className="space-y-5">
      {/* LAYER 1: TALLY VENDOR LEDGER KPI STRIP */}
      <section
        aria-label="Tally Vendor Ledger KPI Summary"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Sundry Creditor Accounts
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {filteredAccounts.length} Vendor(s)
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {ledgerTotals.vouchers} total ledger voucher(s)
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Opening Balance (b/f)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {formatTallyBalance(ledgerTotals.openingCr)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Brought forward balance</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Total Debit (Paid / Dr)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
            {formatTallyInr(ledgerTotals.debit)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Payments &amp; debit notes</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Total Credit (Billed / Cr)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-800">
            {formatTallyInr(ledgerTotals.credit)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Purchase bills &amp; inward GRNs</p>
        </div>

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
            Closing Balance (c/f)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {formatTallyBalance(ledgerTotals.closingCr)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Click any vendor to drill down</p>
        </div>
      </section>

      {/* LAYER 1: TALLY VENDOR LEDGER TABLE */}
      <section
        aria-label="Tally Vendor Ledger accounts table"
        className="rounded-xl border border-border bg-card overflow-hidden shadow-xs"
      >
        <div className="border-b border-border bg-muted/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Scale className="size-4 text-primary shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Tally-Style Vendor Ledger Register — Sundry Creditors ({filteredAccounts.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Click any vendor row to open its full-screen Month-Wise Summary, then click a month
                to inspect individual Purchase Invoices &amp; Payment Vouchers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search vendor ledger accounts"
                placeholder="Search vendor, code, invoice, balance..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                className="h-8 pl-8 bg-background text-xs"
              />
            </div>

            {hasLayer1ColumnFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearLayer1Filters}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset Column Filters
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportVendorLedgerCsv}
              className="h-8 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export Ledger CSV
            </Button>
          </div>
        </div>

        {/* Desktop Tally Excel-like Grid with Per-Column Header Filters */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pl-4 pr-2 border-r border-border/60 w-28">Code</th>
                <th className="py-2.5 px-3 border-r border-border/60">
                  Particulars (Vendor Account)
                </th>
                <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                  Opening Bal
                </th>
                <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                  Debit (Paid / Dr)
                </th>
                <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                  Credit (Billed / Cr)
                </th>
                <th className="py-2.5 px-3 border-r border-border/60 text-right w-40">
                  Closing Balance
                </th>
                <th className="py-2.5 px-2.5 border-r border-border/60 text-center w-24">
                  Vouchers
                </th>
                <th className="py-2.5 px-3 border-r border-border/60 text-center w-36">Status</th>
                <th className="py-2.5 pl-3 pr-4 text-right w-40">Drill-Down</th>
              </tr>

              {/* Row 2: Column Header Filters on EVERY Column */}
              <tr className="border-b border-border bg-muted/20 text-xs">
                <th className="p-1.5 pl-4 pr-2 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by code"
                    placeholder="Code..."
                    value={codeColFilter}
                    onChange={(e) => setCodeColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-3 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by vendor name"
                    placeholder="Filter vendor account name..."
                    value={vendorColFilter}
                    onChange={(e) => setVendorColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-xs"
                  />
                </th>
                <th className="p-1.5 px-3 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by opening balance"
                    placeholder="Opening..."
                    value={openingColFilter}
                    onChange={(e) => setOpeningColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-right text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-3 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by debit amount"
                    placeholder="Debit Dr..."
                    value={debitColFilter}
                    onChange={(e) => setDebitColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-right text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-3 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by credit amount"
                    placeholder="Credit Cr..."
                    value={creditColFilter}
                    onChange={(e) => setCreditColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-right text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-3 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by closing balance"
                    placeholder="Closing..."
                    value={closingColFilter}
                    onChange={(e) => setClosingColFilter(e.target.value)}
                    className="h-7 px-2 bg-background text-right text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-2 border-r border-border/60">
                  <Input
                    type="text"
                    aria-label="Filter vendor ledger by voucher count"
                    placeholder="Count..."
                    value={vouchersColFilter}
                    onChange={(e) => setVouchersColFilter(e.target.value)}
                    className="h-7 px-1.5 bg-background text-center text-xs font-mono"
                  />
                </th>
                <th className="p-1.5 px-2.5 border-r border-border/60">
                  <Select value={balanceTypeColFilter} onValueChange={setBalanceTypeColFilter}>
                    <SelectTrigger
                      aria-label="Filter vendor ledger by balance status"
                      className="h-7 bg-background px-2 text-xs"
                    >
                      <SelectValue placeholder="All" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Statuses</SelectItem>
                      <SelectItem value="Payable (Cr)">Payable (Cr)</SelectItem>
                      <SelectItem value="Settled">Settled</SelectItem>
                      <SelectItem value="Advance (Dr)">Advance (Dr)</SelectItem>
                    </SelectContent>
                  </Select>
                </th>
                <th className="p-1.5 pl-2 pr-4 text-right">
                  {hasLayer1ColumnFilters ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={clearLayer1Filters}
                      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Clear
                    </Button>
                  ) : (
                    <span className="text-[11px] text-muted-foreground font-normal">Click row</span>
                  )}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {filteredAccounts.map((acc) => (
                <tr
                  key={acc.vendorId}
                  onClick={() => handleOpenVendorMonths(acc.vendorId)}
                  className="group hover:bg-primary/5 transition-colors cursor-pointer"
                >
                  <td className="py-3 pl-4 pr-2 border-r border-border/40 font-mono font-bold text-foreground whitespace-nowrap">
                    {acc.vendorCode}
                  </td>
                  <td className="py-3 px-3 border-r border-border/40">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground group-hover:text-primary transition-colors">
                          {acc.vendorName}
                        </p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {acc.activeMonthsCount} active month(s) · Last voucher{" "}
                          {acc.lastActivityDate}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 border-r border-border/40 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                    {formatTallyBalance(acc.openingBalanceCr)}
                  </td>
                  <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                    {formatTallyInr(acc.totalDebit)}
                  </td>
                  <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-amber-800 whitespace-nowrap">
                    {formatTallyInr(acc.totalCredit)}
                  </td>
                  <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-bold tabular-nums text-foreground whitespace-nowrap">
                    {formatTallyBalance(acc.closingBalanceCr)}
                  </td>
                  <td className="py-3 px-2.5 border-r border-border/40 text-center font-mono font-semibold tabular-nums">
                    {acc.voucherCount}
                  </td>
                  <td className="py-3 px-3 border-r border-border/40 text-center whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getBalanceBadgeClass(
                        acc.balanceType,
                      )}`}
                    >
                      {acc.balanceType}
                    </span>
                  </td>
                  <td
                    className="py-3 pl-3 pr-4 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenVendorMonths(acc.vendorId)}
                      className="h-8 gap-1 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer"
                    >
                      Month Summary
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}

              {filteredAccounts.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                    No vendor ledger accounts match the current column filters.
                  </td>
                </tr>
              )}
            </tbody>

            {filteredAccounts.length > 0 && (
              <tfoot className="border-t-2 border-border bg-muted/40 font-semibold text-xs sm:text-sm">
                <tr>
                  <td colSpan={2} className="py-3 pl-4 pr-3 text-foreground">
                    Grand Total ({filteredAccounts.length} Sundry Creditor Ledger(s))
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-foreground whitespace-nowrap">
                    {formatTallyBalance(ledgerTotals.openingCr)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    {formatTallyInr(ledgerTotals.debit)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                    {formatTallyInr(ledgerTotals.credit)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-primary whitespace-nowrap">
                    {formatTallyBalance(ledgerTotals.closingCr)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono tabular-nums text-foreground">
                    {ledgerTotals.vouchers}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Mobile Responsive Vendor Ledger Cards */}
        <div className="md:hidden divide-y divide-border">
          <div className="p-3 bg-muted/20 flex items-center gap-2">
            <Select value={balanceTypeColFilter} onValueChange={setBalanceTypeColFilter}>
              <SelectTrigger
                aria-label="Mobile filter by vendor balance status"
                className="h-8 bg-background text-xs flex-1"
              >
                <SelectValue placeholder="All Balance Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="Payable (Cr)">Payable (Cr)</SelectItem>
                <SelectItem value="Settled">Settled</SelectItem>
                <SelectItem value="Advance (Dr)">Advance (Dr)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {filteredAccounts.map((acc) => (
            <div
              key={acc.vendorId}
              onClick={() => handleOpenVendorMonths(acc.vendorId)}
              className="p-3.5 space-y-2.5 text-xs hover:bg-muted/20 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-bold text-primary">{acc.vendorCode}</p>
                  <p className="font-semibold text-sm text-foreground break-words">
                    {acc.vendorName}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {acc.activeMonthsCount} month(s) · {acc.voucherCount} voucher(s)
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getBalanceBadgeClass(
                    acc.balanceType,
                  )}`}
                >
                  {acc.balanceType}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 font-mono text-[11px]">
                <div>
                  <span className="text-muted-foreground block text-[10px]">Debit (Dr)</span>
                  <span className="font-semibold text-emerald-700">
                    {formatTallyInr(acc.totalDebit)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">Credit (Cr)</span>
                  <span className="font-semibold text-amber-800">
                    {formatTallyInr(acc.totalCredit)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-muted-foreground block text-[10px]">Closing Bal</span>
                  <span className="font-bold text-foreground">
                    {formatTallyBalance(acc.closingBalanceCr)}
                  </span>
                </div>
              </div>

              <div className="pt-1 flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenVendorMonths(acc.vendorId);
                  }}
                  className="h-9 w-full justify-between px-3 text-xs font-semibold border-primary/30 text-primary cursor-pointer"
                >
                  <span>Open Month-Wise Summary</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* LAYER 2: STACKED FULL-SCREEN / FIT-TO-SCREEN MODAL FOR VENDOR MONTH-WISE SUMMARY */}
      {selectedVendor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedVendor.vendorName} Month-Wise Ledger Summary`}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-2 sm:p-4 overflow-hidden"
        >
          <div className="flex h-full w-full max-w-[1440px] max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
            {/* Layer 2 Modal Header */}
            <header className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedMonthKey(null);
                      setSelectedVendorId(null);
                    }}
                    className="h-9 gap-1.5 px-3 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Back to Vendor Ledger
                  </Button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>Tally Vendor Ledger</span>
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                      <span className="font-mono font-semibold text-primary">
                        {selectedVendor.vendorCode}
                      </span>
                      <span className="hidden sm:inline-flex items-center rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Layer 2 · Month-Wise Summary
                      </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-semibold text-foreground truncate">
                      {selectedVendor.vendorName} — Month-Wise Ledger Summary
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportVendorMonthsCsv}
                    className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    Export Months CSV
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Close vendor month-wise summary"
                    onClick={() => {
                      setSelectedMonthKey(null);
                      setSelectedVendorId(null);
                    }}
                    className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Close</span>
                  </Button>
                </div>
              </div>

              {/* Vendor Ledger Summary Strip */}
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Opening Balance
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-foreground">
                    {formatTallyBalance(selectedVendor.openingBalanceCr)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Debit (Paid / Dr)
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-emerald-700">
                    {formatTallyInr(selectedVendor.totalDebit)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Credit (Billed / Cr)
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-amber-800">
                    {formatTallyInr(selectedVendor.totalCredit)}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Closing Balance
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-foreground">
                    {formatTallyBalance(selectedVendor.closingBalanceCr)}
                  </p>
                </div>
              </div>
            </header>

            {/* Layer 2 Scrollable Content: Month-Wise Breakdown Table */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="size-4 text-primary" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-semibold text-foreground">
                      Tally Monthly Breakdown ({filteredMonths.length} Month Period(s)) — Click any
                      month to view its Invoices &amp; Vouchers
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        type="search"
                        aria-label="Search vendor month-wise summary"
                        placeholder="Search month, invoice, amount..."
                        value={monthSearch}
                        onChange={(e) => setMonthSearch(e.target.value)}
                        className="h-8 pl-8 bg-background text-xs"
                      />
                    </div>
                    {hasLayer2ColumnFilters && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearLayer2Filters}
                        className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                        Reset Filters
                      </Button>
                    )}
                  </div>
                </div>

                {/* Desktop Month-Wise Table with Column Header Filters */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="py-2.5 pl-4 pr-3 border-r border-border/60">
                          Month / Period
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-center w-36">
                          Vouchers
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                          Opening Bal
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                          Debit (Paid / Dr)
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                          Credit (Billed / Cr)
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-40">
                          Closing Balance
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-center w-36">
                          Status
                        </th>
                        <th className="py-2.5 pl-3 pr-4 text-right w-44">Invoice Drill-Down</th>
                      </tr>

                      {/* Column Header Filter Row */}
                      <tr className="border-b border-border bg-muted/20 text-xs">
                        <th className="p-1.5 pl-4 pr-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by month name"
                            placeholder="Filter month (e.g. Dec)..."
                            value={monthLabelColFilter}
                            onChange={(e) => setMonthLabelColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-xs"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by voucher count"
                            placeholder="Count..."
                            value={monthVouchersColFilter}
                            onChange={(e) => setMonthVouchersColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-center text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by opening balance"
                            placeholder="Opening..."
                            value={monthOpeningColFilter}
                            onChange={(e) => setMonthOpeningColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by debit"
                            placeholder="Debit..."
                            value={monthDebitColFilter}
                            onChange={(e) => setMonthDebitColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by credit"
                            placeholder="Credit..."
                            value={monthCreditColFilter}
                            onChange={(e) => setMonthCreditColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month summary by closing balance"
                            placeholder="Closing..."
                            value={monthClosingColFilter}
                            onChange={(e) => setMonthClosingColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-2.5 border-r border-border/60">
                          <Select
                            value={monthBalanceTypeColFilter}
                            onValueChange={setMonthBalanceTypeColFilter}
                          >
                            <SelectTrigger
                              aria-label="Filter month summary by balance status"
                              className="h-7 bg-background px-2 text-xs"
                            >
                              <SelectValue placeholder="All" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ALL">All</SelectItem>
                              <SelectItem value="Payable (Cr)">Payable (Cr)</SelectItem>
                              <SelectItem value="Settled">Settled</SelectItem>
                              <SelectItem value="Advance (Dr)">Advance (Dr)</SelectItem>
                            </SelectContent>
                          </Select>
                        </th>
                        <th className="p-1.5 pl-2 pr-4 text-right">
                          <span className="text-[11px] text-muted-foreground font-normal">
                            Click month
                          </span>
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-border">
                      {filteredMonths.map((m) => (
                        <tr
                          key={m.monthKey}
                          onClick={() => handleOpenMonthVouchers(m.monthKey)}
                          className="group hover:bg-primary/5 transition-colors cursor-pointer"
                        >
                          <td className="py-3 pl-4 pr-3 border-r border-border/40">
                            <p className="font-semibold text-foreground group-hover:text-primary transition-colors">
                              {m.monthLabel}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              Period {m.monthKey}
                            </p>
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-center">
                            <span className="font-mono font-semibold text-foreground">
                              {m.voucherCount}
                            </span>
                            <span className="block text-[11px] text-muted-foreground font-mono">
                              {m.purchaseBillCount} bill · {m.paymentVoucherCount} pmt
                            </span>
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                            {formatTallyBalance(m.openingBalanceCr)}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatTallyInr(m.totalDebit)}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-amber-800 whitespace-nowrap">
                            {formatTallyInr(m.totalCredit)}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-bold tabular-nums text-foreground whitespace-nowrap">
                            {formatTallyBalance(m.closingBalanceCr)}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getBalanceBadgeClass(
                                m.balanceType,
                              )}`}
                            >
                              {m.balanceType}
                            </span>
                          </td>
                          <td
                            className="py-3 pl-3 pr-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenMonthVouchers(m.monthKey)}
                              className="h-8 gap-1 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer"
                            >
                              View Invoices ({m.voucherCount})
                              <ChevronRight className="size-3.5" aria-hidden="true" />
                            </Button>
                          </td>
                        </tr>
                      ))}

                      {filteredMonths.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-10 text-center text-xs text-muted-foreground"
                          >
                            No monthly periods match the current filter criteria.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Month-Wise Cards */}
                <div className="md:hidden divide-y divide-border">
                  {filteredMonths.map((m) => (
                    <div
                      key={m.monthKey}
                      onClick={() => handleOpenMonthVouchers(m.monthKey)}
                      className="p-3.5 space-y-2.5 text-xs hover:bg-muted/20 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-foreground">{m.monthLabel}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {m.voucherCount} voucher(s) ({m.purchaseBillCount} bill ·{" "}
                            {m.paymentVoucherCount} payment)
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getBalanceBadgeClass(
                            m.balanceType,
                          )}`}
                        >
                          {m.balanceType}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 font-mono text-[11px]">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">
                            Debit (Dr)
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {formatTallyInr(m.totalDebit)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">
                            Credit (Cr)
                          </span>
                          <span className="font-semibold text-amber-800">
                            {formatTallyInr(m.totalCredit)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">
                            Closing Bal
                          </span>
                          <span className="font-bold text-foreground">
                            {formatTallyBalance(m.closingBalanceCr)}
                          </span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMonthVouchers(m.monthKey);
                        }}
                        className="h-9 w-full justify-between px-3 text-xs font-semibold border-primary/30 text-primary cursor-pointer"
                      >
                        <span>View Month Invoices &amp; Vouchers ({m.voucherCount})</span>
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LAYER 3: STACKED FULL-SCREEN / FIT-TO-SCREEN MODAL FOR MONTH-TO-INVOICE & VOUCHER DETAILS */}
      {selectedVendor && selectedMonthRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedVendor.vendorName} — ${selectedMonthRow.monthLabel} Invoices and Vouchers`}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 backdrop-blur-xs p-2 sm:p-4 overflow-hidden"
        >
          <div className="flex h-full w-full max-w-[1440px] max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
            {/* Layer 3 Modal Header */}
            <header className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedMonthKey(null)}
                    className="h-9 gap-1.5 px-3 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Back to Month Summary
                  </Button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{selectedVendor.vendorName}</span>
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                      <span className="font-semibold text-primary">
                        {selectedMonthRow.monthLabel}
                      </span>
                      <span className="hidden sm:inline-flex items-center rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Layer 3 · Month Invoices &amp; Vouchers
                      </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-semibold text-foreground truncate">
                      {selectedMonthRow.monthLabel} — Tally Voucher &amp; Invoice Register (
                      {selectedVendor.vendorCode})
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Quick Month Switcher inside Layer 3 */}
                  <div className="hidden lg:flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1">
                    {selectedVendor.months.map((m) => (
                      <button
                        key={m.monthKey}
                        type="button"
                        onClick={() => handleOpenMonthVouchers(m.monthKey)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          m.monthKey === selectedMonthRow.monthKey
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {m.monthLabel}
                      </button>
                    ))}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportMonthVouchersCsv}
                    className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    Export Month CSV
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Close month invoice details"
                    onClick={() => setSelectedMonthKey(null)}
                    className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Close</span>
                  </Button>
                </div>
              </div>

              {/* Month KPI Bar */}
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Month Opening Bal
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-foreground">
                    {formatTallyBalance(selectedMonthRow.openingBalanceCr)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Month Debit (Paid / Dr)
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-emerald-700">
                    {formatTallyInr(selectedMonthRow.totalDebit)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Month Credit (Billed / Cr)
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-amber-800">
                    {formatTallyInr(selectedMonthRow.totalCredit)}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Month Closing Bal
                  </p>
                  <p className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-foreground">
                    {formatTallyBalance(selectedMonthRow.closingBalanceCr)}
                  </p>
                </div>
              </div>
            </header>

            {/* Layer 3 Scrollable Content: Detailed Month Invoices & Vouchers Table */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="size-4 text-primary" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-semibold text-foreground">
                      {selectedMonthRow.monthLabel} Invoices &amp; Ledger Vouchers (
                      {filteredVouchers.length})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        type="search"
                        aria-label="Search month invoices and vouchers"
                        placeholder="Search invoice no, item, PO, UTR..."
                        value={voucherSearch}
                        onChange={(e) => setVoucherSearch(e.target.value)}
                        className="h-8 pl-8 bg-background text-xs"
                      />
                    </div>
                    {hasLayer3ColumnFilters && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearLayer3Filters}
                        className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                        Reset Filters
                      </Button>
                    )}
                  </div>
                </div>

                {/* Desktop Voucher & Invoice Register with Per-Column Header Filters */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="py-2.5 pl-4 pr-2 border-r border-border/60 w-28">Date</th>
                        <th className="py-2.5 px-3 border-r border-border/60 w-36">
                          Invoice / Voucher No
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 w-36">Voucher Type</th>
                        <th className="py-2.5 px-3 border-r border-border/60">
                          Particulars &amp; Itemized Breakdown
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 w-36">
                          PO / GRN / Ref
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-32">
                          Debit (Dr)
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-32">
                          Credit (Cr)
                        </th>
                        <th className="py-2.5 px-3 border-r border-border/60 text-right w-36">
                          Running Bal
                        </th>
                        <th className="py-2.5 pl-2.5 pr-4 text-center w-28">Status</th>
                      </tr>

                      {/* Column Header Filter Row */}
                      <tr className="border-b border-border bg-muted/20 text-xs">
                        <th className="p-1.5 pl-4 pr-2 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by date"
                            placeholder="YYYY-MM-DD"
                            value={vDateColFilter}
                            onChange={(e) => setVDateColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by invoice or voucher number"
                            placeholder="Bill / VP No..."
                            value={vNumberColFilter}
                            onChange={(e) => setVNumberColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-2.5 border-r border-border/60">
                          <Select value={vTypeColFilter} onValueChange={setVTypeColFilter}>
                            <SelectTrigger
                              aria-label="Filter month vouchers by voucher type"
                              className="h-7 bg-background px-2 text-xs"
                            >
                              <SelectValue placeholder="All Types" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ALL">All Types</SelectItem>
                              <SelectItem value="Purchase Bill">Purchase Bill</SelectItem>
                              <SelectItem value="Vendor Payment">Vendor Payment</SelectItem>
                              <SelectItem value="Debit Note">Debit Note</SelectItem>
                              <SelectItem value="Credit Note">Credit Note</SelectItem>
                            </SelectContent>
                          </Select>
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by particulars or narration"
                            placeholder="Filter narration or item particulars..."
                            value={vParticularsColFilter}
                            onChange={(e) => setVParticularsColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-xs"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by PO or reference document"
                            placeholder="PO / GRN / UTR..."
                            value={vRefColFilter}
                            onChange={(e) => setVRefColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by debit amount"
                            placeholder="Debit..."
                            value={vDebitColFilter}
                            onChange={(e) => setVDebitColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by credit amount"
                            placeholder="Credit..."
                            value={vCreditColFilter}
                            onChange={(e) => setVCreditColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 px-3 border-r border-border/60">
                          <Input
                            type="text"
                            aria-label="Filter month vouchers by running balance"
                            placeholder="Balance..."
                            value={vBalanceColFilter}
                            onChange={(e) => setVBalanceColFilter(e.target.value)}
                            className="h-7 px-2 bg-background text-right text-xs font-mono"
                          />
                        </th>
                        <th className="p-1.5 pl-2 pr-4">
                          <Select value={vStatusColFilter} onValueChange={setVStatusColFilter}>
                            <SelectTrigger
                              aria-label="Filter month vouchers by status"
                              className="h-7 bg-background px-2 text-xs"
                            >
                              <SelectValue placeholder="All" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ALL">All</SelectItem>
                              <SelectItem value="Paid">Paid</SelectItem>
                              <SelectItem value="Partial">Partial</SelectItem>
                              <SelectItem value="Unpaid">Unpaid</SelectItem>
                              <SelectItem value="Settled">Settled</SelectItem>
                            </SelectContent>
                          </Select>
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-border">
                      {filteredVouchers.map((v) => (
                        <tr key={v.id} className="hover:bg-muted/20 align-top">
                          <td className="py-3 pl-4 pr-2 border-r border-border/40 font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {v.dateIso}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 font-mono font-bold text-foreground whitespace-nowrap">
                            {v.voucherNumber}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getVoucherTypeBadgeClass(
                                v.voucherType,
                              )}`}
                            >
                              {v.voucherType}
                            </span>
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 space-y-2">
                            <div>
                              <p className="font-semibold text-foreground">{v.particulars}</p>
                              <p className="text-xs text-muted-foreground">{v.narration}</p>
                            </div>

                            {v.lineItems.length > 0 && (
                              <div className="rounded-lg border border-border/70 bg-muted/20 p-2 text-xs space-y-1">
                                <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground border-b border-border/60 pb-1">
                                  <span>Invoice Item Breakdown ({v.lineItems.length})</span>
                                  <span>
                                    Subtotal {formatTallyInr(v.subtotalAmount)} + GST {v.taxPercent}
                                    % ({formatTallyInr(v.taxAmount)})
                                  </span>
                                </div>
                                {v.lineItems.map((ln) => (
                                  <div
                                    key={ln.id}
                                    className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]"
                                  >
                                    <span className="text-foreground">
                                      <strong className="font-semibold">{ln.itemCode}</strong> ·{" "}
                                      {ln.itemName}
                                    </span>
                                    <span className="text-muted-foreground">
                                      {ln.qty} {ln.uom} × {formatTallyInr(ln.rate)} ={" "}
                                      <strong className="text-foreground">
                                        {formatTallyInr(ln.amount)}
                                      </strong>
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {v.referenceDoc}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                            {v.debitAmount > 0 ? formatTallyInr(v.debitAmount) : "—"}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-semibold tabular-nums text-amber-800 whitespace-nowrap">
                            {v.creditAmount > 0 ? formatTallyInr(v.creditAmount) : "—"}
                          </td>
                          <td className="py-3 px-3 border-r border-border/40 text-right font-mono font-bold tabular-nums text-foreground whitespace-nowrap">
                            {formatTallyBalance(v.runningBalanceCr)}
                          </td>
                          <td className="py-3 pl-2.5 pr-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getVoucherStatusBadgeClass(
                                v.status,
                              )}`}
                            >
                              {v.status}
                            </span>
                          </td>
                        </tr>
                      ))}

                      {filteredVouchers.length === 0 && (
                        <tr>
                          <td
                            colSpan={9}
                            className="py-10 text-center text-xs text-muted-foreground"
                          >
                            No invoices or vouchers match the current filter criteria.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Responsive Invoice & Voucher Cards */}
                <div className="md:hidden divide-y divide-border">
                  {filteredVouchers.map((v) => (
                    <div key={v.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-foreground">
                              {v.voucherNumber}
                            </span>
                            <span
                              className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getVoucherTypeBadgeClass(
                                v.voucherType,
                              )}`}
                            >
                              {v.voucherType}
                            </span>
                          </div>
                          <p className="mt-1 font-semibold text-foreground break-words">
                            {v.particulars}
                          </p>
                          <p className="text-[11px] text-muted-foreground break-words">
                            {v.narration}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {v.dateIso} · Ref: {v.referenceDoc}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getVoucherStatusBadgeClass(
                            v.status,
                          )}`}
                        >
                          {v.status}
                        </span>
                      </div>

                      {v.lineItems.length > 0 && (
                        <div className="rounded-lg border border-border/70 bg-muted/20 p-2 space-y-1 font-mono text-[11px]">
                          {v.lineItems.map((ln) => (
                            <div key={ln.id} className="flex items-center justify-between gap-2">
                              <span className="truncate text-foreground">
                                {ln.itemCode} · {ln.itemName}
                              </span>
                              <span className="shrink-0 font-semibold text-foreground">
                                {ln.qty} × {formatTallyInr(ln.rate)} = {formatTallyInr(ln.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 font-mono text-[11px]">
                        <div>
                          <span className="text-muted-foreground block text-[10px]">
                            Debit (Dr)
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {v.debitAmount > 0 ? formatTallyInr(v.debitAmount) : "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[10px]">
                            Credit (Cr)
                          </span>
                          <span className="font-semibold text-amber-800">
                            {v.creditAmount > 0 ? formatTallyInr(v.creditAmount) : "—"}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block text-[10px]">
                            Running Bal
                          </span>
                          <span className="font-bold text-foreground">
                            {formatTallyBalance(v.runningBalanceCr)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

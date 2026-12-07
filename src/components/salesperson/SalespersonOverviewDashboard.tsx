import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, FileSpreadsheet } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildOverviewRows,
  resolveDateRange,
  rowsToCsv,
  sumRows,
  type DatePreset,
  type OverviewRow,
} from "@/utils/salesperson-overview";
import type {
  SalespersonInvoice,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
  SalespersonStockLedgerEntry,
} from "@/utils/salesperson-types";

type SortKey = keyof OverviewRow;
const COLUMNS: { key: SortKey; label: string; money?: boolean; num?: boolean }[] = [
  { key: "code", label: "Code" },
  { key: "name", label: "Name" },
  { key: "status", label: "Status" },
  { key: "invoiceCount", label: "Invoices", num: true },
  { key: "salesTotal", label: "Sales Total", money: true },
  { key: "collected", label: "Collected", money: true },
  { key: "due", label: "Due", money: true },
  { key: "stockIssued", label: "Stock Issued", num: true },
  { key: "stockSold", label: "Stock Sold", num: true },
  { key: "stockReturned", label: "Stock Returned", num: true },
  { key: "stockAvailable", label: "Available Now", num: true },
  { key: "issueValue", label: "Issue Value (not sales)", money: true },
];
const PRESETS: { value: DatePreset; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "thisWeek", label: "This week" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "custom", label: "Custom" },
];
const PAGE_SIZE = 10;
const money = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function SalespersonOverviewDashboard(props: {
  salespersons: SalespersonRecord[];
  invoices: SalespersonInvoice[];
  stockIssues: SalespersonStockIssue[];
  stockLedger: SalespersonStockLedgerEntry[];
  stockBalances: SalespersonStockBalance[];
}) {
  const [preset, setPreset] = useState<DatePreset>("all");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [spFilter, setSpFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("salesTotal");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);

  const range = useMemo(() => resolveDateRange(preset, new Date(), custom), [preset, custom]);
  const allRows = useMemo(() => buildOverviewRows({ ...props, range }), [props, range]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allRows.filter((r) => {
      if (spFilter !== "All" && r.id !== spFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const x = a[sortKey];
      const y = b[sortKey];
      return (
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y))) * dir
      );
    });
  }, [allRows, spFilter, search, sortKey, sortDir]);

  const totals = useMemo(() => sumRows(rows), [rows]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const activeCount = props.salespersons.filter((s) => s.status === "Active").length;
  const unassigned = allRows.find((r) => r.name === "Unassigned" && r.code === "—");

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const exportData = () => rows.map((r) => COLUMNS.map((c) => r[c.key]));
  const fileBase = `salesperson-overview-${range.from || "all"}${range.to ? `_${range.to}` : ""}`;

  function exportCsv() {
    const csv = rowsToCsv(
      COLUMNS.map((c) => c.label),
      exportData(),
    );
    download(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }), `${fileBase}.csv`);
  }
  async function exportXlsx() {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const header = COLUMNS.map((c) => ({ value: c.label, fontWeight: "bold" as const }));
    const body = exportData().map((r) => r.map((v) => ({ value: v })));
    const blob = await writeXlsxFile([header, ...body], {
      sheet: "Overview",
      stickyRowsCount: 1,
    }).toBlob();
    download(blob, `${fileBase}.xlsx`);
  }

  const kpis = [
    { label: "Salespersons", value: `${props.salespersons.length}`, hint: `${activeCount} active` },
    {
      label: "Sales Total",
      value: money(totals.salesTotal),
      hint: `${totals.invoiceCount} invoices`,
    },
    {
      label: "Payments Received",
      value: money(totals.collected),
      hint: "From invoice received amounts",
    },
    { label: "Outstanding Due", value: money(totals.due), hint: "Invoice balance due" },
    {
      label: "Stock Issued",
      value: `${totals.stockIssued}`,
      hint: `Value ${money(totals.issueValue)} (not sales)`,
    },
    { label: "Stock Sold", value: `${totals.stockSold}`, hint: "From stock ledger" },
    { label: "Stock Returned", value: `${totals.stockReturned}`, hint: "Return documents" },
    {
      label: "Available Now",
      value: `${totals.stockAvailable}`,
      hint: "Current balance, all dates",
    },
  ];

  return (
    <section className="space-y-4" aria-label="Salesperson overview">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
        <label className="grid gap-1 text-xs font-semibold">
          Date range
          <Select
            value={preset}
            onValueChange={(v) => {
              setPreset(v as DatePreset);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESETS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {preset === "custom" ? (
          <>
            <label className="grid gap-1 text-xs font-semibold">
              From
              <Input
                type="date"
                value={custom.from}
                onChange={(e) => setCustom({ ...custom, from: e.target.value })}
                className="w-40"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              To
              <Input
                type="date"
                value={custom.to}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                className="w-40"
              />
            </label>
          </>
        ) : null}
        <label className="grid gap-1 text-xs font-semibold">
          Salesperson
          <Select
            value={spFilter}
            onValueChange={(v) => {
              setSpFilter(v);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Salespersons</SelectItem>
              {allRows.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.code === "—" ? r.name : `${r.code} · ${r.name}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="grid min-w-48 flex-1 gap-1 text-xs font-semibold">
          Search
          <Input
            placeholder="Name, code or status"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void exportXlsx()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            <FileSpreadsheet className="size-3.5" aria-hidden="true" /> Export Excel
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-muted/50"
          >
            <Download className="size-3.5" aria-hidden="true" /> Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs font-semibold text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
            <p className="text-[11px] text-muted-foreground">{k.hint}</p>
          </div>
        ))}
      </div>

      {unassigned && unassigned.invoiceCount > 0 ? (
        <p className="rounded-lg border border-border bg-muted/40 p-2 text-xs">
          {unassigned.invoiceCount} invoice(s) have no salesperson linked and are listed as
          "Unassigned".
        </p>
      ) : null}

      <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
        <table className="w-full min-w-[1100px] border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className={`border-b border-border px-3 py-2 font-semibold ${c.money || c.num ? "text-right" : "text-left"}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(c.key)}
                    className="inline-flex items-center gap-1 cursor-pointer"
                  >
                    {c.label}
                    {sortKey === c.key ? (
                      sortDir === "asc" ? (
                        <ArrowUp className="size-3" />
                      ) : (
                        <ArrowDown className="size-3" />
                      )
                    ) : (
                      <ArrowUpDown className="size-3 opacity-40" />
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={COLUMNS.length}
                  className="px-3 py-6 text-center text-muted-foreground"
                >
                  No salespersons match these filters.
                </td>
              </tr>
            ) : (
              pageRows.map((r) => (
                <tr key={r.id} className="border-b border-border even:bg-muted/20">
                  {COLUMNS.map((c) => {
                    const v = r[c.key];
                    return (
                      <td
                        key={c.key}
                        className={`px-3 py-2 ${c.money || c.num ? "text-right tabular-nums" : ""}`}
                      >
                        {c.money ? money(v as number) : String(v)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="sticky bottom-0 bg-muted font-semibold">
            <tr>
              <td className="px-3 py-2" colSpan={3}>
                Total ({rows.length})
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.invoiceCount}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(totals.salesTotal)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(totals.collected)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(totals.due)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.stockIssued}</td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.stockSold}</td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.stockReturned}</td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.stockAvailable}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(totals.issueValue)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs">
        <span>
          Page {safePage + 1} of {pageCount}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="rounded-lg border border-border px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage(safePage + 1)}
            className="rounded-lg border border-border px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Sales, collected and due use invoice totals only, so payments are never counted twice.
        "Available Now" is the current balance and ignores the date range. Issue value is stock
        handed out, not sales.
      </p>
    </section>
  );
}

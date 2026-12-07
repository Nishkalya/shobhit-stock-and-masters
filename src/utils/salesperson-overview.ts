import type {
  SalespersonInvoice,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
  SalespersonStockLedgerEntry,
} from "./salesperson-types";

export const UNASSIGNED_ID = "__unassigned__";

export type DatePreset =
  "all" | "today" | "yesterday" | "thisWeek" | "thisMonth" | "lastMonth" | "custom";
export type DateRange = { from: string; to: string }; // inclusive YYYY-MM-DD, "" = open

const r2 = (n: number) => Math.round(n * 100) / 100;

function iso(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Resolve a preset to an inclusive date range in local time. Weeks start Monday. */
export function resolveDateRange(
  preset: DatePreset,
  now: Date,
  custom: DateRange = { from: "", to: "" },
): DateRange {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (preset) {
    case "today":
      return { from: iso(now), to: iso(now) };
    case "yesterday": {
      const t = iso(new Date(y, m, d - 1));
      return { from: t, to: t };
    }
    case "thisWeek": {
      const offset = (now.getDay() + 6) % 7;
      return { from: iso(new Date(y, m, d - offset)), to: iso(now) };
    }
    case "thisMonth":
      return { from: iso(new Date(y, m, 1)), to: iso(now) };
    case "lastMonth":
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case "custom":
      return custom;
    default:
      return { from: "", to: "" };
  }
}

export function inRange(dateStr: string, range: DateRange): boolean {
  const day = (dateStr ?? "").slice(0, 10);
  if (!range.from && !range.to) return true;
  if (!day) return false;
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

export type OverviewRow = {
  id: string;
  code: string;
  name: string;
  status: string;
  invoiceCount: number;
  salesTotal: number;
  collected: number;
  due: number;
  stockIssued: number;
  stockSold: number;
  stockReturned: number;
  stockAvailable: number;
  issueValue: number;
};

const emptyRow = (id: string, code: string, name: string, status: string): OverviewRow => ({
  id,
  code,
  name,
  status,
  invoiceCount: 0,
  salesTotal: 0,
  collected: 0,
  due: 0,
  stockIssued: 0,
  stockSold: 0,
  stockReturned: 0,
  stockAvailable: 0,
  issueValue: 0,
});

/**
 * Per-salesperson overview.
 * - Sales/collected/due come only from invoices (grandTotal, receivedAmount, balanceDue),
 *   so payments are never double counted.
 * - Invoices whose salesperson is missing or unknown go to "Unassigned" — never guessed.
 * - Issued/returned qty come from stock issue documents, sold qty from "Sold" ledger rows,
 *   available qty from current balances (a live figure, not date-filtered).
 * - Issue value is stock value handed out, kept separate from sales revenue.
 */
export function buildOverviewRows(input: {
  salespersons: SalespersonRecord[];
  invoices: SalespersonInvoice[];
  stockIssues: SalespersonStockIssue[];
  stockLedger: SalespersonStockLedgerEntry[];
  stockBalances: SalespersonStockBalance[];
  range: DateRange;
}): OverviewRow[] {
  const rows = new Map<string, OverviewRow>();
  for (const sp of input.salespersons)
    rows.set(sp.id, emptyRow(sp.id, sp.code, sp.name, sp.status));
  const key = (id: string | null | undefined) => (id && rows.has(id) ? id : UNASSIGNED_ID);
  const get = (id: string) => {
    let row = rows.get(id);
    if (!row) {
      row = emptyRow(UNASSIGNED_ID, "—", "Unassigned", "—");
      rows.set(UNASSIGNED_ID, row);
    }
    return row;
  };

  for (const inv of input.invoices) {
    if (!inRange(inv.invoiceDate, input.range)) continue;
    const row = get(key(inv.salespersonId));
    row.invoiceCount += 1;
    row.salesTotal = r2(row.salesTotal + (Number(inv.grandTotal) || 0));
    row.collected = r2(row.collected + (Number(inv.receivedAmount) || 0));
    row.due = r2(row.due + (Number(inv.balanceDue) || 0));
  }
  for (const issue of input.stockIssues) {
    if (!inRange(issue.issueDate, input.range)) continue;
    const row = get(key(issue.salespersonId));
    if (issue.transferType === "Return") row.stockReturned += Number(issue.totalQty) || 0;
    else {
      row.stockIssued += Number(issue.totalQty) || 0;
      row.issueValue = r2(row.issueValue + (Number(issue.totalValue) || 0));
    }
  }
  for (const entry of input.stockLedger) {
    if (entry.movementType !== "Sold" || !inRange(entry.movementDate, input.range)) continue;
    get(key(entry.salespersonId)).stockSold += Math.abs(Number(entry.qtyChange) || 0);
  }
  for (const bal of input.stockBalances) {
    get(key(bal.salespersonId)).stockAvailable += Number(bal.availableQty) || 0;
  }
  return [...rows.values()];
}

export function sumRows(rows: OverviewRow[]) {
  return rows.reduce(
    (t, r) => ({
      invoiceCount: t.invoiceCount + r.invoiceCount,
      salesTotal: r2(t.salesTotal + r.salesTotal),
      collected: r2(t.collected + r.collected),
      due: r2(t.due + r.due),
      stockIssued: t.stockIssued + r.stockIssued,
      stockSold: t.stockSold + r.stockSold,
      stockReturned: t.stockReturned + r.stockReturned,
      stockAvailable: t.stockAvailable + r.stockAvailable,
      issueValue: r2(t.issueValue + r.issueValue),
    }),
    {
      invoiceCount: 0,
      salesTotal: 0,
      collected: 0,
      due: 0,
      stockIssued: 0,
      stockSold: 0,
      stockReturned: 0,
      stockAvailable: 0,
      issueValue: 0,
    },
  );
}

export function rowsToCsv(headers: string[], data: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...data].map((r) => r.map(esc).join(",")).join("\r\n");
}

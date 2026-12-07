import { describe, expect, it } from "vitest";
import { buildOverviewRows, resolveDateRange, UNASSIGNED_ID } from "./salesperson-overview";

const sp = {
  id: "sp1",
  code: "SP-001",
  name: "Raj Ram Kumar",
  mobile: "",
  loginId: "",
  address: "",
  status: "Active",
  createdAt: "",
  updatedAt: "",
  createdBy: "",
} as const;
const inv = (id: string, spId: string, date: string, total: number, recv: number) =>
  ({
    id,
    salespersonId: spId,
    invoiceDate: date,
    grandTotal: total,
    receivedAmount: recv,
    balanceDue: total - recv,
  }) as never;

describe("salesperson overview", () => {
  it("puts invoices without a salesperson in Unassigned, not on Raj", () => {
    const rows = buildOverviewRows({
      salespersons: [sp as never],
      invoices: [inv("a", "sp1", "2026-12-01", 100, 40), inv("b", "", "2026-12-01", 50, 50)],
      stockIssues: [],
      stockLedger: [],
      stockBalances: [],
      range: { from: "", to: "" },
    });
    const raj = rows.find((r) => r.id === "sp1")!;
    const un = rows.find((r) => r.id === UNASSIGNED_ID)!;
    expect([raj.salesTotal, raj.collected, raj.due]).toEqual([100, 40, 60]);
    expect([un.salesTotal, un.invoiceCount]).toEqual([50, 1]);
  });
  it("keeps stock issue value out of sales revenue", () => {
    const rows = buildOverviewRows({
      salespersons: [sp as never],
      invoices: [],
      stockIssues: [
        {
          salespersonId: "sp1",
          issueDate: "2026-12-01",
          transferType: "Issue",
          totalQty: 10,
          totalValue: 900,
        } as never,
      ],
      stockLedger: [],
      stockBalances: [],
      range: { from: "", to: "" },
    });
    expect(rows[0]!.salesTotal).toBe(0);
    expect(rows[0]!.stockIssued).toBe(10);
  });
  it("filters by date range and resolves last month", () => {
    expect(resolveDateRange("lastMonth", new Date(2026, 11, 4))).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    const rows = buildOverviewRows({
      salespersons: [sp as never],
      invoices: [inv("a", "sp1", "2026-11-15", 100, 0), inv("b", "sp1", "2026-12-02", 70, 0)],
      stockIssues: [],
      stockLedger: [],
      stockBalances: [],
      range: { from: "2026-12-01", to: "2026-12-04" },
    });
    expect(rows[0]!.salesTotal).toBe(70);
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildVendorLedgerAccounts,
  filterVendorLedgerAccounts,
  filterVendorMonthRows,
  filterVendorVouchers,
  formatTallyBalance,
  getVendorBalanceType,
} from "./vendor-ledger";
import type { ReportMasterLike } from "./reports";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { DirectPaymentEntry } from "./payments";

const MOCK_MASTERS: ReportMasterLike[] = [
  {
    id: "v-1",
    code: "VND-001",
    name: "Apex Packaging & Boards",
    category: "Party",
    partyType: "Vendor",
    status: "Active",
  },
  {
    id: "v-2",
    code: "VND-002",
    name: "National Adhesives & Tapes",
    category: "Party",
    partyType: "Vendor",
    status: "Active",
  },
  {
    id: "i-1",
    code: "ITM-001",
    name: "Corrugated Box 5-Ply (Master)",
    category: "Items",
    uom: "PCS",
    rate: 45,
    status: "Active",
  },
];

test("buildVendorLedgerAccounts computes Tally running balances, month-wise rows, and vouchers", () => {
  const grns: GoodsReceipt[] = [
    {
      id: "grn-live-1",
      grnNumber: "GRN-901",
      poNumbers: ["PO-901"],
      supplierNames: ["Apex Packaging & Boards"],
      date: "2026-12-10",
      items: [
        {
          id: "grn-item-1",
          piNumber: "PO-901",
          piItemId: "pi-1",
          supplierName: "Apex Packaging & Boards",
          itemName: "Corrugated Box 5-Ply (Master)",
          code: "ITM-001",
          uom: "PCS",
          rate: 50,
          orderedQty: 100,
          receivedQty: 100,
        },
      ],
      vendorBill: {
        id: "vb-901",
        billNumber: "BILL-901",
        billDate: "2026-12-10",
        grnId: "grn-live-1",
        grnNumber: "GRN-901",
        poNumbers: ["PO-901"],
        vendorName: "Apex Packaging & Boards",
        lines: [
          {
            itemId: "grn-item-1",
            piNumber: "PO-901",
            itemName: "Corrugated Box 5-Ply (Master)",
            code: "ITM-001",
            uom: "PCS",
            orderedQty: 100,
            receivedQty: 100,
            rate: 50,
            amount: 5000,
          },
        ],
        subtotal: 5000,
        taxPercent: 18,
        taxAmount: 900,
        totalAmount: 5900,
        paidAmount: 2900,
        paymentStatus: "Partial",
        paymentDate: "2026-12-11",
        paymentMode: "NEFT",
        paymentReference: "UTR-901",
        sentAt: "2026-12-10T10:00:00Z",
      },
    },
  ];

  const directPayments: DirectPaymentEntry[] = [
    {
      id: "dp-live-1",
      voucherNumber: "VP-999",
      type: "Vendor Payment",
      date: "2026-12-15",
      counterpartyName: "National Adhesives & Tapes",
      referenceDoc: "NAT/GST/118",
      totalAmount: 5000,
      settledAmount: 5000,
      paymentStatus: "Paid",
      paymentMode: "UPI",
      paymentReference: "UPI-999",
    },
  ];

  const accounts = buildVendorLedgerAccounts({
    masterRecords: MOCK_MASTERS,
    purchaseOrders: [],
    goodsReceipts: grns,
    directPayments,
  });

  assert.equal(accounts.length, 2);

  const apex = accounts.find((a) => a.vendorCode === "VND-001");
  assert.ok(apex);
  assert.equal(apex.openingBalanceCr, 18500);
  assert.ok(apex.months.length >= 3);
  assert.equal(apex.closingBalanceCr, apex.openingBalanceCr + apex.totalCredit - apex.totalDebit);

  // Verify month-wise chaining: each month's opening equals previous month's closing
  for (let i = 0; i < apex.months.length; i++) {
    const m = apex.months[i]!;
    if (i === 0) {
      assert.equal(m.openingBalanceCr, apex.openingBalanceCr);
    } else {
      assert.equal(m.openingBalanceCr, apex.months[i - 1]!.closingBalanceCr);
    }
    assert.equal(m.closingBalanceCr, m.openingBalanceCr + m.totalCredit - m.totalDebit);
  }

  // Verify live BILL-901 and UTR-901 are in December 2026
  const decMonth = apex.months.find((m) => m.monthKey === "2026-12");
  assert.ok(decMonth);
  assert.ok(decMonth.vouchers.some((v) => v.voucherNumber === "BILL-901"));
  assert.ok(decMonth.vouchers.some((v) => v.voucherNumber === "UTR-901"));
});

test("filter helpers support global search and per-column header filters across all 3 layers", () => {
  const accounts = buildVendorLedgerAccounts({
    masterRecords: MOCK_MASTERS,
    purchaseOrders: [],
    goodsReceipts: [],
    directPayments: [],
  });

  const byCode = filterVendorLedgerAccounts(accounts, { codeFilter: "VND-002" });
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0]?.vendorName, "National Adhesives & Tapes");

  const apex = accounts[0]!;
  const novMonths = filterVendorMonthRows(apex.months, { monthFilter: "November" });
  assert.equal(novMonths.length, 1);
  assert.equal(novMonths[0]?.monthKey, "2026-11");

  const billsOnly = filterVendorVouchers(apex.vouchers, {
    voucherTypeFilter: "Purchase Bill",
  });
  assert.ok(billsOnly.length > 0);
  assert.ok(billsOnly.every((v) => v.voucherType === "Purchase Bill"));

  assert.equal(getVendorBalanceType(1500), "Payable (Cr)");
  assert.equal(getVendorBalanceType(-500), "Advance (Dr)");
  assert.equal(getVendorBalanceType(0), "Settled");
  assert.equal(formatTallyBalance(1500), "₹1,500.00 Cr");
  assert.equal(formatTallyBalance(-500), "₹500.00 Dr");
});

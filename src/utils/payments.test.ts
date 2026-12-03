import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMixedPaymentLedger,
  buildSalesInvoicePaymentRows,
  buildVendorPaymentRows,
  calculateDirectPaymentStatus,
  deriveSalesInvoiceNumber,
  getNextDirectVoucherNumber,
  normalizePaymentDate,
  resolveSalesInvoiceRecord,
  summarizePaymentMetrics,
  type DirectPaymentEntry,
  type ReceiptWithOptionalVendorBill,
} from "./payments";
import type { SaleOrder } from "./sale-orders";

const sampleReceipts: ReceiptWithOptionalVendorBill[] = [
  {
    id: "grn-1",
    grnNumber: "RCV-001",
    poNumbers: ["PI-101"],
    supplierNames: ["Apex Paper Mills"],
    date: "2026-11-10",
    vendorBill: {
      id: "vb-1",
      billNumber: "BILL-001",
      billDate: "2026-11-11",
      vendorName: "Apex Paper Mills",
      grnId: "grn-1",
      grnNumber: "RCV-001",
      lines: [
        {
          itemId: "it-1",
          itemName: "MUDA BOARD",
          code: "ITM-03",
          piNumber: "PI-101",
          uom: "SHEET",
          receivedQty: 100,
          rate: 50,
          amount: 5000,
        },
      ],
      subtotal: 5000,
      taxPercent: 18,
      taxAmount: 900,
      totalAmount: 5900,
      paidAmount: 2000,
      paymentStatus: "Partial",
      paymentDate: "2026-11-12",
      paymentMode: "UPI",
      paymentReference: "UTR-991",
    },
  },
  {
    id: "grn-2",
    grnNumber: "RCV-002",
    poNumbers: ["PI-102"],
    supplierNames: ["Delta Boards"],
    date: "2026-11-14",
    // No vendorBill sent yet -> must NOT appear in Vendor Payments
  },
];

const sampleSaleOrders: SaleOrder[] = [
  {
    id: "so-1",
    soNumber: "SO-101",
    partyName: "Metro Packaging",
    date: "2026-11-15",
    status: "Confirmed",
    backingSource: "Stock",
    items: [
      {
        id: "sol-1",
        itemName: "MUDA BOARD",
        code: "ITM-03",
        uom: "SHEET",
        qty: 50,
        rate: 80,
      },
    ],
  },
  {
    id: "so-2",
    soNumber: "SO-102",
    partyName: "Sunrise Printers",
    date: "2026-11-16",
    status: "Dispatched",
    backingSource: "Direct Shipment",
    sourceGrnNumber: "RCV-003",
    items: [
      {
        id: "sol-2",
        itemName: "DUPLEX BOARD",
        code: "ITM-04",
        uom: "SHEET",
        qty: 20,
      },
    ],
    invoicePayment: {
      id: "sinv-so-2",
      invoiceNumber: "INV-102",
      invoiceDate: "2026-11-16",
      partyName: "Sunrise Printers",
      soId: "so-2",
      soNumber: "SO-102",
      lines: [
        {
          itemId: "sol-2",
          itemName: "DUPLEX BOARD",
          code: "ITM-04",
          uom: "SHEET",
          qty: 20,
          rate: 150,
          amount: 3000,
        },
      ],
      subtotal: 3000,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 3000,
      receivedAmount: 3000,
      paymentStatus: "Paid",
      paymentDate: "2026-11-17",
      paymentMode: "Bank Transfer (NEFT/RTGS)",
      paymentReference: "NEFT-771",
    },
  },
];

const directPayments: DirectPaymentEntry[] = [
  {
    id: "dp-1",
    voucherNumber: "VP-001",
    type: "Vendor Payment",
    date: "2026-11-18",
    counterpartyName: "Shree Transport",
    referenceDoc: "FREIGHT-11",
    totalAmount: 1000,
    settledAmount: 1000,
    paymentStatus: "Paid",
    paymentMode: "Cash",
    paymentReference: "CASH-01",
  },
  {
    id: "dp-2",
    voucherNumber: "SR-001",
    type: "Sales Invoice Payment",
    date: "2026-11-19",
    counterpartyName: "Kiran Traders",
    referenceDoc: "ADV-09",
    totalAmount: 2500,
    settledAmount: 1000,
    paymentStatus: "Partial",
    paymentMode: "UPI",
    paymentReference: "UPI-552",
  },
];

test("deriveSalesInvoiceNumber and normalizePaymentDate handle standard formats", () => {
  assert.equal(deriveSalesInvoiceNumber("SO-105"), "INV-105");
  assert.equal(deriveSalesInvoiceNumber("CUSTOM-1"), "INV-CUSTOM-1");
  assert.equal(normalizePaymentDate("2026-11-20"), "2026-11-20");
  assert.equal(normalizePaymentDate("Nov 15, 2026"), "2026-11-15");
});

test("resolveSalesInvoiceRecord derives defaults from SO items and rate lookup", () => {
  const rateMap = new Map<string, number>([["itm-03", 95]]);
  const record = resolveSalesInvoiceRecord(sampleSaleOrders[0]!, rateMap);
  assert.equal(record.invoiceNumber, "INV-101");
  assert.equal(record.totalAmount, 4000); // uses line rate 80 * 50 = 4000
  assert.equal(record.receivedAmount, 0);
  assert.equal(record.paymentStatus, "Unpaid");
});

test("buildVendorPaymentRows includes only sent vendor bills and direct vendor entries", () => {
  const rows = buildVendorPaymentRows(sampleReceipts, directPayments);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.docNumber, "VP-001");
  assert.equal(rows[0]!.taxPercent, 0);
  assert.equal(rows[1]!.docNumber, "BILL-001");
  assert.equal(rows[1]!.taxPercent, 18);
  assert.equal(rows[1]!.taxAmount, 900);
  assert.equal(rows[1]!.balanceDue, 3900);
});

test("buildSalesInvoicePaymentRows builds receivable rows from SOs and direct sales entries", () => {
  const rateMap = new Map<string, number>();
  const rows = buildSalesInvoicePaymentRows(sampleSaleOrders, rateMap, directPayments);
  assert.equal(rows.length, 3);
  assert.equal(rows[0]!.docNumber, "SR-001");
  assert.equal(rows[1]!.docNumber, "INV-102");
  assert.equal(rows[1]!.taxPercent, 0);
  assert.equal(rows[1]!.balanceDue, 0);
  assert.equal(rows[2]!.docNumber, "INV-101");
  assert.equal(rows[2]!.balanceDue, 4000);
});

test("buildMixedPaymentLedger merges and filters Vendor + Sales payments accurately", () => {
  const rateMap = new Map<string, number>();
  const vendorRows = buildVendorPaymentRows(sampleReceipts, directPayments);
  const salesRows = buildSalesInvoicePaymentRows(sampleSaleOrders, rateMap, directPayments);

  const allMixed = buildMixedPaymentLedger(vendorRows, salesRows);
  assert.equal(allMixed.length, 5);
  assert.equal(allMixed[0]!.docNumber, "SR-001"); // 2026-11-19 newest

  const vendorOnly = buildMixedPaymentLedger(vendorRows, salesRows, {
    typeFilter: "Vendor Payment",
  });
  assert.equal(vendorOnly.length, 2);
  assert.ok(vendorOnly.every((r) => r.direction === "Outflow"));

  const salesPaidOnly = buildMixedPaymentLedger(vendorRows, salesRows, {
    typeFilter: "Sales Invoice Payment",
    statusFilter: "Paid",
  });
  assert.equal(salesPaidOnly.length, 1);
  assert.equal(salesPaidOnly[0]!.docNumber, "INV-102");

  const searchFiltered = buildMixedPaymentLedger(vendorRows, salesRows, {
    searchQuery: "Apex",
  });
  assert.equal(searchFiltered.length, 1);
  assert.equal(searchFiltered[0]!.docNumber, "BILL-001");
  assert.equal(searchFiltered[0]!.taxPercent, 18);
  assert.equal(searchFiltered[0]!.taxAmount, 900);

  const dateFiltered = buildMixedPaymentLedger(vendorRows, salesRows, {
    fromDate: "2026-11-16",
    toDate: "2026-11-18",
  });
  assert.equal(dateFiltered.length, 2);
});

test("summarizePaymentMetrics calculates totals and net cashflow", () => {
  const vendorRows = buildVendorPaymentRows(sampleReceipts, directPayments);
  const salesRows = buildSalesInvoicePaymentRows(sampleSaleOrders, new Map(), directPayments);
  const metrics = summarizePaymentMetrics(vendorRows, salesRows);

  assert.equal(metrics.totalVendorBilled, 6900);
  assert.equal(metrics.totalVendorPaid, 3000);
  assert.equal(metrics.totalVendorPayable, 3900);

  assert.equal(metrics.totalSalesBilled, 9500);
  assert.equal(metrics.totalSalesReceived, 4000);
  assert.equal(metrics.totalSalesReceivable, 5500);

  assert.equal(metrics.netCashflow, 1000); // 4000 received - 3000 paid
  assert.equal(metrics.netExpectedPosition, 1600); // 5500 receivable - 3900 payable
  assert.equal(metrics.combinedCount, 5);
});

test("getNextDirectVoucherNumber and calculateDirectPaymentStatus behave cleanly", () => {
  assert.equal(getNextDirectVoucherNumber(directPayments, "Vendor Payment"), "VP-002");
  assert.equal(getNextDirectVoucherNumber(directPayments, "Sales Invoice Payment"), "SR-002");
  assert.equal(calculateDirectPaymentStatus(1000, 0), "Unpaid");
  assert.equal(calculateDirectPaymentStatus(1000, 400), "Partial");
  assert.equal(calculateDirectPaymentStatus(1000, 1200), "Paid");
});

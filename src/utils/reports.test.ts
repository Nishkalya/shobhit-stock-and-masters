import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExecutiveSummaryReport,
  buildInventoryValuationReportRows,
  buildItemRateLookup,
  buildPaymentsAgingRows,
  buildProcurementReportRows,
  buildSalesReportRows,
  toCsvContent,
} from "./reports";
import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { SaleOrder } from "./sale-orders";

const sampleMasters = [
  {
    id: "m-1",
    code: "ITM-03",
    name: "MUDA BOARD",
    category: "Items",
    uom: "SHEET",
    rate: 60,
    status: "Active",
  },
  {
    id: "m-2",
    code: "PTY-01",
    name: "Apex Paper Mills",
    category: "Party",
    partyType: "Vendor",
    status: "Active",
  },
  {
    id: "m-3",
    code: "PTY-02",
    name: "Metro Packaging",
    category: "Party",
    partyType: "Customer",
    status: "Active",
  },
];

const sampleInventory = [
  {
    id: "inv-1",
    code: "ITM-03",
    name: "MUDA BOARD",
    onHand: 120,
    reorderAt: 20,
    location: "Godown A",
  },
  {
    id: "inv-2",
    code: "ITM-04",
    name: "DUPLEX BOARD",
    onHand: 5,
    reorderAt: 10,
    location: "Godown B",
  },
];

const samplePOs: PurchaseOrder[] = [
  {
    id: "po-1",
    poNumber: "PI-101",
    supplierName: "Apex Paper Mills",
    date: "2026-11-10",
    status: "Sent / Partially Received",
    items: [
      {
        id: "poi-1",
        code: "ITM-03",
        itemName: "MUDA BOARD",
        expectedQty: 100,
        rate: 60,
        uom: "SHEET",
      },
    ],
  },
];

const sampleGRNs: GoodsReceipt[] = [
  {
    id: "grn-1",
    grnNumber: "RCV-001",
    poNumbers: ["PI-101"],
    supplierNames: ["Apex Paper Mills"],
    date: "2026-11-12",
    receivingMode: "Warehouse",
    approvalStatus: "Approved",
    items: [
      {
        id: "gi-1",
        piNumber: "PI-101",
        piItemId: "poi-1",
        code: "ITM-03",
        itemName: "MUDA BOARD",
        supplierName: "Apex Paper Mills",
        orderedQty: 100,
        receivedQty: 60,
        rate: 60,
        uom: "SHEET",
      },
    ],
    vendorBill: {
      id: "vb-1",
      billNumber: "BILL-001",
      billDate: "2026-11-12",
      vendorName: "Apex Paper Mills",
      grnId: "grn-1",
      grnNumber: "RCV-001",
      lines: [],
      subtotal: 3600,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: 3600,
      paidAmount: 1600,
      paymentStatus: "Partial",
    },
  },
];

const sampleSaleOrders: SaleOrder[] = [
  {
    id: "so-1",
    soNumber: "SO-101",
    partyName: "Metro Packaging",
    date: "2026-11-15",
    status: "Dispatched",
    backingSource: "Stock",
    items: [
      {
        id: "sol-1",
        code: "ITM-03",
        itemName: "MUDA BOARD",
        qty: 30,
        rate: 80,
        uom: "SHEET",
      },
    ],
  },
];

test("buildProcurementReportRows calculates ordered, received, pending units and pct", () => {
  const rows = buildProcurementReportRows(samplePOs, sampleGRNs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.orderedUnits, 100);
  assert.equal(rows[0]!.receivedUnits, 60);
  assert.equal(rows[0]!.pendingUnits, 40);
  assert.equal(rows[0]!.fulfillmentPct, 60);
  assert.deepEqual(rows[0]!.linkedGrns, ["RCV-001"]);
});

test("buildInventoryValuationReportRows computes stock health and valuation", () => {
  const rows = buildInventoryValuationReportRows(sampleInventory, sampleMasters);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.code, "ITM-03");
  assert.equal(rows[0]!.stockValue, 7200);
  assert.equal(rows[0]!.stockHealth, "Healthy");
  assert.equal(rows[1]!.code, "ITM-04");
  assert.equal(rows[1]!.stockHealth, "Low Stock");
});

test("buildSalesReportRows and buildExecutiveSummaryReport aggregate across all modules", () => {
  const rateLookup = buildItemRateLookup(sampleMasters);
  const salesRows = buildSalesReportRows(sampleSaleOrders, rateLookup);
  assert.equal(salesRows.length, 1);
  assert.equal(salesRows[0]!.invoiceTotal, 2400);
  assert.equal(salesRows[0]!.balanceDue, 2400);

  const summary = buildExecutiveSummaryReport({
    masterRecords: sampleMasters,
    inventoryRecords: sampleInventory,
    purchaseOrders: samplePOs,
    goodsReceipts: sampleGRNs,
    saleOrders: sampleSaleOrders,
    stockMovements: [],
  });
  assert.equal(summary.activeItemsCount, 1);
  assert.equal(summary.totalInventoryUnits, 125);
  assert.equal(summary.totalInventoryValue, 7200);
  assert.equal(summary.lowStockCount, 1);
  assert.equal(summary.openPIs, 1);
  assert.equal(summary.paymentMetrics.totalVendorPayable, 2000);
  assert.equal(summary.paymentMetrics.totalSalesReceivable, 2400);

  const agingRows = buildPaymentsAgingRows({
    goodsReceipts: sampleGRNs,
    saleOrders: sampleSaleOrders,
    masterRecords: sampleMasters,
  });
  assert.equal(agingRows.length, 2);
});

test("toCsvContent safely escapes quotes, commas, and newlines", () => {
  const csv = toCsvContent(
    ["Doc", "Party", "Amount"],
    [
      ["BILL-001", 'Apex, "Mills"', 3600],
      ["INV-101", "Line\nBreak", 2400],
    ],
  );
  assert.equal(
    csv,
    'Doc,Party,Amount\r\nBILL-001,"Apex, ""Mills""",3600\r\nINV-101,"Line\nBreak",2400',
  );
});

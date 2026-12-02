import test from "node:test";
import assert from "node:assert/strict";
import { buildItemLedgerReport, normalizeLedgerDate } from "./item-ledger";
import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { SaleOrder } from "@/utils/sale-orders";

const baseInventory = [
  {
    id: "inv-1",
    code: "ITM-03",
    name: "MUDA BOARD",
    onHand: 130,
    reorderAt: 10,
    location: "Godown A",
  },
];

const baseMasters = [
  {
    id: "m-1",
    code: "ITM-03",
    name: "MUDA BOARD",
    size: "2.4 MM - 31X41 INCH",
    rate: 65,
    uom: "SHEET",
  },
];

const samplePOs: PurchaseOrder[] = [
  {
    id: "po-1",
    poNumber: "PI-001",
    supplierName: "Apex Paper Mills",
    date: "2026-11-10",
    status: "Completed / Fully Received",
    items: [
      {
        id: "pi-item-1",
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
    poNumbers: ["PI-001"],
    supplierNames: ["Apex Paper Mills"],
    date: "2026-11-15",
    receivingMode: "Warehouse",
    approvalStatus: "Approved",
    items: [
      {
        id: "grn-it-1",
        piNumber: "PI-001",
        piItemId: "pi-item-1",
        supplierName: "Apex Paper Mills",
        itemName: "MUDA BOARD",
        code: "ITM-03",
        rate: 60,
        uom: "SHEET",
        orderedQty: 100,
        receivedQty: 100,
      },
    ],
  },
  {
    id: "grn-2",
    grnNumber: "RCV-002",
    poNumbers: ["EXTRA"],
    supplierNames: ["Local Hardware"],
    date: "2026-11-22",
    receivingMode: "Warehouse",
    approvalStatus: "Pending Approval",
    items: [
      {
        id: "grn-it-2",
        piNumber: "EXTRA",
        piItemId: "",
        supplierName: "Local Hardware",
        itemName: "MUDA BOARD",
        code: "ITM-03",
        rate: 68,
        uom: "SHEET",
        orderedQty: 0,
        receivedQty: 50,
        isExtraItem: true,
      },
    ],
  },
];

const sampleSOs: SaleOrder[] = [
  {
    id: "so-1",
    soNumber: "SO-001",
    partyName: "Metro Packaging",
    date: "2026-11-25",
    status: "Dispatched",
    backingSource: "Stock",
    items: [
      {
        id: "so-it-1",
        code: "ITM-03",
        itemName: "MUDA BOARD",
        qty: 20,
        rate: 80,
        uom: "SHEET",
      },
    ],
  },
];

const sampleMovements = [
  // Mirrors RCV-001 from Warehouse GRN (should NOT double count)
  {
    id: "mov-1",
    itemName: "MUDA BOARD",
    code: "ITM-03",
    direction: "Receive" as const,
    quantity: 100,
    reference: "RCV-001 (PI-001)",
    date: "2026-11-15",
  },
  // Mirrors SO-001 dispatch (should NOT double count)
  {
    id: "mov-2",
    itemName: "MUDA BOARD",
    code: "ITM-03",
    direction: "Issue" as const,
    quantity: 20,
    reference: "Sale Order SO-001",
    date: "2026-11-25",
  },
];

test("normalizeLedgerDate handles Today and ISO strings cleanly", () => {
  assert.equal(normalizeLedgerDate("Today", "2026-12-02"), "2026-12-02");
  assert.equal(normalizeLedgerDate("2026-11-20T10:15:00Z", "2026-12-02"), "2026-11-20");
});

test("buildItemLedgerReport computes opening, IN, OUT, running balance, and reconciles with Stock Ledger", () => {
  const report = buildItemLedgerReport({
    itemCode: "ITM-03",
    fromDate: "2026-11-20",
    toDate: "2026-11-30",
    todayIso: "2026-12-02",
    inventoryItems: baseInventory,
    masterItems: baseMasters,
    purchaseOrders: samplePOs,
    goodsReceipts: sampleGRNs,
    stockMovements: sampleMovements,
    saleOrders: sampleSOs,
  });

  // RCV-001 (+100 on 2026-11-15) happened before fromDate 2026-11-20 -> Opening = 100
  assert.equal(report.openingQty, 100);
  // In range: RCV-002 (+50 on 2026-11-22) and SO-001 (-20 on 2026-11-25)
  assert.equal(report.totalInQty, 50);
  assert.equal(report.totalInCount, 1);
  assert.equal(report.totalOutQty, 20);
  assert.equal(report.totalOutCount, 1);
  assert.equal(report.closingQty, 130);
  assert.equal(report.reconciliationDiff, 0);
  assert.equal(report.isReconciled, true);

  assert.equal(report.transactions.length, 2);
  assert.equal(report.transactions[0]?.balance, 150);
  assert.equal(report.transactions[1]?.balance, 130);
});

test("buildItemLedgerReport flags PI-linked approved GRNs as Indent Clearance (cross-verified)", () => {
  const report = buildItemLedgerReport({
    itemCode: "ITM-03",
    fromDate: "2026-11-01",
    toDate: "2026-11-30",
    todayIso: "2026-12-02",
    inventoryItems: baseInventory,
    masterItems: baseMasters,
    purchaseOrders: samplePOs,
    goodsReceipts: sampleGRNs,
    stockMovements: sampleMovements,
    saleOrders: sampleSOs,
  });

  const piRow = report.transactions.find((t) => t.docRef === "RCV-001");
  const extraRow = report.transactions.find((t) => t.docRef === "RCV-002");

  assert.ok(piRow);
  assert.equal(piRow.isIndentClearance, true);
  assert.equal(piRow.crossVerified, true);

  assert.ok(extraRow);
  assert.equal(extraRow.isIndentClearance, false);
  assert.equal(report.incomingReceipts.length, 2);
  // Only Sale Order / Issue entries appear in outgoingMovements (not GRN receives)
  assert.equal(report.outgoingMovements.length, 1);
  assert.equal(report.outgoingMovements[0]?.reference, "Sale Order SO-001");
});

test("buildItemLedgerReport computes weighted closing value when master rate is 0", () => {
  const zeroRateMasters = [{ ...baseMasters[0]!, rate: 0 }];
  const report = buildItemLedgerReport({
    itemCode: "ITM-03",
    fromDate: "2026-11-01",
    toDate: "2026-11-30",
    todayIso: "2026-12-02",
    inventoryItems: [{ ...baseInventory[0]!, onHand: 150 }],
    masterItems: zeroRateMasters,
    purchaseOrders: samplePOs,
    goodsReceipts: sampleGRNs,
    stockMovements: [],
    saleOrders: [],
  });

  // 100 @ 60 + 50 @ 68 = 6000 + 3400 = 9400
  assert.equal(report.totalInQty, 150);
  assert.equal(report.totalInValue, 9400);
  assert.equal(report.closingQty, 150);
  assert.equal(report.closingValue, 9400);
});

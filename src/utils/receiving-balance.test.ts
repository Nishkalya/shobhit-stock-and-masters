import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEditableBoundsForReceiptItem,
  calculateHistoryItemPendingBalance,
  calculatePendingBalanceAfterCurrent,
  calculatePreviouslyReceivedQty,
  calculateReceivingDashboardKPIs,
  clampReceivedQty,
  getPendingItemsForPI,
  getPendingPIRows,
  getPendingReceivingMaterialRows,
  getReceivedItemBreakdownRows,
  isPIPendingReceiving,
  type PurchaseOrderLike,
  type ReceiptRecordLike,
} from "./receiving-balance";

const samplePO: PurchaseOrderLike = {
  id: "po-1",
  poNumber: "PI-101",
  supplierName: "Acme Packaging",
  date: "2026-11-30",
  status: "Approved",
  items: [
    {
      id: "item-a",
      itemName: "MUDA BOARD",
      code: "ITM-001",
      expectedQty: 100,
      indentQty: 100,
      indentSize: "2.9 MM",
      uom: "SHEET",
    },
    {
      id: "item-b",
      itemName: "ADHESIVE TAPE",
      code: "ITM-002",
      expectedQty: 50,
      indentQty: 50,
      indentSize: "1 INCH",
      uom: "ROLL",
    },
  ],
};

test("returns full ordered quantities when no prior receipts exist", () => {
  const pending = getPendingItemsForPI(samplePO, []);
  assert.equal(pending.length, 2);
  assert.equal(pending[0]?.orderedQty, 100);
  assert.equal(pending[0]?.previouslyReceivedQty, 0);
  assert.equal(pending[0]?.pendingQty, 100);
  assert.equal(pending[1]?.pendingQty, 50);
  assert.equal(isPIPendingReceiving(samplePO, []), true);
});

test("excludes 100% received items and returns only remaining pending balance for partial items", () => {
  const receipts: ReceiptRecordLike[] = [
    {
      id: "grn-1",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 10,
        },
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-b",
          itemName: "ADHESIVE TAPE",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
  ];

  const pending = getPendingItemsForPI(samplePO, receipts);
  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.piItemId, "item-a");
  assert.equal(pending[0]?.orderedQty, 100);
  assert.equal(pending[0]?.previouslyReceivedQty, 10);
  assert.equal(pending[0]?.pendingQty, 90);
  assert.equal(isPIPendingReceiving(samplePO, receipts), true);
});

test("accumulates multiple partial GRNs and marks PI no longer pending once all items reach 0 balance", () => {
  const receipts: ReceiptRecordLike[] = [
    {
      id: "grn-1",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 10,
        },
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-b",
          itemName: "ADHESIVE TAPE",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
    {
      id: "grn-2",
      items: [
        {
          id: "r-3",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 90,
        },
      ],
    },
  ];

  assert.equal(calculatePreviouslyReceivedQty("PI-101", samplePO.items[0]!, receipts), 100);
  assert.equal(getPendingItemsForPI(samplePO, receipts).length, 0);
  assert.equal(isPIPendingReceiving(samplePO, receipts), false);
});

test("clamps received quantity to max pending balance and calculates remaining balance after input", () => {
  assert.equal(clampReceivedQty(120, 90), 90);
  assert.equal(clampReceivedQty(-5, 90), 0);
  assert.equal(clampReceivedQty(35, 90), 35);

  assert.equal(calculatePendingBalanceAfterCurrent(90, 35), 55);
  assert.equal(calculatePendingBalanceAfterCurrent(90, 90), 0);
  assert.equal(calculatePendingBalanceAfterCurrent(90, 150), 0);
});

test("calculates history item pending balance dynamically across GRNs", () => {
  const receipts: ReceiptRecordLike[] = [
    {
      id: "grn-1",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 10,
        },
      ],
    },
    {
      id: "grn-2",
      items: [
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 40,
        },
      ],
    },
  ];

  const balance = calculateHistoryItemPendingBalance(receipts[0]!.items[0]!, receipts, [samplePO]);
  assert.equal(balance.orderedQty, 100);
  assert.equal(balance.totalReceivedQty, 50);
  assert.equal(balance.pendingBalance, 50);
});

test("treats Completed / Fully Received PO status as not pending", () => {
  const completedPO: PurchaseOrderLike = {
    ...samplePO,
    status: "Completed / Fully Received",
  };
  assert.equal(isPIPendingReceiving(completedPO, []), false);
});

test("calculateEditableBoundsForReceiptItem caps edits to ordered minus other receipts", () => {
  const receipts: ReceiptRecordLike[] = [
    {
      id: "grn-1",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 60,
        },
      ],
    },
    {
      id: "grn-2",
      items: [
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 25,
        },
      ],
    },
  ];

  const bounds = calculateEditableBoundsForReceiptItem("grn-1", receipts[0]!.items[0]!, receipts, [
    samplePO,
  ]);
  assert.equal(bounds.orderedQty, 100);
  assert.equal(bounds.otherReceiptsQty, 25);
  assert.equal(bounds.maxAllowedQty, 75);
});

test("calculateReceivingDashboardKPIs computes pending materials, pending PIs, and pending approvals dynamically", () => {
  const po1: PurchaseOrderLike = {
    ...samplePO,
    id: "po-1",
    poNumber: "PI-101",
    status: "Sent to Vendor",
  };
  const po2: PurchaseOrderLike = {
    id: "po-2",
    poNumber: "PI-102",
    supplierName: "Acme",
    date: "2026-11-30",
    status: "Purchase Request Created",
    items: [{ id: "item-c", itemName: "TAPE", code: "ITM-003", expectedQty: 40, indentQty: 40 }],
  };
  const po3Completed: PurchaseOrderLike = {
    id: "po-3",
    poNumber: "PI-103",
    supplierName: "Acme",
    date: "2026-11-30",
    status: "Completed / Fully Received",
    items: [{ id: "item-d", itemName: "GLUE", code: "ITM-004", expectedQty: 10, indentQty: 10 }],
  };

  const receipts = [
    {
      id: "grn-1",
      approvalStatus: "Pending Approval",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 60,
        },
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-b",
          itemName: "MAGNET",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
    {
      id: "grn-2",
      approvalStatus: "Approved",
      items: [
        {
          id: "r-3",
          piNumber: "PI-103",
          piItemId: "item-d",
          itemName: "GLUE",
          code: "ITM-004",
          orderedQty: 10,
          receivedQty: 10,
        },
      ],
    },
  ];

  const kpis = calculateReceivingDashboardKPIs([po1, po2, po3Completed], receipts);
  assert.equal(kpis.totalReceiptsCount, 2);
  assert.equal(kpis.availablePIsCount, 2);
  assert.equal(kpis.pendingPIsCount, 2);
  assert.equal(kpis.pendingMaterialUnits, 80); // 40 remaining on PI-101 item-a + 40 on PI-102 item-c
  assert.equal(kpis.pendingMaterialLines, 2);
  assert.equal(kpis.totalReceivedUnits, 120); // 60 + 50 + 10
  assert.equal(kpis.pendingReceiptApprovalsCount, 1); // grn-1 is Pending Approval
  assert.equal(kpis.pendingPRApprovalsCount, 1); // po-2 is Purchase Request Created
});

test("drill-down helpers return consistent rows matching KPI counts", () => {
  const po1: PurchaseOrderLike = {
    ...samplePO,
    id: "po-1",
    poNumber: "PI-101",
    status: "Sent to Vendor",
  };
  const po2: PurchaseOrderLike = {
    id: "po-2",
    poNumber: "PI-102",
    supplierName: "Acme",
    date: "2026-11-30",
    status: "Purchase Request Created",
    items: [{ id: "item-c", itemName: "TAPE", code: "ITM-003", expectedQty: 40, indentQty: 40 }],
  };

  const receipts = [
    {
      id: "grn-1",
      grnNumber: "RCV-001",
      date: "2026-11-30",
      approvalStatus: "Pending Approval",
      receivingMode: "Warehouse",
      items: [
        {
          id: "r-1",
          piNumber: "PI-101",
          piItemId: "item-a",
          supplierName: "Acme Packaging",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 60,
        },
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-b",
          supplierName: "Acme Packaging",
          itemName: "ADHESIVE TAPE",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
  ];

  const kpis = calculateReceivingDashboardKPIs([po1, po2], receipts);
  const materialRows = getPendingReceivingMaterialRows([po1, po2], receipts);
  const piRows = getPendingPIRows([po1, po2], receipts);
  const receivedRows = getReceivedItemBreakdownRows(receipts, [po1, po2]);

  assert.equal(materialRows.length, kpis.pendingMaterialLines);
  assert.equal(
    materialRows.reduce((s, r) => s + r.pendingQty, 0),
    kpis.pendingMaterialUnits,
  );
  assert.equal(piRows.length, kpis.pendingPIsCount);
  assert.equal(piRows[0]?.orderedTotal, 150);
  assert.equal(piRows[0]?.receivedTotal, 110);
  assert.equal(piRows[0]?.pendingTotal, 40);
  assert.equal(receivedRows.length, 2);
  assert.equal(
    receivedRows.reduce((s, r) => s + r.receivedQty, 0),
    kpis.totalReceivedUnits,
  );
  assert.equal(receivedRows[0]?.pendingBalance, 40);
  assert.equal(receivedRows[1]?.pendingBalance, 0);
});

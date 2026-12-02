import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEditableBoundsForReceiptItem,
  calculateHistoryItemPendingBalance,
  calculatePendingBalanceAfterCurrent,
  calculatePreviouslyReceivedQty,
  calculateReceivingDashboardKPIs,
  canSendReceiptToBill,
  getAvailablePIsForReceiving,
  getPendingItemsForPI,
  getPendingPIRows,
  getPendingReceivingMaterialRows,
  getReceivedItemBreakdownRows,
  isPIAvailableForReceiving,
  isPIPendingReceiving,
  isPIReadyForReceiving,
  isReceiptReadyToSendBill,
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

test("marks accepted partial or full items as closed with zero pending balance while keeping unreceived items pending", () => {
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
  ];

  const pending = getPendingItemsForPI(samplePO, receipts);
  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.piItemId, "item-b");
  assert.equal(pending[0]?.orderedQty, 50);
  assert.equal(pending[0]?.pendingQty, 50);
  assert.equal(isPIPendingReceiving(samplePO, receipts), true);
});

test("marks PI no longer pending once all items have accepted quantities including over-quantity", () => {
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
          receivedQty: 120,
        },
        {
          id: "r-2",
          piNumber: "PI-101",
          piItemId: "item-b",
          itemName: "ADHESIVE TAPE",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 35,
        },
      ],
    },
  ];

  assert.equal(calculatePreviouslyReceivedQty("PI-101", samplePO.items[0]!, receipts), 120);
  assert.equal(getPendingItemsForPI(samplePO, receipts).length, 0);
  assert.equal(isPIPendingReceiving(samplePO, receipts), false);
});

test("allows over-quantity receiving and closes line item to 0 pending balance when qty > 0", () => {
  assert.equal(calculatePendingBalanceAfterCurrent(90, 35), 0);
  assert.equal(calculatePendingBalanceAfterCurrent(90, 90), 0);
  assert.equal(calculatePendingBalanceAfterCurrent(90, 150), 0);
  assert.equal(calculatePendingBalanceAfterCurrent(90, 0), 90);
});

test("history pending balance closes to 0 on accepted partial or over-qty and ignores extra items", () => {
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
          receivedQty: 40,
        },
        {
          id: "r-extra",
          piNumber: "EXTRA",
          piItemId: "",
          itemName: "PACKING FOAM",
          code: "EXT-01",
          orderedQty: 0,
          receivedQty: 15,
          isExtraItem: true,
        },
      ],
    },
  ];

  const piBalance = calculateHistoryItemPendingBalance(receipts[0]!.items[0]!, receipts, [
    samplePO,
  ]);
  assert.equal(piBalance.orderedQty, 100);
  assert.equal(piBalance.totalReceivedQty, 40);
  assert.equal(piBalance.pendingBalance, 0);

  const extraBalance = calculateHistoryItemPendingBalance(receipts[0]!.items[1]!, receipts, [
    samplePO,
  ]);
  assert.equal(extraBalance.orderedQty, 0);
  assert.equal(extraBalance.totalReceivedQty, 15);
  assert.equal(extraBalance.pendingBalance, 0);
});

test("treats Completed / Fully Received PO status as not pending", () => {
  const completedPO: PurchaseOrderLike = {
    ...samplePO,
    status: "Completed / Fully Received",
  };
  assert.equal(isPIPendingReceiving(completedPO, []), false);
});

test("calculateEditableBoundsForReceiptItem allows over-quantity edits on draft GRNs", () => {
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
  ];

  const bounds = calculateEditableBoundsForReceiptItem("grn-1", receipts[0]!.items[0]!, receipts, [
    samplePO,
  ]);
  assert.equal(bounds.orderedQty, 100);
  assert.equal(bounds.otherReceiptsQty, 0);
  assert.equal(bounds.maxAllowedQty, Number.POSITIVE_INFINITY);
});

test("calculateReceivingDashboardKPIs and drill-down rows reflect closed accepted items and open unreceived items", () => {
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
      ],
    },
    {
      id: "grn-2",
      grnNumber: "RCV-002",
      date: "2026-11-30",
      approvalStatus: "Approved",
      receivingMode: "Warehouse",
      items: [
        {
          id: "r-3",
          piNumber: "PI-103",
          piItemId: "item-d",
          supplierName: "Acme",
          itemName: "GLUE",
          code: "ITM-004",
          orderedQty: 10,
          receivedQty: 12,
        },
      ],
    },
  ];

  const kpis = calculateReceivingDashboardKPIs([po1, po2, po3Completed], receipts);
  const materialRows = getPendingReceivingMaterialRows([po1, po2, po3Completed], receipts);
  const piRows = getPendingPIRows([po1, po2, po3Completed], receipts);
  const receivedRows = getReceivedItemBreakdownRows(receipts, [po1, po2, po3Completed]);

  // PI-101 item-a (60 received) is closed with 0 pending; PI-101 item-b (50) and PI-102 item-c (40) are pending.
  // Only PI-101 has status "Sent to Vendor", so availablePIsCount is 1 while pendingPIsCount is 2.
  assert.equal(kpis.totalReceiptsCount, 2);
  assert.equal(kpis.availablePIsCount, 1);
  assert.equal(kpis.pendingPIsCount, 2);
  assert.equal(kpis.pendingMaterialUnits, 90);
  assert.equal(kpis.pendingMaterialLines, 2);
  assert.equal(kpis.totalReceivedUnits, 72);
  assert.equal(kpis.pendingReceiptApprovalsCount, 1);
  assert.equal(kpis.pendingPRApprovalsCount, 1);

  assert.equal(materialRows.length, kpis.pendingMaterialLines);
  assert.equal(piRows.length, kpis.pendingPIsCount);
  assert.equal(receivedRows.length, 2);
  assert.equal(receivedRows[0]?.pendingBalance, 0);
  assert.equal(receivedRows[1]?.pendingBalance, 0);
});

test("getAvailablePIsForReceiving only includes Sent to Vendor PIs with pending items and hides Creating/Approval/Completed", () => {
  const poCreating: PurchaseOrderLike = {
    ...samplePO,
    id: "po-creating",
    poNumber: "PI-201",
    status: "Purchase Request Created",
  };
  const poApproved: PurchaseOrderLike = {
    ...samplePO,
    id: "po-approved",
    poNumber: "PI-202",
    status: "Approved",
  };
  const poSent: PurchaseOrderLike = {
    ...samplePO,
    id: "po-sent",
    poNumber: "PI-203",
    status: "Sent to Vendor",
  };
  const poCompleted: PurchaseOrderLike = {
    ...samplePO,
    id: "po-completed",
    poNumber: "PI-204",
    status: "Completed / Fully Received",
  };

  assert.equal(isPIReadyForReceiving(poCreating), false);
  assert.equal(isPIReadyForReceiving(poApproved), false);
  assert.equal(isPIReadyForReceiving(poSent), true);
  assert.equal(isPIReadyForReceiving(poCompleted), false);

  const available = getAvailablePIsForReceiving([poCreating, poApproved, poSent, poCompleted], []);
  assert.deepEqual(
    available.map((p) => p.poNumber),
    ["PI-203"],
  );
  assert.equal(isPIAvailableForReceiving(poSent, []), true);
  assert.equal(isPIAvailableForReceiving(poApproved, []), false);

  // If PI-203 already had all items received/closed in a GRN, it is also excluded.
  const fullReceipts: ReceiptRecordLike[] = [
    {
      id: "grn-full",
      items: [
        {
          id: "ri-1",
          piNumber: "PI-203",
          piItemId: "item-a",
          itemName: "MUDA BOARD",
          code: "ITM-001",
          orderedQty: 100,
          receivedQty: 100,
        },
        {
          id: "ri-2",
          piNumber: "PI-203",
          piItemId: "item-b",
          itemName: "ADHESIVE TAPE",
          code: "ITM-002",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
  ];
  assert.deepEqual(
    getAvailablePIsForReceiving([poCreating, poApproved, poSent, poCompleted], fullReceipts),
    [],
  );
});

test("pendingSendBillCount and canSendReceiptToBill gate billing on Approved & Locked status and update dynamically", () => {
  const draftGrn = {
    id: "grn-draft",
    approvalStatus: "Pending Approval",
    items: [],
  };
  const approvedGrn = {
    id: "grn-approved",
    approvalStatus: "Approved",
    items: [],
  };
  const billedGrn = {
    id: "grn-billed",
    approvalStatus: "Approved",
    vendorBill: { id: "vb-1", billNumber: "BILL-001" },
    items: [],
  };

  assert.equal(canSendReceiptToBill(draftGrn), false);
  assert.equal(isReceiptReadyToSendBill(draftGrn), false);
  assert.equal(canSendReceiptToBill(approvedGrn), true);
  assert.equal(isReceiptReadyToSendBill(approvedGrn), true);
  assert.equal(isReceiptReadyToSendBill(billedGrn), false);

  // Initial: 1 draft + 1 approved (unbilled) + 1 approved & billed => pendingSendBillCount = 1
  const initialKpis = calculateReceivingDashboardKPIs([], [draftGrn, approvedGrn, billedGrn]);
  assert.equal(initialKpis.pendingReceiptApprovalsCount, 1);
  assert.equal(initialKpis.pendingSendBillCount, 1);

  // Approve & Lock the draft GRN => pendingApprovals = 0, pendingSendBillCount = 2
  const afterApproveKpis = calculateReceivingDashboardKPIs(
    [],
    [{ ...draftGrn, approvalStatus: "Approved" }, approvedGrn, billedGrn],
  );
  assert.equal(afterApproveKpis.pendingReceiptApprovalsCount, 0);
  assert.equal(afterApproveKpis.pendingSendBillCount, 2);

  // Send to Bill for approvedGrn => pendingSendBillCount = 1
  const afterBillKpis = calculateReceivingDashboardKPIs(
    [],
    [
      { ...draftGrn, approvalStatus: "Approved" },
      { ...approvedGrn, vendorBill: { id: "vb-2", billNumber: "BILL-002" } },
      billedGrn,
    ],
  );
  assert.equal(afterBillKpis.pendingSendBillCount, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateHistoryItemPendingBalance,
  calculatePendingBalanceAfterCurrent,
  calculatePreviouslyReceivedQty,
  clampReceivedQty,
  getPendingItemsForPI,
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

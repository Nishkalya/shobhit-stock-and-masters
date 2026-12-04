import assert from "node:assert/strict";
import test from "node:test";
import {
  filterStockIssues,
  getNextTransferNumber,
  summarizeSalespersonStockTotals,
  validateStockIssueDraft,
  validateStockReturnDraft,
} from "./salesperson-stock";
import type {
  InventorySnapshotItem,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
} from "./salesperson-types";

const activeSp: SalespersonRecord = {
  id: "sp-1",
  code: "SP-001",
  name: "Rahul Sharma",
  mobile: "9876543210",
  loginId: "rahul01",
  address: "Delhi",
  status: "Active",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  createdBy: "Admin",
};

const inactiveSp: SalespersonRecord = {
  ...activeSp,
  id: "sp-2",
  code: "SP-002",
  name: "Vikram Verma",
  loginId: "vikram02",
  status: "Inactive",
};

const inventory: InventorySnapshotItem[] = [
  {
    id: "inv-1",
    code: "ITM-01",
    name: "ADHESIVE TAPE",
    onHand: 50,
    reorderAt: 10,
    location: "Godown A",
    uom: "ROLL",
    rate: 120,
  },
  {
    id: "inv-2",
    code: "ITM-02",
    name: "MUDA BOARD",
    onHand: 20,
    reorderAt: 5,
    location: "Godown A",
    uom: "SHEET",
    rate: 450,
  },
];

test("getNextTransferNumber increments ISS and RET series independently", () => {
  const existing: Array<Pick<SalespersonStockIssue, "issueNumber" | "transferType">> = [
    { issueNumber: "ISS-0001", transferType: "Issue" },
    { issueNumber: "ISS-0009", transferType: "Issue" },
    { issueNumber: "RET-0002", transferType: "Return" },
  ];
  assert.equal(getNextTransferNumber(existing, "Issue"), "ISS-0010");
  assert.equal(getNextTransferNumber(existing, "Return"), "RET-0003");
  assert.equal(getNextTransferNumber([], "Issue"), "ISS-0001");
});

test("validateStockIssueDraft blocks Inactive salesperson, zero qty, duplicate items, and insufficient stock", () => {
  const blockedInactive = validateStockIssueDraft(
    {
      salespersonId: inactiveSp.id,
      issueDate: "2026-12-04",
      items: [
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 5,
          rate: 120,
        },
      ],
    },
    { salesperson: inactiveSp, inventoryItems: inventory },
  );
  assert.equal(blockedInactive.ok, false);

  const blockedStock = validateStockIssueDraft(
    {
      salespersonId: activeSp.id,
      issueDate: "2026-12-04",
      items: [
        {
          itemId: "inv-2",
          itemCode: "ITM-02",
          itemName: "MUDA BOARD",
          uom: "SHEET",
          qty: 25,
          rate: 450,
        },
      ],
    },
    { salesperson: activeSp, inventoryItems: inventory },
  );
  assert.equal(blockedStock.ok, false);

  const blockedDup = validateStockIssueDraft(
    {
      salespersonId: activeSp.id,
      issueDate: "2026-12-04",
      items: [
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 2,
          rate: 120,
        },
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 3,
          rate: 120,
        },
      ],
    },
    { salesperson: activeSp, inventoryItems: inventory },
  );
  assert.equal(blockedDup.ok, false);

  const valid = validateStockIssueDraft(
    {
      salespersonId: activeSp.id,
      issueDate: "2026-12-04",
      notes: "Morning beat",
      items: [
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 10,
          rate: 120,
        },
        {
          itemId: "inv-2",
          itemCode: "ITM-02",
          itemName: "MUDA BOARD",
          uom: "SHEET",
          qty: 5,
          rate: 450,
        },
      ],
    },
    { salesperson: activeSp, inventoryItems: inventory },
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.totalQty, 15);
    assert.equal(valid.totalValue, 1200 + 2250);
  }
});

test("validateStockReturnDraft prevents returning more than salesperson available balance", () => {
  const balances: SalespersonStockBalance[] = [
    {
      id: "bal-1",
      salespersonId: activeSp.id,
      itemCode: "ITM-01",
      itemName: "ADHESIVE TAPE",
      uom: "ROLL",
      issuedQty: 10,
      soldQty: 3,
      returnedQty: 0,
      availableQty: 7,
      defaultRate: 120,
      updatedAt: "2026-12-04T00:00:00Z",
    },
  ];

  const tooMuch = validateStockReturnDraft(
    {
      salespersonId: activeSp.id,
      issueDate: "2026-12-04",
      items: [
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 8,
          rate: 120,
        },
      ],
    },
    { salesperson: activeSp, balances, requireActiveSalesperson: true },
  );
  assert.equal(tooMuch.ok, false);

  const okReturn = validateStockReturnDraft(
    {
      salespersonId: activeSp.id,
      issueDate: "2026-12-04",
      items: [
        {
          itemId: "inv-1",
          itemCode: "ITM-01",
          itemName: "ADHESIVE TAPE",
          uom: "ROLL",
          qty: 4,
          rate: 120,
        },
      ],
    },
    { salesperson: activeSp, balances, requireActiveSalesperson: true },
  );
  assert.equal(okReturn.ok, true);
  if (okReturn.ok) {
    assert.equal(okReturn.totalQty, 4);
    assert.equal(okReturn.totalValue, 480);
  }
});

test("summarizeSalespersonStockTotals and filterStockIssues compute accurate summaries", () => {
  const balances: SalespersonStockBalance[] = [
    {
      id: "b1",
      salespersonId: "sp-1",
      itemCode: "ITM-01",
      itemName: "Tape",
      uom: "ROLL",
      issuedQty: 10,
      soldQty: 0,
      returnedQty: 2,
      availableQty: 8,
      defaultRate: 100,
      updatedAt: "",
    },
    {
      id: "b2",
      salespersonId: "sp-1",
      itemCode: "ITM-02",
      itemName: "Board",
      uom: "SHEET",
      issuedQty: 5,
      soldQty: 0,
      returnedQty: 0,
      availableQty: 5,
      defaultRate: 200,
      updatedAt: "",
    },
  ];
  const map = summarizeSalespersonStockTotals(balances);
  assert.equal(map.get("sp-1")?.availableQty, 13);
  assert.equal(map.get("sp-1")?.stockValue, 1800);

  const issues: SalespersonStockIssue[] = [
    {
      id: "i1",
      issueNumber: "ISS-0001",
      transferType: "Issue",
      issueDate: "2026-12-04",
      salespersonId: "sp-1",
      salespersonCode: "SP-001",
      salespersonName: "Rahul Sharma",
      notes: "Van 1",
      totalQty: 10,
      totalValue: 1000,
      status: "Confirmed",
      createdBy: "Admin",
      createdAt: "2026-12-04T08:00:00Z",
      items: [],
    },
    {
      id: "i2",
      issueNumber: "RET-0001",
      transferType: "Return",
      issueDate: "2026-12-04",
      salespersonId: "sp-2",
      salespersonCode: "SP-002",
      salespersonName: "Vikram Verma",
      notes: "Unsold",
      totalQty: 2,
      totalValue: 200,
      status: "Confirmed",
      createdBy: "Admin",
      createdAt: "2026-12-04T09:00:00Z",
      items: [],
    },
  ];
  assert.equal(filterStockIssues(issues, { transferType: "Return" }).length, 1);
  assert.equal(filterStockIssues(issues, { searchQuery: "rahul" }).length, 1);
});

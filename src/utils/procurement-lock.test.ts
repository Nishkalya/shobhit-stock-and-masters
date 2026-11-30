import test from "node:test";
import assert from "node:assert/strict";
import {
  getPurchaseRequestLockState,
  validatePurchaseRequestEditMutation,
  validatePurchaseRequestReopen,
} from "./procurement-lock";
import type { SaleOrder } from "./sale-orders";

const basePO = {
  id: "po-1",
  poNumber: "PI-105",
  supplierName: "RATAN PAPER",
  date: "Nov 30, 2026",
  status: "Purchase Request Created",
  items: [{ id: "item-1", itemName: "MAGNET", code: "MAG", expectedQty: 50, indentQty: 50 }],
};

test("PR in Purchase Request Created with no downstream links is editable and Pending Approval", () => {
  const lock = getPurchaseRequestLockState(basePO, [], []);
  assert.equal(lock.isEditable, true);
  assert.equal(lock.badgeLabel, "Pending Approval");
  assert.equal(lock.hasDownstreamLinks, false);

  const check = validatePurchaseRequestEditMutation({
    order: basePO,
    goodsReceipts: [],
    saleOrders: [],
  });
  assert.equal(check.allowed, true);
});

test("Approved or Sent PR is locked for editing", () => {
  const approvedPO = { ...basePO, status: "Approved" };
  const lock = getPurchaseRequestLockState(approvedPO, [], []);
  assert.equal(lock.isEditable, false);
  assert.equal(lock.badgeLabel, "Approved / Locked");
  assert.equal(lock.canReopen, true);

  const check = validatePurchaseRequestEditMutation({
    order: approvedPO,
    goodsReceipts: [],
    saleOrders: [],
  });
  assert.equal(check.allowed, false);
});

test("PR linked to downstream GRN or Sale Order cannot be edited or reopened", () => {
  const sentPO = { ...basePO, status: "Sent to Vendor" };
  const grns = [
    {
      id: "grn-1",
      grnNumber: "RCV-010",
      poNumbers: ["PI-105"],
      items: [
        {
          id: "gi-1",
          piNumber: "PI-105",
          piItemId: "item-1",
          itemName: "MAGNET",
          code: "MAG",
          orderedQty: 50,
          receivedQty: 20,
        },
      ],
    },
  ];
  const sos: SaleOrder[] = [
    {
      id: "so-1",
      soNumber: "SO-101",
      partyName: "ABC",
      date: "2026-11-30",
      status: "Confirmed",
      sourcePiNumbers: ["PI-105"],
      items: [
        {
          id: "soi-1",
          itemName: "MAGNET",
          code: "MAG",
          qty: 10,
          piNumber: "PI-105",
        },
      ],
    },
  ];

  const lock = getPurchaseRequestLockState(sentPO, grns, sos);
  assert.equal(lock.isEditable, false);
  assert.equal(lock.hasDownstreamLinks, true);
  assert.equal(lock.canReopen, false);

  const reopenRes = validatePurchaseRequestReopen({
    order: sentPO,
    goodsReceipts: grns,
    saleOrders: sos,
    authorizedByRole: true,
  });
  assert.equal(reopenRes.allowed, false);
});

test("Reopen requires authorized role and succeeds when Approved with no downstream links", () => {
  const approvedPO = { ...basePO, status: "Approved" };

  const unauthorized = validatePurchaseRequestReopen({
    order: approvedPO,
    goodsReceipts: [],
    saleOrders: [],
    authorizedByRole: false,
  });
  assert.equal(unauthorized.allowed, false);

  const authorized = validatePurchaseRequestReopen({
    order: approvedPO,
    goodsReceipts: [],
    saleOrders: [],
    authorizedByRole: true,
  });
  assert.equal(authorized.allowed, true);
});

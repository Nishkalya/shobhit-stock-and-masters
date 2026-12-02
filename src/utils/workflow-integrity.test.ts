import test from "node:test";
import assert from "node:assert/strict";
import {
  validatePIStatusTransition,
  validateGRNReceiptEligibility,
  validateSendBillEligibility,
  findActiveMasterVendor,
  findActiveMasterItem,
} from "./workflow-integrity";

test("Workflow Integrity: validates strict PI status progression", () => {
  // Allowed transitions
  assert.equal(validatePIStatusTransition("Purchase Request Created", "Approved").allowed, true);
  assert.equal(validatePIStatusTransition("Approved", "Sent to Vendor").allowed, true);
  assert.equal(
    validatePIStatusTransition("Sent to Vendor", "Completed / Fully Received").allowed,
    true,
  );
  assert.equal(
    validatePIStatusTransition("Completed / Fully Received", "Sent to Vendor").allowed,
    true, // Reopened via shortage
  );

  // Blocked bypasses: skipping approval
  const bypassDirectSend = validatePIStatusTransition("Purchase Request Created", "Sent to Vendor");
  assert.equal(bypassDirectSend.allowed, false);
  assert.match(bypassDirectSend.error ?? "", /Approved before sending to vendor/);

  // Blocked bypasses: skipping straight to completed
  const bypassDirectComplete = validatePIStatusTransition(
    "Purchase Request Created",
    "Completed / Fully Received",
  );
  assert.equal(bypassDirectComplete.allowed, false);

  // Blocked: receiving un-sent approved order
  const bypassReceiveUnsent = validatePIStatusTransition("Approved", "Completed / Fully Received");
  assert.equal(bypassReceiveUnsent.allowed, false);
});

test("Workflow Integrity: validates GRN receipt eligibility against PI status", () => {
  const purchaseOrders = [
    { poNumber: "PI-101", status: "Purchase Request Created" as const },
    { poNumber: "PI-102", status: "Approved" as const },
    { poNumber: "PI-103", status: "Sent to Vendor" as const },
    { poNumber: "PI-104", status: "Completed / Fully Received" as const },
  ];

  // Sent to Vendor PI is valid for receiving
  const valid = validateGRNReceiptEligibility(["PI-103"], purchaseOrders);
  assert.equal(valid.allowed, true);

  // Unlinked direct extra materials (no PI) is allowed
  const unlinked = validateGRNReceiptEligibility([], purchaseOrders);
  assert.equal(unlinked.allowed, true);

  // Pending approval PI cannot be received
  const pending = validateGRNReceiptEligibility(["PI-101"], purchaseOrders);
  assert.equal(pending.allowed, false);
  assert.match(pending.error ?? "", /pending approval/);

  // Approved but unsent PI cannot be received
  const unsent = validateGRNReceiptEligibility(["PI-102"], purchaseOrders);
  assert.equal(unsent.allowed, false);
  assert.match(unsent.error ?? "", /not been sent to the vendor yet/);

  // Completed PI cannot be received again
  const completed = validateGRNReceiptEligibility(["PI-104"], purchaseOrders);
  assert.equal(completed.allowed, false);
  assert.match(completed.error ?? "", /already Completed/);

  // Non-existent PI cannot be received
  const missing = validateGRNReceiptEligibility(["PI-999"], purchaseOrders);
  assert.equal(missing.allowed, false);
  assert.match(missing.error ?? "", /was not found/);
});

test("Workflow Integrity: gates Vendor Bill on approved GRN with received items", () => {
  // Pending Approval GRN blocked
  const draftReceipt = {
    grnNumber: "GRN-201",
    approvalStatus: "Pending Approval",
    items: [{ receivedQty: 10 }],
  };
  const draftCheck = validateSendBillEligibility(draftReceipt);
  assert.equal(draftCheck.allowed, false);
  assert.match(draftCheck.error ?? "", /Approved and Locked/);

  // Zero-quantity GRN blocked
  const zeroQtyReceipt = {
    grnNumber: "GRN-202",
    approvalStatus: "Approved",
    items: [{ receivedQty: 0 }],
  };
  const zeroCheck = validateSendBillEligibility(zeroQtyReceipt);
  assert.equal(zeroCheck.allowed, false);
  assert.match(zeroCheck.error ?? "", /0 received units/);

  // Already sent GRN blocked
  const alreadySentReceipt = {
    grnNumber: "GRN-203",
    approvalStatus: "Approved",
    vendorBill: { billNumber: "BILL-101" },
    items: [{ receivedQty: 5 }],
  };
  const dupCheck = validateSendBillEligibility(alreadySentReceipt);
  assert.equal(dupCheck.allowed, false);
  assert.match(dupCheck.error ?? "", /already been sent/);

  // Approved GRN with received qty is eligible
  const eligibleReceipt = {
    grnNumber: "GRN-204",
    approvalStatus: "Approved",
    items: [{ receivedQty: 15 }],
  };
  const eligibleCheck = validateSendBillEligibility(eligibleReceipt);
  assert.equal(eligibleCheck.allowed, true);
});

test("Workflow Integrity: verifies Master data lookup for active vendors and items", () => {
  const masters = [
    { name: "Apex Steel Ltd", category: "Party", partyType: "Vendor", status: "Active" },
    { name: "Old Vendor Co", category: "Party", partyType: "Vendor", status: "Inactive" },
    { name: "Global Retailers", category: "Party", partyType: "Customer", status: "Active" },
    { code: "STL-01", name: "Steel Rods 10mm", category: "Items", status: "Active" },
    { code: "DISC-01", name: "Discontinued Item", category: "Items", status: "Inactive" },
  ];

  assert.ok(findActiveMasterVendor("Apex Steel Ltd", masters));
  assert.equal(findActiveMasterVendor("Old Vendor Co", masters), null);
  assert.equal(findActiveMasterVendor("Global Retailers", masters), null); // Customer, not vendor

  assert.ok(findActiveMasterItem("STL-01", masters));
  assert.ok(findActiveMasterItem("Steel Rods 10mm", masters));
  assert.equal(findActiveMasterItem("DISC-01", masters), null); // Inactive
  assert.equal(findActiveMasterItem("Nonexistent", masters), null);
});

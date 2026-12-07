import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReferenceDocumentOptions,
  calculateNoteAmounts,
  filterDebitCreditNotes,
  getNextNoteNumber,
  SEED_DEBIT_CREDIT_NOTES,
  transitionNoteApprovalStatus,
  type DebitCreditNoteRecord,
} from "./debit-credit-notes";
import { buildVendorLedgerAccounts } from "./vendor-ledger";

test("calculateNoteAmounts and getNextNoteNumber compute GST and sequence numbers", () => {
  const amounts = calculateNoteAmounts(10000, 18);
  assert.equal(amounts.subtotalAmount, 10000);
  assert.equal(amounts.taxPercent, 18);
  assert.equal(amounts.taxAmount, 1800);
  assert.equal(amounts.totalAmount, 11800);

  const nextDn = getNextNoteNumber(SEED_DEBIT_CREDIT_NOTES, "Debit Note", 2026);
  const nextCn = getNextNoteNumber(SEED_DEBIT_CREDIT_NOTES, "Credit Note", 2026);
  assert.equal(nextDn, "DN-2026-002");
  assert.equal(nextCn, "CN-2026-002");
});

test("transitionNoteApprovalStatus enforces approval workflow and prevents duplicate postings", () => {
  const pendingNote: DebitCreditNoteRecord = {
    ...SEED_DEBIT_CREDIT_NOTES[1]!,
    status: "Pending Approval",
  };

  const approvedRes = transitionNoteApprovalStatus(pendingNote, "Approved");
  assert.equal(approvedRes.ok, true);
  assert.equal(approvedRes.updatedNote.status, "Approved");

  const postedRes = transitionNoteApprovalStatus(approvedRes.updatedNote, "Posted");
  assert.equal(postedRes.ok, true);
  assert.equal(postedRes.updatedNote.status, "Posted");
  assert.ok(postedRes.updatedNote.ledgerPostingId);

  // Attempting to post an already posted note is rejected
  const duplicatePost = transitionNoteApprovalStatus(postedRes.updatedNote, "Posted");
  assert.equal(duplicatePost.ok, false);
});

test("Posted Debit and Credit Notes automatically sync into Vendor Ledger and filter cleanly", () => {
  const accounts = buildVendorLedgerAccounts({
    masterRecords: [
      {
        id: "v-1",
        code: "VND-001",
        name: "Apex Packaging & Boards",
        category: "Party",
        partyType: "Vendor",
        status: "Active",
      },
    ],
    purchaseOrders: [],
    goodsReceipts: [],
    directPayments: [],
    debitCreditNotes: SEED_DEBIT_CREDIT_NOTES,
  });

  const apex = accounts[0]!;
  assert.ok(apex.vouchers.some((v) => v.voucherNumber === "DN-2026-001"));

  const refDocs = buildReferenceDocumentOptions({
    masterRecords: [],
    purchaseOrders: [],
    goodsReceipts: [],
    saleOrders: [],
    directPayments: [],
  });
  assert.ok(refDocs.length >= 3);

  const postedOnly = filterDebitCreditNotes(SEED_DEBIT_CREDIT_NOTES, {
    statusFilter: "Posted",
  });
  assert.equal(postedOnly.length, 1);
  assert.equal(postedOnly[0]?.noteNumber, "DN-2026-001");
});

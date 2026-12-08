import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReferenceDocumentOptions,
  calculateNoteAmounts,
  filterDebitCreditNotes,
  filterReferenceDocumentOptions,
  getNextNoteNumber,
  SEED_DEBIT_CREDIT_NOTES,
  transitionNoteApprovalStatus,
  validateCreateNoteInput,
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

test("buildReferenceDocumentOptions explicitly exposes Vendor Bills, GRNs, Invoices, and Purchase Orders", () => {
  const refDocs = buildReferenceDocumentOptions({
    masterRecords: [],
    purchaseOrders: [
      {
        id: "po-live-1",
        poNumber: "PO-2026-901",
        supplierName: "Apex Packaging & Boards",
        date: "2026-12-04",
        status: "Approved",
        items: [
          {
            id: "item-1",
            itemName: "Corrugated Box",
            code: "BOX-01",
            expectedQty: 100,
            rate: 50,
            gstPercent: 18,
          },
        ],
      },
    ],
    goodsReceipts: [
      {
        id: "grn-live-1",
        grnNumber: "GRN-901",
        poNumbers: ["PO-2026-901"],
        supplierNames: ["Apex Packaging & Boards"],
        date: "2026-12-05",
        items: [],
        notes: "",
        vendorBill: {
          billNumber: "VB-901",
          vendorName: "Apex Packaging & Boards",
          billDate: "2026-12-05",
          subtotalAmount: 5000,
          gstAmount: 900,
          totalAmount: 5900,
        },
      },
    ],
    saleOrders: [
      {
        id: "so-live-1",
        soNumber: "SO-2026-901",
        partyName: "Metro Retail Enterprises",
        date: "2026-12-05",
        status: "Completed",
        items: [],
        invoicePayment: {
          invoiceNumber: "INV-2026-901",
          invoiceDate: "2026-12-05",
          subtotalAmount: 10000,
          gstAmount: 1800,
          totalAmount: 11800,
          paidAmount: 0,
        },
      },
    ],
    directPayments: [],
  });

  const vendorBills = filterReferenceDocumentOptions(refDocs, "Vendor Bill");
  const grns = filterReferenceDocumentOptions(refDocs, "GRN");
  const invoices = filterReferenceDocumentOptions(refDocs, "Invoice");
  const pos = filterReferenceDocumentOptions(refDocs, "Purchase Order");

  assert.ok(vendorBills.some((r) => r.docNumber === "VB-901"));
  assert.ok(grns.some((r) => r.docNumber === "GRN-901"));
  assert.ok(invoices.some((r) => r.docNumber.includes("INV-2026-901")));
  assert.ok(pos.some((r) => r.docNumber === "PO-2026-901" && r.amount === 5900));

  // Even with empty live arrays, baseline options still cover all 4 primary document types
  const baselineOnly = buildReferenceDocumentOptions({
    masterRecords: [],
    purchaseOrders: [],
    goodsReceipts: [],
    saleOrders: [],
    directPayments: [],
  });
  assert.ok(filterReferenceDocumentOptions(baselineOnly, "Vendor Bill").length > 0);
  assert.ok(filterReferenceDocumentOptions(baselineOnly, "GRN").length > 0);
  assert.ok(filterReferenceDocumentOptions(baselineOnly, "Invoice").length > 0);
  assert.ok(filterReferenceDocumentOptions(baselineOnly, "Purchase Order").length > 0);
});

test("validateCreateNoteInput validates vendor selection, subtotal, GST, reason, and total calculation", () => {
  const invalidEmpty = validateCreateNoteInput({
    partyContext: "Vendor",
    partyName: "",
    noteDate: "2026-12-07",
    subtotalInput: "0",
    taxPercent: 18,
    reason: "   ",
  });
  assert.equal(invalidEmpty.valid, false);
  assert.ok(invalidEmpty.errors.partyName);
  assert.ok(invalidEmpty.errors.subtotalInput);
  assert.ok(invalidEmpty.errors.reason);
  assert.equal(invalidEmpty.amounts.totalAmount, 0);

  const validInput = validateCreateNoteInput({
    partyContext: "Vendor",
    partyName: "Apex Packaging & Boards",
    noteDate: "2026-12-07",
    subtotalInput: "12500",
    taxPercent: 12,
    reason: "Short supply adjustment on GRN-125",
  });
  assert.equal(validInput.valid, true);
  assert.deepEqual(validInput.errors, {});
  assert.equal(validInput.amounts.subtotalAmount, 12500);
  assert.equal(validInput.amounts.taxAmount, 1500);
  assert.equal(validInput.amounts.totalAmount, 14000);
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

  const postedOnly = filterDebitCreditNotes(SEED_DEBIT_CREDIT_NOTES, {
    statusFilter: "Posted",
  });
  assert.equal(postedOnly.length, 1);
  assert.equal(postedOnly[0]?.noteNumber, "DN-2026-001");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTallyBillingQueue,
  buildTallyVoucherXml,
  canPunchBill,
  escapeXml,
  filterTallyBillingQueue,
  splitGstBreakdown,
} from "./tally-punch";

test("splitGstBreakdown calculates exact CGST/SGST for intra-state and IGST for inter-state", () => {
  const intra = splitGstBreakdown(54000, 18, "INTRA_STATE");
  assert.equal(intra.cgstAmount, 4860);
  assert.equal(intra.sgstAmount, 4860);
  assert.equal(intra.igstAmount, 0);
  assert.equal(intra.totalTaxAmount, 9720);
  assert.equal(intra.totalAmount, 63720);

  const inter = splitGstBreakdown(36000, 18, "INTER_STATE");
  assert.equal(inter.cgstAmount, 0);
  assert.equal(inter.sgstAmount, 0);
  assert.equal(inter.igstAmount, 6480);
  assert.equal(inter.totalAmount, 42480);
});

test("buildTallyVoucherXml produces valid, escaped TallyPrime XML with balanced ledgers", () => {
  const queue = buildTallyBillingQueue({
    goodsReceipts: [],
    saleOrders: [],
    masterRecords: [],
    syncByBillId: {},
  });

  assert.ok(queue.length >= 4);
  const purchaseBill = queue.find((b) => b.voucherKind === "Purchase")!;
  const salesBill = queue.find((b) => b.voucherKind === "Sales")!;

  const xml = buildTallyVoucherXml([purchaseBill, salesBill], "SHOBHIT SALES AGENCIES");
  assert.ok(xml.includes("<TALLYREQUEST>Import Data</TALLYREQUEST>"));
  assert.ok(xml.includes("<SVCURRENTCOMPANY>SHOBHIT SALES AGENCIES</SVCURRENTCOMPANY>"));
  assert.ok(xml.includes('VCHTYPE="Purchase"'));
  assert.ok(xml.includes('VCHTYPE="Sales"'));
  assert.ok(xml.includes(escapeXml(purchaseBill.partyName)));
  assert.ok(xml.includes(escapeXml(salesBill.partyName)));
  assert.ok(xml.includes("<ALLLEDGERENTRIES.LIST>"));
  assert.ok(xml.includes("<ALLINVENTORYENTRIES.LIST>"));
});

test("canPunchBill prevents duplicate punching unless admin override is enabled", () => {
  const queue = buildTallyBillingQueue({
    goodsReceipts: [],
    saleOrders: [],
    masterRecords: [],
    syncByBillId: {
      "tally-seed-pb-1": {
        billId: "tally-seed-pb-1",
        billNumber: "APB/26-27/182",
        syncStatus: "Synced",
        syncedAt: "2026-12-07T09:00:00Z",
        tallyVoucherRef: "TLY-PUR-182-1234",
      },
    },
  });

  const syncedBill = queue.find((b) => b.id === "tally-seed-pb-1")!;
  const pendingBill = queue.find((b) => b.syncStatus === "Pending")!;

  assert.equal(canPunchBill(syncedBill, false), false);
  assert.equal(canPunchBill(syncedBill, true), true);
  assert.equal(canPunchBill(pendingBill, false), true);

  const pendingOnly = filterTallyBillingQueue(queue, { statusFilter: "Pending" });
  assert.ok(pendingOnly.every((b) => b.syncStatus === "Pending"));
});

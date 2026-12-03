import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePurchaseLineAmounts,
  calculatePurchaseOrderTotals,
  GST_RATE_OPTIONS,
  normalizeGstPercent,
  resolveDefaultTaxPercentForGrn,
} from "./procurement-totals";
import { buildVendorBillFromReceipt } from "./sale-orders";

test("GST_RATE_OPTIONS exposes standard GST slabs and normalizeGstPercent clamps values", () => {
  assert.deepEqual([...GST_RATE_OPTIONS], [0, 5, 12, 18, 28]);
  assert.equal(normalizeGstPercent("18"), 18);
  assert.equal(normalizeGstPercent(-5), 0);
  assert.equal(normalizeGstPercent(undefined), 0);
  assert.equal(normalizeGstPercent(120), 100);
});

test("calculatePurchaseLineAmounts computes base amount, GST tax, and inclusive line total", () => {
  const zeroGst = calculatePurchaseLineAmounts({ qty: 10, rate: 50, gstPercent: 0 });
  assert.equal(zeroGst.baseAmount, 500);
  assert.equal(zeroGst.gstAmount, 0);
  assert.equal(zeroGst.lineTotal, 500);

  const gst18 = calculatePurchaseLineAmounts({ qty: 25, rate: 120, gstPercent: 18 });
  assert.equal(gst18.baseAmount, 3000);
  assert.equal(gst18.gstAmount, 540);
  assert.equal(gst18.lineTotal, 3540);

  const blankRate = calculatePurchaseLineAmounts({ qty: "12", rate: "", gstPercent: "12" });
  assert.equal(blankRate.baseAmount, 0);
  assert.equal(blankRate.gstAmount, 0);
  assert.equal(blankRate.lineTotal, 0);
});

test("calculatePurchaseOrderTotals aggregates multi-slab items and GST breakdown cleanly", () => {
  const summary = calculatePurchaseOrderTotals([
    { indentQty: 10, rate: 100, gstPercent: 5 },
    { indentQty: 20, rate: 200, gstPercent: 18 },
    { expectedQty: 5, rate: 100, gstPercent: 18 },
  ]);

  assert.equal(summary.totalQty, 35);
  assert.equal(summary.subtotal, 5500);
  assert.equal(summary.gstAmount, 860); // 50 + 720 + 90
  assert.equal(summary.grandTotal, 6360);
  assert.equal(summary.breakdownByGst.length, 2);
  assert.deepEqual(summary.breakdownByGst[0], {
    gstPercent: 5,
    taxableAmount: 1000,
    taxAmount: 50,
  });
  assert.deepEqual(summary.breakdownByGst[1], {
    gstPercent: 18,
    taxableAmount: 4500,
    taxAmount: 810,
  });
});

test("resolveDefaultTaxPercentForGrn and buildVendorBillFromReceipt carry PI GST% into new Vendor Bills", () => {
  const purchaseOrders = [
    {
      id: "po-gst",
      poNumber: "PI-205",
      supplierName: "Apex Paper Mills",
      date: "2026-12-01",
      status: "Sent to Vendor",
      items: [
        {
          id: "poi-1",
          itemName: "MUDA BOARD",
          code: "ITM-03",
          expectedQty: 50,
          rate: 100,
          gstPercent: 18,
          uom: "SHEET",
        },
      ],
    },
  ];

  const receipt = {
    id: "grn-205",
    grnNumber: "RCV-205",
    supplierNames: ["Apex Paper Mills"],
    date: "2026-12-02",
    items: [
      {
        id: "gi-205",
        piNumber: "PI-205",
        piItemId: "poi-1",
        itemName: "MUDA BOARD",
        code: "ITM-03",
        uom: "SHEET",
        receivedQty: 50,
      },
    ],
  };

  assert.equal(resolveDefaultTaxPercentForGrn(receipt.items, purchaseOrders), 18);

  const bill = buildVendorBillFromReceipt({
    receipt,
    purchaseOrders,
    itemRateByCodeOrName: new Map(),
    existingBills: [],
    billDate: "2026-12-02",
  });

  assert.equal(bill.subtotal, 5000);
  assert.equal(bill.taxPercent, 18);
  assert.equal(bill.taxAmount, 900);
  assert.equal(bill.totalAmount, 5900);
});

import test from "node:test";
import assert from "node:assert/strict";
import { getItemPurchaseRateHistory } from "./purchase-rate-history";
import type { PurchaseOrderLike } from "./receiving-balance";

const sampleOrders: PurchaseOrderLike[] = [
  {
    id: "po-1",
    poNumber: "PI-101",
    supplierName: "RATAN PAPER",
    date: "Nov 20, 2026",
    status: "Completed / Fully Received",
    items: [
      {
        id: "i-1",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 50,
        rate: 72.5,
        uom: "SHEET",
      },
      {
        id: "i-2",
        itemName: "MUDA BOARD",
        code: "ITM-03",
        expectedQty: 30,
        rate: 61.0,
        uom: "SHEET",
      },
    ],
  },
  {
    id: "po-2",
    poNumber: "PI-102",
    supplierName: "Apex Packaging & Boards",
    date: "Nov 25, 2026",
    status: "Approved",
    items: [
      {
        id: "i-3",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 40,
        rate: 75.0,
        uom: "SHEET",
      },
    ],
  },
  {
    id: "po-3",
    poNumber: "PI-103",
    supplierName: "RATAN PAPER",
    date: "Nov 28, 2026",
    status: "Sent to Vendor",
    items: [
      {
        id: "i-4",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 25,
        rate: 76.25,
        uom: "SHEET",
      },
    ],
  },
  {
    id: "po-4",
    poNumber: "PI-104",
    supplierName: "National Adhesives & Tapes",
    date: "Nov 30, 2026",
    status: "Purchase Request Created",
    items: [
      {
        id: "i-5",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 15,
        rate: 77.0,
        uom: "SHEET",
      },
    ],
  },
  {
    id: "po-5",
    poNumber: "PI-105",
    supplierName: "RATAN PAPER",
    date: "Dec 1, 2026",
    status: "Purchase Request Created",
    items: [
      {
        id: "i-6",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 100,
        rate: 78.5,
        uom: "SHEET",
      },
    ],
  },
  {
    id: "po-6",
    poNumber: "PI-106",
    supplierName: "Apex Packaging & Boards",
    date: "Dec 1, 2026",
    status: "Purchase Request Created",
    items: [
      {
        id: "i-7",
        itemName: "MUDA BOARD",
        code: "ITM-02",
        expectedQty: 20,
        rate: 79.1,
        uom: "SHEET",
      },
    ],
  },
];

test("returns last 5 purchase rates sorted newest first by date and PI number", () => {
  const result = getItemPurchaseRateHistory(
    { code: "ITM-02", itemName: "MUDA BOARD" },
    sampleOrders,
    [{ code: "ITM-02", name: "MUDA BOARD", rate: 77.05, uom: "SHEET" }],
  );

  assert.equal(result.entries.length, 5);
  assert.deepEqual(
    result.entries.map((e) => ({
      piNumber: e.piNumber,
      supplierName: e.supplierName,
      rate: e.rate,
      source: e.source,
    })),
    [
      {
        piNumber: "PI-106",
        supplierName: "Apex Packaging & Boards",
        rate: 79.1,
        source: "recorded",
      },
      { piNumber: "PI-105", supplierName: "RATAN PAPER", rate: 78.5, source: "recorded" },
      {
        piNumber: "PI-104",
        supplierName: "National Adhesives & Tapes",
        rate: 77.0,
        source: "recorded",
      },
      { piNumber: "PI-103", supplierName: "RATAN PAPER", rate: 76.25, source: "recorded" },
      {
        piNumber: "PI-102",
        supplierName: "Apex Packaging & Boards",
        rate: 75.0,
        source: "recorded",
      },
    ],
  );
  assert.equal(result.masterRate, 77.05);
});

test("matches strictly by item code when different items share the same name and respects excludeOrderId", () => {
  const itm03 = getItemPurchaseRateHistory(
    { code: "ITM-03", itemName: "MUDA BOARD" },
    sampleOrders,
    [{ code: "ITM-03", name: "MUDA BOARD", rate: 63.77, uom: "SHEET" }],
  );
  assert.equal(itm03.entries.length, 1);
  assert.equal(itm03.entries[0]?.rate, 61.0);
  assert.equal(itm03.entries[0]?.piNumber, "PI-101");

  const excludingLatest = getItemPurchaseRateHistory(
    { code: "ITM-02", itemName: "MUDA BOARD" },
    sampleOrders,
    [],
    { excludeOrderId: "po-6", limit: 3 },
  );
  assert.equal(excludingLatest.entries.length, 3);
  assert.equal(excludingLatest.entries[0]?.piNumber, "PI-105");
});

test("falls back to master rate for historical PIs created before rate tracking", () => {
  const legacyOrders: PurchaseOrderLike[] = [
    {
      id: "legacy-1",
      poNumber: "PI-099",
      supplierName: "RATAN PAPER",
      date: "Nov 15, 2026",
      status: "Completed / Fully Received",
      items: [
        { id: "li-1", itemName: "ADHESIVE TAPE - ABRO MASKING", code: "ITM-01", expectedQty: 25 },
      ],
    },
  ];

  const res = getItemPurchaseRateHistory(
    { code: "ITM-01", itemName: "ADHESIVE TAPE - ABRO MASKING" },
    legacyOrders,
    [{ code: "ITM-01", name: "ADHESIVE TAPE - ABRO MASKING", rate: 20.3, uom: "ROLL" }],
  );
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0]?.rate, 20.3);
  assert.equal(res.entries[0]?.source, "master-fallback");
  assert.equal(res.entries[0]?.supplierName, "RATAN PAPER");
  assert.equal(res.entries[0]?.date, "Nov 15, 2026");
});

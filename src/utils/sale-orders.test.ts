import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLinkedSaleOrderFromDirectShipment,
  buildSaleOrderDbRow,
  buildVendorBillFromReceipt,
  calculateVendorBillTotals,
  canEditGoodsReceiptQuantities,
  getAvailableStockForItem,
  getEligiblePIsForSaleOrder,
  getNextCreditNoteNumber,
  getNextSaleOrderNumber,
  getNextVendorBillNumber,
  getSentVendorBillsReceipts,
  mapSaleOrderFromDbRow,
  mergeSaleOrdersWithReceipts,
  parseReceiptNotes,
  resolveItemRateForGrnLine,
  serializeReceiptNotes,
  syncLinkedSaleOrderWithAdjustedReceipt,
  validateDirectShipmentReceipt,
  validateSaleOrderDraft,
  type SaleOrder,
} from "./sale-orders";

test("buildSaleOrderDbRow and mapSaleOrderFromDbRow round-trip both full and legacy sale_orders rows", () => {
  const sampleOrder: SaleOrder = {
    id: "so-test-101",
    soNumber: "SO-101",
    partyId: "party-77",
    partyName: "Shree Packaging Pvt Ltd",
    date: "2026-12-08",
    status: "Dispatched",
    backingSource: "Stock",
    notes: "Urgent dispatch",
    sourcePiNumbers: ["PI-101"],
    items: [
      {
        id: "item-1",
        itemName: "KAPPA BOARD",
        code: "KAPB",
        size: "2 MM",
        uom: "SHEET",
        qty: 50,
        rate: 120,
        backingSource: "Stock",
      },
    ],
    invoicePayment: {
      id: "inv-1",
      invoiceNumber: "INV-001",
      invoiceDate: "2026-12-08",
      saleOrderId: "so-test-101",
      soNumber: "SO-101",
      partyName: "Shree Packaging Pvt Ltd",
      subtotal: 6000,
      taxPercent: 18,
      taxAmount: 1080,
      totalAmount: 7080,
      receivedAmount: 7080,
      paymentStatus: "Paid",
      paymentMode: "UPI",
      paymentReference: "UPI-998877",
      paymentDate: "2026-12-08",
    },
  };

  const payloads = buildSaleOrderDbRow(sampleOrder);
  const fromFull = mapSaleOrderFromDbRow(payloads.full);
  assert.ok(fromFull);
  assert.equal(fromFull.id, "so-test-101");
  assert.equal(fromFull.soNumber, "SO-101");
  assert.equal(fromFull.partyId, "party-77");
  assert.equal(fromFull.partyName, "Shree Packaging Pvt Ltd");
  assert.equal(fromFull.status, "Dispatched");
  assert.equal(fromFull.backingSource, "Stock");
  assert.equal(fromFull.notes, "Urgent dispatch");
  assert.equal(fromFull.items[0]?.qty, 50);
  assert.equal(fromFull.invoicePayment?.invoiceNumber, "INV-001");
  assert.equal(fromFull.invoicePayment?.paymentStatus, "Paid");

  const fromLegacy = mapSaleOrderFromDbRow(payloads.legacy);
  assert.ok(fromLegacy);
  assert.equal(fromLegacy.soNumber, "SO-101");
  assert.equal(fromLegacy.partyId, "party-77");
  assert.equal(fromLegacy.partyName, "Shree Packaging Pvt Ltd");
  assert.equal(fromLegacy.backingSource, "Stock");
  assert.equal(fromLegacy.notes, "Urgent dispatch");
  assert.equal(fromLegacy.invoicePayment?.invoiceNumber, "INV-001");
});

test("getNextSaleOrderNumber increments sequentially from SO-101", () => {
  assert.equal(getNextSaleOrderNumber([]), "SO-101");
  assert.equal(getNextSaleOrderNumber([{ soNumber: "SO-101" }, { soNumber: "SO-105" }]), "SO-106");
});

test("serializeReceiptNotes and parseReceiptNotes round-trip Direct Shipment metadata cleanly", () => {
  const serialized = serializeReceiptNotes("RCV-004", "Challan: DC-12 · Urgent delivery", {
    mode: "Direct Shipment",
    targetPartyId: "pty-99",
    targetPartyName: "Shree Ganesh Enterprises",
    partyConfirmationNote: "Confirmed by Mr. Sharma on phone",
    linkedSaleOrderId: "so-uuid-1",
    linkedSaleOrderNumber: "SO-101",
  });

  const parsed = parseReceiptNotes(serialized, "fallback");
  assert.equal(parsed.grnNumber, "RCV-004");
  assert.equal(parsed.receivingMode, "Direct Shipment");
  assert.equal(parsed.targetPartyId, "pty-99");
  assert.equal(parsed.targetPartyName, "Shree Ganesh Enterprises");
  assert.equal(parsed.partyConfirmationNote, "Confirmed by Mr. Sharma on phone");
  assert.equal(parsed.linkedSaleOrderId, "so-uuid-1");
  assert.equal(parsed.linkedSaleOrderNumber, "SO-101");
  assert.equal(parsed.displayNotes, "Challan: DC-12 · Urgent delivery");
});

test("parseReceiptNotes defaults legacy receipts to Warehouse mode", () => {
  const parsed = parseReceiptNotes("GRN: RCV-001 · Vehicle MH-04", "abc12345");
  assert.equal(parsed.grnNumber, "RCV-001");
  assert.equal(parsed.receivingMode, "Warehouse");
  assert.equal(parsed.displayNotes, "Vehicle MH-04");
  assert.equal(parsed.linkedSaleOrderNumber, undefined);
});

test("buildLinkedSaleOrderFromDirectShipment and mergeSaleOrdersWithReceipts hydrate missing SOs", () => {
  const rateLookup = new Map<string, number>([["mubo", 77.05]]);
  const so = buildLinkedSaleOrderFromDirectShipment(
    {
      grnId: "grn-2",
      grnNumber: "RCV-002",
      poNumbers: ["PI-101"],
      date: "2026-11-30",
      targetPartyId: "pty-1",
      targetPartyName: "ABC Packaging",
      partyConfirmationNote: "Signed POD",
      items: [
        {
          id: "it-1",
          piNumber: "PI-101",
          piItemId: "pi-item-1",
          itemName: "MUDA BOARD",
          code: "MUBO",
          size: "2.9 MM",
          uom: "SHEET",
          receivedQty: 40,
        },
      ],
    },
    "so-2",
    "SO-101",
    rateLookup,
  );

  assert.equal(so.soNumber, "SO-101");
  assert.equal(so.backingSource, "Direct Shipment");
  assert.equal(so.partyName, "ABC Packaging");
  assert.equal(so.status, "Confirmed");
  assert.equal(so.items[0]?.qty, 40);
  assert.equal(so.items[0]?.rate, 77.05);

  const merged = mergeSaleOrdersWithReceipts(
    [],
    [
      {
        id: "grn-2",
        grnNumber: "RCV-002",
        poNumbers: ["PI-101"],
        date: "2026-11-30",
        receivingMode: "Direct Shipment",
        targetPartyId: "pty-1",
        targetPartyName: "ABC Packaging",
        partyConfirmationNote: "Signed POD",
        linkedSaleOrderId: "so-2",
        linkedSaleOrderNumber: "SO-101",
        items: [
          {
            id: "it-1",
            piNumber: "PI-101",
            piItemId: "pi-item-1",
            itemName: "MUDA BOARD",
            code: "MUBO",
            size: "2.9 MM",
            uom: "SHEET",
            receivedQty: 40,
          },
        ],
      },
    ],
    rateLookup,
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.soNumber, "SO-101");
  assert.equal(merged[0]?.sourceGrnNumber, "RCV-002");
});

test("getAvailableStockForItem reserves open Stock SOs without double-counting Dispatched or Direct Shipment SOs", () => {
  const inventory = [
    { code: "ADTP", name: "ADHESIVE TAPE", onHand: 100 },
    { code: "MUBO", name: "MUDA BOARD", onHand: 0 },
  ];

  const existingSOs: SaleOrder[] = [
    {
      id: "so-1",
      soNumber: "SO-101",
      partyName: "Party A",
      date: "2026-11-30",
      status: "Confirmed",
      backingSource: "Stock",
      items: [
        { id: "1", itemName: "ADHESIVE TAPE", code: "ADTP", qty: 30, backingSource: "Stock" },
      ],
    },
    {
      id: "so-2",
      soNumber: "SO-102",
      partyName: "Party B",
      date: "2026-11-30",
      status: "Dispatched",
      backingSource: "Stock",
      items: [
        { id: "2", itemName: "ADHESIVE TAPE", code: "ADTP", qty: 20, backingSource: "Stock" },
      ],
    },
    {
      id: "so-3",
      soNumber: "SO-103",
      partyName: "Party C",
      date: "2026-11-30",
      status: "Confirmed",
      backingSource: "Direct Shipment",
      sourceGrnId: "grn-1",
      sourceGrnNumber: "RCV-001",
      items: [
        {
          id: "3",
          itemName: "ADHESIVE TAPE",
          code: "ADTP",
          qty: 40,
          piNumber: "PI-101",
          backingSource: "Direct Shipment",
        },
      ],
    },
  ];

  assert.equal(getAvailableStockForItem("ADTP", inventory, existingSOs), 70);
  assert.equal(getAvailableStockForItem("MUBO", inventory, existingSOs), 0);
});

test("getEligiblePIsForSaleOrder and validateSaleOrderDraft enforce unreceived PI and Stock bounds", () => {
  const purchaseOrders = [
    {
      id: "po-1",
      poNumber: "PI-101",
      supplierName: "RATAN PAPER",
      date: "2026-11-30",
      status: "Sent to Vendor",
      items: [
        { id: "pi-1", itemName: "MUDA BOARD", code: "MUBO", expectedQty: 100 },
        { id: "pi-2", itemName: "MAGNET", code: "MAG", expectedQty: 50 },
      ],
    },
    {
      id: "po-2",
      poNumber: "PI-102",
      supplierName: "RATAN PAPER",
      date: "2026-11-30",
      status: "Completed / Fully Received",
      items: [{ id: "pi-3", itemName: "MUDA BOARD", code: "MUBO", expectedQty: 25 }],
    },
  ];

  // MAGNET has received 50 (closed), MUDA BOARD has not been received yet (0).
  const goodsReceipts = [
    {
      id: "grn-1",
      items: [
        {
          id: "ri-2",
          piNumber: "PI-101",
          piItemId: "pi-2",
          itemName: "MAGNET",
          code: "MAG",
          orderedQty: 50,
          receivedQty: 50,
        },
      ],
    },
  ];

  const existingSOs: SaleOrder[] = [
    // Manual PI-backed SO reserving 25 units from 100 pending MUDA BOARD
    {
      id: "so-man",
      soNumber: "SO-102",
      partyName: "Manual Party",
      date: "2026-11-30",
      status: "Confirmed",
      backingSource: "PI",
      items: [
        {
          id: "soi-2",
          itemName: "MUDA BOARD",
          code: "MUBO",
          qty: 25,
          piNumber: "PI-101",
          piItemId: "pi-1",
          backingSource: "PI",
        },
      ],
    },
  ];

  const eligible = getEligiblePIsForSaleOrder(purchaseOrders, goodsReceipts, existingSOs);
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0]?.poNumber, "PI-101");
  assert.equal(eligible[0]?.items.length, 1); // MAGNET (50/50 received) excluded
  assert.equal(eligible[0]?.items[0]?.availableForSOQty, 75); // 100 - 25 manual SO = 75

  // Exceeding 75 fails
  const overPi = validateSaleOrderDraft({
    backingSource: "PI",
    items: [
      { itemName: "MUDA BOARD", code: "MUBO", qty: 76, piNumber: "PI-101", piItemId: "pi-1" },
    ],
    purchaseOrders,
    goodsReceipts,
    inventoryItems: [],
    existingSaleOrders: existingSOs,
  });
  assert.equal(overPi.valid, false);

  // Within 75 succeeds
  const validPi = validateSaleOrderDraft({
    backingSource: "PI",
    items: [
      { itemName: "MUDA BOARD", code: "MUBO", qty: 75, piNumber: "PI-101", piItemId: "pi-1" },
    ],
    purchaseOrders,
    goodsReceipts,
    inventoryItems: [],
    existingSaleOrders: existingSOs,
  });
  assert.equal(validPi.valid, true);

  // Stock mode with 0 stock fails
  const zeroStock = validateSaleOrderDraft({
    backingSource: "Stock",
    items: [{ itemName: "MUDA BOARD", code: "MUBO", qty: 1 }],
    purchaseOrders,
    goodsReceipts,
    inventoryItems: [{ code: "MUBO", name: "MUDA BOARD", onHand: 0 }],
    existingSaleOrders: existingSOs,
  });
  assert.equal(zeroStock.valid, false);
});

test("validateDirectShipmentReceipt enforces existing PI when linked and allows over-quantity & extra items", () => {
  const purchaseOrders = [
    {
      id: "po-1",
      poNumber: "PI-101",
      supplierName: "RATAN PAPER",
      date: "2026-11-30",
      status: "Sent to Vendor",
      items: [{ id: "pi-1", itemName: "MUDA BOARD", code: "MUBO", expectedQty: 50 }],
    },
  ];

  // Missing PI fails
  const missingPi = validateDirectShipmentReceipt({
    targetPartyName: "Customer A",
    items: [
      {
        piNumber: "PI-999",
        piItemId: "pi-x",
        itemName: "MUDA BOARD",
        code: "MUBO",
        receivedQty: 5,
      },
    ],
    purchaseOrders,
    goodsReceipts: [],
  });
  assert.equal(missingPi.valid, false);

  // Over-quantity on active PI + extra unlinked item passes
  const overAndExtra = validateDirectShipmentReceipt({
    targetPartyName: "Customer A",
    items: [
      {
        piNumber: "PI-101",
        piItemId: "pi-1",
        itemName: "MUDA BOARD",
        code: "MUBO",
        receivedQty: 65,
      },
      {
        piNumber: "EXTRA",
        piItemId: "",
        itemName: "CORRUGATED SHEET",
        code: "EXT-01",
        receivedQty: 10,
        isExtraItem: true,
      },
    ],
    purchaseOrders,
    goodsReceipts: [],
  });
  assert.equal(overAndExtra.valid, true);
});

test("syncLinkedSaleOrderWithAdjustedReceipt updates Direct Shipment SO quantities on shortage adjustment", () => {
  const existingSOs: SaleOrder[] = [
    {
      id: "so-linked-1",
      soNumber: "SO-101",
      partyName: "Target Party",
      date: "2026-11-30",
      status: "Confirmed",
      backingSource: "Direct Shipment",
      sourceGrnId: "grn-ds-1",
      sourceGrnNumber: "RCV-003",
      items: [
        {
          id: "it-1",
          itemName: "MUDA BOARD",
          code: "MUBO",
          qty: 60,
          piNumber: "PI-101",
          piItemId: "pi-1",
          backingSource: "Direct Shipment",
        },
        {
          id: "it-2",
          itemName: "MAGNET",
          code: "MAG",
          qty: 20,
          piNumber: "PI-101",
          piItemId: "pi-2",
          backingSource: "Direct Shipment",
        },
      ],
    },
  ];

  const synced = syncLinkedSaleOrderWithAdjustedReceipt(existingSOs, {
    id: "grn-ds-1",
    grnNumber: "RCV-003",
    linkedSaleOrderId: "so-linked-1",
    linkedSaleOrderNumber: "SO-101",
    items: [
      {
        id: "it-1",
        piNumber: "PI-101",
        piItemId: "pi-1",
        itemName: "MUDA BOARD",
        code: "MUBO",
        receivedQty: 45,
      },
      {
        id: "it-2",
        piNumber: "PI-101",
        piItemId: "pi-2",
        itemName: "MAGNET",
        code: "MAG",
        receivedQty: 0,
      },
    ],
  });

  assert.equal(synced[0]?.items.length, 1);
  assert.equal(synced[0]?.items[0]?.qty, 45);
});

test("GRN approvalStatus and ShortageCreditNote round-trip and lock quantity editing", () => {
  const pendingCheck = canEditGoodsReceiptQuantities("Pending Approval");
  assert.equal(pendingCheck.allowed, true);

  const lockedCheck = canEditGoodsReceiptQuantities("Approved");
  assert.equal(lockedCheck.allowed, false);

  const nextCn = getNextCreditNoteNumber([
    {
      id: "cn-1",
      creditNoteNumber: "CN-001",
      date: "2026-11-30",
      itemId: "it-1",
      itemName: "MAGNET",
      code: "MAG",
      piNumber: "PI-101",
      shortageQty: 2,
      reason: "Transit shortage",
    },
  ]);
  assert.equal(nextCn, "CN-002");

  const serialized = serializeReceiptNotes("RCV-012", "Received in good order", {
    mode: "Warehouse",
    approvalStatus: "Approved",
    creditNotes: [
      {
        id: "cn-1",
        creditNoteNumber: "CN-001",
        date: "2026-11-30",
        itemId: "it-1",
        itemName: "MAGNET",
        code: "MAG",
        piNumber: "PI-101",
        shortageQty: 2,
        reason: "2 units short reported by party",
      },
    ],
  });

  const parsed = parseReceiptNotes(serialized, "fallback-12");
  assert.equal(parsed.grnNumber, "RCV-012");
  assert.equal(parsed.approvalStatus, "Approved");
  assert.equal(parsed.creditNotes.length, 1);
  assert.equal(parsed.creditNotes[0]?.shortageQty, 2);
  assert.equal(parsed.displayNotes, "Received in good order");
});

test("Vendor Bill rate resolution, totals calculation, and GRN notes round-trip", () => {
  assert.equal(getNextVendorBillNumber([]), "BILL-001");
  assert.equal(getNextVendorBillNumber([{ billNumber: "BILL-004" }]), "BILL-005");

  const purchaseOrders = [
    {
      id: "po-1",
      poNumber: "PI-101",
      supplierName: "RATAN PAPER",
      date: "2026-11-30",
      status: "Sent to Vendor",
      items: [{ id: "pi-1", itemName: "MUDA BOARD", code: "MUBO", expectedQty: 50, rate: 82.5 }],
    },
  ];
  const masterRateMap = new Map<string, number>([["itm-01", 20.3]]);

  assert.equal(
    resolveItemRateForGrnLine(
      { piNumber: "PI-101", piItemId: "pi-1", code: "MUBO", itemName: "MUDA BOARD" },
      purchaseOrders,
      masterRateMap,
    ),
    82.5,
  );
  assert.equal(
    resolveItemRateForGrnLine(
      { piNumber: "EXTRA", piItemId: "", code: "ITM-01", itemName: "KAPPA BOARD" },
      purchaseOrders,
      masterRateMap,
    ),
    20.3,
  );

  const totals = calculateVendorBillTotals(
    [
      { receivedQty: 10, rate: 100 },
      { receivedQty: 5, rate: 40 },
    ],
    18,
    1416,
  );
  assert.equal(totals.subtotal, 1200);
  assert.equal(totals.taxAmount, 216);
  assert.equal(totals.totalAmount, 1416);
  assert.equal(totals.balanceDue, 0);
  assert.equal(totals.paymentStatus, "Paid");

  const serialized = serializeReceiptNotes("RCV-020", "Checked OK", {
    mode: "Warehouse",
    approvalStatus: "Approved",
    vendorBill: {
      id: "vb-1",
      billNumber: "BILL-001",
      billDate: "2026-12-01",
      vendorName: "RATAN PAPER",
      grnId: "grn-20",
      grnNumber: "RCV-020",
      lines: [
        {
          itemId: "it-1",
          itemName: "MUDA BOARD",
          code: "MUBO",
          piNumber: "PI-101",
          uom: "SHEET",
          receivedQty: 10,
          rate: 100,
          amount: 1000,
        },
      ],
      subtotal: 1000,
      taxPercent: 18,
      taxAmount: 180,
      totalAmount: 1180,
      paidAmount: 500,
      paymentStatus: "Partial",
      paymentMode: "Bank Transfer (NEFT/RTGS)",
      paymentReference: "UTR-991",
      paymentDate: "2026-12-01",
    },
  });

  const parsed = parseReceiptNotes(serialized, "grn-20");
  assert.equal(parsed.vendorBill?.billNumber, "BILL-001");
  assert.equal(parsed.vendorBill?.totalAmount, 1180);
  assert.equal(parsed.vendorBill?.paidAmount, 500);
  assert.equal(parsed.vendorBill?.paymentStatus, "Partial");
  assert.equal(parsed.vendorBill?.paymentReference, "UTR-991");
});

test("Action-gated getSentVendorBillsReceipts and buildVendorBillFromReceipt exclude unsent GRNs", () => {
  const purchaseOrders = [
    {
      id: "po-1",
      poNumber: "PI-105",
      supplierName: "RATAN PAPER",
      date: "2026-12-01",
      status: "Sent to Vendor",
      items: [{ id: "pi-1", itemName: "MUDA BOARD", code: "MUBO", expectedQty: 20, rate: 50 }],
    },
  ];
  const masterRateMap = new Map<string, number>([["ext-01", 30]]);

  const draftGrn = {
    id: "grn-draft",
    grnNumber: "RCV-030",
    supplierNames: ["RATAN PAPER"],
    date: "2026-12-01",
    approvalStatus: "Pending Approval" as const,
    items: [
      {
        id: "it-1",
        piNumber: "PI-105",
        piItemId: "pi-1",
        itemName: "MUDA BOARD",
        code: "MUBO",
        uom: "SHEET",
        receivedQty: 25,
      },
      {
        id: "it-2",
        piNumber: "EXTRA",
        piItemId: "",
        itemName: "PACKING BOX",
        code: "EXT-01",
        uom: "PCS",
        receivedQty: 10,
      },
    ],
  };

  const approvedWithoutSendBill = {
    id: "grn-approved-unsent",
    grnNumber: "RCV-031",
    supplierNames: ["RATAN PAPER"],
    date: "2026-12-01",
    approvalStatus: "Approved" as const,
    items: [],
  };

  // Before clicking "Send Bill", neither draft nor approved unsent GRNs appear in Vendor Bills
  assert.equal(getSentVendorBillsReceipts([draftGrn, approvedWithoutSendBill]).length, 0);

  // Clicking "Send Bill" creates and attaches VendorBillRecord (over-qty + extra item included)
  const sentBill = buildVendorBillFromReceipt({
    receipt: draftGrn,
    purchaseOrders,
    itemRateByCodeOrName: masterRateMap,
    existingBills: [],
    billDate: "2026-12-01",
  });

  assert.equal(sentBill.billNumber, "BILL-001");
  assert.equal(sentBill.vendorName, "RATAN PAPER");
  assert.equal(sentBill.lines.length, 2);
  assert.equal(sentBill.lines[0]?.amount, 1250); // 25 * 50 (over-qty accepted)
  assert.equal(sentBill.lines[1]?.amount, 300); // 10 * 30 (extra unlinked item)
  assert.equal(sentBill.totalAmount, 1550);
  assert.equal(sentBill.paymentStatus, "Unpaid");

  const updatedGrn = { ...draftGrn, approvalStatus: "Approved" as const, vendorBill: sentBill };
  const visibleInBills = getSentVendorBillsReceipts([updatedGrn, approvedWithoutSendBill]);
  assert.equal(visibleInBills.length, 1);
  assert.equal(visibleInBills[0]?.grnNumber, "RCV-030");
});

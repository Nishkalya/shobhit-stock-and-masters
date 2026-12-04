import test from "node:test";
import assert from "node:assert";
import {
  getNextInvoiceNumber,
  getNextPaymentNumber,
  validateInvoiceDraft,
  validatePaymentDraft,
} from "./salesperson-invoices";
import type { SalespersonStockBalance, SalespersonInvoice } from "./salesperson-types";

test("getNextInvoiceNumber increments sequentially", () => {
  const existing = [{ invoiceNumber: "INV-0001" }, { invoiceNumber: "INV-0003" }];
  assert.strictEqual(getNextInvoiceNumber(existing), "INV-0004");
  assert.strictEqual(getNextInvoiceNumber([]), "INV-0001");
});

test("getNextPaymentNumber increments sequentially", () => {
  const existing = [{ paymentNumber: "PAY-0001" }, { paymentNumber: "PAY-0002" }];
  assert.strictEqual(getNextPaymentNumber(existing), "PAY-0003");
  assert.strictEqual(getNextPaymentNumber([]), "PAY-0001");
});

test("validateInvoiceDraft blocks inactive salesperson and excessive quantities", () => {
  const balances: SalespersonStockBalance[] = [
    {
      id: "b1",
      salespersonId: "sp1",
      itemCode: "ITM-01",
      itemName: "Widget",
      uom: "PCS",
      issuedQty: 50,
      soldQty: 10,
      returnedQty: 0,
      availableQty: 40,
      defaultRate: 100,
      updatedAt: new Date().toISOString(),
    },
  ];

  const resInactive = validateInvoiceDraft(
    {
      customerName: "Acme Corp",
      invoiceDate: "2026-12-04",
      paymentMode: "Cash",
      initialPayment: 0,
      items: [{ itemCode: "ITM-01", itemName: "Widget", uom: "PCS", qty: 10, rate: 100 }],
    },
    balances,
    "Inactive",
  );
  assert.strictEqual(resInactive.ok, false);

  const resExcess = validateInvoiceDraft(
    {
      customerName: "Acme Corp",
      invoiceDate: "2026-12-04",
      paymentMode: "Cash",
      initialPayment: 0,
      items: [{ itemCode: "ITM-01", itemName: "Widget", uom: "PCS", qty: 50, rate: 100 }],
    },
    balances,
    "Active",
  );
  assert.strictEqual(resExcess.ok, false);

  const resValid = validateInvoiceDraft(
    {
      customerName: "Acme Corp",
      invoiceDate: "2026-12-04",
      paymentMode: "Cash",
      initialPayment: 500,
      items: [{ itemCode: "ITM-01", itemName: "Widget", uom: "PCS", qty: 15, rate: 100 }],
    },
    balances,
    "Active",
  );
  if (!resValid.ok) {
    console.error("FAIL RES VALID:", resValid.error);
  }
  assert.strictEqual(resValid.ok, true);
});

test("validatePaymentDraft enforces balance limits", () => {
  const inv: SalespersonInvoice = {
    id: "inv1",
    invoiceNumber: "INV-0001",
    salespersonId: "sp1",
    salespersonCode: "SP-001",
    salespersonName: "Alice",
    customerName: "Acme Corp",
    customerPhone: "9876543210",
    customerAddress: "Delhi",
    invoiceDate: "2026-12-04",
    subtotal: 1000,
    taxAmount: 0,
    grandTotal: 1000,
    receivedAmount: 400,
    balanceDue: 600,
    paymentMode: "Credit",
    status: "Partial",
    notes: "",
    createdAt: new Date().toISOString(),
    items: [],
  };

  const resOver = validatePaymentDraft(
    {
      invoiceId: "inv1",
      amount: 700,
      paymentMode: "Cash",
      paymentDate: "2026-12-04",
    },
    inv,
  );
  assert.strictEqual(resOver.ok, false);

  const resValid = validatePaymentDraft(
    {
      invoiceId: "inv1",
      amount: 500,
      paymentMode: "Cash",
      paymentDate: "2026-12-04",
    },
    inv,
  );
  assert.strictEqual(resValid.ok, true);
});

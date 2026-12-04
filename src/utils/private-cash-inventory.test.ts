import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyCashReport,
  buildMonthlyCashReport,
  buildOutstandingPaymentReport,
  buildProfitSummaryReport,
  calculateInvoicePaymentStatus,
  computePrivateDashboardSummary,
  computePrivateStockSummary,
  createEmptyPrivateState,
  recordManualCashTransaction,
  recordPrivatePurchase,
  recordPrivateSale,
  settlePurchaseBalance,
  settleSaleBalance,
  type PrivateModuleState,
} from "./private-cash-inventory";

function seedState(): PrivateModuleState {
  const base = createEmptyPrivateState();
  return {
    ...base,
    settings: {
      openingCashBalance: 1000,
      updatedAt: "2026-04-01T00:00:00.000Z",
    },
    customers: [
      {
        id: "cust-1",
        customerName: "Ramesh Traders",
        phoneNumber: "9876543210",
        address: "12 Main Bazaar, Jaipur",
        createdAt: "2026-04-01T00:00:00.000Z",
      },
    ],
    suppliers: [
      {
        id: "sup-1",
        supplierName: "Shree Cotton Mills",
        phoneNumber: "9988776655",
        address: "Plot 44 Industrial Area",
        createdAt: "2026-04-01T00:00:00.000Z",
      },
    ],
    items: [
      {
        id: "item-1",
        itemName: "Cotton Roll",
        itemCode: "PVT-001",
        unit: "Roll",
        purchaseRate: 200,
        saleRate: 300,
        openingStock: 10,
        createdAt: "2026-04-01T00:00:00.000Z",
      },
      {
        id: "item-2",
        itemName: "Packing Tape",
        itemCode: "PVT-002",
        unit: "Box",
        purchaseRate: 50,
        saleRate: 80,
        openingStock: 4,
        createdAt: "2026-04-01T00:00:00.000Z",
      },
    ],
  };
}

test("payment status classification handles Paid, Partial Paid, and Unpaid", () => {
  assert.equal(calculateInvoicePaymentStatus(500, 500), "Paid");
  assert.equal(calculateInvoicePaymentStatus(500, 200), "Partial Paid");
  assert.equal(calculateInvoicePaymentStatus(500, 0), "Unpaid");
});

test("purchase increases stock and deducts cash only for Cash/UPI, never Credit", () => {
  const state = seedState();

  const cashPur = recordPrivatePurchase(state, {
    supplierId: "sup-1",
    date: "2026-04-02",
    items: [{ itemId: "item-1", quantity: 5, rate: 200 }],
    paymentMode: "Cash",
  });
  assert.equal(cashPur.ok, true);
  if (!cashPur.ok) return;

  assert.equal(cashPur.purchase.totalAmount, 1000);
  assert.equal(cashPur.purchase.paidAmount, 1000);
  assert.equal(cashPur.purchase.balanceDue, 0);
  assert.equal(cashPur.purchase.paymentStatus, "Paid");
  assert.ok(cashPur.cashTransaction);
  assert.equal(cashPur.cashTransaction.direction, "Cash Out");
  assert.equal(cashPur.cashTransaction.amount, 1000);

  const creditPur = recordPrivatePurchase(cashPur.nextState, {
    supplierId: "sup-1",
    date: "2026-04-03",
    items: [{ itemId: "item-2", quantity: 6, rate: 50 }],
    paymentMode: "Credit",
  });
  assert.equal(creditPur.ok, true);
  if (!creditPur.ok) return;

  assert.equal(creditPur.purchase.totalAmount, 300);
  assert.equal(creditPur.purchase.paidAmount, 0);
  assert.equal(creditPur.purchase.balanceDue, 300);
  assert.equal(creditPur.purchase.paymentStatus, "Unpaid");
  assert.equal(creditPur.cashTransaction, null);

  const stock = computePrivateStockSummary(creditPur.nextState);
  const item1 = stock.find((s) => s.itemId === "item-1");
  const item2 = stock.find((s) => s.itemId === "item-2");
  assert.equal(item1?.availableStock, 15);
  assert.equal(item2?.availableStock, 10);

  const summary = computePrivateDashboardSummary(creditPur.nextState);
  assert.equal(summary.totalPurchase, 1300);
  assert.equal(summary.totalCashOut, 1000);
  assert.equal(summary.currentCashBalance, 0); // 1000 opening - 1000 cash out
  assert.equal(summary.supplierPayable, 300);
  assert.equal(summary.availableStock, 25);
});

test("sale prevents overselling (single line or cumulative across lines) and generates GST-free invoice", () => {
  const state = seedState();

  const overSingle = recordPrivateSale(state, {
    customerId: "cust-1",
    date: "2026-04-04",
    items: [{ itemId: "item-1", quantity: 11, rate: 300 }],
    paymentMode: "Cash",
  });
  assert.equal(overSingle.ok, false);

  const overCombined = recordPrivateSale(state, {
    customerId: "cust-1",
    date: "2026-04-04",
    items: [
      { itemId: "item-2", quantity: 3, rate: 80 },
      { itemId: "item-2", quantity: 2, rate: 80 },
    ],
    paymentMode: "Cash",
  });
  assert.equal(overCombined.ok, false);

  const multiSale = recordPrivateSale(state, {
    customerId: "cust-1",
    date: "2026-04-04",
    items: [
      { itemId: "item-1", quantity: 4, rate: 300 },
      { itemId: "item-2", quantity: 2, rate: 80 },
    ],
    paymentMode: "UPI",
    receivedAmount: 1000,
  });
  assert.equal(multiSale.ok, true);
  if (!multiSale.ok) return;

  assert.equal(multiSale.invoice.grandTotal, 1360);
  assert.equal(multiSale.invoice.receivedAmount, 1000);
  assert.equal(multiSale.invoice.balanceDue, 360);
  assert.equal(multiSale.invoice.status, "Partial Paid");
  assert.equal("gst" in multiSale.invoice, false);
  assert.equal(multiSale.cashTransaction?.direction, "Cash In");
  assert.equal(multiSale.cashTransaction?.amount, 1000);

  // Credit sale must not affect cash in
  const creditSale = recordPrivateSale(multiSale.nextState, {
    customerId: "cust-1",
    date: "2026-04-05",
    items: [{ itemId: "item-1", quantity: 2, rate: 300 }],
    paymentMode: "Credit",
  });
  assert.equal(creditSale.ok, true);
  if (!creditSale.ok) return;

  assert.equal(creditSale.cashTransaction, null);
  assert.equal(creditSale.invoice.status, "Unpaid");
  assert.equal(creditSale.invoice.balanceDue, 600);

  const summary = computePrivateDashboardSummary(creditSale.nextState);
  assert.equal(summary.totalSale, 1960);
  assert.equal(summary.totalCashIn, 1000);
  assert.equal(summary.currentCashBalance, 2000); // 1000 opening + 1000 cash in
  assert.equal(summary.customerReceivable, 960);

  const stock = computePrivateStockSummary(creditSale.nextState);
  assert.equal(stock.find((s) => s.itemId === "item-1")?.availableStock, 4); // 10 - 4 - 2
  assert.equal(stock.find((s) => s.itemId === "item-2")?.availableStock, 2); // 4 - 2
});

test("manual cash book entries, settlements, and all 7 report calculators stay consistent", () => {
  let state = seedState();

  const pur = recordPrivatePurchase(state, {
    supplierId: "sup-1",
    date: "2026-04-02",
    items: [{ itemId: "item-1", quantity: 5, rate: 200 }],
    paymentMode: "Credit",
  });
  assert.equal(pur.ok, true);
  if (!pur.ok) return;
  state = pur.nextState;

  const sal = recordPrivateSale(state, {
    customerId: "cust-1",
    date: "2026-04-03",
    items: [{ itemId: "item-1", quantity: 5, rate: 300 }],
    paymentMode: "Credit",
  });
  assert.equal(sal.ok, true);
  if (!sal.ok) return;
  state = sal.nextState;

  const cashInRes = recordManualCashTransaction(state, {
    direction: "Cash In",
    date: "2026-04-04",
    description: "Capital introduced",
    amount: 500,
    paymentMode: "Cash",
  });
  assert.equal(cashInRes.ok, true);
  if (!cashInRes.ok) return;
  state = cashInRes.nextState;

  const cashOutRes = recordManualCashTransaction(state, {
    direction: "Cash Out",
    date: "2026-04-04",
    description: "Shop Tea & Misc",
    amount: 150,
    paymentMode: "Cash",
  });
  assert.equal(cashOutRes.ok, true);
  if (!cashOutRes.ok) return;
  state = cashOutRes.nextState;

  const settleSaleRes = settleSaleBalance(state, {
    saleId: sal.sale.id,
    date: "2026-04-05",
    amount: 1500,
    paymentMode: "UPI",
  });
  assert.equal(settleSaleRes.ok, true);
  if (!settleSaleRes.ok) return;
  state = settleSaleRes.nextState;

  const settlePurRes = settlePurchaseBalance(state, {
    purchaseId: pur.purchase.id,
    date: "2026-04-06",
    amount: 400,
    paymentMode: "Cash",
  });
  assert.equal(settlePurRes.ok, true);
  if (!settlePurRes.ok) return;
  state = settlePurRes.nextState;

  const summary = computePrivateDashboardSummary(state);
  assert.equal(summary.totalCashIn, 2000); // 500 manual + 1500 collected
  assert.equal(summary.totalCashOut, 550); // 150 manual + 400 paid
  assert.equal(summary.currentCashBalance, 2450); // 1000 + 2000 - 550
  assert.equal(summary.customerReceivable, 0);
  assert.equal(summary.supplierPayable, 600);

  const daily = buildDailyCashReport(state, { fromDate: "2026-04-04", toDate: "2026-04-06" });
  assert.equal(daily.length, 3);
  assert.equal(daily[0]?.date, "2026-04-06");
  assert.equal(daily[0]?.cashOut, 400);

  const monthly = buildMonthlyCashReport(state);
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0]?.month, "2026-04");
  assert.equal(monthly[0]?.netCash, 1450);

  const outstanding = buildOutstandingPaymentReport(state);
  assert.equal(outstanding.length, 1);
  assert.equal(outstanding[0]?.kind, "Supplier Payable");
  assert.equal(outstanding[0]?.balanceDue, 600);

  const profit = buildProfitSummaryReport(state);
  assert.equal(profit.salesTotal, 1500);
  assert.equal(profit.estimatedCogs, 1000); // 5 * 200
  assert.equal(profit.grossProfitOnSales, 500);
  assert.equal(profit.outstandingPayables, 600);
  assert.equal(profit.outstandingReceivables, 0);
});

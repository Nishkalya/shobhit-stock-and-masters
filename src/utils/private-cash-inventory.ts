export type PrivatePaymentMode = "Cash" | "UPI" | "Credit";
export type PrivateCashMode = "Cash" | "UPI";
export type PrivateInvoiceStatus = "Paid" | "Partial Paid" | "Unpaid";
export type PrivateCashDirection = "Cash In" | "Cash Out";
export type PrivateStockDirection = "Opening" | "Purchase" | "Sale";

export type PrivateCustomer = {
  id: string;
  customerName: string;
  phoneNumber: string;
  address: string;
  createdAt: string;
};

export type PrivateSupplier = {
  id: string;
  supplierName: string;
  phoneNumber: string;
  address: string;
  createdAt: string;
};

export type PrivateItem = {
  id: string;
  itemName: string;
  itemCode: string;
  unit: string;
  purchaseRate: number;
  saleRate: number;
  openingStock: number;
  createdAt: string;
};

export type PrivateLineItem = {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  rate: number;
  amount: number;
};

export type PrivatePurchase = {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  date: string;
  items: PrivateLineItem[];
  totalAmount: number;
  paymentMode: PrivatePaymentMode;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: PrivateInvoiceStatus;
  notes?: string;
  createdAt: string;
};

export type PrivateSale = {
  id: string;
  saleNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  date: string;
  items: PrivateLineItem[];
  grandTotal: number;
  paymentMode: PrivatePaymentMode;
  receivedAmount: number;
  balanceDue: number;
  paymentStatus: PrivateInvoiceStatus;
  notes?: string;
  createdAt: string;
};

export type PrivateCashTransaction = {
  id: string;
  date: string;
  direction: PrivateCashDirection;
  description: string;
  amount: number;
  paymentMode: PrivateCashMode;
  sourceType: "Manual" | "Purchase" | "Sale" | "Settlement";
  sourceId?: string;
  createdAt: string;
};

export type PrivateStockMovement = {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  direction: PrivateStockDirection;
  quantity: number;
  date: string;
  reference: string;
  createdAt: string;
};

export type PrivateInvoice = {
  id: string;
  invoiceNumber: string;
  saleId: string;
  date: string;
  businessName: string;
  businessLogoUrl: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: PrivateLineItem[];
  grandTotal: number;
  paymentMode: PrivatePaymentMode;
  receivedAmount: number;
  balanceDue: number;
  status: PrivateInvoiceStatus;
  notes?: string;
  createdAt: string;
};

export type PrivateModuleSettings = {
  openingCashBalance: number;
  updatedAt: string;
};

export type PrivateModuleState = {
  customers: PrivateCustomer[];
  suppliers: PrivateSupplier[];
  items: PrivateItem[];
  purchases: PrivatePurchase[];
  sales: PrivateSale[];
  cashTransactions: PrivateCashTransaction[];
  stockMovements: PrivateStockMovement[];
  invoices: PrivateInvoice[];
  settings: PrivateModuleSettings;
};

export const PRIVATE_BUSINESS_NAME = "SHOBHIT SALES AGENCIES";
export const PRIVATE_BUSINESS_LOGO = "/assets/aistudio/1796112331322_e32cb9ab.jpg";

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function formatMoneyInr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function createPrivateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyPrivateState(): PrivateModuleState {
  const now = new Date().toISOString();
  return {
    customers: [],
    suppliers: [],
    items: [],
    purchases: [],
    sales: [],
    cashTransactions: [],
    stockMovements: [],
    invoices: [],
    settings: {
      openingCashBalance: 0,
      updatedAt: now,
    },
  };
}

export function calculateInvoicePaymentStatus(
  totalAmount: number,
  settledAmount: number,
): PrivateInvoiceStatus {
  const total = Math.max(0, roundMoney(totalAmount));
  const settled = Math.max(0, roundMoney(settledAmount));
  if (total === 0 || settled >= total) return "Paid";
  if (settled > 0) return "Partial Paid";
  return "Unpaid";
}

export function getNextPrivateDocNumber(
  existingNumbers: string[],
  prefix: "PVT-PUR" | "PVT-SAL" | "PVT-INV",
): string {
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`, "i");
  for (const num of existingNumbers) {
    const match = num.trim().match(regex);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

export type PrivateStockItemSummary = {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  purchaseRate: number;
  saleRate: number;
  openingStock: number;
  purchasedQty: number;
  soldQty: number;
  availableStock: number;
  stockValueAtPurchase: number;
  stockValueAtSale: number;
};

export function computePrivateStockSummary(state: PrivateModuleState): PrivateStockItemSummary[] {
  const purchasedByItem = new Map<string, number>();
  const soldByItem = new Map<string, number>();

  for (const purchase of state.purchases) {
    for (const line of purchase.items) {
      purchasedByItem.set(
        line.itemId,
        roundQty((purchasedByItem.get(line.itemId) ?? 0) + Math.max(0, line.quantity)),
      );
    }
  }

  for (const sale of state.sales) {
    for (const line of sale.items) {
      soldByItem.set(
        line.itemId,
        roundQty((soldByItem.get(line.itemId) ?? 0) + Math.max(0, line.quantity)),
      );
    }
  }

  return state.items.map((item) => {
    const openingStock = roundQty(Math.max(0, item.openingStock));
    const purchasedQty = purchasedByItem.get(item.id) ?? 0;
    const soldQty = soldByItem.get(item.id) ?? 0;
    const availableStock = roundQty(openingStock + purchasedQty - soldQty);
    return {
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      unit: item.unit,
      purchaseRate: roundMoney(item.purchaseRate),
      saleRate: roundMoney(item.saleRate),
      openingStock,
      purchasedQty,
      soldQty,
      availableStock,
      stockValueAtPurchase: roundMoney(Math.max(0, availableStock) * item.purchaseRate),
      stockValueAtSale: roundMoney(Math.max(0, availableStock) * item.saleRate),
    };
  });
}

export function getAvailableStockMap(state: PrivateModuleState): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of computePrivateStockSummary(state)) {
    map.set(row.itemId, row.availableStock);
  }
  return map;
}

export type PrivateDashboardSummary = {
  openingCashBalance: number;
  totalCashIn: number;
  totalCashOut: number;
  currentCashBalance: number;
  totalPurchase: number;
  totalSale: number;
  availableStock: number;
  customerReceivable: number;
  supplierPayable: number;
};

export function computePrivateDashboardSummary(state: PrivateModuleState): PrivateDashboardSummary {
  const openingCashBalance = roundMoney(state.settings.openingCashBalance);
  let totalCashIn = 0;
  let totalCashOut = 0;

  for (const tx of state.cashTransactions) {
    if (tx.direction === "Cash In") {
      totalCashIn += Math.max(0, tx.amount);
    } else {
      totalCashOut += Math.max(0, tx.amount);
    }
  }

  let totalPurchase = 0;
  let supplierPayable = 0;
  for (const p of state.purchases) {
    totalPurchase += Math.max(0, p.totalAmount);
    supplierPayable += Math.max(0, p.balanceDue);
  }

  let totalSale = 0;
  let customerReceivable = 0;
  for (const s of state.sales) {
    totalSale += Math.max(0, s.grandTotal);
    customerReceivable += Math.max(0, s.balanceDue);
  }

  const stockRows = computePrivateStockSummary(state);
  const availableStock = roundQty(
    stockRows.reduce((sum, row) => sum + Math.max(0, row.availableStock), 0),
  );

  const roundedIn = roundMoney(totalCashIn);
  const roundedOut = roundMoney(totalCashOut);

  return {
    openingCashBalance,
    totalCashIn: roundedIn,
    totalCashOut: roundedOut,
    currentCashBalance: roundMoney(openingCashBalance + roundedIn - roundedOut),
    totalPurchase: roundMoney(totalPurchase),
    totalSale: roundMoney(totalSale),
    availableStock,
    customerReceivable: roundMoney(customerReceivable),
    supplierPayable: roundMoney(supplierPayable),
  };
}

export type PurchaseDraftInput = {
  supplierId: string;
  date: string;
  items: Array<{
    itemId: string;
    quantity: number;
    rate: number;
  }>;
  paymentMode: PrivatePaymentMode;
  paidAmount?: number;
  notes?: string;
};

export type PurchaseExecutionResult =
  | {
      ok: true;
      nextState: PrivateModuleState;
      purchase: PrivatePurchase;
      cashTransaction: PrivateCashTransaction | null;
      stockMovements: PrivateStockMovement[];
    }
  | { ok: false; error: string };

export function recordPrivatePurchase(
  state: PrivateModuleState,
  input: PurchaseDraftInput,
): PurchaseExecutionResult {
  const supplier = state.suppliers.find((s) => s.id === input.supplierId);
  if (!supplier) {
    return { ok: false, error: "Please select a valid Supplier." };
  }
  const date = input.date.trim();
  if (!date) {
    return { ok: false, error: "Please select a valid Purchase Date." };
  }
  if (!input.items.length) {
    return { ok: false, error: "Add at least one item to save Purchase." };
  }

  const lineItems: PrivateLineItem[] = [];
  for (const rawLine of input.items) {
    const masterItem = state.items.find((i) => i.id === rawLine.itemId);
    if (!masterItem) {
      return { ok: false, error: "One of the selected items does not exist in Item Master." };
    }
    const qty = roundQty(rawLine.quantity);
    const rate = roundMoney(rawLine.rate);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: `Enter a quantity greater than 0 for ${masterItem.itemName}.` };
    }
    if (!Number.isFinite(rate) || rate < 0) {
      return { ok: false, error: `Enter a valid rate for ${masterItem.itemName}.` };
    }
    lineItems.push({
      id: createPrivateId("pli"),
      itemId: masterItem.id,
      itemCode: masterItem.itemCode,
      itemName: masterItem.itemName,
      unit: masterItem.unit,
      quantity: qty,
      rate,
      amount: roundMoney(qty * rate),
    });
  }

  const totalAmount = roundMoney(lineItems.reduce((sum, item) => sum + item.amount, 0));

  let paidAmount = 0;
  if (input.paymentMode === "Credit") {
    paidAmount = 0;
  } else if (input.paidAmount !== undefined) {
    paidAmount = roundMoney(input.paidAmount);
    if (paidAmount < 0 || paidAmount > totalAmount) {
      return {
        ok: false,
        error: `Paid amount must be between ₹0.00 and ${formatMoneyInr(totalAmount)}.`,
      };
    }
  } else {
    paidAmount = totalAmount;
  }

  const balanceDue = roundMoney(Math.max(0, totalAmount - paidAmount));
  const paymentStatus = calculateInvoicePaymentStatus(totalAmount, paidAmount);
  const now = new Date().toISOString();
  const purchaseNumber = getNextPrivateDocNumber(
    state.purchases.map((p) => p.purchaseNumber),
    "PVT-PUR",
  );
  const purchaseId = createPrivateId("ppur");

  const purchase: PrivatePurchase = {
    id: purchaseId,
    purchaseNumber,
    supplierId: supplier.id,
    supplierName: supplier.supplierName,
    date,
    items: lineItems,
    totalAmount,
    paymentMode: input.paymentMode,
    paidAmount,
    balanceDue,
    paymentStatus,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
  };

  const stockMovements: PrivateStockMovement[] = lineItems.map((line) => ({
    id: createPrivateId("psm"),
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    direction: "Purchase",
    quantity: line.quantity,
    date,
    reference: `${purchaseNumber} (${supplier.supplierName})`,
    createdAt: now,
  }));

  let cashTransaction: PrivateCashTransaction | null = null;
  if (input.paymentMode !== "Credit" && paidAmount > 0) {
    cashTransaction = {
      id: createPrivateId("pcash"),
      date,
      direction: "Cash Out",
      description: `Purchase ${purchaseNumber} - ${supplier.supplierName}`,
      amount: paidAmount,
      paymentMode: input.paymentMode,
      sourceType: "Purchase",
      sourceId: purchaseId,
      createdAt: now,
    };
  }

  const nextState: PrivateModuleState = {
    ...state,
    purchases: [purchase, ...state.purchases],
    stockMovements: [...stockMovements, ...state.stockMovements],
    cashTransactions: cashTransaction
      ? [cashTransaction, ...state.cashTransactions]
      : state.cashTransactions,
  };

  return {
    ok: true,
    nextState,
    purchase,
    cashTransaction,
    stockMovements,
  };
}

export type SaleDraftInput = {
  customerId: string;
  date: string;
  items: Array<{
    itemId: string;
    quantity: number;
    rate: number;
  }>;
  paymentMode: PrivatePaymentMode;
  receivedAmount?: number;
  notes?: string;
};

export type SaleExecutionResult =
  | {
      ok: true;
      nextState: PrivateModuleState;
      sale: PrivateSale;
      invoice: PrivateInvoice;
      cashTransaction: PrivateCashTransaction | null;
      stockMovements: PrivateStockMovement[];
    }
  | { ok: false; error: string };

export function recordPrivateSale(
  state: PrivateModuleState,
  input: SaleDraftInput,
): SaleExecutionResult {
  const customer = state.customers.find((c) => c.id === input.customerId);
  if (!customer) {
    return { ok: false, error: "Please select a valid Customer." };
  }
  const date = input.date.trim();
  if (!date) {
    return { ok: false, error: "Please select a valid Sale Date." };
  }
  if (!input.items.length) {
    return { ok: false, error: "Add at least one item to save Sale." };
  }

  const availableMap = getAvailableStockMap(state);
  const requestedByItem = new Map<string, number>();
  const lineItems: PrivateLineItem[] = [];

  for (const rawLine of input.items) {
    const masterItem = state.items.find((i) => i.id === rawLine.itemId);
    if (!masterItem) {
      return { ok: false, error: "One of the selected items does not exist in Item Master." };
    }
    const qty = roundQty(rawLine.quantity);
    const rate = roundMoney(rawLine.rate);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: `Enter a quantity greater than 0 for ${masterItem.itemName}.` };
    }
    if (!Number.isFinite(rate) || rate < 0) {
      return { ok: false, error: `Enter a valid sale rate for ${masterItem.itemName}.` };
    }

    const totalRequestedForItem = roundQty((requestedByItem.get(masterItem.id) ?? 0) + qty);
    requestedByItem.set(masterItem.id, totalRequestedForItem);
    const available = availableMap.get(masterItem.id) ?? 0;
    if (totalRequestedForItem > available) {
      return {
        ok: false,
        error: `Insufficient stock for ${masterItem.itemName} (${masterItem.itemCode}). Available: ${available} ${masterItem.unit}, Requested: ${totalRequestedForItem} ${masterItem.unit}.`,
      };
    }

    lineItems.push({
      id: createPrivateId("sli"),
      itemId: masterItem.id,
      itemCode: masterItem.itemCode,
      itemName: masterItem.itemName,
      unit: masterItem.unit,
      quantity: qty,
      rate,
      amount: roundMoney(qty * rate),
    });
  }

  const grandTotal = roundMoney(lineItems.reduce((sum, item) => sum + item.amount, 0));

  let receivedAmount = 0;
  if (input.paymentMode === "Credit") {
    receivedAmount = 0;
  } else if (input.receivedAmount !== undefined) {
    receivedAmount = roundMoney(input.receivedAmount);
    if (receivedAmount < 0 || receivedAmount > grandTotal) {
      return {
        ok: false,
        error: `Received amount must be between ₹0.00 and ${formatMoneyInr(grandTotal)}.`,
      };
    }
  } else {
    receivedAmount = grandTotal;
  }

  const balanceDue = roundMoney(Math.max(0, grandTotal - receivedAmount));
  const status = calculateInvoicePaymentStatus(grandTotal, receivedAmount);
  const now = new Date().toISOString();

  const saleNumber = getNextPrivateDocNumber(
    state.sales.map((s) => s.saleNumber),
    "PVT-SAL",
  );
  const invoiceNumber = getNextPrivateDocNumber(
    state.invoices.map((inv) => inv.invoiceNumber),
    "PVT-INV",
  );

  const saleId = createPrivateId("psal");
  const invoiceId = createPrivateId("pinv");

  const sale: PrivateSale = {
    id: saleId,
    saleNumber,
    invoiceId,
    invoiceNumber,
    customerId: customer.id,
    customerName: customer.customerName,
    customerPhone: customer.phoneNumber,
    customerAddress: customer.address,
    date,
    items: lineItems,
    grandTotal,
    paymentMode: input.paymentMode,
    receivedAmount,
    balanceDue,
    paymentStatus: status,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
  };

  const invoice: PrivateInvoice = {
    id: invoiceId,
    invoiceNumber,
    saleId,
    date,
    businessName: PRIVATE_BUSINESS_NAME,
    businessLogoUrl: PRIVATE_BUSINESS_LOGO,
    customerId: customer.id,
    customerName: customer.customerName,
    customerPhone: customer.phoneNumber,
    customerAddress: customer.address,
    items: lineItems,
    grandTotal,
    paymentMode: input.paymentMode,
    receivedAmount,
    balanceDue,
    status,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
  };

  const stockMovements: PrivateStockMovement[] = lineItems.map((line) => ({
    id: createPrivateId("psm"),
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unit: line.unit,
    direction: "Sale",
    quantity: line.quantity,
    date,
    reference: `${invoiceNumber} (${customer.customerName})`,
    createdAt: now,
  }));

  let cashTransaction: PrivateCashTransaction | null = null;
  if (input.paymentMode !== "Credit" && receivedAmount > 0) {
    cashTransaction = {
      id: createPrivateId("pcash"),
      date,
      direction: "Cash In",
      description: `Sale ${invoiceNumber} - ${customer.customerName}`,
      amount: receivedAmount,
      paymentMode: input.paymentMode,
      sourceType: "Sale",
      sourceId: saleId,
      createdAt: now,
    };
  }

  const nextState: PrivateModuleState = {
    ...state,
    sales: [sale, ...state.sales],
    invoices: [invoice, ...state.invoices],
    stockMovements: [...stockMovements, ...state.stockMovements],
    cashTransactions: cashTransaction
      ? [cashTransaction, ...state.cashTransactions]
      : state.cashTransactions,
  };

  return {
    ok: true,
    nextState,
    sale,
    invoice,
    cashTransaction,
    stockMovements,
  };
}

export function recordManualCashTransaction(
  state: PrivateModuleState,
  input: {
    direction: PrivateCashDirection;
    date: string;
    description: string;
    amount: number;
    paymentMode: PrivateCashMode;
  },
):
  | { ok: true; nextState: PrivateModuleState; transaction: PrivateCashTransaction }
  | { ok: false; error: string } {
  const date = input.date.trim();
  const description = input.description.trim();
  const amount = roundMoney(input.amount);

  if (!date) return { ok: false, error: "Please select a valid date." };
  if (!description) return { ok: false, error: "Please enter a clear description." };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Amount must be greater than 0." };
  }

  const transaction: PrivateCashTransaction = {
    id: createPrivateId("pcash"),
    date,
    direction: input.direction,
    description,
    amount,
    paymentMode: input.paymentMode,
    sourceType: "Manual",
    createdAt: new Date().toISOString(),
  };

  return {
    ok: true,
    nextState: {
      ...state,
      cashTransactions: [transaction, ...state.cashTransactions],
    },
    transaction,
  };
}

export function settleSaleBalance(
  state: PrivateModuleState,
  input: {
    saleId: string;
    date: string;
    amount: number;
    paymentMode: PrivateCashMode;
    note?: string;
  },
):
  | {
      ok: true;
      nextState: PrivateModuleState;
      sale: PrivateSale;
      invoice: PrivateInvoice | null;
      cashTransaction: PrivateCashTransaction;
    }
  | { ok: false; error: string } {
  const sale = state.sales.find((s) => s.id === input.saleId);
  if (!sale) return { ok: false, error: "Sale record not found." };
  const date = input.date.trim();
  if (!date) return { ok: false, error: "Please select a payment date." };
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Collection amount must be greater than 0." };
  }
  if (amount > sale.balanceDue) {
    return {
      ok: false,
      error: `Amount exceeds balance due (${formatMoneyInr(sale.balanceDue)}).`,
    };
  }

  const nextReceived = roundMoney(sale.receivedAmount + amount);
  const nextBalance = roundMoney(Math.max(0, sale.grandTotal - nextReceived));
  const nextStatus = calculateInvoicePaymentStatus(sale.grandTotal, nextReceived);

  const updatedSale: PrivateSale = {
    ...sale,
    receivedAmount: nextReceived,
    balanceDue: nextBalance,
    paymentStatus: nextStatus,
  };

  let updatedInvoice: PrivateInvoice | null = null;
  const nextInvoices = state.invoices.map((inv) => {
    if (inv.id !== sale.invoiceId && inv.saleId !== sale.id) return inv;
    updatedInvoice = {
      ...inv,
      receivedAmount: nextReceived,
      balanceDue: nextBalance,
      status: nextStatus,
    };
    return updatedInvoice;
  });

  const cashTransaction: PrivateCashTransaction = {
    id: createPrivateId("pcash"),
    date,
    direction: "Cash In",
    description: input.note?.trim()
      ? `Receipt ${sale.invoiceNumber} (${sale.customerName}) - ${input.note.trim()}`
      : `Due Collected: ${sale.invoiceNumber} (${sale.customerName})`,
    amount,
    paymentMode: input.paymentMode,
    sourceType: "Settlement",
    sourceId: sale.id,
    createdAt: new Date().toISOString(),
  };

  return {
    ok: true,
    nextState: {
      ...state,
      sales: state.sales.map((s) => (s.id === sale.id ? updatedSale : s)),
      invoices: nextInvoices,
      cashTransactions: [cashTransaction, ...state.cashTransactions],
    },
    sale: updatedSale,
    invoice: updatedInvoice,
    cashTransaction,
  };
}

export function settlePurchaseBalance(
  state: PrivateModuleState,
  input: {
    purchaseId: string;
    date: string;
    amount: number;
    paymentMode: PrivateCashMode;
    note?: string;
  },
):
  | {
      ok: true;
      nextState: PrivateModuleState;
      purchase: PrivatePurchase;
      cashTransaction: PrivateCashTransaction;
    }
  | { ok: false; error: string } {
  const purchase = state.purchases.find((p) => p.id === input.purchaseId);
  if (!purchase) return { ok: false, error: "Purchase record not found." };
  const date = input.date.trim();
  if (!date) return { ok: false, error: "Please select a payment date." };
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Payment amount must be greater than 0." };
  }
  if (amount > purchase.balanceDue) {
    return {
      ok: false,
      error: `Amount exceeds balance due (${formatMoneyInr(purchase.balanceDue)}).`,
    };
  }

  const nextPaid = roundMoney(purchase.paidAmount + amount);
  const nextBalance = roundMoney(Math.max(0, purchase.totalAmount - nextPaid));
  const nextStatus = calculateInvoicePaymentStatus(purchase.totalAmount, nextPaid);

  const updatedPurchase: PrivatePurchase = {
    ...purchase,
    paidAmount: nextPaid,
    balanceDue: nextBalance,
    paymentStatus: nextStatus,
  };

  const cashTransaction: PrivateCashTransaction = {
    id: createPrivateId("pcash"),
    date,
    direction: "Cash Out",
    description: input.note?.trim()
      ? `Payment ${purchase.purchaseNumber} (${purchase.supplierName}) - ${input.note.trim()}`
      : `Due Paid: ${purchase.purchaseNumber} (${purchase.supplierName})`,
    amount,
    paymentMode: input.paymentMode,
    sourceType: "Settlement",
    sourceId: purchase.id,
    createdAt: new Date().toISOString(),
  };

  return {
    ok: true,
    nextState: {
      ...state,
      purchases: state.purchases.map((p) => (p.id === purchase.id ? updatedPurchase : p)),
      cashTransactions: [cashTransaction, ...state.cashTransactions],
    },
    purchase: updatedPurchase,
    cashTransaction,
  };
}

export type DateRangeFilter = {
  fromDate?: string;
  toDate?: string;
};

export function isDateInRange(date: string, range?: DateRangeFilter): boolean {
  const from = range?.fromDate?.trim() ?? "";
  const to = range?.toDate?.trim() ?? "";
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export type DailyCashReportRow = {
  date: string;
  cashIn: number;
  cashOut: number;
  netCash: number;
  entriesCount: number;
};

export function buildDailyCashReport(
  state: PrivateModuleState,
  range?: DateRangeFilter,
): DailyCashReportRow[] {
  const grouped = new Map<string, DailyCashReportRow>();
  for (const tx of state.cashTransactions) {
    if (!isDateInRange(tx.date, range)) continue;
    const existing = grouped.get(tx.date) ?? {
      date: tx.date,
      cashIn: 0,
      cashOut: 0,
      netCash: 0,
      entriesCount: 0,
    };
    if (tx.direction === "Cash In") {
      existing.cashIn = roundMoney(existing.cashIn + tx.amount);
    } else {
      existing.cashOut = roundMoney(existing.cashOut + tx.amount);
    }
    existing.netCash = roundMoney(existing.cashIn - existing.cashOut);
    existing.entriesCount += 1;
    grouped.set(tx.date, existing);
  }
  return Array.from(grouped.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export type MonthlyCashReportRow = {
  month: string;
  cashIn: number;
  cashOut: number;
  netCash: number;
  entriesCount: number;
};

export function buildMonthlyCashReport(
  state: PrivateModuleState,
  range?: DateRangeFilter,
): MonthlyCashReportRow[] {
  const grouped = new Map<string, MonthlyCashReportRow>();
  for (const tx of state.cashTransactions) {
    if (!isDateInRange(tx.date, range)) continue;
    const month = tx.date.slice(0, 7) || "Unknown";
    const existing = grouped.get(month) ?? {
      month,
      cashIn: 0,
      cashOut: 0,
      netCash: 0,
      entriesCount: 0,
    };
    if (tx.direction === "Cash In") {
      existing.cashIn = roundMoney(existing.cashIn + tx.amount);
    } else {
      existing.cashOut = roundMoney(existing.cashOut + tx.amount);
    }
    existing.netCash = roundMoney(existing.cashIn - existing.cashOut);
    existing.entriesCount += 1;
    grouped.set(month, existing);
  }
  return Array.from(grouped.values()).sort((a, b) => b.month.localeCompare(a.month));
}

export type OutstandingPaymentReportRow = {
  id: string;
  kind: "Customer Receivable" | "Supplier Payable";
  docNumber: string;
  partyName: string;
  date: string;
  totalAmount: number;
  settledAmount: number;
  balanceDue: number;
  status: PrivateInvoiceStatus;
  paymentMode: PrivatePaymentMode;
};

export function buildOutstandingPaymentReport(
  state: PrivateModuleState,
  range?: DateRangeFilter,
): OutstandingPaymentReportRow[] {
  const rows: OutstandingPaymentReportRow[] = [];

  for (const sale of state.sales) {
    if (sale.balanceDue <= 0) continue;
    if (!isDateInRange(sale.date, range)) continue;
    rows.push({
      id: `rec-${sale.id}`,
      kind: "Customer Receivable",
      docNumber: sale.invoiceNumber,
      partyName: sale.customerName,
      date: sale.date,
      totalAmount: sale.grandTotal,
      settledAmount: sale.receivedAmount,
      balanceDue: sale.balanceDue,
      status: sale.paymentStatus,
      paymentMode: sale.paymentMode,
    });
  }

  for (const purchase of state.purchases) {
    if (purchase.balanceDue <= 0) continue;
    if (!isDateInRange(purchase.date, range)) continue;
    rows.push({
      id: `pay-${purchase.id}`,
      kind: "Supplier Payable",
      docNumber: purchase.purchaseNumber,
      partyName: purchase.supplierName,
      date: purchase.date,
      totalAmount: purchase.totalAmount,
      settledAmount: purchase.paidAmount,
      balanceDue: purchase.balanceDue,
      status: purchase.paymentStatus,
      paymentMode: purchase.paymentMode,
    });
  }

  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export type ProfitSummaryReport = {
  salesTotal: number;
  purchasesTotal: number;
  estimatedCogs: number;
  grossProfitOnSales: number;
  cashInTotal: number;
  cashOutTotal: number;
  netCashFlow: number;
  outstandingReceivables: number;
  outstandingPayables: number;
  closingStockValue: number;
  saleCount: number;
  purchaseCount: number;
};

export function buildProfitSummaryReport(
  state: PrivateModuleState,
  range?: DateRangeFilter,
): ProfitSummaryReport {
  const itemCostMap = new Map<string, number>();
  for (const item of state.items) {
    itemCostMap.set(item.id, item.purchaseRate);
  }

  const filteredSales = state.sales.filter((s) => isDateInRange(s.date, range));
  const filteredPurchases = state.purchases.filter((p) => isDateInRange(p.date, range));
  const filteredCash = state.cashTransactions.filter((t) => isDateInRange(t.date, range));

  let salesTotal = 0;
  let estimatedCogs = 0;
  let outstandingReceivables = 0;

  for (const sale of filteredSales) {
    salesTotal += sale.grandTotal;
    outstandingReceivables += sale.balanceDue;
    for (const line of sale.items) {
      const unitCost = itemCostMap.get(line.itemId) ?? 0;
      estimatedCogs += line.quantity * unitCost;
    }
  }

  let purchasesTotal = 0;
  let outstandingPayables = 0;
  for (const purchase of filteredPurchases) {
    purchasesTotal += purchase.totalAmount;
    outstandingPayables += purchase.balanceDue;
  }

  let cashInTotal = 0;
  let cashOutTotal = 0;
  for (const tx of filteredCash) {
    if (tx.direction === "Cash In") cashInTotal += tx.amount;
    else cashOutTotal += tx.amount;
  }

  const stockRows = computePrivateStockSummary(state);
  const closingStockValue = stockRows.reduce((sum, r) => sum + r.stockValueAtPurchase, 0);

  return {
    salesTotal: roundMoney(salesTotal),
    purchasesTotal: roundMoney(purchasesTotal),
    estimatedCogs: roundMoney(estimatedCogs),
    grossProfitOnSales: roundMoney(salesTotal - estimatedCogs),
    cashInTotal: roundMoney(cashInTotal),
    cashOutTotal: roundMoney(cashOutTotal),
    netCashFlow: roundMoney(cashInTotal - cashOutTotal),
    outstandingReceivables: roundMoney(outstandingReceivables),
    outstandingPayables: roundMoney(outstandingPayables),
    closingStockValue: roundMoney(closingStockValue),
    saleCount: filteredSales.length,
    purchaseCount: filteredPurchases.length,
  };
}

export function csvEscapeCell(val: string | number | undefined | null): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(headers: string[], rows: Array<Array<string | number>>): string {
  const lines = [
    headers.map(csvEscapeCell).join(","),
    ...rows.map((r) => r.map(csvEscapeCell).join(",")),
  ];
  return lines.join("\n");
}
